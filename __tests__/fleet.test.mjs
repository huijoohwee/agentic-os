import { fileURLToPath } from 'node:url';
import test from 'node:test';
import '../scripts/check-owner-reuse.test.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { FLEET_SCHEMA, FLEET_LIMITS, evaluateFleetAllocation, runFleetCli } from '../bin/agentic-os-fleet.mjs';

const repository = 'example.org/owner/project';
const allocation = () => ({
  schema: FLEET_SCHEMA,
  source: { repository, revision: 'a'.repeat(40), path: 'docs/kanban.md' },
  requirements: [{ id: 'repair', acceptance: 'Release retries safely' },
    { id: 'verify', acceptance: 'Browser acceptance passes' }],
  tasks: [
    { id: 'implementation', owner: { subject: 'builder', device: 'device-a' },
      scope: '#release-retry', contextRef: 'docs/kanban.md#implementation', requirements: ['repair'],
      writes: [{ repository, paths: ['scripts/release.mjs', 'tests/release.test.mjs'] }], dependsOn: [] },
    { id: 'verification', owner: { subject: 'reviewer', device: 'device-b' },
      scope: '#browser-acceptance', contextRef: 'docs/kanban.md#verification', requirements: ['verify'],
      writes: [{ repository, paths: ['tests/browser'] }], dependsOn: [] },
  ],
});
const codes = input => evaluateFleetAllocation(input).findings.map(item => item.code);

test('complete disjoint work runs together without granting any authority', () => {
  const input = allocation(), before = structuredClone(input), report = evaluateFleetAllocation(input);
  assert.equal(report.ok, true);
  assert.deepEqual(report.waves, [['implementation', 'verification']]);
  assert.deepEqual(report.handoffs, []);
  assert.equal(report.authority, false);
  assert.equal(report.liveClaimsVerified, false);
  assert.match(report.inputDigest, /^[a-f0-9]{64}$/u);
  assert.deepEqual(input, before);
});

test('each acceptance criterion requires exactly one accountable task', () => {
  const missing = allocation(); missing.tasks[1].requirements = ['repair'];
  assert.deepEqual(codes(missing), ['duplicate-requirement-owner', 'uncovered-requirement']);
  const unknown = allocation(); unknown.tasks[1].requirements = ['invented'];
  assert(codes(unknown).includes('unknown-requirement'));
});

test('read-only reviewers share inspected code without claiming writes', () => {
  const input = allocation(); input.tasks[1].writes = [];
  assert.equal(evaluateFleetAllocation(input).ok, true);
});

test('different scope labels and device names cannot hide overlapping directory writes', () => {
  const input = allocation(); input.tasks[1].writes[0].paths = ['scripts'];
  const report = evaluateFleetAllocation(input);
  assert.equal(report.ok, false);
  assert.deepEqual(report.waves, []);
  assert.equal(report.findings[0].code, 'concurrent-ownership-overlap');
  assert.deepEqual(report.findings[0].overlaps[0].paths, ['scripts/release.mjs', 'scripts']);
});

test('the same semantic scope also requires serialization with disjoint paths', () => {
  const input = allocation(); input.tasks[1].scope = input.tasks[0].scope;
  assert(codes(input).includes('concurrent-ownership-overlap'));
});

test('ordered shared writes produce a required handoff, never an automatic transfer', () => {
  const input = allocation(); input.tasks[1].writes[0].paths = ['scripts'];
  input.tasks[1].dependsOn = ['implementation'];
  const report = evaluateFleetAllocation(input);
  assert.equal(report.ok, true);
  assert.deepEqual(report.waves, [['implementation'], ['verification']]);
  assert.deepEqual(report.handoffs[0].order, ['implementation', 'verification']);
  assert.equal(report.handoffs[0].requires, 'verified-stop-and-authority-transfer');
  assert.equal(report.liveClaimsVerified, false);
});

test('transitive dependencies serialize ownership; unrelated wave depth does not', () => {
  const input = allocation();
  input.requirements.push({ id: 'review', acceptance: 'Review findings are resolved' });
  input.tasks.push({ ...structuredClone(input.tasks[1]), id: 'review', scope: '#review',
    requirements: ['review'], writes: [], dependsOn: ['implementation'] });
  input.tasks[1].writes[0].paths = ['scripts']; input.tasks[1].dependsOn = ['review'];
  assert.equal(evaluateFleetAllocation(input).ok, true);
  input.tasks[2].dependsOn = [];
  const report = evaluateFleetAllocation(input);
  assert.equal(report.ok, false);
  assert(report.findings.some(item => item.code === 'concurrent-ownership-overlap'));
});

test('cycles, self dependencies and absent tasks block proposed dispatch', () => {
  for (const dependencies of [['verification', 'implementation'], ['implementation', 'unknown']]) {
    const input = allocation();
    input.tasks[0].dependsOn = [dependencies[0]]; input.tasks[1].dependsOn = [dependencies[1]];
    const report = evaluateFleetAllocation(input);
    assert.equal(report.ok, false); assert.deepEqual(report.waves, []);
    assert(report.findings.some(item => item.code === 'unresolved-dependencies'));
  }
});

test('path boundaries distinguish sibling prefixes and repository owners', () => {
  const input = allocation(); input.tasks[1].writes[0].paths = ['scripts-other'];
  assert.equal(evaluateFleetAllocation(input).ok, true);
  input.tasks[1].writes[0] = { repository: 'example.org/owner/another', paths: ['scripts'] };
  assert.equal(evaluateFleetAllocation(input).ok, true);
});

test('portable case and Unicode aliases conflict across devices', () => {
  for (const [left, right] of [['Source/Module.ts', 'source/module.ts'], ['src/café.ts', 'src/cafe\u0301.ts']]) {
    const input = allocation(); input.tasks[0].writes[0].paths = [left]; input.tasks[1].writes[0].paths = [right];
    assert(codes(input).includes('concurrent-ownership-overlap'));
  }
});

test('malformed identities, paths, duplicate records and unknown fields fail closed', () => {
  const mutations = [
    value => { value.tasks[0].owner.subject = ''; },
    value => { value.tasks[0].owner.device = null; },
    value => { value.tasks[0].owner = ['device-a', 'device-b']; },
    value => { value.tasks[0].writes[0].paths = ['../escape']; },
    value => { value.tasks[0].writes[0].paths = ['src/*']; },
    value => { value.tasks[0].writes[0].paths = ['src/a,src/b']; },
    value => { value.tasks[0].writes[0].paths = ['src/a\n']; },
    value => { value.tasks[0].writes[0].repository = 'https://example.org/owner/project'; },
    value => { value.tasks[0].writes[0].repository = 'example.org/owner/project.git'; },
    value => { value.source.repository = 'Example.org/owner/project'; },
    value => { value.source.revision = 'main'; },
    value => { value.tasks[0].authority = true; },
    value => { value.tasks[1].id = value.tasks[0].id; },
    value => { value.requirements.push(value.requirements[0]); },
    value => { value.tasks[0].requirements.push('repair'); },
    value => { value.tasks[0].writes[0].paths = ['src/a', 'SRC/a']; },
    value => { value.tasks[0].writes.push(structuredClone(value.tasks[0].writes[0])); },
    value => { value.tasks = []; },
    value => { value.requirements = []; },
    value => { value.tasks[0].dependsOn = ['verification', 'verification']; },
  ];
  for (const mutate of mutations) {
    const input = allocation(); mutate(input);
    const report = evaluateFleetAllocation(input);
    assert.equal(report.ok, false); assert.equal(report.authority, false);
    assert.equal(report.findings[0].code, 'invalid-input');
  }
});

test('input bounds and hostile JavaScript objects cannot run accessors', () => {
  const input = allocation(); input.tasks = Array(FLEET_LIMITS.tasks + 1).fill(input.tasks[0]);
  assert(codes(input).includes('invalid-input'));
  const hostile = {}; Object.defineProperty(hostile, 'schema', { enumerable: true, get() { throw Error('ran getter'); } });
  const report = evaluateFleetAllocation(hostile);
  assert.equal(report.findings[0].code, 'invalid-input');
  assert(!report.findings[0].message.includes('ran getter'));
});

test('CLI checks a bounded explicit file and preserves its bytes', t => {
  const root = mkdtempSync(join(tmpdir(), 'fleet-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'snapshot.json'), input = JSON.stringify(allocation());
  writeFileSync(file, input);
  const lines = [], errors = [], io = { log: value => lines.push(value), error: value => errors.push(value) };
  assert.equal(runFleetCli([`--input=${file}`], io), 0);
  assert.equal(JSON.parse(lines[0]).ok, true);
  assert.equal(readFileSync(file, 'utf8'), input);
  assert.equal(runFleetCli([`--input=${file}`, '--grant'], io), 1);
  assert.equal(runFleetCli([`--input=${root}`], io), 1);
  const link = join(root, 'link.json'); symlinkSync(file, link);
  assert.equal(runFleetCli([`--input=${link}`], io), 1);
  writeFileSync(file, Buffer.from([0xff, 0xfe]));
  assert.equal(runFleetCli([`--input=${file}`], io), 1);
  writeFileSync(file, ' '.repeat(FLEET_LIMITS.bytes + 1));
  assert.equal(runFleetCli([`--input=${file}`], io), 1);
});

test('CLI process exits nonzero for conflicting allocation and emits a non-authorizing report', t => {
  const root = mkdtempSync(join(tmpdir(), 'fleet-process-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'snapshot.json'), input = allocation();
  input.tasks[1].writes[0].paths = ['scripts']; writeFileSync(file, JSON.stringify(input));
  const result = spawnSync(process.execPath, ['bin/agentic-os-fleet.mjs', `--input=${file}`], { encoding: 'utf8' });
  assert.equal(result.status, 1); assert.equal(JSON.parse(result.stdout).authority, false);
});

const ownershipModule = await import('../bin/agentic-os-fleet.mjs');
const { evaluateFleetOwnership, collectFleetOwnership, validateOwnershipPolicy } = ownershipModule;
const fleetPolicy = () => ({ schema: 'agentic-os/fleet-ownership-policy/v1',
  repositories: [repository, 'example.org/owner/consumer'].map((id, n) => ({ id,
    directory: n ? 'consumer' : 'project', role: 'source', planningRoots: ['docs'] })),
  responsibilities: [{ id: 'runtime', owner: repository, source: 'src/runtime.mjs',
    consumers: ['example.org/owner/consumer'] }], historical: [] });
const artifact = (path, continuityId = null, planningRevision = null, bodyDigest = null) =>
  ({ path, sha256: 'b'.repeat(64), continuityId, planningRevision, bodyDigest });
const fleetObservations = () => [
  { id: repository, revision: 'a'.repeat(40), artifacts: [artifact('src/runtime.mjs'),
    artifact('docs/plan.md', 'PLAN-1', '1.0.0', 'c'.repeat(64))] },
  { id: 'example.org/owner/consumer', revision: 'd'.repeat(40), artifacts: [] },
];
const ownershipCodes = (p, o) => evaluateFleetOwnership(p, o).findings.map(f => f.code);

test('ownership catalog admits the registered repositories up to thirty-two and bounds expansion', () => {
  const policy = fleetPolicy();
  for (let index = policy.repositories.length; index < 32; index++) {
    policy.repositories.push({ id: `example.org/owner/repo-${index}`, directory: `repo-${index}`,
      role: 'source', planningRoots: ['docs'] });
  }
  assert.equal(validateOwnershipPolicy(policy).repositories.length, 32);
  policy.repositories.push({ id: 'example.org/owner/repo-32', directory: 'repo-32', role: 'source', planningRoots: ['docs'] });
  assert.throws(() => validateOwnershipPolicy(policy), /at most 32/u);
  policy.repositories.pop();
  const role = policy.responsibilities[0];
  while (policy.responsibilities.length < 96) policy.responsibilities.push({ ...structuredClone(role), id: `role-${policy.responsibilities.length}` });
  assert.equal(validateOwnershipPolicy(policy).responsibilities.length, 96);
  policy.responsibilities.push({ ...structuredClone(role), id: 'role-96' });
  assert.throws(() => validateOwnershipPolicy(policy), /at most 96/u);
});

test('fleet policy has one owner per responsibility and covers every observed repository', () => {
  const p = fleetPolicy(), o = fleetObservations();
  assert.equal(evaluateFleetOwnership(p, o).ok, true);
  const duplicate = structuredClone(p); duplicate.responsibilities.push({ ...p.responsibilities[0], owner: o[1].id, consumers: [] });
  assert.throws(() => validateOwnershipPolicy(duplicate), /duplicates/u);
  assert(ownershipCodes(p, o.slice(0, 1)).includes('invalid-ownership-input'));
  o[0].artifacts.shift(); assert(ownershipCodes(p, o).includes('missing-responsibility-source'));
});

test('a declared consumer cannot become a second source owner', () => {
  const p = fleetPolicy(), o = fleetObservations();
  o[1].artifacts.push(artifact('src/runtime.mjs'));
  assert(ownershipCodes(p, o).includes('competing-responsibility-source'));
  p.repositories[1].role = 'projection';
  assert.equal(evaluateFleetOwnership(p, o).ok, true);
  p.responsibilities[0].consumers = [repository];
  assert.throws(() => validateOwnershipPolicy(p), /recursive consumer/u);
});

test('planning identity aliases and revision conflicts fail across repository boundaries', () => {
  const p = fleetPolicy(), o = fleetObservations();
  o[1].artifacts.push(artifact('docs/renamed.md', 'plan-1', '1.0.0', 'e'.repeat(64)));
  assert(ownershipCodes(p, o).includes('conflicting-planning-authority'));
  o[1].artifacts = []; o[0].artifacts.push(artifact('docs/companion.md', 'PLAN-1', '1.0.1', 'e'.repeat(64)));
  assert(ownershipCodes(p, o).includes('conflicting-planning-authority'));
  o[0].artifacts[2].planningRevision = '1.0.0';
  assert.equal(evaluateFleetOwnership(p, o).ok, true);
});

test('renaming both the file and continuity ID does not hide an exact duplicate planning body', () => {
  const p = fleetPolicy(), o = fleetObservations();
  o[1].artifacts.push(artifact('docs/unrelated-name.md', 'PLAN-2', '9.0.0', 'c'.repeat(64)));
  assert(ownershipCodes(p, o).includes('duplicate-planning-body'));
});

test('historical authority exclusions bind exact bytes and cannot hide drift', () => {
  const p = fleetPolicy(), o = fleetObservations();
  p.historical = [{ repository, path: 'docs/plan.md', sha256: 'b'.repeat(64) }];
  assert.equal(evaluateFleetOwnership(p, o).ok, true);
  o[0].artifacts[1].sha256 = 'd'.repeat(64);
  assert(ownershipCodes(p, o).includes('immutable-authority-drift'));
});

test('unchanged observations stop failed loops or reuse passed evidence without granting authority', () => {
  const p = fleetPolicy(), o = fleetObservations();
  const passed = evaluateFleetOwnership(p, o);
  const reused = evaluateFleetOwnership(p, o, passed);
  assert.equal(reused.nextAction, 'reuse-passed-evidence'); assert.equal(reused.authority, false);
  o[1].artifacts.push(artifact('src/runtime.mjs'));
  const failed = evaluateFleetOwnership(p, o, passed);
  assert.equal(failed.nextAction, 'fix-owning-source');
  assert.equal(evaluateFleetOwnership(p, o, failed).nextAction, 'stop-unchanged-input');
  assert.equal(failed.liveClaimsVerified, false);
});

test('ownership collector rejects incomplete roots without recursively searching the filesystem', () => {
  assert.throws(() => collectFleetOwnership(fleetPolicy(), {}), /explicit repository roots/u);
});

test('ownership collection enforces canonical clone names and exempts registered worktrees', (t) => {
  const parent = mkdtempSync(join(tmpdir(), 'fleet-checkout-name-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const policy = fleetPolicy();
  const initialize = (name, id, source = false) => {
    const root = join(parent, name); mkdirSync(root);
    const git = (...args) => {
      const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr); return result.stdout.trim();
    };
    git('init', '-q', '--initial-branch=main');
    git('config', 'user.name', 'Fleet Test'); git('config', 'user.email', 'test@example.org');
    git('remote', 'add', 'origin', `https://${id}.git`);
    const file = source ? 'src/runtime.mjs' : 'base.txt';
    mkdirSync(join(root, source ? 'src' : '.'), { recursive: true });
    writeFileSync(join(root, file), 'fixture\n'); git('add', file); git('commit', '-qm', 'fixture');
    return { root, git };
  };
  const projectId = policy.repositories[0].id, consumerId = policy.repositories[1].id;
  const project = initialize('project', projectId, true), consumer = initialize('consumer', consumerId);
  const roots = { [projectId]: project.root, [consumerId]: consumer.root };
  const all = collectFleetOwnership(policy, roots);
  const one = () => collectFleetOwnership(policy, {[projectId]: project.root}, projectId);
  assert.deepEqual(one(), all.slice(0, 1));
  assert.equal(evaluateFleetOwnership(policy, one(), null, projectId).ok, true);
  assert.equal(evaluateFleetOwnership(policy, one()).ok, false);
  writeFileSync(join(project.root, 'src/runtime.mjs'), 'uncommitted');
  assert.deepEqual(one(), all.slice(0, 1));
  project.git('restore', 'src/runtime.mjs');
  assert.equal(evaluateFleetOwnership(policy, all).ok, true);

  const wrong = initialize('project--candidate-runtime', projectId, true);
  assert.throws(() => collectFleetOwnership(policy, { ...roots, [projectId]: wrong.root }),
    /canonical checkout directory mismatch.*expected project, found project--candidate-runtime/u);

  const lane = join(parent, 'device-a--ownership-audit');
  project.git('worktree', 'add', '-q', '--detach', lane, 'HEAD');
  assert.equal(evaluateFleetOwnership(policy, collectFleetOwnership(policy,
    { ...roots, [projectId]: lane })).ok, true);
});


test('planning metadata comments and quoted keys cannot hide conflicting identities', () => {
  const field = ownershipModule.readOwnershipField;
  assert.equal(field('doc_type: "PRD-TAD-ADR-MVP-GTM" # source owner', 'doc_type'), 'PRD-TAD-ADR-MVP-GTM');
  assert.equal(field('"continuity_id": PLAN-1 # source owner', 'continuity_id'), 'PLAN-1');
  assert.equal(field("'prd_revision': '1.0.0' # exact revision", 'prd_revision'), '1.0.0');
  assert.throws(() => field('continuity_id: PLAN-1\n"continuity_id": PLAN-2', 'continuity_id'), /duplicate/u);
  assert.throws(() => field('doc_type: |\n  PRD-TAD-ADR-MVP-GTM', 'doc_type'), /unsupported/u);
});

const { discoverCapabilities, resolveCapability, runCapabilityCli } = ownershipModule;
const discoveryPolicy = () => {
  const policy = fleetPolicy();
  policy.responsibilities[0].source = 'CAPABILITY.md';
  policy.responsibilities[0].discovery = { kinds: ['prompt', 'skill'], summary: 'A reusable source prompt', transport: 'source' };
  return policy;
};

test('discovery returns bounded references from one ownership policy without asset content', () => {
  const policy = discoveryPolicy(), report = discoverCapabilities(policy, { query: 'reusable prompt', kind: 'skill', limit: 1 });
  assert.equal(report.ok, true); assert.equal(report.authority, false); assert.equal(report.executable, false);
  assert.equal(report.entries.length, 1); assert.equal(report.entries[0].owner, repository);
  assert.equal(report.entries[0].path, 'CAPABILITY.md'); assert.equal('content' in report.entries[0], false);
  assert.equal(discoverCapabilities(policy, { query: 'missing' }).total, 0);
  assert.equal(discoverCapabilities(fleetPolicy()).total, 0);
  for (const args of [{ limit: 0 }, { limit: 21 }, { limit: 1.5 }, { query: '\n' }, { query: 'x'.repeat(257) }, { kind: 'execute' }]) {
    assert.throws(() => discoverCapabilities(policy, args), /invalid discovery/u);
  }
  for (const discovery of [null, { ...policy.responsibilities[0].discovery, endpoint: 'https://example.org' },
    { kinds: ['skill', 'skill'], summary: 'duplicate', transport: 'source' }]) {
    const invalid = discoveryPolicy(); invalid.responsibilities[0].discovery = discovery;
    assert.throws(() => validateOwnershipPolicy(invalid));
  }
  policy.repositories[0].role = 'reference'; policy.responsibilities[0].discovery.transport = 'cli';
  assert.throws(() => discoverCapabilities(policy), /cannot own execution/u);
  const actual = JSON.parse(readFileSync(new URL('../catalog/fleet-ownership.json', import.meta.url)));
  const bounded = discoverCapabilities(actual, { limit: 1 });
  assert.equal(bounded.truncated, true); assert.equal(bounded.entries.length, 1);
  assert.equal(discoverCapabilities(actual, { kind: 'prompt' }).entries.some(e => e.id === 'chat-prompt-presets'), true);
  const memory = discoverCapabilities(actual, { query: 'memory', limit: 5 });
  assert.equal(memory.total, 1); assert.equal(memory.entries[0].id, 'shared-task-memory');
  assert.equal(memory.entries[0].path, 'guides/MEMORY.md');
  assert.equal('content' in memory.entries[0], false);
  assert.equal(discoverCapabilities(actual, { query: '81rv10' }).entries.some(e => e.owner.endsWith('/agentic-graph')), true);
  const mapsMcp = discoverCapabilities(actual, { query: 'google maps experience agent tools mcp', limit: 10 });
  assert.deepEqual(mapsMcp.entries.map(e => e.id), ['geo-maps-mcp', 'google-maps-mcp-connector', 'hosted-mcp-profiles']);
  assert.equal(discoverCapabilities(actual, { query: 'mapstools.googleapis.com/mcp' }).entries[0]?.id, 'hosted-mcp-profiles');
});

test('registered agentic-skills source surfaces its catalog and pinned skills', () => {
  const actual = JSON.parse(readFileSync(new URL('../catalog/fleet-ownership.json', import.meta.url)));
  const registered = actual.repositories.find(row => row.id === 'github.com/huijoohwee/agentic-skills');
  assert.equal(registered.directory, 'agentic-skills'); assert.equal(registered.role, 'source');
  const catalog = discoverCapabilities(actual, { query: 'reusable skills catalog' });
  assert.equal(catalog.entries.some(e => e.id === 'skills-catalog' && e.owner === 'github.com/huijoohwee/agentic-skills'), true);
  const skills = discoverCapabilities(actual, { query: 'skills', kind: 'skill', limit: 20 });
  for (const id of ['portable-code-review-skill', 'accounting-review-skill', 'build-prd-skill', 'web-app-skill']) {
    assert.equal(skills.entries.find(e => e.id === id)?.owner, 'github.com/huijoohwee/agentic-skills');
  }
});

test('explicit source resolution binds committed bytes and rejects wrong owners, moving refs and unsafe blobs', t => {
  const root = mkdtempSync(join(tmpdir(), 'capability-owner-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
    assert.equal(result.status, 0, result.stderr); return result.stdout.trim();
  };
  git('init', '-q'); git('config', 'user.name', 'Capability Test'); git('config', 'user.email', 'test@example.org');
  git('config', 'core.hooksPath', '/dev/null'); git('config', 'commit.gpgsign', 'false');
  git('remote', 'add', 'origin', `https://${repository}.git`);
  const source = join(root, 'CAPABILITY.md'), committed = 'Source-owned prompt. Do not execute on read.\n';
  writeFileSync(source, committed); git('add', 'CAPABILITY.md'); git('commit', '-qm', 'source');
  const revision = git('rev-parse', 'HEAD'), policy = discoveryPolicy();
  const args = { capabilityId: 'runtime', root, revision };
  writeFileSync(source, 'Uncommitted replacement');
  const metadata = resolveCapability(policy, args), loaded = resolveCapability(policy, { ...args, includeContent: true });
  assert.equal('content' in metadata, false); assert.equal(loaded.content, committed);
  assert.equal(loaded.authority, false); assert.equal(loaded.executable, false);
  assert.equal(loaded.source.revision, revision); assert.match(loaded.source.sha256, /^[a-f0-9]{64}$/u);
  assert.equal(loaded.source.sha256, metadata.source.sha256); assert.equal(loaded.source.bytes, Buffer.byteLength(committed));
  assert.equal(readFileSync(source, 'utf8'), 'Uncommitted replacement');
  for (const changes of [{ revision: 'HEAD' }, { revision: 'a'.repeat(40) }, { root: '.' },
    { capabilityId: 'unknown' }, { includeContent: 'true' }]) {
    assert.throws(() => resolveCapability(policy, { ...args, ...changes }));
  }
  git('remote', 'set-url', 'origin', 'https://example.org/wrong/owner.git');
  assert.throws(() => resolveCapability(policy, args), /identity mismatch/u);
  git('remote', 'set-url', 'origin', `https://${repository}.git`);
  rmSync(source); symlinkSync('/etc/passwd', source); git('add', 'CAPABILITY.md'); git('commit', '-qm', 'symlink');
  assert.throws(() => resolveCapability(policy, { ...args, revision: git('rev-parse', 'HEAD') }), /regular Git blob/u);
  rmSync(source); writeFileSync(source, 'x'.repeat(500001)); git('add', 'CAPABILITY.md'); git('commit', '-qm', 'oversized');
  assert.throws(() => resolveCapability(policy, { ...args, revision: git('rev-parse', 'HEAD') }), /byte budget/u);
  assert.equal(resolveCapability(policy, { ...args, includeContent: true }).content, committed);
});

test('native discovery works without a caller profile and rejects mixed or empty loading options', t => {
  const root = mkdtempSync(join(tmpdir(), 'capability-caller-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cli = new URL('../bin/agentic-os.mjs', import.meta.url).pathname;
  const result = spawnSync(process.execPath, [cli, 'capabilities', '--kind=prompt'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.authority, false); assert(report.entries.some(e => e.id === 'adlc-prompt'));
  const io = { log: () => assert.fail('Invalid options produced a successful report'), error: () => {} };
  for (const argv of [['--query='], ['--query=x', '--query=y'], ['--include-content'], ['--execute'],
    ['--id=adlc-prompt', '--query=mixed'], ['--root=/tmp'], ['--limit=21']]) {
    assert.equal(runCapabilityCli(argv, io), 1);
  }
});

test('the existing package export matches the gateway pin and fleet discovery names its author', () => {
  const root = new URL('../', import.meta.url);
  const read = path => JSON.parse(readFileSync(new URL(path, root)));
  const pin = read('catalog/prompt-preset-source.json');
  assert.equal(read('package.json').exports['./agent-docs/PROMPT-PRESETS.md'], './' + pin.compatibilityPath);
  const record = discoverCapabilities(read('catalog/fleet-ownership.json'), {kind: 'prompt'}).entries
    .find(entry => entry.id === 'chat-prompt-presets');
  assert.equal(record.owner, pin.repository);
  assert.equal(record.path, pin.path);
  const script = fileURLToPath(new URL('scripts/sync-prompt-presets.mjs', root));
  assert.match(execFileSync(process.execPath, [script], {encoding: 'utf8'}), /Verified/);
});

test('fleet-workflow-contract binds START and ADLC to the registered authority', async () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const actual = validateOwnershipPolicy(JSON.parse(read('catalog/fleet-ownership.json')));
  const assets = JSON.parse(read('catalog/owner-reuse.json')).assets;
  const geo = new Set(assets.filter(([owner]) => owner === 'agentic-geo').map(([, path]) => path));
  for (const name of ['core', 'views', 'directory-view', 'svg-view']) {
    assert.ok(geo.has('src/' + name + '.mjs'), 'Missing shared Geo source: ' + name);
  }
  assert.equal(actual.repositories.length, 19);
  assert.deepEqual(actual.repositories.find(row => row.id === 'github.com/huijoohwee/agentic-skills'),
    { id: 'github.com/huijoohwee/agentic-skills', directory: 'agentic-skills', role: 'source', planningRoots: [] });
  const { devReleaseRepositories } = await import('../lib/dev-release.mjs');
  assert.deepEqual(devReleaseRepositories().sort(), actual.repositories.map(r => r.id).sort());
  // The owner-reuse catalog also records audited consumer baselines outside the source fleet.
  assert.deepEqual(Object.keys(JSON.parse(read('catalog/owner-reuse.json')).baselines).sort(),
    [...actual.repositories.map(r => r.directory), 'singabldr', 'dy-tt', 'MiaoXYZ'].sort());
  const pilot = actual.responsibilities.filter(role => role.reuse).map(role => role.id);
  assert.deepEqual(pilot.sort(), [
    'accounting-review-skill','annotation-targets','base-record-engine','base-record-links','build-prd-skill','chat-prompt-presets','commerce-control-plane','design-map-panel','document-engine','gateway-hyperframes','gateway-identity-sign-in','gateway-lark-base-cli','gateway-message-channel','gateway-moomoo-stock-screen','gateway-references','gateway-resolution','gateway-x402-qualification','gateway-x402-wire',
    'geo-dataset-manifest','geo-local-poi','geo-longitude-core','geo-malaysia-areas','geo-place-records','geo-route-polylines','geo-sg-planning-areas','geo-sg-postal-districts','geo-sg-rail-stations','geo-transit-stops','graph-runtime','hosted-mcp-profiles','invocation-dictionaries','lifecycle-governance','portable-code-review-skill','presentation-writer','shared-ui-profile','sheets-currency-table','spatial-shared-core','trading-provider-coverage','trading-skill','web-app-skill','workbook-calculation']);
  // An empty check list proves no adoption: each audited product enrolls every owner it pins.
  const enrolled = name => new Set(actual.responsibilities.flatMap(role => [role.reuse ?? []].flat()
    .filter(proof => proof.consumer === 'github.com/huijoohwee/agentic-' + name).map(() => role.owner.split('/').at(-1))));
  assert.deepEqual([...enrolled('gateway')].sort(), ['agentic-base','agentic-design-system','agentic-geo','agentic-os']);
  assert.deepEqual([...enrolled('skills')].sort(), ['agentic-os']);
  assert.deepEqual([...enrolled('data')].sort(), ['agentic-geo','agentic-os']);
  // Hosted checks clone every bound owner without credentials, so a private owner records dispositions and never a proof.
  assert.ok(actual.responsibilities.filter(role => role.owner === 'github.com/huijoohwee/agentic-data').every(role => !role.reuse && role.dispositions?.length));
  assert.deepEqual([...enrolled('database')].sort(), ['agentic-base','agentic-gateway','agentic-geo','agentic-os']);
  assert.ok(enrolled('os').has('agentic-skills'), 'AOS must be recorded as a consumer of the shared skill source');
  assert.deepEqual([...enrolled('commerce-os')].sort(), ['agentic-base','agentic-design-system','agentic-gateway','agentic-geo','agentic-os','agentic-sheets']);
  assert.deepEqual([...enrolled('trading-platform')].sort(), ['agentic-base','agentic-design-system','agentic-gateway','agentic-os','agentic-sheets']);
  assert.deepEqual([...enrolled('graph')].sort(), ['agentic-base','agentic-design-system','agentic-gateway','agentic-geo','agentic-os','agentic-trading-platform']);
  for (const name of ['gateway','design-system','sheets','base','geo']) assert.ok(actual.responsibilities.some(row => row.owner === 'github.com/huijoohwee/agentic-' + name));
  const plan = 'guides/prd-tad-adr-mvp-gtm-fleet-registry.md';
  for (const path of ['docs/START-WORKFLOW.md','docs/adlc-runtime-rules.md']) assert.ok(read(path).includes('(../' + plan + '#operator-rules)'), 'missing fleet workflow binding in ' + path);
  assert.match(read(plan), /^## Operator rules$/mu);
});

test('registered reuse accepts pinned offline inputs and rejects altered consumer candidates', async t => {
  const { checkFleetReuse, fleetBindings, qualify: qualifyFleet } = await import('../scripts/check-fleet-reuse.mjs');
  const { createHash } = await import('node:crypto');
  const scratch = mkdtempSync(join(tmpdir(), 'fleet-reuse-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const actual = validateOwnershipPolicy(JSON.parse(readFileSync(new URL('../catalog/fleet-ownership.json', import.meta.url))));
  const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding:'utf8'}).trim();
  const make = name => {
    const root = join(scratch, name);
    mkdirSync(root); git(root,'init','-q');
    git(root,'config','user.email','fixture@example.invalid'); git(root,'config','user.name','fixture');
    git(root,'config','core.hooksPath','/dev/null'); git(root,'config','commit.gpgsign','false');
    git(root,'remote','add','origin','https://github.com/huijoohwee/' + name + '.git');
    return root;
  };
  const put = (root, path, value) => {
    mkdirSync(join(root,path,'..'), {recursive:true});
    writeFileSync(join(root,path), typeof value === 'string' ? value : JSON.stringify(value));
  };
  const commit = root => { git(root,'add','-A'); git(root,'commit','-qm','fixture'); return git(root,'rev-parse','HEAD'); };
  const empty = make('empty'), sample = 'github.com/huijoohwee/empty';
  const noBindings = {...actual, repositories: [...actual.repositories, {id:sample, role:'source'}]};
  put(empty, 'README.md', 'Nothing installed'); const noManifest = commit(empty);
  const {qualify: qualifyCoverage} = await import('../scripts/check-fleet-reuse.mjs');
  const proof = qualifyCoverage({root:empty, repository:sample, revision:noManifest, policy:noBindings});
  assert.deepEqual(proof.accepted, ['manifest-owner-dependencies']);
  assert.deepEqual(proof.coverage.manifests, []);
  assert.match(proof.refused[0].reason, /unregistered owner dependency/u);
  for (const deps of [
    {peerDependencies: {'@agentic-base/views-react':'0.1.0'}},
    {optionalDependencies: {alias:'npm:@agentic-base/views-react@0.1.0'}},
  ]) {
    put(empty, 'package.json', deps);
    assert.throws(() => checkFleetReuse({root:empty,repository:sample,revision:commit(empty),policy:noBindings}), /unregistered owner dependency/u);
  }
  put(empty, 'package.json', '{');
  assert.throws(() => checkFleetReuse({root:empty,repository:sample,revision:commit(empty),policy:noBindings}), /unreadable manifest/u);
  const gateway = make('agentic-gateway'), os = make('agentic-os'), graph = make('agentic-graph');
  const lark = fleetBindings('github.com/huijoohwee/agentic-sheets', actual).find(role => role.id === 'gateway-lark-base-cli');
  assert.equal(lark.source, 'connectors/lark-base.mjs');
  assert.equal(lark.reuse.entry, 'scripts/lark-cli-preview.mjs');
  assert.equal(lark.reuse.specifier, 'agentic-gateway/connectors/lark-base');
  const osBindings = fleetBindings('github.com/huijoohwee/agentic-os', actual);
  const osRole = osBindings.find(role => role.id === 'chat-prompt-presets');
  const docRole = osBindings.find(role => role.id === 'gateway-references');
  const ids = docRole.reuse.referenceIds;
  const graphRole = fleetBindings('github.com/huijoohwee/agentic-graph').find(role => role.id === 'gateway-hyperframes');
  const copy = 'shared body\n', hash = content => createHash('sha256').update(content).digest('hex');
  put(gateway,osRole.source,copy); put(gateway,graphRole.source,'export const valid = true;\n');
  put(gateway,docRole.source,'export const references = true;');
  put(gateway,'references/index.json',{entries: ids.map(id => ({id, kind:'guideline'}))});
  put(gateway,'references/README.md',ids.map(id => '### ' + id).join('\n'));
  const ownerHead = commit(gateway);
  git(gateway,'update-ref','refs/remotes/origin/main',ownerHead);
  const pin = {repository:osRole.owner,revision:ownerHead,path:osRole.source,sha256:hash(copy),
    compatibilityPath:osRole.reuse.projection};
  put(os,osRole.reuse.pin,pin); put(os,osRole.reuse.projection,copy);
  const document = '## Shared concerns\n\n| Need | Entry |\n|---|---|\n' +
    ids.map(id => '| Planning | [`' + id + '`][gateway] |').join('\n') +
    '\n\n[gateway]: https://' + docRole.owner + '/blob/' + ownerHead + '/references/README.md\n';
  put(os,docRole.reuse.document,document);
  const clean = commit(os);
  const inspect = (root, role, revision, extra = {}) => checkFleetReuse({root,repository:role.reuse.consumer,
    revision,ownerRoot:gateway,only:role,...extra});
  assert.deepEqual(inspect(os,osRole,clean).checked,[osRole.id]);
  const checker = fileURLToPath(new URL('../scripts/check-fleet-reuse.mjs', import.meta.url));
  const qualify = (...args) => spawnSync(process.execPath, [checker, '--qualify', '--root=' + os,
    '--owner-root=' + gateway, ...args], {encoding:'utf8'});
  const fixturePolicy = {...actual, responsibilities: actual.responsibilities.filter(role => !role.reuse?.some(reuse => reuse.pin?.startsWith('catalog/portable-skill-pins/')))};
  const receipt = await qualifyFleet({root:os, repository:osRole.reuse.consumer, revision:clean,
    ownerRoot:gateway, policy:fixturePolicy});
  assert.deepEqual(receipt.accepted, [docRole.id, osRole.id]);
  assert.match(receipt.refused[0].reason, /expected one Gateway link for guideline\/prd-tad-adr-mvp-gtm/u);
  assert.equal(receipt.refused[1].reason, 'edited projection ' + osRole.reuse.projection);
  const repeated = await qualifyFleet({root:os, repository:osRole.reuse.consumer, revision:clean,
    ownerRoot:gateway, policy:fixturePolicy});
  assert.equal(receipt.refused[0].candidate, repeated.refused[0].candidate);
  assert.equal(git(os,'rev-parse','HEAD'), clean);
  assert.equal(git(os,'status','--porcelain'), '');
  assert.match(qualify('--expected-revision=' + ownerHead).stderr, /candidate revision mismatch/u);
  assert.match(qualify('--expected-repository=' + osRole.owner).stderr, /candidate repository mismatch/u);
  for (const invalid of [document.replace(ownerHead, 'main'), document + '[GATEWAY]: https://example.org\n']) {
    put(os,docRole.reuse.document,invalid);
    assert.throws(() => inspect(os,docRole,commit(os),{base:clean}),/invalid Gateway index pin/u);
  }
  put(os,docRole.reuse.document,document);
  // An enrolled consumer cannot add an owner dependency that no binding names.
  put(os,'package.json',{dependencies:{'agentic-geo':'github:huijoohwee/agentic-geo#' + ownerHead}});
  assert.throws(() => checkFleetReuse({root:os,repository:osRole.reuse.consumer,revision:commit(os),ownerRoot:gateway}),
    /unregistered owner dependency agentic-geo in package\.json; enroll it/u);
  rmSync(join(os,'package.json')); commit(os);
  put(os,osRole.reuse.projection,copy + 'x'); const edited = commit(os);
  assert.throws(() => qualifyFleet({root:os,repository:osRole.reuse.consumer,revision:edited,
    ownerRoot:gateway,policy:fixturePolicy}), /edited projection/u);
  assert.throws(() => inspect(os,osRole,edited,{base:clean}),/edited projection/u);
  assert.equal(inspect(os,osRole,edited,{base:edited,writePaths:[osRole.reuse.projection]}).repairs.length,1);
  assert.deepEqual(inspect(os,osRole,edited,{base:edited,writePaths:['README.md']}).repairs,[]);
  put(os,osRole.reuse.pin,{...pin,sha256:hash(copy+'x')});
  assert.throws(() => inspect(os,osRole,commit(os),{base:clean}),/differs from pinned owner/u);
  const bind = graphRole.reuse, archive = 'https://codeload.github.com/huijoohwee/agentic-gateway/tar.gz/' + ownerHead;
  const manifest = {dependencies:{'agentic-gateway':archive}};
  const resolution = {resolved:archive,integrity:'sha512-'+'A'.repeat(86)+'=='};
  put(graph,'package.json',{}); put(graph,bind.manifest,manifest);
  put(graph,'package-lock.json',{packages:{canvas:manifest,'canvas/node_modules/agentic-gateway':resolution}});
  const statement = "import { importHyperframesHtml } from '" + bind.specifier + "';\n";
  put(graph,bind.entry,statement); const baseline = commit(graph);
  assert.deepEqual(inspect(graph,graphRole,baseline).checked,[graphRole.id]);
  put(graph,bind.entry,'/*\n' + statement + '*/\n' + statement.replace(bind.specifier,'./local-copy.mjs'));
  assert.throws(() => inspect(graph,graphRole,commit(graph),{base:baseline}),/static import missing/u);
  put(graph,bind.entry,statement); put(graph,bind.manifest,{dependencies:{'agentic-gateway':'github:other/fork#'+ownerHead}});
  assert.throws(() => inspect(graph,graphRole,commit(graph),{base:baseline}),/fork, floating revision/u);
  put(graph,bind.manifest,manifest); put(graph,'package.json',{overrides:{'agentic-gateway':'file:local'}});
  assert.throws(() => inspect(graph,graphRole,commit(graph),{base:baseline}),/consumer override/u);
  put(graph,'package.json',{}); put(graph,'package-lock.json',{packages:{canvas:manifest,
    'canvas/node_modules/agentic-gateway':{...resolution,resolved:'https://example.org/fork#'+ownerHead}}});
  assert.throws(() => inspect(graph,graphRole,commit(graph),{base:baseline}),/unverified resolved package/u);
  // One consumer selects one protected revision of each owner, as a package or a snapshot.
  const trading = make('agentic-trading-platform');
  const [lifecycle, skill] = ['lifecycle-governance','trading-skill'].map(id =>
    fleetBindings('github.com/huijoohwee/agentic-trading-platform').find(role => role.id === id));
  put(os,lifecycle.source,'#!/usr/bin/env node\n'); put(os,skill.source,'skill\n');
  const first = commit(os); git(os,'update-ref','refs/remotes/origin/main',first);
  const pinTrading = (packaged, snapshot = packaged) => {
    const spec = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + packaged;
    const development = {devDependencies:{'agentic-os':spec}};
    put(trading,'package.json',development); put(trading,skill.reuse.snapshot,{'agentic-os':snapshot});
    put(trading,'package-lock.json',{packages:{'':development,'node_modules/agentic-os':{...resolution,resolved:spec}}});
    return commit(trading);
  };
  const audit = (role, revision, extra = {}) => checkFleetReuse({root:trading,repository:role.reuse.consumer,
    revision,ownerRoot:os,only:role,...extra});
  const aligned = pinTrading(first);
  assert.deepEqual(audit(lifecycle,aligned).checked,[lifecycle.id]);
  assert.deepEqual(audit(skill,aligned),{repository:skill.reuse.consumer,revision:aligned,checked:[skill.id],repairs:[],stale:[]});
  put(os,skill.source,'skill v2\n'); const second = commit(os); git(os,'update-ref','refs/remotes/origin/main',second);
  assert.deepEqual(audit(lifecycle,aligned).stale,[]);
  assert.deepEqual(audit(skill,aligned).stale,[{capability:skill.id,owner:skill.owner,revision:first,
    source:skill.source,path:skill.reuse.snapshot}]);
  assert.throws(() => audit(skill,aligned,{fresh:true}),/stale pin [a-f0-9]{40}: skills\/trading\/SKILL\.md changed/u);
  assert.throws(() => audit(lifecycle,pinTrading(first,second)),
    /conflicting agentic-os revisions in package\.json and scripts\/owner-revisions\.json/u);
  assert.throws(() => audit(skill,pinTrading(first,'main')),/floating snapshot revision/u);
  put(os,skill.source,'unmerged\n'); const unmerged = pinTrading(commit(os));
  for (const role of [skill, lifecycle]) assert.throws(() => audit(role,unmerged),/is not on the owner protected branch/u);
});
