import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { git } from '../src/git.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { checkoutId } from '../src/canonical-resources.mjs';
import { checkoutCapacity } from '../bin/agentic-os-admission.mjs';
import { cleanupWorkflowContext } from '../src/cleanup.mjs';
import { get, newRecord, put } from '../src/lane-records.mjs';
import { approveOrIntegrate } from '../src/local-provider.mjs';
import {
  LANE_BRANCH_LIMIT, parseWritePaths, laneBranches, laneBranchSummary, lanePath, reapLaneBranches, worktreeRoot, assertProvisionable, provision,
} from '../src/worktree.mjs';
import { checkCandidate, readmitLocalLane } from '../bin/agentic-os-local.mjs';
import { parseReapRefBatch } from '../bin/agentic-os-argv.mjs';
import { inspectWorktreeCompletionRoot } from '../scripts/agentic-os-worktree-completion-preflight.mjs';

function fixture(t) {
  const parent = mkdtempSync(join(tmpdir(), 'agentic-os-lane-inventory-'));
  const root = join(parent, 'repository-one');
  mkdirSync(root);
  const run = (args) => git(args, { cwd: root });
  run(['init', '--quiet', '--initial-branch=main']);
  run(['config', 'user.name', 'Fixture']);
  run(['config', 'user.email', 'fixture@example.invalid']);
  writeFileSync(join(root, 'base.txt'), 'base\n');
  run(['add', 'base.txt']);
  run(['commit', '--quiet', '--message', 'base']);
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  return { parent, root, run };
}

test('cross-repository completion preflight is read-only and rejects relative roots', t => {
  const parent = mkdtempSync(join(realpathSync(tmpdir()), 'agentic-os-completion-preflight-'));
  const root = join(parent, 'worktrees'); mkdirSync(root);
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const report = inspectWorktreeCompletionRoot(root);
  assert.equal(report.schema, 'agentic-os/worktree-completion-preflight/v1');
  assert.equal(report.observationOnly, true); assert.equal(report.authorizesEffects, false);
  assert.equal(report.providerCalls, 0); assert.equal(report.effectsApplied, false);
  assert.equal(report.scanComplete, true); assert.deepEqual(report.rows, []);
  assert.throws(() => inspectWorktreeCompletionRoot('relative'), { reason: 'blocked-worktree-preflight-root' });
});

test('external reports stay outside Git reservations', () => {
  for (const path of ['/audit/report.md', 'src/a.mjs,../report.md'])
    assert.throws(() => parseWritePaths(path), { reason: 'blocked-invalid-write-scope', message: /no START or END/ });
  assert.deepEqual(parseWritePaths('docs/report.md'), ['docs/report.md']);
});

test('one registry parent isolates every repository and lane', (t) => {
  const { parent, root, run } = fixture(t);
  const canonicalRoot = run(['rev-parse', '--show-toplevel']);
  const sibling = join(parent, 'repository-two');
  mkdirSync(sibling);
  git(['init', '--quiet', '--initial-branch=main'], { cwd: sibling });
  const prior = process.env.AGENTIC_OS_WORKTREE_ROOT, app = process.env.CODEX_APP_RUNTIME_GIT_PATH;
  delete process.env.CODEX_APP_RUNTIME_GIT_PATH;
  t.after(() => {
    if (app !== undefined) process.env.CODEX_APP_RUNTIME_GIT_PATH = app;
    if (prior === undefined) delete process.env.AGENTIC_OS_WORKTREE_ROOT;
    else process.env.AGENTIC_OS_WORKTREE_ROOT = prior;
  });

  delete process.env.AGENTIC_OS_WORKTREE_ROOT;
  assert.equal(worktreeRoot(root),
    join(dirname(canonicalRoot), '.worktrees', basename(canonicalRoot)));
  const registry = join(parent, 'shared-worktree-registry');
  process.env.AGENTIC_OS_WORKTREE_ROOT = registry;
  assert.equal(worktreeRoot(root), join(registry, basename(root)));
  assert.equal(worktreeRoot(sibling), join(registry, basename(sibling)));
  assert.notEqual(worktreeRoot(root), worktreeRoot(sibling));
  assert.equal(lanePath('focused-change', 'device', root),
    join(registry, basename(root), 'device--focused-change'));
});

test('Desktop lanes use the same identity through admission, discovery and END without sharing dependencies', t => {
  const { parent, root, run } = fixture(t), home = join(realpathSync(parent), 'desktop');
  const previous = { ...process.env };
  const env = { CODEX_HOME: home, CODEX_THREAD_ID: 'fixture', CODEX_APP_RUNTIME_GIT_PATH: 'git' };
  t.after(() => {
    for (const key of [...Object.keys(env), 'AGENTIC_OS_WORKTREE_ROOT', 'NODE_TEST_CONTEXT']) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  Object.assign(process.env, env);
  delete process.env.NODE_TEST_CONTEXT;
  delete process.env.AGENTIC_OS_WORKTREE_ROOT;
  mkdirSync(join(root, 'node_modules'));
  const registry = join(home, 'worktrees'), repository = 'repository-one';
  const args = { ref: 'agent/device/first', scope: 'first', device: 'device', cwd: root };
  const first = provision({ ...args, baseSha: run(['rev-parse', 'HEAD']) });
  assert.equal(first.path, join(registry, 'device--first', repository));
  assert.equal(existsSync(join(dirname(first.path), 'node_modules')), false);
  assert.equal(cleanupWorkflowContext(root, args.ref, repository).worktreeId, 'device--first');
  assert.throws(() => assertProvisionable(args), { reason: 'blocked-lane-already-exists' });
  delete process.env.CODEX_THREAD_ID;
  process.env.AGENTIC_OS_WORKTREE_ROOT = registry;
  const second = assertProvisionable({ ...args, scope: 'second', ref: 'agent/device/second' });
  assert.equal(second.path, join(registry, 'device--second', repository));
  const ids = [first, second].map(row => checkoutId(row.path));
  assert.deepEqual(ids, ['device--first', 'device--second']);
  const members = ids.map(worktreeId => ({ child: { source: { repository }, context: { worktreeId } } }));
  assert.equal(checkoutCapacity({ members, manifest: {} }, repository, [first, second]).consumed, 2);
  process.env.AGENTIC_OS_WORKTREE_ROOT = join(registry, 'extra');
  assert.throws(() => assertProvisionable(args), { reason: 'blocked-codex-worktree-root' });
  assert.equal(existsSync(join(registry, 'extra')), false);
});

test('lane inventory stays bounded while exact ref batches partition classification', (t) => {
  const { root, run } = fixture(t);
  const head = run(['rev-parse', 'HEAD']);
  for (let index = 0; index < LANE_BRANCH_LIMIT; index += 1) {
    const ref = `refs/heads/agent/device/${String(index).padStart(3, '0')}`;
    run(['update-ref', ref, head]);
  }
  assert.equal(laneBranches(root).length, LANE_BRANCH_LIMIT);

  const overflow = `refs/heads/agent/device/${String(LANE_BRANCH_LIMIT).padStart(3, '0')}`;
  run(['update-ref', overflow, head]);
  assert.deepEqual(laneBranchSummary(root), {
    count: LANE_BRANCH_LIMIT + 1,
    truncated: true,
  });
  assert.deepEqual(reapLaneBranches(`agent/device/${String(LANE_BRANCH_LIMIT).padStart(3, '0')}`,
    root), [`agent/device/${String(LANE_BRANCH_LIMIT).padStart(3, '0')}`]);
  assert.deepEqual(parseReapRefBatch('agent/device/000,agent/device/001', root),
    ['agent/device/000', 'agent/device/001']);
  assert.throws(() => parseReapRefBatch(Array.from({ length: LANE_BRANCH_LIMIT + 1 }, () => 'agent/device/000').join(','), root),
    { reason: 'blocked-lane-batch-over-budget' });
  assert.throws(() => parseReapRefBatch('agent/device/000,agent/device/000', root),
    { reason: 'blocked-duplicate-lane-ref' });
  assert.throws(() => parseReapRefBatch('agent/device/missing', root),
    { reason: 'blocked-lane-ref-missing' });
  assert.throws(() => laneBranches(root), (error) => {
    assert.equal(error.reason, 'blocked-lane-inventory-over-budget');
    return true;
  });
  assert.throws(() => reapLaneBranches('../escape', root), (error) => {
    assert.equal(error.reason, 'blocked-invalid-lane-ref');
    return true;
  });
  assert.equal(run(['rev-parse', overflow]), head);
});

test('linked worktrees resolve the same flat registry as their canonical owner', t => {
  const { root, parent, run } = fixture(t), task = join(parent, 'task');
  run(['worktree', 'add', '--detach', task, 'HEAD']);
  assert.equal(worktreeRoot(task), worktreeRoot(root));
  assert.equal(lanePath('next', 'device', task), lanePath('next', 'device', root));
});

test('an ancestor metadata directory that is not a Git repository is not a checkout', t => {
  const { root, parent } = fixture(t);
  mkdirSync(join(parent, '.git', 'administrative-state'), { recursive: true });
  assert.doesNotThrow(() => assertProvisionable({ ref: 'agent/device/next', scope: 'next', device: 'device', cwd: root }));
});

test('five task registrations are allowed; detached and missing registrations count', t => {
  const { root, parent, run } = fixture(t), candidate = { ref: 'agent/device/next', scope: 'next', device: 'device', cwd: root };
  for (let index = 0; index < 5; index++) {
    assert.doesNotThrow(() => assertProvisionable(candidate));
    run(['worktree', 'add', '--detach', join(parent, `task-${index}`), 'HEAD']);
  }
  const blocked = () => assert.throws(() => provision({ ...candidate, baseSha: run(['rev-parse', 'HEAD']) }), error => {
    assert.equal(error.reason, 'blocked-repository-checkout-capacity');
    assert.equal(error.consumed, 5); assert.equal(error.limit, 5); return true;
  });
  blocked();
  rmSync(join(parent, 'task-4'), { recursive: true, force: true });
  blocked();
  assert.equal(existsSync(lanePath('next', 'device', root)), false);
  assert.equal(run(['branch', '--list', 'agent/device/next']), '');
});

test('nested registry overrides fail before writes, including other clones and symlink aliases', t => {
  const { root, parent, run } = fixture(t), task = join(parent, 'task'), other = join(parent, 'other');
  run(['worktree', 'add', '--detach', task, 'HEAD']);
  mkdirSync(other); git(['init', '--quiet'], { cwd: other });
  const alias = join(parent, 'alias'); symlinkSync(other, alias, 'dir');
  const previous = process.env.AGENTIC_OS_WORKTREE_ROOT;
  t.after(() => {
    if (previous === undefined) delete process.env.AGENTIC_OS_WORKTREE_ROOT;
    else process.env.AGENTIC_OS_WORKTREE_ROOT = previous;
  });
  for (const owner of [root, task, other, alias]) {
    process.env.AGENTIC_OS_WORKTREE_ROOT = join(owner, 'nested');
    assert.throws(() => assertProvisionable({ ref: 'agent/device/next', scope: 'next', device: 'device', cwd: root }),
      { reason: 'blocked-nested-checkout' });
    assert.equal(existsSync(join(owner, 'nested')), false);
  }
});

test('an existing nested checkout blocks new provisioning without deleting it', t => {
  const { root, run } = fixture(t), nested = join(root, 'nested');
  run(['worktree', 'add', '--detach', nested, 'HEAD']);
  assert.throws(() => assertProvisionable({ ref: 'agent/device/next', scope: 'next', device: 'device', cwd: root }),
    { reason: 'blocked-nested-checkout' });
  assert.equal(existsSync(join(nested, 'base.txt')), true);
});

function localBaseRefreshFixture(t, { overlap = false } = {}) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-local-base-refresh-')));
  const root = join(parent, 'root'), target = join(parent, 'lane'), directory = join(parent, 'origin.git');
  mkdirSync(root);
  git(['init', '--quiet', '--bare', '--initial-branch=main', directory], { cwd: parent });
  git(['init', '--quiet', '--initial-branch=main'], { cwd: root });
  git(['config', 'user.name', 'Fixture'], { cwd: root }); git(['config', 'user.email', 'fixture@example.invalid'], { cwd: root });
  git(['remote', 'add', 'origin', directory], { cwd: root });
  const ref = 'agent/fixture/base-refresh';
  const profile = createRepositoryProfile({ repository: pathToFileURL(directory).href,
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'local', version: '1' } },
    requiredChecks: [], gates: ['approve'], capabilities: ['retain-all-cleanup'],
    cleanup: { localBranch: 'retain', remoteBranch: 'retain', remoteTrackingRef: 'retain',
      unreachableObjects: 'retain', worktreeProjection: 'retain', worktreeRegistration: 'retain' } });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile) + '\n');
  writeFileSync(join(root, 'README.md'), 'base\n');
  git(['add', '.'], { cwd: root }); git(['commit', '--quiet', '-m', 'base'], { cwd: root });
  const priorBase = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['push', '--quiet', 'origin', 'main'], { cwd: root });
  git(['fetch', '--quiet', 'origin', 'main:refs/remotes/origin/main'], { cwd: root });

  git(['worktree', 'add', '--quiet', '-b', ref, target, priorBase], { cwd: root });
  mkdirSync(join(target, 'src'));
  writeFileSync(join(target, 'src', 'lane.mjs'), 'export const lane = true;\n');
  git(['add', 'src/lane.mjs'], { cwd: target }); git(['commit', '--quiet', '-m', 'published lane'], { cwd: target });
  git(['push', '--quiet', 'origin', ref], { cwd: target });
  const publishedHead = git(['rev-parse', 'HEAD'], { cwd: target });
  put({ ...newRecord({ ref, device: 'fixture', scope: 'base-refresh', base: profile.canonical.remoteRef,
    baseSha: priorBase, worktree: target, writePaths: ['src'] }), state: 'published', head: publishedHead }, root);

  const upstream = overlap ? join(root, 'src', 'upstream.mjs') : join(root, 'upstream.mjs');
  if (overlap) mkdirSync(join(root, 'src'));
  writeFileSync(upstream, 'export const upstream = true;\n');
  git(['add', upstream], { cwd: root }); git(['commit', '--quiet', '-m', 'advance protected base'], { cwd: root });
  git(['push', '--quiet', 'origin', 'main'], { cwd: root });
  git(['fetch', '--quiet', 'origin', 'main:refs/remotes/origin/main'], { cwd: root });
  git(['merge', '--quiet', '--no-ff', '--no-edit', 'origin/main'], { cwd: target });
  const base = git(['rev-parse', 'refs/remotes/origin/main'], { cwd: root }), head = git(['rev-parse', 'HEAD'], { cwd: target });
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  return { root, target, directory, profile, ref, priorBase, publishedHead, base, head };
}

test('published local lane refreshes a disjoint base and binds checks and approval to it', async t => {
  const s = localBaseRefreshFixture(t), prior = get(s.ref, s.root);
  const refreshed = readmitLocalLane({ ...s, head: s.head, base: s.base });
  assert.equal(refreshed.state, 'refreshed'); assert.equal(refreshed.publishedHead, s.publishedHead);
  assert.deepEqual(JSON.parse(JSON.stringify(get(s.ref, s.root))), { ...prior, baseSha: s.base });
  assert.equal(git(['rev-parse', `refs/heads/${s.ref}`], { cwd: s.directory }), s.publishedHead);

  checkCandidate(s.root, s.profile, s.ref, ['src'], s.base, s.head);
  git(['push', '--quiet', 'origin', s.ref], { cwd: s.target });
  const published = { ...get(s.ref, s.root), head: s.head };
  put(published, s.root);
  const integrated = await approveOrIntegrate({ root: s.root, profile: s.profile, ref: s.ref,
    head: s.head, lane: published, approval: true, integrate: true });
  assert.equal(integrated.state, 'integrated');
  assert.equal(git(['rev-parse', 'refs/heads/main'], { cwd: s.directory }), s.head);
});

test('published local base refresh rejects reservation overlap and leaves the lane cache unchanged', t => {
  const s = localBaseRefreshFixture(t, { overlap: true }), before = get(s.ref, s.root);
  assert.throws(() => readmitLocalLane({ ...s, head: s.head, base: s.base }),
    { reason: 'blocked-local-readmit-scope' });
  assert.deepEqual(get(s.ref, s.root), before);
});

test('published local base refresh rejects dirty bytes, remote head drift, and out-of-scope candidates', t => {
  const dirty = localBaseRefreshFixture(t), dirtyBefore = get(dirty.ref, dirty.root);
  writeFileSync(join(dirty.target, 'untracked.txt'), 'preserve\n');
  assert.throws(() => readmitLocalLane({ ...dirty, head: dirty.head, base: dirty.base }),
    { reason: 'blocked-local-readmit-state' });
  assert.deepEqual(get(dirty.ref, dirty.root), dirtyBefore);

  const remote = localBaseRefreshFixture(t), remoteBefore = get(remote.ref, remote.root);
  git(['update-ref', `refs/heads/${remote.ref}`, remote.base], { cwd: remote.directory });
  assert.throws(() => readmitLocalLane({ ...remote, head: remote.head, base: remote.base }),
    { reason: 'blocked-local-readmit-state' });
  assert.deepEqual(get(remote.ref, remote.root), remoteBefore);

  const outside = localBaseRefreshFixture(t), outsideBefore = get(outside.ref, outside.root);
  writeFileSync(join(outside.target, 'outside.txt'), 'not reserved\n');
  git(['add', 'outside.txt'], { cwd: outside.target });
  git(['commit', '--quiet', '-m', 'out of scope'], { cwd: outside.target });
  const outsideHead = git(['rev-parse', 'HEAD'], { cwd: outside.target });
  assert.throws(() => readmitLocalLane({ ...outside, head: outsideHead, base: outside.base }),
    { reason: 'blocked-local-readmit-scope' });
  assert.deepEqual(get(outside.ref, outside.root), outsideBefore);
});
