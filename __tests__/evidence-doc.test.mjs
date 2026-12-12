import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverCapabilities, resolveCapability, runCapabilityCli } from '../bin/agentic-os-fleet.mjs';
import {
  CONTRACT_PROOF_SCHEMA,
  LIVE_PROOF_MAX_AGE_MS,
  PROOF_KINDS,
  readinessClaims,
} from '../src/readiness-proof.mjs';
import { newRecord, put as putLane } from '../src/lane-records.mjs';
import { hash } from '../bin/agentic-os-test-inputs.mjs';
import { buildInventory, compactInventory, checkInstruction, instructionBudget,
  replayInstruction, validateAuditTask, placementProbe, auditTask } from '../scripts/instruction-audit.mjs';

export const READINESS_PROOF = Object.freeze({
  schema: CONTRACT_PROOF_SCHEMA,
  claims: ['sha256:8cd1bd5fe8880326a1ea1c36134b6c0f6c3b9458e1ee6f612dff54e8d377acab'],
});

const root = fileURLToPath(new URL('../', import.meta.url));
const skillRelPath = 'skills/web-app/SKILL.md';

function createInventoryFixture(t) {
  const fixture = mkdtempSync(join(tmpdir(), 'agentic-os-instruction-audit-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const files = new Map([
    ['AGENTS.md', [
      '---', 'title: 日本語', '---', '# Runtime',
      'Run `npm run check` after changes.',
      'The API accepts `Record<string, string>` values.',
      'Prefer descriptive names when domain context is unclear.',
      '```sh', 'Run `npm run check` inside the fenced example.', '```', '',
    ].join('\r\n')],
    ['skills/demo/SKILL.md', '# Demo\nChoose a technique that matches the repository.\n'],
    ['.cursor/rules/agent.mdc', '# Rule\nDo not use unvalidated input.\n'],
    ['docs/architecture.md', '# Architecture\nThe interface is `Result<T>`.\n'],
    ['guides/nested/overview.mdx', '# Overview\nKeep source evidence available.\n'],
    ['data.txt', 'tracked non-Markdown\n'],
  ]);
  for (const [path, text] of files) {
    const full = join(fixture, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, text);
  }
  const git = (args) => execFileSync('git', args, { cwd: fixture, stdio: 'ignore' });
  git(['init', '--quiet']);
  git(['add', '--', ...files.keys()]);
  git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'fixture']);
  writeFileSync(join(fixture, 'untracked.md'), '# Untracked\nAlways include this.\n');
  return { fixture, files };
}

test('the documented proof kinds and freshness bound are executable policy', () => {
  assert.deepEqual(PROOF_KINDS, ['live-provider', 'contract', 'doc-parse', 'none']);
  assert.equal(LIVE_PROOF_MAX_AGE_MS, 30 * 24 * 60 * 60 * 1000);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  assert.ok(pkg.files.includes('docs'));
  assert.ok(pkg.files.includes('__tests__'));
  assert.ok(pkg.files.includes('skills'));
  assert.equal(pkg.exports['./skills/web-app/SKILL.md'], './skills/web-app/SKILL.md');
});

test('web-app portable skill satisfies strict byte, line, frontmatter, neutrality and proof budgets', () => {
  const bytes = readFileSync(join(root, skillRelPath));
  assert.ok(bytes.byteLength > 0 && bytes.byteLength < 6_000, `unexpected byte size: ${bytes.byteLength}`);
  const text = bytes.toString('utf8');
  assert.equal(text.includes('\r'), false, 'CR line endings are forbidden');
  assert.equal(text.endsWith('\n'), true, 'trailing LF is required');

  const lines = text.split('\n');
  assert.ok(lines.length <= 100, `skill exceeds 100 lines: ${lines.length}`);
  for (const [index, line] of lines.entries()) {
    assert.ok([...line].length <= 120, `line ${index + 1} exceeds 120 chars (${[...line].length})`);
  }

  assert.equal(lines[0], '---');
  assert.equal(lines[1], 'name: web-app');
  assert.match(lines[2], /^description: \S.+$/u);
  assert.ok(lines[2].slice('description: '.length).length <= 1024);
  assert.equal(lines[3], '---');

  assert.doesNotMatch(text, /https?:\/\/|\/Users\/|\bTODO\b|\bnpx\b/iu);
  assert.deepEqual(readinessClaims(text), []);

  for (const requiredTerm of [
    'dependencies: {}',
    'agentic-design-system',
    'assertAnnotationTargets(document)',
    'agentic-os/content-security-policy',
    'agentic-gateway',
    'transfer/browser-files',
    'transfer/copied-page',
    'transfer/record-export',
    'display_override',
    'window-controls-overlay',
    'maskable',
    'Service Worker',
    'Range',
    'reserve(effect)',
    'launchQueue',
    'file_handlers',
    'share_target',
    'protocol_handlers',
    'getManagedConfiguration',
    'desynchronized: true',
    '44px',
    'Escape',
    'X-Agentic-Dev-Revision',
  ]) {
    assert.ok(text.includes(requiredTerm), `missing required contract term: ${requiredTerm}`);
  }
});

test('web-app skill copies standalone cleanly and resolves via fleet discovery in git-free runtimes', t => {
  const directory = mkdtempSync(join(tmpdir(), 'agentic-os-web-app-skill-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const standalone = join(realpathSync(directory), 'standalone-web-app');
  cpSync(join(root, 'skills/web-app'), standalone, { recursive: true });
  const text = readFileSync(join(standalone, 'SKILL.md'), 'utf8');
  for (const [, href] of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/gu)) {
    const target = realpathSync(resolve(standalone, href.split('#')[0]));
    assert.ok(!relative(standalone, target).startsWith('..'), `external resource: ${href}`);
  }

  const policy = JSON.parse(readFileSync(join(root, 'catalog/fleet-ownership.json'), 'utf8'));
  const webSkillHit = discoverCapabilities(policy, { query: 'pwa launchqueue service worker', kind: 'skill' });
  assert.equal(webSkillHit.authority, false);
  assert.equal(webSkillHit.executable, false);
  assert.deepEqual(webSkillHit.entries.map(entry => entry.id), ['web-app-skill']);
  assert.equal(webSkillHit.entries[0]?.path, skillRelPath);

  const transferHit = discoverCapabilities(policy, { query: 'browser transfer launchqueue', kind: 'contract' });
  assert.deepEqual(transferHit.entries.map(entry => entry.id), ['gateway-browser-transfer']);
  assert.equal(transferHit.entries[0]?.path, 'transfer/browser-files.mjs');

  const gatewayWebApp = discoverCapabilities(policy, { query: 'web app manifest multi-input', kind: 'contract' });
  assert.deepEqual(gatewayWebApp.entries.map(entry => entry.id), ['gateway-web-app']);
  assert.equal(gatewayWebApp.entries[0]?.path, 'connectors/web-app-manifest.mjs');
  assert.equal(realpathSync(fileURLToPath(import.meta.resolve('agentic-os/skills/web-app/SKILL.md'))),
    realpathSync(join(root, skillRelPath)));

  const logs = [];
  const code = runCapabilityCli(['--query=web-app', '--kind=skill'], {
    log: line => logs.push(line),
    error: line => assert.fail(line),
  });
  assert.equal(code, 0);
  assert.ok(JSON.parse(logs[0]).entries.some(entry => entry.id === 'web-app-skill'));

  const fixture = join(realpathSync(directory), 'owner-fixture');
  mkdirSync(join(fixture, 'skills/web-app'), { recursive: true });
  writeFileSync(join(fixture, skillRelPath), text);
  const git = (...args) => {
    const result = spawnSync('git', args, {
      cwd: fixture,
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' },
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git('init', '-q');
  git('config', 'user.name', 'Skill Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'core.hooksPath', '/dev/null');
  git('config', 'commit.gpgsign', 'false');
  git('remote', 'add', 'origin', 'https://github.com/huijoohwee/agentic-os.git');
  git('add', skillRelPath);
  git('commit', '-qm', 'skill');
  const resolved = resolveCapability(policy, {
    capabilityId: 'web-app-skill',
    root: fixture,
    revision: git('rev-parse', 'HEAD'),
    includeContent: true,
  });
  assert.equal(resolved.authority, false);
  assert.equal(resolved.executable, false);
  assert.equal(resolved.content, text);
});

test('instruction inventory covers tracked Markdown with exact bytes and families', (t) => {
  const { fixture, files } = createInventoryFixture(t);
  const inventory = buildInventory(fixture);
  assert.equal(inventory.schema, 'agentic-os/instruction-inventory/v1');
  assert.match(inventory.claim_text, /heuristic/u);
  assert.deepEqual(inventory.files.map((file) => file.path), [
    '.cursor/rules/agent.mdc', 'AGENTS.md', 'docs/architecture.md',
    'guides/nested/overview.mdx', 'skills/demo/SKILL.md',
  ]);
  const rows = new Map(inventory.files.map((file) => [file.path, file]));
  for (const [path, text] of files) {
    if (!/\.(?:md|mdx|mdc)$/u.test(path)) continue;
    assert.equal(rows.get(path).bytes, Buffer.byteLength(text, 'utf8'), path);
  }
  assert.equal(rows.get('AGENTS.md').family, 'rule');
  assert.equal(rows.get('.cursor/rules/agent.mdc').family, 'rule');
  assert.equal(rows.get('skills/demo/SKILL.md').family, 'skill');
  assert.equal(rows.get('docs/architecture.md').family, 'architecture/spec');
  assert.equal(rows.get('guides/nested/overview.mdx').family, 'other');
});

test('instruction claims preserve source lines, heuristic classes, and fence exclusions', (t) => {
  const { fixture } = createInventoryFixture(t);
  const inventory = buildInventory(fixture);
  const row = inventory.files.find((file) => file.path === 'AGENTS.md');
  assert.deepEqual(row.claims, [
    { line: 5, text: 'Run `npm run check` after changes.', class: 'mechanically-enforceable' },
    { line: 6, text: 'The API accepts `Record<string, string>` values.', class: 'restates-code-or-types' },
    { line: 7, text: 'Prefer descriptive names when domain context is unclear.', class: 'irreducible-judgment' },
  ]);
  const allClaims = inventory.files.flatMap((file) => file.claims);
  assert(allClaims.some((claim) => claim.text === 'Choose a technique that matches the repository.'
    && claim.class === 'irreducible-judgment'));
  assert(allClaims.some((claim) => claim.text === 'Do not use unvalidated input.'
    && claim.class === 'mechanically-enforceable'));
  assert(allClaims.some((claim) => claim.text === 'The interface is `Result<T>`.'
    && claim.class === 'restates-code-or-types'));
  assert(!allClaims.some((claim) => claim.text.includes('fenced example')));
  assert(!allClaims.some((claim) => claim.text.includes('title: 日本語')));
  assert.deepEqual(compactInventory(inventory).files.find((file) => file.path === 'AGENTS.md').claims,
    [[5, 'mechanically-enforceable'], [6, 'restates-code-or-types'], [7, 'irreducible-judgment']]);
});

test('instruction inventory CLI supports absolute roots, stable JSON, and rejects invalid input', (t) => {
  const { fixture } = createInventoryFixture(t);
  const command = ['run', '--silent', 'instruction-audit', '--', `--root=${fixture}`];
  const first = execFileSync('npm', command, { cwd: root, encoding: 'utf8' });
  const second = execFileSync('npm', command, { cwd: root, encoding: 'utf8' });
  assert.equal(first, second);
  assert.deepEqual(JSON.parse(first), buildInventory(fixture));

  const relativeRoot = spawnSync(process.execPath, ['scripts/instruction-audit.mjs', '--root=relative'], {
    cwd: root, encoding: 'utf8',
  });
  assert.notEqual(relativeRoot.status, 0);
  assert.match(relativeRoot.stderr, /--root must be an absolute path/u);

  writeFileSync(join(fixture, 'guides/nested/overview.mdx'), Buffer.from([0xff, 0xfe]));
  assert.throws(() => buildInventory(fixture), /not valid UTF-8/u);
});

const pilot = 'adlc-harness-001-placement';
const logPath = 'audit/instruction-audit.jsonl';
const startPath = 'docs/START-WORKFLOW.md';

test('the placement audit row still covers the exact instructions and the lexical cap holds', () => {
  const proof = checkInstruction(root, pilot);
  assert.equal(proof.locator, 'docs/START-WORKFLOW.md:6-9');
  assert.equal(proof.tokenizer, 'agentic-os/lexical/v1');
  assert.equal(proof.cap, 13194);
  assert.ok(proof.tokens > 0 && proof.tokens <= proof.cap);
});

function auditFixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'instruction-replay-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  run('init', '-q', '-b', 'main');
  run('config', 'core.autocrlf', 'false');
  run('config', 'user.name', 'Audit Fixture');
  run('config', 'user.email', 'audit@example.invalid');
  const put = (path, text) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  const commit = () => {
    run('add', '-A');
    run('commit', '-qm', 'fixture');
    return run('rev-parse', 'HEAD');
  };
  const text = 'Keep the lane local. 🧪\r\nSecond line.\n';
  const row = { 'path:line': startPath + ':2-3', sha256: hash(text), verdict: 'ENFORCE',
    evidence: 'Check placement', validation: '__tests__/worktree-inventory.test.mjs' };
  put(logPath, JSON.stringify(row) + '\n');
  put(startPath, '# Heading\n' + text);
  put('AGENTS.md', 'Agent');
  put('guides/SYSTEM-PROMPT-RUNTIME.md', 'Prompt');
  const original = commit();
  return { dir, run, put, commit, row, text, original };
}

test('offline replay binds the original log row and raw bytes, never an executor verdict', t => {
  const { dir, put, commit, original, row, text } = auditFixture(t);
  const replay = candidate => replayInstruction(dir, 1, original, candidate);
  const match = replay(original);
  assert.equal(match.status, 'matched');
  assert.equal(match.verified, false);
  assert.equal(match.receipt_id, null);
  assert.equal(match.authority, false);
  put(startPath, '# Heading\n' + text.replace('\r', ''));
  const changed = commit();
  const command = spawnSync(process.execPath, ['scripts/instruction-audit.mjs', `--root=${dir}`, '--replay=1',
    `--source=${original}`, `--candidate=${changed}`], { cwd: root, encoding: 'utf8' });
  assert.equal(command.status, 1);
  assert.equal(JSON.parse(command.stdout).status, 'reopen');
  assert.throws(() => replayInstruction(dir, 1, changed, original), /original digest unproven/u);
  assert.throws(() => replay('main'), /exact local commit/u);
  put(startPath, '# Heading\n' + text + text);
  assert.equal(replay(commit()).status, 'reopen');
  put(startPath, '# Heading\n');
  assert.equal(replay(commit()).actual, null);
  put(logPath, JSON.stringify({ ...row, verdict: 'KEEP' }) + '\n');
  assert.throws(() => replay(commit()), /changed row/u);
});

test('audit budget accepts the exact cap and refuses one additional token or stale text', t => {
  const { dir, put, row, text, original } = auditFixture(t);
  const line = JSON.stringify({ ...row, sourceRevision: original, receipt_id: pilot }) + '\n';
  put(logPath, line);
  const { tokens, cap } = instructionBudget(dir);
  const filler = '!'.repeat(cap - tokens);
  put('AGENTS.md', 'Agent' + filler);
  assert.equal(checkInstruction(dir, pilot).tokens, cap);
  put('AGENTS.md', 'Agent' + filler + '!');
  assert.throws(() => checkInstruction(dir, pilot), /13195 > 13194.*reduce instructions/u);
  put(startPath, '# Heading\n' + text.replace('Keep', 'Move'));
  assert.throws(() => checkInstruction(dir, pilot), /START-WORKFLOW.md:2-3.*re-evaluate/u);
  put(logPath, line + line);
  assert.throws(() => checkInstruction(dir, pilot), /exactly one row/u);
});

test('the pilot rejects incomplete tasks and scope drift before the named check', () => {
  const task = { id: pilot, repository: 'repo', base: 'a'.repeat(40), accept: 'Check placement',
    scope: ['docs'], check: '__tests__/worktree-inventory.test.mjs',
    bounds: { attempts: 2, milliseconds: 1_800_000, turnsPerAttempt: 30, tokens: 300_000, spendUsd: 0 } };
  validateAuditTask(task, [startPath]);
  for (const key of Object.keys(task)) assert.throws(() => validateAuditTask({ ...task, [key]: undefined }, []));
  for (const file of ['docs2/untracked.md', 'stray.md', 'src/staged.mjs'])
    assert.throws(() => validateAuditTask(task, [startPath, file]), /outside task scope.*preserve/u);
  assert.throws(() => validateAuditTask({ ...task, check: 'echo passed' }, []));
  for (const key of Object.keys(task.bounds))
    assert.throws(() => validateAuditTask({ ...task, bounds: { ...task.bounds, [key]: task.bounds[key] + 1 } }, []));
});

function taskLane(t, pass = true) {
  const { dir, run, put, commit, row } = auditFixture(t);
  const device = 'device-0123456789ab', scope = 'placement-audit';
  const ref = `agent/${device}/${scope}`, base = 'refs/remotes/origin/main';
  put('.agentic-os.json', JSON.stringify({ repository: 'fixture', canonical: { remoteRef: base } }));
  put(row.validation, `import test from 'node:test';
for (const name of ['one registry parent', 'Desktop runtime', 'linked worktrees resolve'])
  test(name, () => { if (!${pass}) throw Error('seeded failure'); });\n`);
  const baseSha = commit();
  run('update-ref', base, baseSha);
  const worktree = join(dir, '.worktrees', 'fixture', `${device}--${scope}`);
  run('worktree', 'add', '-q', '-b', ref, worktree, baseSha);
  const git = (...args) => run('-C', worktree, ...args);
  const task = { ...row, sourceRevision: baseSha, receipt_id: pilot };
  writeFileSync(join(worktree, logPath), JSON.stringify(task) + '\n');
  git('add', '--', logPath);
  git('commit', '-qm', 'Bind audit evidence', '-m', 'Task: ' + pilot);
  putLane({ ...newRecord({ ref, device, scope, base, baseSha, worktree, writePaths: [logPath] }),
    state: 'active' }, worktree);
  const directory = join(git('rev-parse', '--absolute-git-dir'), 'agentic-os-tests');
  return { worktree, git, directory, file: join(directory, `instruction-${pilot}.json`) };
}

test('same placement probe runs in the repository gate and refuses incomplete reports', async t => {
  const result = await placementProbe(realpathSync(root), 25_000);
  assert.equal(result.reason, null, result.output);
  assert.equal(result.exitCode, 0, result.output);
  const { dir, put, row } = auditFixture(t);
  put(row.validation, "import test from 'node:test'; test('Desktop runtime', () => {});\n");
  assert.equal((await placementProbe(dir, 10_000)).reason, 'incomplete-placement-tests');
});

test('placement handoff reads back a lost reply and rejects a missing or altered private proof', async t => {
  const { worktree, directory, file, git } = taskLane(t);
  const run = mode => auditTask(worktree, pilot, mode);
  await assert.rejects(run('review'), /missing task receipt/u);
  const stray = join(worktree, 'stray.md');
  writeFileSync(stray, 'outside\n');
  await assert.rejects(run('verify'), /outside task scope/u);
  git('add', 'stray.md');
  rmSync(stray);
  await assert.rejects(run('verify'), /outside task scope/u);
  git('restore', '--staged', '--', 'stray.md');
  const check = join(worktree, '__tests__/worktree-inventory.test.mjs');
  const definition = readFileSync(check);
  writeFileSync(check, 'process.exit(0);\n');
  await assert.rejects(run('verify'), /edited check.*independent review/u);
  writeFileSync(check, definition);
  assert.throws(() => readFileSync(file), { code: 'ENOENT' });
  const record = await run('verify');
  assert.equal(record.subject.candidate, git('rev-parse', 'HEAD'));
  assert.equal(record.authority, false);
  assert.equal(record.attempts.length, 1);
  const [result] = record.attempts;
  assert.equal(record.subject.checkDigest, hash(definition));
  assert.equal(result.actualCostUsd, null);
  assert.equal(result.tokens, null);
  assert.equal(result.status, 'verified');
  assert.deepEqual(await run('verify'), record);
  assert.deepEqual(await run('review'), record);
  const source = join(worktree, startPath), bytes = readFileSync(source);
  writeFileSync(source, bytes.toString().replace('Keep', 'Move'));
  await assert.rejects(run('review'), /outside task scope/u);
  writeFileSync(source, bytes);
  await assert.rejects(run('retry'), /confirmed failed check/u);
  const original = readFileSync(file);
  const modified = JSON.parse(original);
  modified.record.attempts[0].tokens = 0;
  writeFileSync(file, JSON.stringify(modified));
  await assert.rejects(run('review'), /altered task receipt/u);
  writeFileSync(file, original);
  rmSync(file);
  await assert.rejects(run('verify'), /orphaned check evidence/u);
  writeFileSync(file, original);
  const log = join(directory, result.check + '.log');
  writeFileSync(log, 'forged\n');
  await assert.rejects(run('verify'), /altered check evidence/u);
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  await assert.rejects(run('review'), /protected base moved/u);
});

test('failed placement checks retain their attempts across resume and stop at two', async t => {
  const { worktree } = taskLane(t, false);
  const run = mode => auditTask(worktree, pilot, mode);
  const first = await run('verify');
  assert.equal(first.attempts[0].status, 'failed');
  assert.deepEqual(await run('verify'), first);
  const next = await run('retry');
  assert.deepEqual(next.attempts.map(entry => entry.status), ['failed', 'failed']);
  await assert.rejects(run('retry'), /task bound exhausted/u);
});
