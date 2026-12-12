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
import { hash } from '../bin/agentic-os-test-inputs.mjs';
import { buildInventory, compactInventory, checkInstruction, instructionBudget, replayInstruction, validateAuditTask } from '../scripts/instruction-audit.mjs';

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
    bounds: { attempts: 2, milliseconds: 1_800_000, tokens: 300_000 } };
  validateAuditTask(task, [startPath]);
  for (const key of Object.keys(task)) assert.throws(() => validateAuditTask({ ...task, [key]: undefined }, []));
  for (const file of ['docs2/untracked.md', 'stray.md', 'src/staged.mjs'])
    assert.throws(() => validateAuditTask(task, [startPath, file]), /outside task scope.*preserve/u);
  assert.throws(() => validateAuditTask({ ...task, check: 'echo passed' }, []));
  assert.throws(() => validateAuditTask({ ...task, bounds: { ...task.bounds, attempts: 3 } }, []));
});
