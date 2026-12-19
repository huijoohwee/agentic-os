import { enrollFixtureWorkspace, WORKSPACE_OWNER } from './helpers/material-workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { load, put, get, putExact } from '../src/lane-records.mjs';
import { fileURLToPath } from 'node:url';
import { cmdStart, matchesSelectedSourcePendingReadmit, matchesSelectedSourceTransplantSuccessor } from '../bin/agentic-os-admission.mjs';
import { collectWorkflowValue, readSelectedWorkflow, startWorkflow } from '../bin/agentic-os-workflow.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { ensureRepositoryTrust } from '../src/git-repository.mjs';
import { lanePath, runPublishedLaneSuccessor } from '../src/worktree.mjs';
import { worktrees } from '../src/git.mjs';
import { hash } from '../bin/agentic-os-test-inputs.mjs';
import { planLaneAlignment, prepareLaneAlignment, applyLaneAlignment, validateLaneAlignmentInput } from '../bin/agentic-os-lane-alignment.mjs';
import { applySelectedSourceTransplant, planSelectedSourceTransplant, prepareSelectedSourceTransplant } from '../src/lane-selected-source-transplant.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: 10_000, maxBuffer: 1024 * 1024 }).trim();
const bytes = (cwd, revision, path) => execFileSync('git', ['show', `${revision}:${path}`], { cwd });
function write(root, path, value, mode = 0o644) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), value); chmodSync(join(root, path), mode);
}
const commit = (cwd, message = 'fixture') => { git(cwd, 'add', '--all'); git(cwd, 'commit', '--quiet', '-m', message); return git(cwd, 'rev-parse', 'HEAD'); };
function submodule(root, path, label, initialize = true) {
  const directory = join(root, path);
  if (initialize) { mkdirSync(directory, { recursive: true }); git(directory, 'init', '--quiet', '--initial-branch=main'); git(directory, 'config', 'user.name', 'Fixture'); git(directory, 'config', 'user.email', 'fixture@example.invalid'); git(directory, 'config', 'commit.gpgSign', 'false'); }
  write(directory, 'state.txt', `${label}\n`); return commit(directory, label);
}
function fixture(t, incoming = 'incoming/new module.sh', squash = false) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'lane-alignment-'))), root = join(parent, 'repo'), lane = join(parent, 'lane');
  const priorGlobal = process.env.GIT_CONFIG_GLOBAL, priorSystem = process.env.GIT_CONFIG_NOSYSTEM;
  process.env.GIT_CONFIG_GLOBAL = join(parent, 'global-config'); process.env.GIT_CONFIG_NOSYSTEM = '1';
  writeFileSync(process.env.GIT_CONFIG_GLOBAL, ''); mkdirSync(root);
  t.after(() => {
    if (priorGlobal === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = priorGlobal;
    if (priorSystem === undefined) delete process.env.GIT_CONFIG_NOSYSTEM; else process.env.GIT_CONFIG_NOSYSTEM = priorSystem;
    rmSync(parent, { recursive: true, force: true });
  });
  git(root, 'init', '--quiet', '--initial-branch=main');
  for (const [key, value] of [['user.name', 'Fixture'], ['user.email', 'fixture@example.invalid'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.filemode', 'true']]) git(root, 'config', key, value);
  write(root, 'owned/edit.txt', 'base edit\n'); write(root, 'owned/delete.txt', 'base delete\n');
  write(root, 'owned/tool.sh', '#!/bin/sh\nexit 0\n', 0o755); write(root, 'legacy.txt', 'base legacy\n');
  const base = commit(root), remote = join(parent, 'remote.git');
  git(root, 'init', '--quiet', '--bare', remote); git(root, 'remote', 'add', 'origin', remote); git(root, 'push', '--quiet', '-u', 'origin', 'main');
  const predecessor = 'agent/test/published', ref = 'agent/test/successor';
  git(root, 'worktree', 'add', '--quiet', '-b', predecessor, lane, base);
  write(lane, 'legacy.txt', 'old94 retained UI\n'); write(lane, 'lane/committed.txt', 'published UI\n');
  const head = commit(lane); git(lane, 'push', '--quiet', 'origin', predecessor); git(lane, 'switch', '--quiet', '-c', ref);
  const prior = { ref: predecessor, state: 'published', head, base: 'refs/remotes/origin/main', baseSha: base, worktree: lane, writePaths: ['owned', 'lane', 'legacy.txt'] };
  put(prior, root); put({ ...prior, ref, state: 'active', handoff: { schema: 'agentic-os-lane-successor/v1', predecessorRef: predecessor, predecessorHead: head } }, root);
  if (squash) git(root, 'merge', '--squash', predecessor);
  else if (incoming !== null) write(root, incoming, '#!/bin/sh\nprintf protected\n', 0o755);
  let target;
  if (squash || incoming !== null) target = commit(root, squash ? 'protected squash fixture' : 'fixture');
  else { git(root, 'commit', '--allow-empty', '--quiet', '-m', 'same-tree protected merge'); target = git(root, 'rev-parse', 'HEAD'); }
  git(root, 'push', '--quiet', 'origin', 'main');
  if (squash) {
    assert.notEqual(target, head, 'a squash fixture must have a distinct protected commit');
    assert.equal(git(root, 'rev-parse', `${target}^{tree}`), git(root, 'rev-parse', `${head}^{tree}`));
  }
  const dirtyBytes = Buffer.from([0, 255, 13, 10, 82, 69, 84, 65, 73, 78]);
  write(lane, 'owned/edit.txt', dirtyBytes); rmSync(join(lane, 'owned/delete.txt'));
  chmodSync(join(lane, 'owned/tool.sh'), 0o644); write(lane, 'owned/- option "quote".txt', Buffer.from('untracked\0bytes\r\n'), 0o755);
  const args = { cwd: lane, ref, expectedHead: head, targetRef: 'refs/remotes/origin/main', expectedTarget: target, stopped: true };
  return { root, lane, ref, predecessor, prior, head, target, incoming, args, dirtyBytes };
}
const plan = (f, overrides = {}) => planLaneAlignment({ ...f.args, ...overrides });
function refusal(reason, fn) { assert.throws(fn, error => error.reason === `blocked-lane-alignment-${reason}` || String(error.message).includes(`blocked-lane-alignment-${reason}`)); }
function unchanged(f, head = f.head) {
  assert.equal(git(f.lane, 'rev-parse', 'HEAD'), head);
  assert.deepEqual(readFileSync(join(f.lane, 'owned/edit.txt')), f.dirtyBytes);
  assert.equal(existsSync(join(f.lane, 'owned/delete.txt')), false);
  assert.equal(git(f.lane, 'diff', '--cached', '--name-only'), '');
}
function absorbedFixture(t, { paths = ['overlap.txt'], extras = 0, ordinary = true, conflict = false,
  different = false, dirtyOverlap = false, modeDrift = false, large = false, binary = false,
  addAdd = false, deleteLane = false, filter = false, laneModeDrift = false, size = 500_000,
  ordinaryLarge = 0, symlink = false, gitlink = false } = {}) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'lane-alignment-absorbed-'))), root = join(parent, 'repo'), lane = join(parent, 'lane');
  const priorGlobal = process.env.GIT_CONFIG_GLOBAL, priorSystem = process.env.GIT_CONFIG_NOSYSTEM;
  process.env.GIT_CONFIG_GLOBAL = join(parent, 'global-config'); process.env.GIT_CONFIG_NOSYSTEM = '1';
  writeFileSync(process.env.GIT_CONFIG_GLOBAL, ''); mkdirSync(root);
  t.after(() => {
    if (priorGlobal === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = priorGlobal;
    if (priorSystem === undefined) delete process.env.GIT_CONFIG_NOSYSTEM; else process.env.GIT_CONFIG_NOSYSTEM = priorSystem;
    rmSync(parent, { recursive: true, force: true });
  });
  git(root, 'init', '--quiet', '--initial-branch=main');
  for (const [key, value] of [['user.name', 'Fixture'], ['user.email', 'fixture@example.invalid'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.filemode', 'true']]) git(root, 'config', key, value);
  const content = side => {
    if (binary) return Buffer.from([0, side === 'base' ? 1 : 8, 2, 3]);
    const first = side === 'target' || side === 'lane' ? 'target' : side === 'base' || side === 'different' ? 'base' : 'lane';
    const last = side === 'base' || side === 'target' ? 'end' : 'lane';
    return large ? `${first}\n${'x'.repeat(size)}\n${last}\n` : `${first}\nshared\n${last}\n`;
  };
  if (!addAdd) for (const path of paths) {
    if (gitlink) submodule(root, path, 'base');
    else if (symlink) { mkdirSync(dirname(join(root, path)), { recursive: true }); symlinkSync('base-target', join(root, path)); }
    else write(root, path, content('base'));
  }
  write(root, 'incoming/existing.txt', 'base incoming\n'); write(root, 'obsolete.txt', 'base obsolete\n');
  for (let index = 0; index < ordinaryLarge; index++) write(root, `incoming/large-${index}.txt`, Buffer.alloc(1024 * 1024, 0x61 + index));
  for (let index = 0; index < extras; index++) write(root, `lane/extra-${index}.txt`, `base ${index}\n`);
  const base = commit(root), remote = join(parent, 'remote.git'), ref = 'agent/test/absorbed';
  git(root, 'init', '--quiet', '--bare', remote); git(root, 'remote', 'add', 'origin', remote); git(root, 'push', '--quiet', '-u', 'origin', 'main');
  git(root, 'worktree', 'add', '--quiet', '-b', ref, lane, base);
  for (const path of paths) {
    if (deleteLane) rmSync(join(lane, path));
    else if (gitlink) submodule(lane, path, 'lane');
    else if (symlink) { mkdirSync(dirname(join(lane, path)), { recursive: true }); rmSync(join(lane, path)); symlinkSync('lane-target', join(lane, path)); }
    else {
      write(lane, path, content(conflict ? 'conflict' : different ? 'different' : 'lane'));
      if (laneModeDrift) chmodSync(join(lane, path), 0o755);
    }
  }
  for (let index = 0; index < extras; index++) write(lane, `lane/extra-${index}.txt`, `lane ${index}\n`);
  const head = commit(lane);
  for (const path of paths) {
    if (!addAdd && gitlink) submodule(root, path, 'target', false);
    else if (!addAdd && symlink) { rmSync(join(root, path)); symlinkSync('target-target', join(root, path)); }
    else if (!addAdd) write(root, path, content('target'));
    else write(root, path, 'target add\n');
    if (modeDrift) chmodSync(join(root, path), 0o755);
  }
  for (let index = 0; index < ordinaryLarge; index++) write(root, `incoming/large-${index}.txt`, Buffer.alloc(1024 * 1024, 0x7a + index));
  if (ordinary) {
    write(root, 'incoming/existing.txt', 'protected incoming\n'); write(root, 'incoming/new.txt', 'protected new\n'); rmSync(join(root, 'obsolete.txt'));
  }
  const target = commit(root); git(root, 'push', '--quiet', 'origin', 'main');
  if (dirtyOverlap) writeFileSync(join(lane, paths[0]), 'dirty overlap\n');
  if (filter) git(root, 'config', 'core.autocrlf', 'true');
  return { root, lane, ref, head, target, paths, args: { cwd: lane, ref, expectedHead: head, targetRef: 'refs/remotes/origin/main', expectedTarget: target, stopped: true } };
}

test('selected-source pending readmit requires the exact successor plan, target, head and path digest', () => {
  const paths = ['package-lock.json', 'package.json', 'runtime/agentic-os.mjs'];
  const row = { state: 'pending', operation: 'readmit', headRevision: 'a'.repeat(40), writeDigest: hash(JSON.stringify(paths)) };
  const alignment = { schema: 'agentic-os/lane-selected-source-transplant-plan/v1', ref: 'agent/device/task/scope',
    cwd: '/repo/lane', expectedHead: 'b'.repeat(40), liveHead: 'b'.repeat(40), expectedTarget: 'c'.repeat(40), stopped: true,
    selectedPaths: paths, candidateHead: null };
  const input = { row, alignment, ref: alignment.ref, path: alignment.cwd, head: alignment.expectedHead,
    expectedTarget: alignment.expectedTarget, recoveringSuccessor: true };
  assert.equal(matchesSelectedSourcePendingReadmit(input), true);
  for (const change of [
    { recoveringSuccessor: false }, { ref: 'agent/device/task/other' }, { path: '/repo/other' },
    { head: 'd'.repeat(40) }, { expectedTarget: 'e'.repeat(40) },
    { alignment: { ...alignment, schema: 'agentic-os/lane-alignment-plan/v1' } },
    { alignment: { ...alignment, stopped: false } }, { alignment: { ...alignment, selectedPaths: ['package.json'] } },
    { alignment: { ...alignment, candidateHead: 'invalid' } }, { row: { ...row, operation: 'create' } },
  ]) assert.equal(matchesSelectedSourcePendingReadmit({ ...input, ...change }), false);
  const prepared = { ...alignment, liveHead: 'b'.repeat(40), candidateHead: 'd'.repeat(40) };
  assert.equal(matchesSelectedSourcePendingReadmit({ ...input, alignment: prepared }), true,
    'a prepared candidate is independent of the stale allocation head');
  assert.equal(matchesSelectedSourcePendingReadmit({ ...input, alignment: { ...prepared, liveHead: 'e'.repeat(40) }, head: 'e'.repeat(40) }), false);
  assert.equal(matchesSelectedSourcePendingReadmit({ ...input, alignment: { ...prepared, liveHead: 'd'.repeat(40) }, head: 'd'.repeat(40) }), true,
    'an already applied candidate can resume from its exact journal');
});

test('selected-source pending readmit recognizes an exact transplant after its successor handoff is replaced', () => {
  const paths = ['docs/runtime-readiness-contract.md', 'package-lock.json', 'package.json'], digest = hash(JSON.stringify(paths));
  const ref = 'agent/device/task/successor', path = '/repo/lane', predecessorRef = 'agent/device/task/predecessor';
  const alignment = { schema: 'agentic-os/lane-selected-source-transplant-plan/v1', ref, cwd: path,
    expectedHead: 'b'.repeat(40), expectedBase: 'c'.repeat(40), liveHead: 'd'.repeat(40), expectedTarget: 'e'.repeat(40),
    digest: 'f'.repeat(64), selectedPaths: paths, candidateHead: 'd'.repeat(40), stopped: true };
  const record = { ref, state: 'active', worktree: path, head: alignment.liveHead, base: 'refs/remotes/origin/main',
    baseSha: '1'.repeat(40), writePaths: paths, handoff: { schema: 'agentic-os-lane-selected-source-transplant/v1',
      preservedHead: alignment.expectedHead, sourceBase: alignment.expectedBase, targetHead: alignment.expectedTarget,
      selectedPaths: paths, planDigest: alignment.digest } };
  const predecessor = { ref: predecessorRef, state: 'published', worktree: path, base: record.base, baseSha: record.baseSha,
    head: 'a'.repeat(40), writePaths: paths };
  const row = { worktreeId: 'device--successor', ref, path, baseRevision: record.baseSha, headRevision: '9'.repeat(40),
    writeDigest: digest, previousWriteDigest: digest, predecessorRef, state: 'pending', operation: 'readmit' };
  const input = { row, record, predecessor, alignment, ref, path, worktreeId: row.worktreeId,
    expectedTarget: alignment.expectedTarget, predecessorCurrent: true, predecessorAncestor: true };
  assert.equal(matchesSelectedSourceTransplantSuccessor(input), true);
  const oldBase = '6'.repeat(40), newerBase = '7'.repeat(40);
  assert.equal(matchesSelectedSourceTransplantSuccessor({ ...input,
    row: { ...row, baseRevision: oldBase }, record: { ...record, baseSha: newerBase },
    predecessor: { ...predecessor, baseSha: oldBase }, baseLineageCompatible: true }), true);
  assert.equal(matchesSelectedSourceTransplantSuccessor({ ...input,
    row: { ...row, baseRevision: oldBase }, record: { ...record, baseSha: newerBase },
    predecessor: { ...predecessor, baseSha: oldBase } }), false);
  for (const change of [
    { predecessorCurrent: false }, { predecessorAncestor: false }, { expectedTarget: '8'.repeat(40) },
    { predecessor: { ...predecessor, head: '8'.repeat(40) }, predecessorAncestor: false }, { predecessor: { ...predecessor, state: 'active' } },
    { row: { ...row, previousWriteDigest: '8'.repeat(64) } }, { row: { ...row, predecessorRef: 'agent/device/task/other' } },
    { record: { ...record, head: '8'.repeat(40) } }, { record: { ...record, handoff: { ...record.handoff, planDigest: '8'.repeat(64) } } },
  ]) assert.equal(matchesSelectedSourceTransplantSuccessor({ ...input, ...change }), false);
});

test('alignment joins both histories and preserves exact dirty bytes, modes and published predecessor', t => {
  const f = fixture(t), beforeStatus = git(f.lane, 'status', '--porcelain'), beforeCache = load(f.root);
  const fresh = plan(f); unchanged(f); assert.equal(fresh.candidateHead, null);
  assert.equal(git(f.lane, 'status', '--porcelain'), beforeStatus); assert.deepEqual(load(f.root), beforeCache);
  const prepared = prepareLaneAlignment(fresh); unchanged(f);
  const receipt = applyLaneAlignment(prepared);
  assert.equal(receipt.schema, 'agentic-os/lane-alignment-receipt/v1');
  assert.equal(receipt.previousHead, f.head); assert.equal(receipt.targetHead, f.target); unchanged(f, receipt.head);
  assert.deepEqual(git(f.lane, 'rev-list', '--parents', '-n', '1', receipt.head).split(' ').slice(1), [f.head, f.target]);
  assert.equal(git(f.root, 'rev-parse', f.predecessor), f.head); assert.deepEqual(JSON.parse(JSON.stringify(load(f.root).lanes[f.predecessor])), f.prior);
  assert.deepEqual(bytes(f.lane, receipt.head, 'legacy.txt'), Buffer.from('old94 retained UI\n'));
  assert.deepEqual(bytes(f.lane, receipt.head, 'lane/committed.txt'), bytes(f.lane, f.head, 'lane/committed.txt'));
  assert.deepEqual(bytes(f.lane, receipt.head, f.incoming), bytes(f.root, f.target, f.incoming));
  assert.match(git(f.lane, 'ls-tree', receipt.head, '--', f.incoming), /^100755 /u);
  assert.equal(lstatSync(join(f.lane, 'owned/tool.sh')).mode & 0o777, 0o644);
  assert.equal(lstatSync(join(f.lane, 'owned/- option "quote".txt')).mode & 0o777, 0o755);
  assert.deepEqual(readFileSync(join(f.lane, 'owned/- option "quote".txt')), Buffer.from('untracked\0bytes\r\n'));
  assert.deepEqual(new Set(receipt.preservedDirtyPaths), new Set(['owned/edit.txt', 'owned/delete.txt', 'owned/tool.sh', 'owned/- option "quote".txt']));
  assert.equal(git(f.root, 'status', '--porcelain'), '', 'canonical fixture remains untouched');
});

test('same-tree protected merge creates a topology-only join without rewriting lane bytes', t => {
  const f = fixture(t, null), mergeBase = git(f.root, 'merge-base', f.head, f.target), priorTree = git(f.lane, 'rev-parse', `${f.head}^{tree}`);
  assert.deepEqual(plan(f).incomingPaths, []);
  assert.equal(git(f.root, 'rev-parse', `${f.target}^{tree}`), git(f.root, 'rev-parse', `${mergeBase}^{tree}`));
  const prepared = prepareLaneAlignment(plan(f)), receipt = applyLaneAlignment(prepared);
  assert.equal(receipt.schema, 'agentic-os/lane-alignment-receipt/v1');
  assert.deepEqual(receipt.incomingPaths, []);
  assert.equal(git(f.lane, 'rev-parse', `${receipt.head}^{tree}`), priorTree);
  assert.deepEqual(git(f.lane, 'rev-list', '--parents', '-n', '1', receipt.head).split(' ').slice(1), [f.head, f.target]);
  unchanged(f, receipt.head);
  assert.equal(git(f.root, 'status', '--porcelain'), '', 'canonical fixture remains untouched');
});

test('staged index, unstopped writer and published successor refuse without touching authored bytes', async t => {
  for (const reason of ['index', 'intent', 'stopped', 'published']) await t.test(reason, sub => {
    const f = fixture(sub);
    if (reason === 'index') git(f.lane, 'add', '--', 'owned/edit.txt');
    if (reason === 'intent') git(f.lane, 'add', '-N', '--', 'owned/- option "quote".txt');
    if (reason === 'published') git(f.lane, 'push', '--quiet', 'origin', f.ref);
    refusal(reason === 'intent' ? 'index' : reason, () => plan(f, reason === 'stopped' ? { stopped: false } : {}));
    assert.equal(git(f.lane, 'rev-parse', 'HEAD'), f.head); assert.deepEqual(readFileSync(join(f.lane, 'owned/edit.txt')), f.dirtyBytes);
  });
});

test('head and protected target drift after planning fail before checkout', async t => {
  for (const reason of ['head', 'target']) await t.test(reason, sub => {
    const f = fixture(sub), prepared = prepareLaneAlignment(plan(f));
    if (reason === 'head') git(f.lane, 'commit', '--allow-empty', '--quiet', '-m', 'concurrent head');
    else { write(f.root, 'later.txt', 'concurrent main\n'); commit(f.root); git(f.root, 'push', '--quiet', 'origin', 'main'); }
    const head = git(f.lane, 'rev-parse', 'HEAD'); refusal(reason, () => applyLaneAlignment(prepared)); unchanged(f, head);
    assert.equal(git(f.root, 'rev-parse', f.predecessor), f.head);
  });
});

test('committed overlap, dirty overlap and file/directory prefixes cannot silently replace either owner', async t => {
  for (const incoming of ['legacy.txt', 'owned/edit.txt', 'owned/collision', 'lane']) await t.test(incoming, sub => {
    const f = fixture(sub, incoming);
    if (incoming === 'owned/collision') write(f.lane, 'owned/collision/child.txt', 'untracked child\n');
    refusal('overlap', () => plan(f)); unchanged(f);
    if (incoming === 'owned/collision') assert.equal(readFileSync(join(f.lane, 'owned/collision/child.txt'), 'utf8'), 'untracked child\n');
  });
});

test('exact absorbed overlap joins forty committed paths while materializing only ordinary incoming paths', t => {
  const overlapPaths = ['deps/one.lock', 'deps/three.json', 'deps/two.json'], f = absorbedFixture(t, { paths: overlapPaths, extras: 37 });
  const before = new Map(overlapPaths.map(path => [path, readFileSync(join(f.lane, path))]));
  const observed = plan(f);
  assert.equal(observed.authoredPaths.length, 40); assert.deepEqual(observed.dirty, []);
  assert.deepEqual(observed.absorbedPaths, [...overlapPaths].sort());
  const prepared = prepareLaneAlignment(observed), receipt = applyLaneAlignment(prepared);
  assert.deepEqual(receipt.absorbedPaths, observed.absorbedPaths);
  assert.deepEqual(git(f.lane, 'rev-list', '--parents', '-n', '1', receipt.head).split(' ').slice(1), [f.head, f.target]);
  for (const path of overlapPaths) {
    assert.deepEqual(bytes(f.lane, receipt.head, path), bytes(f.lane, f.head, path));
    assert.deepEqual(readFileSync(join(f.lane, path)), before.get(path));
  }
  assert.deepEqual(bytes(f.lane, receipt.head, 'incoming/new.txt'), bytes(f.root, f.target, 'incoming/new.txt'));
  assert.equal(existsSync(join(f.lane, 'obsolete.txt')), false);
  const quarantine = readFileSync(receipt.quarantineManifestPath, 'utf8');
  for (const path of overlapPaths) assert.equal(quarantine.includes(path), false);
  const replay = applyLaneAlignment(plan(f)); assert.equal(replay.head, receipt.head); assert.equal(replay.resumed, true);
});

test('all-absorbed large committed files use an ancestry-only CAS without relaxing the dirty-file cap', t => {
  const f = absorbedFixture(t, { paths: ['generated.lock'], ordinary: false, large: true });
  assert.equal(lstatSync(join(f.lane, 'generated.lock')).size > 500_000, true);
  const observed = plan(f), before = readFileSync(join(f.lane, 'generated.lock'));
  assert.deepEqual(observed.absorbedPaths, ['generated.lock']); assert.deepEqual(observed.dirty, []);
  const prepared = prepareLaneAlignment(observed), receipt = applyLaneAlignment(prepared);
  assert.equal(receipt.quarantinePath, undefined);
  assert.equal(git(f.lane, 'rev-parse', `${receipt.head}^{tree}`), git(f.lane, 'rev-parse', `${f.head}^{tree}`));
  assert.deepEqual(readFileSync(join(f.lane, 'generated.lock')), before);
  assert.equal(applyLaneAlignment(plan(f)).resumed, true);
});

test('absorbed overlap retains an executable lane mode when the protected target adopts it', t => {
  const f = absorbedFixture(t, { ordinary: false, modeDrift: true, laneModeDrift: true });
  const observed = plan(f); assert.deepEqual(observed.absorbedPaths, ['overlap.txt']);
  const receipt = applyLaneAlignment(prepareLaneAlignment(observed));
  assert.match(git(f.lane, 'ls-tree', receipt.head, '--', 'overlap.txt'), /^100755 /u);
  assert.equal(lstatSync(join(f.lane, 'overlap.txt')).mode & 0o777, 0o755);
  assert.equal(receipt.quarantinePath, undefined);
});

test('absorbed overlap enforces per-entry and aggregate committed proof budgets', async t => {
  for (const [kind, options] of [
    ['entry', { paths: ['generated.lock'], ordinary: false, large: true, size: 1_048_577 }],
    ['aggregate', { paths: ['one.lock', 'two.lock'], ordinary: false, large: true, size: 900_000 }],
  ]) await t.test(kind, sub => {
    const f = absorbedFixture(sub, options), head = git(f.lane, 'rev-parse', 'HEAD');
    const before = new Map(f.paths.map(path => [path, readFileSync(join(f.lane, path))]));
    refusal('overlap', () => plan(f));
    assert.equal(git(f.lane, 'rev-parse', 'HEAD'), head);
    for (const path of f.paths) assert.deepEqual(readFileSync(join(f.lane, path)), before.get(path));
  });
});

test('absorbed proof bytes do not consume the independent materialized-incoming budget', async t => {
  await t.test('separate budgets admit exact limits', sub => {
    const f = absorbedFixture(sub, { ordinary: false, ordinaryLarge: 2, large: true, size: 600_000 });
    const observed = plan(f); assert.deepEqual(observed.absorbedPaths, ['overlap.txt']);
    const receipt = applyLaneAlignment(prepareLaneAlignment(observed));
    for (const path of ['incoming/large-0.txt', 'incoming/large-1.txt'])
      assert.deepEqual(bytes(f.lane, receipt.head, path), bytes(f.root, f.target, path));
  });
  await t.test('materialized aggregate remains bounded', sub => {
    const f = absorbedFixture(sub, { ordinary: false, ordinaryLarge: 3, large: true, size: 600_000 }), head = git(f.lane, 'rev-parse', 'HEAD');
    refusal('path', () => plan(f)); assert.equal(git(f.lane, 'rev-parse', 'HEAD'), head);
  });
});

test('absorbed proof uses sanitized Git execution and removes only its exact temporary trees', t => {
  const f = absorbedFixture(t), trace = join(f.root, '..', 'git-trace.log'), redirect = join(f.root, '..', 'git-stderr.log');
  const priorTrace = process.env.GIT_TRACE, priorRedirect = process.env.GIT_REDIRECT_STDERR;
  try {
    process.env.GIT_TRACE = trace; process.env.GIT_REDIRECT_STDERR = redirect;
    const prepared = prepareLaneAlignment(plan(f));
    assert.deepEqual(prepared.absorbedPaths, ['overlap.txt']);
  } finally {
    if (priorTrace === undefined) delete process.env.GIT_TRACE; else process.env.GIT_TRACE = priorTrace;
    if (priorRedirect === undefined) delete process.env.GIT_REDIRECT_STDERR; else process.env.GIT_REDIRECT_STDERR = priorRedirect;
  }
  assert.equal(existsSync(trace), false); assert.equal(existsSync(redirect), false);
  assert.deepEqual(readdirSync(join(f.root, '.git')).filter(name => /^agentic-os-lane-alignment-(?:proof|index)-/u.test(name)), []);
});

test('absorbed proof refuses missing promisor blobs without invoking transport helpers', t => {
  const f = absorbedFixture(t), parent = join(f.root, '..'), calls = join(parent, 'uploadpack.calls'), directory = join(parent, 'git-wrapper');
  const priorPath = process.env.PATH, realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(), uploadPack = join(git(f.root, '--exec-path'), 'git-upload-pack');
  const oid = git(f.root, 'rev-parse', `${f.target}:${f.paths[0]}`), object = join(f.root, '.git', 'objects', oid.slice(0, 2), oid.slice(2));
  write(parent, 'uploadpack', `#!/bin/sh\nprintf 'called\\n' >> ${JSON.stringify(calls)}\nexec ${JSON.stringify(uploadPack)} "$@"\n`, 0o755);
  write(parent, 'git-wrapper/git', `#!/bin/sh\nif [ "$1" = "cat-file" ] && [ "$3" = ${JSON.stringify(oid)} ]; then\n  rm -f ${JSON.stringify(object)}\nfi\nexec ${JSON.stringify(realGit)} "$@"\n`, 0o755);
  for (const [key, value] of [['remote.origin.promisor', 'true'], ['remote.origin.partialclonefilter', 'blob:none'], ['extensions.partialClone', 'origin'], ['remote.origin.uploadpack', join(parent, 'uploadpack')]]) git(f.root, 'config', key, value);
  try {
    process.env.PATH = `${directory}:${priorPath}`;
    refusal('overlap', () => plan(f));
  } finally {
    if (priorPath === undefined) delete process.env.PATH; else process.env.PATH = priorPath;
  }
  assert.equal(existsSync(calls), false);
});

test('proof cleanup retains replaced files and preserves the primary overlap error', t => {
  const f = absorbedFixture(t), parent = join(f.root, '..'), directory = join(parent, 'git-wrapper'), trace = join(parent, 'proof-file');
  const priorPath = process.env.PATH, realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  write(parent, 'git-wrapper/git', `#!/bin/sh\nif [ "$1" = "merge-file" ]; then\n  printf '%s' "$5" > ${JSON.stringify(trace)}\n  printf 'replacement\\n' > "$5"\nfi\nexec ${JSON.stringify(realGit)} "$@"\n`, 0o755);
  try {
    process.env.PATH = `${directory}:${priorPath}`;
    assert.throws(() => plan(f), error => {
      assert.equal(error.reason, 'blocked-lane-alignment-overlap');
      assert.equal(error.cleanupError?.code, 'ERR_EXACT_TREE_DRIFT');
      return true;
    });
  } finally {
    if (priorPath === undefined) delete process.env.PATH; else process.env.PATH = priorPath;
  }
  const replaced = readFileSync(trace, 'utf8');
  assert.equal(existsSync(replaced), true); assert.equal(readFileSync(replaced, 'utf8'), 'replacement\n');
});

test('index cleanup retains a failed update replacement and preserves its Git error', t => {
  const f = absorbedFixture(t), observed = plan(f), parent = join(f.root, '..'), directory = join(parent, 'git-wrapper'), trace = join(parent, 'index-file');
  const priorPath = process.env.PATH, realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  write(parent, 'git-wrapper/git', `#!/bin/sh\nif [ "$1" = "update-index" ]; then\n  ${JSON.stringify(realGit)} "$@"\n  status=$?\n  printf '%s' "$GIT_INDEX_FILE" > ${JSON.stringify(trace)}\n  printf 'replacement\\n' > "$GIT_INDEX_FILE"\n  exit "$status"\nfi\nexec ${JSON.stringify(realGit)} "$@"\n`, 0o755);
  try {
    process.env.PATH = `${directory}:${priorPath}`;
    assert.throws(() => prepareLaneAlignment(observed), error => {
      assert.equal(error.cleanupError?.code, 'ERR_EXACT_TREE_DRIFT');
      assert.equal(error.retainedOperation, true);
      return true;
    });
  } finally {
    if (priorPath === undefined) delete process.env.PATH; else process.env.PATH = priorPath;
  }
  const replaced = readFileSync(trace, 'utf8');
  assert.equal(existsSync(replaced), true); assert.equal(readFileSync(replaced, 'utf8'), 'replacement\n');
});

test('committed exact-overlap symlinks and gitlinks refuse without changing either tree', async t => {
  for (const kind of ['symlink', 'gitlink']) await t.test(kind, sub => {
    const f = absorbedFixture(sub, { ordinary: false, [kind]: true }), head = git(f.lane, 'rev-parse', 'HEAD'), target = git(f.root, 'rev-parse', 'HEAD');
    refusal('overlap', () => plan(f));
    assert.equal(git(f.lane, 'rev-parse', 'HEAD'), head); assert.equal(git(f.root, 'rev-parse', 'HEAD'), target);
    if (kind === 'symlink') assert.equal(lstatSync(join(f.lane, f.paths[0])).isSymbolicLink(), true);
    else assert.match(git(f.lane, 'ls-tree', head, '--', f.paths[0]), /^160000 /u);
  });
});

test('a valid absorbed path cannot admit a separate incoming prefix collision', t => {
  const f = absorbedFixture(t, { extras: 1, ordinary: false }), head = git(f.lane, 'rev-parse', 'HEAD');
  rmSync(join(f.root, 'lane/extra-0.txt')); write(f.root, 'lane/extra-0.txt/child.txt', 'protected child\n');
  f.target = commit(f.root, 'protected prefix collision'); git(f.root, 'push', '--quiet', 'origin', 'main'); f.args.expectedTarget = f.target;
  refusal('overlap', () => plan(f)); assert.equal(git(f.lane, 'rev-parse', 'HEAD'), head);
  assert.equal(readFileSync(join(f.lane, 'lane/extra-0.txt'), 'utf8'), 'lane 0\n');
});

test('absorbed overlap refuses conflicts, nonabsorbed clean merges, dirty bytes, modes, binaries, adds, deletes and filters', async t => {
  for (const [kind, options, reason] of [
    ['conflict', { conflict: true }, 'overlap'], ['different', { different: true }, 'overlap'],
    ['dirty', { dirtyOverlap: true }, 'overlap'], ['mode', { modeDrift: true }, 'overlap'],
    ['binary', { binary: true }, 'overlap'], ['add-add', { addAdd: true }, 'overlap'],
    ['delete-modify', { deleteLane: true }, 'overlap'], ['filter', { filter: true }, 'filters'],
  ]) await t.test(kind, sub => {
    const f = absorbedFixture(sub, options), head = git(f.lane, 'rev-parse', 'HEAD');
    const path = join(f.lane, f.paths[0]), before = existsSync(path) ? readFileSync(path) : null;
    refusal(reason, () => plan(f));
    assert.equal(git(f.lane, 'rev-parse', 'HEAD'), head);
    if (before) assert.deepEqual(readFileSync(path), before); else assert.equal(existsSync(path), false);
  });
});

test('absorbed overlap journals and candidates fail closed under forged declarations', async t => {
  await t.test('declaration', sub => {
    const f = absorbedFixture(sub, { paths: ['overlap.txt', 'second.txt'] }), prepared = prepareLaneAlignment(plan(f));
    const stored = JSON.parse(readFileSync(prepared.journalPath, 'utf8')), body = { ...stored };
    delete body.digest; body.absorbedPaths = body.absorbedPaths.slice(0, 1); body.digest = hash(JSON.stringify(body));
    writeFileSync(prepared.journalPath, JSON.stringify(body));
    refusal('journal', () => plan(f)); assert.equal(git(f.lane, 'rev-parse', 'HEAD'), f.head);
  });
  await t.test('candidate', sub => {
    const f = absorbedFixture(sub), prepared = prepareLaneAlignment(plan(f));
    const forged = git(f.root, 'commit-tree', `${f.target}^{tree}`, '-p', f.head, '-p', f.target, '-m', 'forged candidate');
    git(f.root, 'update-ref', prepared.candidateRef, forged);
    const stored = JSON.parse(readFileSync(prepared.journalPath, 'utf8')), body = { ...stored };
    delete body.digest; body.candidateHead = forged; body.digest = hash(JSON.stringify(body));
    writeFileSync(prepared.journalPath, JSON.stringify(body));
    refusal('postcondition', () => prepareLaneAlignment(plan(f)));
    assert.equal(git(f.lane, 'rev-parse', 'HEAD'), f.head);
  });
});

test('legacy disjoint journals without absorbedPaths remain valid', t => {
  const f = fixture(t), prepared = prepareLaneAlignment(plan(f)), stored = JSON.parse(readFileSync(prepared.journalPath, 'utf8'));
  assert.equal(Object.hasOwn(stored, 'absorbedPaths'), false);
  const recovered = plan(f); assert.equal(recovered.candidateHead, prepared.candidateHead);
  assert.equal(applyLaneAlignment(recovered).head, prepared.candidateHead);
});

test('prepared and completed recovery reuse the exact candidate without losing dirty work', t => {
  const f = fixture(t), prepared = prepareLaneAlignment(plan(f));
  const recovered = plan(f); assert.equal(recovered.resume, true); assert.equal(recovered.candidateHead, prepared.candidateHead);
  const first = applyLaneAlignment(recovered); unchanged(f, first.head);
  const completed = plan(f); assert.equal(completed.resume, true); assert.equal(completed.candidateHead, first.head);
  const replay = applyLaneAlignment(completed); assert.equal(replay.head, first.head); assert.equal(replay.resumed, true); unchanged(f, first.head);
});

test('new authored bytes after planning are retained rather than restored from the old dirty snapshot', t => {
  const f = fixture(t), prepared = prepareLaneAlignment(plan(f));
  f.dirtyBytes = Buffer.from('new owner bytes\0after planning'); writeFileSync(join(f.lane, 'owned/edit.txt'), f.dirtyBytes);
  refusal('dirty', () => applyLaneAlignment(prepared)); unchanged(f);
});

test('a corrupted recovery journal fails closed and retains the original history and dirty bytes', t => {
  const f = fixture(t), prepared = prepareLaneAlignment(plan(f));
  writeFileSync(prepared.journalPath, '{corrupt journal');
  refusal('journal', () => plan(f)); unchanged(f); assert.equal(git(f.root, 'rev-parse', f.predecessor), f.head);
});

test('non-regular dirty objects and oversized dirty files refuse before checkout', async t => {
  for (const kind of ['symlink', 'oversized']) await t.test(kind, sub => {
    const f = fixture(sub), path = join(f.lane, 'owned/unsafe');
    if (kind === 'symlink') symlinkSync('edit.txt', path); else writeFileSync(path, Buffer.alloc(500_001));
    assert.throws(() => plan(f), /blocked-lane-alignment-(?:dirty|path)|worktree entry byte budget exceeded/u); unchanged(f);
    if (kind === 'symlink') assert.equal(lstatSync(path).isSymbolicLink(), true); else assert.equal(lstatSync(path).size, 500_001);
  });
});

test('an exact protected lockfile can use the bounded target allowance', t => {
  const f = fixture(t), path = 'incoming/generated-lock.json', content = Buffer.alloc(500_001, 0x61);
  write(f.root, path, content); f.target = commit(f.root, 'large protected lockfile');
  git(f.root, 'push', '--quiet', 'origin', 'main'); f.args.expectedTarget = f.target;
  const receipt = applyLaneAlignment(prepareLaneAlignment(plan(f)));
  assert.deepEqual(bytes(f.lane, receipt.head, path), content);
  assert.deepEqual(readFileSync(join(f.lane, path)), content);
});

test('alignment input rejects unknown keys instead of silently accepting a forged declaration', () => {
  const input = { schema: 'agentic-os/lane-alignment-input/v1', scope: 'successor', device: 'test', mission: '/tmp/mission.json', expectedHead: 'a'.repeat(40), expectedTarget: 'b'.repeat(40), stopped: true };
  assert.equal(validateLaneAlignmentInput(input).scope, input.scope);
  assert.throws(() => validateLaneAlignmentInput({ ...input, ref: 'refs/heads/main' }));
  assert.throws(() => validateLaneAlignmentInput({ ...input, stopped: 'true' }));
});

test('dedicated CLI reuses the native successor allocation and completes workflow binding; overlap has no effects', async t => {
  for (const mode of ['native completion', 'overlap refusal', 'interrupted START resume', 'reconciled completion', 'owner-updated cache completion', 'squash completion', 'squash interrupted START resume']) await t.test(mode, async sub => {
    const overlapping = mode === 'overlap refusal', squash = mode.startsWith('squash');
    const f = fixture(sub), policy = { protectedBranch: 'main', protectedRef: 'refs/remotes/origin/main' };
    const profile = createRepositoryProfile({ repository: WORKSPACE_OWNER, canonical: { localRef: 'refs/heads/main', remoteRef: policy.protectedRef }, adapters: { repository: { id: 'git', version: '1' }, provider: null } });
    enrollFixtureWorkspace(f.root);
    write(f.root, '.agentic-os.json', JSON.stringify(profile)); write(f.root, 'prd-tad-adr-mvp-gtm.md', '# Plan\n');
    write(f.root, '.gitignore', 'node_modules/\n'); write(f.root, 'native-owned.txt', 'native base\n'); commit(f.root); git(f.root, 'push', '--quiet', 'origin', 'main');
    ensureRepositoryTrust(f.root, profile, { allowCreate: true });
    const services = { out() {}, err() {}, projectCache: (record, cwd) => put(record, cwd), effectReceipt: (_operation, receipt) => receipt, remoteName: () => 'origin', requireCanonical: () => assert.equal(git(f.root, 'branch', '--show-current'), 'main') };
    assert.equal(await cmdStart(f.root, ['native-first', '--device=test-device', '--write=native-owned.txt', '--plan=prd-tad-adr-mvp-gtm.md', '--checkout-limit=1'], policy, profile, services), 0);
    const lane = lanePath('native-first', 'test-device', f.root), predecessor = 'agent/test-device/native-first';
    write(lane, 'native-owned.txt', 'published native UI\n'); const head = commit(lane); git(lane, 'push', '--quiet', 'origin', predecessor);
    const prior = get(predecessor, f.root); putExact({ ...prior, state: 'published', head, handoff: { schema: 'agentic-os-provider-handoff/v1', provider: 'github-gh' } }, prior, f.root);
    assert.equal(runPublishedLaneSuccessor({ cwd: lane, predecessorRef: predecessor, scope: 'native-next', explicitHead: head, remote: 'origin', protectedRef: policy.protectedRef, out() {} }), 0);
    write(lane, 'native-owned.txt', 'unfinished native owner\0bytes'); write(lane, 'node_modules/keep.bin', Buffer.from([0, 255, 1]));
    if (squash) git(f.root, 'merge', '--squash', predecessor);
    else write(f.root, overlapping ? 'native-owned.txt' : 'incoming/native-advance.txt', 'protected advance\n');
    const target = commit(f.root, squash ? 'protected native squash fixture' : 'fixture'); git(f.root, 'push', '--quiet', 'origin', 'main');
    if (squash) {
      assert.notEqual(target, head, 'native squash integration must differ from its predecessor');
      assert.equal(git(f.root, 'rev-parse', `${target}^{tree}`), git(f.root, 'rev-parse', `${head}^{tree}`));
    }
    let before = readSelectedWorkflow(f.root, profile.repository, { required: true }), reconciliation = null;
    const worktreeId = before.manifest.allocations[0].worktreeId;
    if (mode.startsWith('reconciled')) {
      const selectedPaths = ['native-owned.txt'], writeDigest = hash(JSON.stringify(selectedPaths));
      const allocation = { worktreeId, ref: predecessor, path: lane, baseRevision: prior.baseSha,
        headRevision: head, writeDigest, state: 'active', operation: 'readmit' };
      const initial = startWorkflow(f.root, profile.repository, { revision: head,
        planningPath: 'prd-tad-adr-mvp-gtm.md', worktreeId,
        execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } }, allocation }).manifest;
      before = readSelectedWorkflow(f.root, profile.repository, { input: initial, required: true });
      const member = before.members.find(row => row.child.context.worktreeId === allocation.worktreeId);
      const preservedRef = `refs/agentic-os/recovery/published-head/${'b'.repeat(24)}`;
      reconciliation = { schema: 'agentic-os/workflow-published-head-reconciliation/v1', base: 'refs/remotes/origin/main',
        baseSha: allocation.baseRevision, planDigest: 'c'.repeat(64), pr: 1, preservedRef,
        priorAllocationHead: allocation.headRevision, priorMemberRevision: member.child.source.revision,
        priorWriteDigest: allocation.writeDigest, selectedPaths, targetHead: allocation.headRevision,
        writeDigest };
      git(f.root, 'update-ref', preservedRef, allocation.headRevision);
      const reconciled = collectWorkflowValue(f.root, profile.repository, { ...before.manifest,
        members: before.members.map(row => ({ ...row.ref, file: row.path })),
        allocations: [{ ...allocation, headReconciliation: reconciliation }],
        previous: { file: before.path, digest: before.digest } }, join(f.root, 'reconciled-workflow-input.json'));
      before = readSelectedWorkflow(f.root, profile.repository, { input: reconciled.manifest, required: true });
    }
    const count = worktrees(f.root).length, cache = JSON.stringify(load(f.root));
    const input = join(dirname(f.root), 'alignment-input.json'); writeFileSync(input, JSON.stringify({ schema: 'agentic-os/lane-alignment-input/v1', scope: 'native-next', device: 'test-device', mission: before.path, expectedHead: head, expectedTarget: target, stopped: true }));
    const invoke = () => execFileSync(process.execPath, [fileURLToPath(new URL('../bin/agentic-os-lane-alignment.mjs', import.meta.url)), `--input=${input}`], { cwd: f.root, encoding: 'utf8', timeout: 30_000, maxBuffer: 1024 * 1024 });
    if (overlapping) {
      assert.throws(invoke, error => String(error.stderr).includes('blocked-lane-alignment-overlap'));
      assert.equal(git(lane, 'rev-parse', 'HEAD'), head); assert.equal(JSON.stringify(load(f.root)), cache);
      assert.equal(readSelectedWorkflow(f.root, profile.repository, { required: true }).digest, before.digest);
    } else {
      if (mode.endsWith('interrupted START resume')) {
        let receipt, caught;
        const lock = join(git(f.root, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'config.lock');
        const owner = { planLaneAlignment, prepareLaneAlignment, applyLaneAlignment(value) {
          receipt = applyLaneAlignment(value); writeFileSync(lock, 'fixture'); return receipt;
        } };
        const start = mission => cmdStart(f.root, ['native-next', '--device=test-device', `--mission=${mission}`, `--expected-head=${head}`, '--readmit'], policy, profile,
          { ...services, refresh: { expectedTarget: target, stopped: true, owner } });
        await assert.rejects(start(before.path), error => { caught = error; return true; });
        const candidate = receipt.head;
        assert.equal(caught.operationArtifacts.alignmentReceipt.head, receipt.head);
        assert.equal(caught.operationArtifacts.provisionReceipt, null);
        assert.equal(git(lane, 'rev-parse', 'HEAD'), receipt.head);
        assert.equal(readFileSync(join(lane, 'native-owned.txt'), 'utf8'), 'unfinished native owner\0bytes');
        const pending = readSelectedWorkflow(f.root, profile.repository, { required: true });
        assert.equal(pending.manifest.allocations.length, 1);
        assert.equal(pending.manifest.allocations[0].state, 'pending');
        assert.equal(pending.manifest.allocations[0].headRevision, receipt.head);
        if (reconciliation) {
          assert.equal(pending.members.find(row => row.child.context.worktreeId === worktreeId).child.source.revision, candidate);
          assert.deepEqual(pending.manifest.allocations[0].headReconciliation, reconciliation);
        }
        rmSync(lock); owner.applyLaneAlignment = applyLaneAlignment;
        assert.equal(await start(pending.path), 0); assert.equal(git(lane, 'rev-parse', 'HEAD'), candidate);
      } else if (mode === 'reconciled completion') {
        let pendingVerified = false;
        const owner = { planLaneAlignment, prepareLaneAlignment, applyLaneAlignment(value) {
          const pending = readSelectedWorkflow(f.root, profile.repository, { required: true });
          const row = pending.manifest.allocations[0], member = pending.members.find(item => item.child.context.worktreeId === worktreeId);
          assert.equal(row.state, 'pending'); assert.equal(row.headRevision, value.candidateHead);
          assert.equal(member.child.source.revision, value.candidateHead);
          assert.deepEqual(row.headReconciliation, reconciliation); pendingVerified = true;
          return applyLaneAlignment(value);
        } };
        assert.equal(await cmdStart(f.root, ['native-next', '--device=test-device', `--mission=${before.path}`,
          `--expected-head=${head}`, '--readmit'], policy, profile,
          { ...services, refresh: { expectedTarget: target, stopped: true, owner } }), 0);
        assert.equal(pendingVerified, true);
      } else if (mode === 'owner-updated cache completion') {
        const owner = { planLaneAlignment, prepareLaneAlignment, applyLaneAlignment(value) {
          const receipt = applyLaneAlignment(value), current = get('agent/test-device/native-next', f.root);
          putExact({ ...current, head: receipt.head, handoff: { schema: 'test-owner-handoff/v1', receipt: 'owner-applied' } }, current, f.root);
          return receipt;
        } };
        assert.equal(await cmdStart(f.root, ['native-next', '--device=test-device', `--mission=${before.path}`, `--expected-head=${head}`, '--readmit'], policy, profile,
          { ...services, refresh: { expectedTarget: target, stopped: true, owner } }), 0);
      } else invoke();
      const after = readSelectedWorkflow(f.root, profile.repository, { required: true });
      assert.equal(after.manifest.allocations.length, 1); assert.equal(after.manifest.allocations[0].path, lane);
      assert.equal(after.manifest.allocations[0].ref, 'agent/test-device/native-next');
      assert.equal(after.manifest.allocations[0].headRevision, git(lane, 'rev-parse', 'HEAD'));
      assert.equal(after.manifest.allocations[0].state, 'active');
      if (reconciliation) {
        assert.deepEqual(after.manifest.allocations[0].headReconciliation, reconciliation);
        assert.equal(after.members.find(row => row.child.context.worktreeId === worktreeId).child.source.revision, git(lane, 'rev-parse', 'HEAD'));
      }
      assert.equal(after.members[0].child.source.revision, git(lane, 'rev-parse', 'HEAD'));
      assert.notEqual(after.manifest.allocations[0].headRevision, head);
      assert.equal(get('agent/test-device/native-next', f.root).head, git(lane, 'rev-parse', 'HEAD'));
      if (mode === 'owner-updated cache completion') {
        const handoff = get('agent/test-device/native-next', f.root).handoff;
        assert.equal(handoff.schema, 'test-owner-handoff/v1'); assert.equal(handoff.receipt, 'owner-applied');
      }
      assert.deepEqual(git(lane, 'show', '-s', '--format=%P', 'HEAD').split(' '), [head, target]);
      if (squash) assert.equal(git(lane, 'rev-parse', 'HEAD^{tree}'), git(lane, 'rev-parse', `${head}^{tree}`));
      else assert.equal(readFileSync(join(lane, 'incoming/native-advance.txt'), 'utf8'), 'protected advance\n');
    }
    assert.equal(worktrees(f.root).length, count); assert.equal(git(f.root, 'rev-parse', predecessor), head);
    assert.equal(readFileSync(join(lane, 'native-owned.txt'), 'utf8'), 'unfinished native owner\0bytes');
    assert.deepEqual(readFileSync(join(lane, 'node_modules/keep.bin')), Buffer.from([0, 255, 1]));
    assert.equal(git(lane, 'diff', '--cached', '--name-only'), '');
  });
});

test('successor readmission binds a recovered allocation head and member atomically', async t => {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'lane-recovered-successor-'))), root = join(parent, 'repo'), remote = join(parent, 'remote.git'); mkdirSync(root);
  const priorGlobal = process.env.GIT_CONFIG_GLOBAL, priorSystem = process.env.GIT_CONFIG_NOSYSTEM;
  process.env.GIT_CONFIG_GLOBAL = join(parent, 'global-config'); process.env.GIT_CONFIG_NOSYSTEM = '1'; writeFileSync(process.env.GIT_CONFIG_GLOBAL, '');
  t.after(() => { if (priorGlobal === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = priorGlobal;
    if (priorSystem === undefined) delete process.env.GIT_CONFIG_NOSYSTEM; else process.env.GIT_CONFIG_NOSYSTEM = priorSystem;
    rmSync(parent, { recursive: true, force: true }); });
  git(root, 'init', '--quiet', '--initial-branch=main');
  for (const [key, value] of [['user.name', 'Fixture'], ['user.email', 'fixture@example.invalid'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.filemode', 'true']]) git(root, 'config', key, value);
  const policy = { protectedBranch: 'main', protectedRef: 'refs/remotes/origin/main' };
  const profile = createRepositoryProfile({ repository: WORKSPACE_OWNER, canonical: { localRef: 'refs/heads/main', remoteRef: policy.protectedRef }, adapters: { repository: { id: 'git', version: '1' }, provider: null } });
  enrollFixtureWorkspace(root);
  write(root, '.agentic-os.json', JSON.stringify(profile));
  write(root, 'prd-tad-adr-mvp-gtm.md', '---\ndoc_type: PRD-TAD-ADR-MVP-GTM\n---\n# Native plan\n');
  write(root, '.gitignore', 'node_modules/\n'); write(root, 'native-owned.txt', 'native base\n'); commit(root);
  git(root, 'init', '--quiet', '--bare', remote); git(root, 'remote', 'add', 'origin', remote); git(root, 'push', '--quiet', '-u', 'origin', 'main');
  ensureRepositoryTrust(root, profile, { allowCreate: true });
  const services = { out() {}, err() {}, projectCache: (record, cwd) => put(record, cwd), effectReceipt: (_operation, receipt) => receipt, remoteName: () => 'origin', requireCanonical: () => assert.equal(git(root, 'branch', '--show-current'), 'main') };
  assert.equal(await cmdStart(root, ['native-first', '--device=test-device', '--write=native-owned.txt', '--plan=prd-tad-adr-mvp-gtm.md', '--checkout-limit=1'], policy, profile, services), 0);
  const lane = lanePath('native-first', 'test-device', root), predecessor = 'agent/test-device/native-first';
  const baseHead = git(root, 'rev-parse', 'HEAD'), initial = readSelectedWorkflow(root, profile.repository, { required: true });
  const initialAllocation = initial.manifest.allocations[0];
  const pending = collectWorkflowValue(root, profile.repository, { ...initial.manifest,
    members: initial.members.map(row => ({ ...row.ref, file: row.path })),
    allocations: [{ ...initialAllocation, state: 'pending', operation: 'readmit', previousWriteDigest: initialAllocation.writeDigest }],
    previous: { file: initial.path, digest: initial.digest },
  }, join(root, 'workflow-input.json'));
  write(lane, 'native-owned.txt', 'published native UI\n'); const head = commit(lane);
  const pendingMission = readSelectedWorkflow(root, profile.repository, { input: pending.manifest, required: true });
  assert.equal(await cmdStart(root, ['native-first', '--device=test-device', '--write=native-owned.txt', `--mission=${pendingMission.path}`, `--expected-head=${head}`, '--readmit'], policy, profile, services), 0);
  const recovered = readSelectedWorkflow(root, profile.repository, { required: true });
  assert.equal(recovered.manifest.allocations[0].state, 'active'); assert.equal(recovered.manifest.allocations[0].recoveredFromHead, baseHead);
  const prior = get(predecessor, root);
  putExact({ ...prior, state: 'published', head, handoff: { schema: 'agentic-os-provider-handoff/v1', provider: 'github-gh' } }, prior, root);
  git(lane, 'push', '--quiet', 'origin', predecessor);
  assert.equal(runPublishedLaneSuccessor({ cwd: lane, predecessorRef: predecessor, scope: 'native-next', explicitHead: head,
    remote: 'origin', protectedRef: policy.protectedRef, out() {} }), 0);
  write(lane, 'native-owned.txt', 'recovered successor candidate\n'); const candidate = commit(lane);
  git(root, 'merge', '--squash', predecessor);
  const target = commit(root, 'protected squash of published predecessor'); git(root, 'push', '--quiet', 'origin', 'main');
  const mission = readSelectedWorkflow(root, profile.repository, { required: true });
  const alignedStart = () => cmdStart(root, ['native-next', '--device=test-device', `--mission=${mission.path}`,
    `--expected-head=${candidate}`, '--readmit'], policy, profile, { ...services, refresh: {
    expectedTarget: target, stopped: true, owner: { plan: planLaneAlignment, prepare: prepareLaneAlignment, apply: applyLaneAlignment },
  } });
  assert.equal(await alignedStart(), 0);
  const alignedHead = git(lane, 'rev-parse', 'HEAD'), alignedWorkflow = readSelectedWorkflow(root, profile.repository, { required: true });
  const allocation = alignedWorkflow.manifest.allocations[0];
  assert.equal(allocation.ref, 'agent/test-device/native-next'); assert.equal(allocation.predecessorRef, predecessor);
  assert.equal(allocation.recoveredFromHead, candidate);
  assert.deepEqual(git(lane, 'show', '-s', '--format=%P', 'HEAD').split(' '), [candidate, target]);
  assert.equal(alignedWorkflow.manifest.allocations[0].headRevision, alignedHead);
  assert.equal(alignedWorkflow.manifest.allocations[0].state, 'active');
  assert.equal(alignedWorkflow.members[0].child.source.revision, alignedHead);
  assert.equal(get('agent/test-device/native-next', root).head, alignedHead);
  assert.equal(git(root, 'rev-parse', predecessor), head);
});

test('alignment advances a recovered existing member and allocation atomically', async t => {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'lane-recovered-alignment-'))), root = join(parent, 'repo'), remote = join(parent, 'remote.git'); mkdirSync(root);
  const priorGlobal = process.env.GIT_CONFIG_GLOBAL, priorSystem = process.env.GIT_CONFIG_NOSYSTEM;
  process.env.GIT_CONFIG_GLOBAL = join(parent, 'global-config'); process.env.GIT_CONFIG_NOSYSTEM = '1'; writeFileSync(process.env.GIT_CONFIG_GLOBAL, '');
  t.after(() => { if (priorGlobal === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = priorGlobal;
    if (priorSystem === undefined) delete process.env.GIT_CONFIG_NOSYSTEM; else process.env.GIT_CONFIG_NOSYSTEM = priorSystem;
    rmSync(parent, { recursive: true, force: true }); });
  git(root, 'init', '--quiet', '--initial-branch=main');
  for (const [key, value] of [['user.name', 'Fixture'], ['user.email', 'fixture@example.invalid'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.filemode', 'true']]) git(root, 'config', key, value);
  const policy = { protectedBranch: 'main', protectedRef: 'refs/remotes/origin/main' };
  const profile = createRepositoryProfile({ repository: WORKSPACE_OWNER, canonical: { localRef: 'refs/heads/main', remoteRef: policy.protectedRef }, adapters: { repository: { id: 'git', version: '1' }, provider: null } });
  enrollFixtureWorkspace(root);
  write(root, '.agentic-os.json', JSON.stringify(profile)); write(root, 'prd-tad-adr-mvp-gtm.md', '# Native plan\n');
  write(root, '.gitignore', 'node_modules/\n'); write(root, 'native-owned.txt', 'native base\n'); commit(root);
  git(root, 'init', '--quiet', '--bare', remote); git(root, 'remote', 'add', 'origin', remote); git(root, 'push', '--quiet', '-u', 'origin', 'main');
  ensureRepositoryTrust(root, profile, { allowCreate: true });
  const services = { out() {}, err() {}, projectCache: (record, cwd) => put(record, cwd), effectReceipt: (_operation, receipt) => receipt, remoteName: () => 'origin', requireCanonical: () => assert.equal(git(root, 'branch', '--show-current'), 'main') };
  assert.equal(await cmdStart(root, ['recovered-alignment', '--device=test-device', '--write=native-owned.txt', '--plan=prd-tad-adr-mvp-gtm.md', '--checkout-limit=1'], policy, profile, services), 0);
  const lane = lanePath('recovered-alignment', 'test-device', root), ref = 'agent/test-device/recovered-alignment';
  const initial = readSelectedWorkflow(root, profile.repository, { required: true }), oldHead = initial.manifest.allocations[0].headRevision;
  const pending = collectWorkflowValue(root, profile.repository, { ...initial.manifest,
    members: initial.members.map(row => ({ ...row.ref, file: row.path })),
    allocations: [{ ...initial.manifest.allocations[0], state: 'pending', operation: 'readmit', previousWriteDigest: initial.manifest.allocations[0].writeDigest }],
    previous: { file: initial.path, digest: initial.digest },
  }, join(root, 'workflow-input.json'));
  write(lane, 'native-owned.txt', 'recovered candidate\n'); const head = commit(lane);
  assert.equal(await cmdStart(root, ['recovered-alignment', '--device=test-device', '--write=native-owned.txt', `--mission=${pending.manifest}`, `--expected-head=${head}`, '--readmit'], policy, profile, services), 0);
  assert.equal(readSelectedWorkflow(root, profile.repository, { required: true }).manifest.allocations[0].recoveredFromHead, oldHead);
  write(root, 'incoming.txt', 'protected advance\n'); const target = commit(root); git(root, 'push', '--quiet', 'origin', 'main');
  const mission = readSelectedWorkflow(root, profile.repository, { required: true });
  assert.equal(await cmdStart(root, ['recovered-alignment', '--device=test-device', `--mission=${mission.path}`, `--expected-head=${head}`, '--readmit'], policy, profile, { ...services, refresh: {
    expectedTarget: target, stopped: true, owner: { plan: planLaneAlignment, prepare: prepareLaneAlignment, apply: applyLaneAlignment },
  } }), 0);
  const aligned = readSelectedWorkflow(root, profile.repository, { required: true }), alignedHead = git(lane, 'rev-parse', 'HEAD');
  assert.equal(aligned.manifest.allocations[0].headRevision, alignedHead);
  assert.equal(aligned.manifest.allocations[0].recoveredFromHead, oldHead);
  assert.equal(aligned.members[0].child.source.revision, alignedHead);
  assert.equal(get(ref, root).head, alignedHead);
});

function squashFixture(t) {
  const f = fixture(t, undefined, true);
  write(f.lane, 'legacy.txt', 'later committed toolbar behavior\n');
  git(f.lane, 'add', '--', 'legacy.txt'); git(f.lane, 'commit', '--quiet', '-m', 'later edit');
  f.head = git(f.lane, 'rev-parse', 'HEAD'); f.args.expectedHead = f.head;
  write(f.lane, 'legacy.txt', Buffer.from('later dirty toolbar\0bytes'));
  return f;
}

test('squash-equivalent native predecessor preserves later committed and dirty overlap through preparation and replay', t => {
  const f = squashFixture(t), before = git(f.lane, 'status', '--porcelain'), beforeTree = git(f.lane, 'rev-parse', 'HEAD^{tree}');
  const observed = plan(f); assert.equal(observed.squashPredecessor.head, f.prior.head);
  const prepared = prepareLaneAlignment(observed); unchanged(f);
  assert.equal(git(f.lane, 'status', '--porcelain'), before);
  const receipt = applyLaneAlignment(plan(f)); unchanged(f, receipt.head);
  assert.equal(git(f.lane, 'rev-parse', 'HEAD^{tree}'), beforeTree);
  assert.equal(git(f.lane, 'status', '--porcelain'), before);
  assert.equal(git(f.lane, 'show', '-s', '--format=%P', 'HEAD'), `${f.head} ${f.target}`);
  assert.deepEqual(readFileSync(join(f.lane, 'legacy.txt')), Buffer.from('later dirty toolbar\0bytes'));
  assert.equal(git(f.root, 'rev-parse', f.predecessor), f.prior.head);
  assert.equal(receipt.head, prepared.candidateHead);
  assert.equal(applyLaneAlignment(plan(f)).resumed, true);
});

test('squash-equivalent successor accepts a stale predecessor cache head only when it is integrated', t => {
  const f = squashFixture(t), previous = get(f.predecessor, f.root), beforeTree = git(f.lane, 'rev-parse', 'HEAD^{tree}');
  const staleHead = git(f.root, 'commit-tree', `${f.prior.head}^{tree}`, '-p', f.prior.baseSha, '-m', 'stale published head');
  putExact({ ...previous, head: staleHead }, previous, f.root);
  const observed = plan(f);
  assert.equal(observed.squashPredecessor.head, f.prior.head);
  assert.equal(get(f.predecessor, f.root).head, staleHead, 'planning observes but does not rewrite the predecessor cache');
  const receipt = applyLaneAlignment(prepareLaneAlignment(observed));
  assert.equal(receipt.targetHead, f.target);
  assert.equal(git(f.lane, 'rev-parse', 'HEAD^{tree}'), beforeTree);
  assert.equal(get(f.predecessor, f.root).head, staleHead);
});

test('squash-equivalent successor rejects an unintegrated stale predecessor cache head', t => {
  const f = squashFixture(t), previous = get(f.predecessor, f.root);
  const staleHead = git(f.root, 'commit-tree', `${f.prior.baseSha}^{tree}`, '-p', f.prior.baseSha, '-m', 'unintegrated stale head');
  putExact({ ...previous, head: staleHead }, previous, f.root);
  refusal('overlap', () => plan(f));
  unchanged(f);
});

test('squash equivalence refuses missing or wrong native lineage, nonancestor and changed protected tree or mode', async t => {
  for (const kind of ['missing', 'wrong-head', 'foreign-worktree', 'nonancestor', 'tree', 'mode']) await t.test(kind, sub => {
    const f = squashFixture(sub), current = get(f.ref, f.root);
    if (kind === 'missing') { const next = { ...current }; delete next.handoff; putExact(next, current, f.root); }
    if (kind === 'wrong-head') putExact({ ...current, handoff: { ...current.handoff, predecessorHead: f.target } }, current, f.root);
    if (kind === 'foreign-worktree') putExact({ ...current, worktree: f.root }, current, f.root);
    if (kind === 'nonancestor') {
      const other = git(f.root, 'commit-tree', `${f.target}^{tree}`, '-m', 'unrelated predecessor');
      git(f.root, 'update-ref', `refs/heads/${f.predecessor}`, other);
      git(f.root, 'push', '--quiet', '--force', 'origin', f.predecessor);
      put({ ...f.prior, head: other }, f.root);
      putExact({ ...current, handoff: { ...current.handoff, predecessorHead: other } }, current, f.root);
    }
    if (kind === 'tree' || kind === 'mode') {
      if (kind === 'tree') write(f.root, 'legacy.txt', 'different protected content\n');
      else chmodSync(join(f.root, 'owned/tool.sh'), 0o644);
      f.target = commit(f.root); git(f.root, 'push', '--quiet', 'origin', 'main'); f.args.expectedTarget = f.target;
    }
    refusal('overlap', () => plan(f)); unchanged(f);
  });
});

test('retired predecessor refs do not break exact squash lineage; successor lineage remains rechecked', async t => {
  for (const phase of ['prepare', 'apply', 'replay']) for (const drift of ['local', 'remote', 'lineage']) await t.test(`${phase}-${drift}`, sub => {
    const f = squashFixture(sub); let value = plan(f), expected = f.head;
    if (phase !== 'prepare') value = prepareLaneAlignment(value);
    if (phase === 'replay') expected = applyLaneAlignment(value).head;
    if (drift === 'local') git(f.root, 'update-ref', '-d', `refs/heads/${f.predecessor}`);
    if (drift === 'remote') git(f.root, 'push', '--quiet', 'origin', `:refs/heads/${f.predecessor}`);
    if (drift === 'lineage') { const prior = get(f.ref, f.root), next = { ...prior }; delete next.handoff; putExact(next, prior, f.root); }
    const effect = phase === 'prepare' ? () => prepareLaneAlignment(value) : phase === 'apply' ? () => applyLaneAlignment(value) : () => plan(f);
    if (drift === 'lineage') assert.throws(effect, /blocked-lane-alignment-(?:squash-lineage|journal)/u);
    else {
      let applied; assert.doesNotThrow(() => { applied = effect(); });
      if (phase === 'apply') expected = applied.head;
    }
    unchanged(f, expected);
  });
});


test('a failure after the squash ancestry CAS reports retained effects and preserves new dirty bytes', t => {
  const f = squashFixture(t), prepared = prepareLaneAlignment(plan(f)), hooks = join(dirname(f.root), 'test-hooks');
  write(hooks, 'reference-transaction', `#!/bin/sh
[ "$1" = committed ] || exit 0
while read old new ref; do
  if [ "$ref" = refs/heads/${f.ref} ]; then
    printf 'post-CAS owner edit' > '${f.lane}/owned/edit.txt'
  fi
done
`, 0o755);
  git(f.root, 'config', 'core.hooksPath', hooks);
  assert.throws(() => applyLaneAlignment(prepared), error => {
    assert.equal(error.retainedOperation, true);
    assert.equal(error.operationArtifacts.refPublished, true);
    assert.equal(error.operationArtifacts.candidateHead, prepared.candidateHead);
    assert.equal(error.operationArtifacts.targetHead, f.target);
    return error.reason === 'blocked-lane-alignment-dirty';
  });
  assert.equal(git(f.lane, 'rev-parse', 'HEAD'), prepared.candidateHead);
  assert.equal(readFileSync(join(f.lane, 'owned/edit.txt'), 'utf8'), 'post-CAS owner edit');
  assert.equal(existsSync(prepared.journalPath), true);
});


test('prepared squash recovery rechecks the protected target before returning retained pins', t => {
  const f = squashFixture(t), prepared = prepareLaneAlignment(plan(f));
  write(f.root, 'later-protected.txt', 'protected advanced\n'); commit(f.root); git(f.root, 'push', '--quiet', 'origin', 'main');
  refusal('target', () => prepareLaneAlignment(prepared)); unchanged(f);
});

test('selected-source recovery replaces a legacy marker atomically with its exact transplant proof', t => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'workflow-legacy-source-recovery-'))), root = join(base, 'repo'); mkdirSync(root);
  t.after(() => rmSync(base, { recursive: true, force: true }));
  git(root, 'init', '-b', 'main'); git(root, 'config', 'user.name', 'Test'); git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'commit.gpgsign', 'false');
  const planningPath = 'native-prd-tad-adr-mvp-gtm.md';
  write(root, planningPath, '# Recovery plan\n'); write(root, 'source.txt', 'source base\n'); write(root, 'target.txt', 'target base\n');
  const workflowBase = commit(root, 'base'), remote = join(base, 'remote.git');
  git(root, 'init', '--bare', remote); git(root, 'remote', 'add', 'origin', remote); git(root, 'push', '-u', 'origin', 'main'); git(root, 'fetch', 'origin');
  git(root, 'switch', '-c', 'legacy-recovery'); write(root, 'legacy.txt', 'old recovery marker\n');
  const markerHead = commit(root, 'legacy marker'); write(root, 'stale.txt', 'prior allocation\n');
  const priorHead = commit(root, 'prior allocation'), sourceBase = priorHead;
  const ref = 'agent/device/transplant', lane = join(base, 'lane'); git(root, 'worktree', 'add', '-b', ref, lane, sourceBase);
  write(lane, 'source.txt', 'selected source change\n'); const sourceHead = commit(lane, 'selected source');
  git(root, 'switch', 'main'); write(root, 'target.txt', 'protected target change\n');
  const targetHead = commit(root, 'protected target'); git(root, 'push', 'origin', 'main'); git(root, 'fetch', 'origin');
  const repository = 'github.com/example/recovery', worktreeId = 'device--transplant', path = realpathSync(lane);
  const started = startWorkflow(root, repository, { revision: markerHead, planningPath, worktreeId,
    execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } } });
  const selected = () => readSelectedWorkflow(root, repository, { required: true });
  const collect = patch => { const current = selected(); return collectWorkflowValue(root, repository,
    { ...current.manifest, ...patch, previous: { file: current.path, digest: current.digest } }, join(base, '.workspace', 'workflow-input.json')); };
  const paths = ['source.txt'], writeDigest = hash(JSON.stringify(paths));
  const initial = { worktreeId, ref, path, baseRevision: workflowBase, headRevision: markerHead,
    writeDigest, previousWriteDigest: 'a'.repeat(64), state: 'pending', operation: 'readmit' };
  collect({ allocations: [initial] });
  const legacyActive = { ...initial, headRevision: priorHead, recoveredFromHead: markerHead, state: 'active' }; delete legacyActive.previousWriteDigest;
  const oldChild = selected().members[0].child;
  const activeChild = collectWorkflowValue(root, repository, { ...oldChild,
    source: { ...oldChild.source, revision: priorHead, tree: git(root, 'rev-parse', `${priorHead}^{tree}`) } }, join(base, 'active-member.json'));
  collect({ members: [{ id: worktreeId, file: activeChild.manifest, digest: activeChild.digest }], allocations: [legacyActive] });
  const pending = { ...legacyActive, state: 'pending', previousWriteDigest: legacyActive.writeDigest };
  collect({ allocations: [pending] });
  const laneRecord = { ref, device: 'device', scope: 'transplant', state: 'active', base: 'refs/remotes/origin/main', baseSha: sourceBase,
    worktree: path, pr: null, createdAt: new Date(0).toISOString(), writePaths: paths };
  put(laneRecord, root);
  const plan = prepareSelectedSourceTransplant(planSelectedSourceTransplant({ cwd: path, ref, expectedHead: sourceHead,
    expectedBase: sourceBase, targetRef: 'refs/remotes/origin/main', expectedTarget: targetHead, selectedPaths: paths, stopped: true }));
  assert.equal(plan.recordHead, null);
  putExact({ ...laneRecord, head: sourceHead }, laneRecord, root);
  const receipt = applySelectedSourceTransplant(plan), priorMember = selected().members[0].child;
  const candidateMember = collectWorkflowValue(root, repository, { ...priorMember,
    source: { ...priorMember.source, revision: receipt.head, tree: git(root, 'rev-parse', `${receipt.head}^{tree}`) } }, join(base, 'candidate-member.json'));
  const recovery = { schema: 'agentic-os/workflow-selected-source-recovery/v1', priorAllocationHead: priorHead,
    sourceHead, sourceBase, targetHead, selectedPaths: paths, planDigest: plan.digest };
  const completed = { ...pending, headRevision: receipt.head, state: 'active', selectedSourceRecovery: recovery };
  delete completed.previousWriteDigest; delete completed.recoveredFromHead;
  assert.notEqual(git(root, 'merge-base', markerHead, receipt.head), markerHead,
    'the legacy recovery marker is not an ancestor of the selected-source candidate');
  collect({ members: [{ id: worktreeId, file: candidateMember.manifest, digest: candidateMember.digest }], allocations: [completed] });
  assert.equal(selected().manifest.allocations[0].selectedSourceRecovery.planDigest, plan.digest);
  assert.equal(Object.hasOwn(selected().manifest.allocations[0], 'recoveredFromHead'), false);
  assert.equal(selected().members[0].child.source.revision, receipt.head);
  assert.equal(started.selected, true);
});
