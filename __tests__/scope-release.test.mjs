import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReservationScopeReleasePlan, applyReservationScopeRelease, runReservationScopeRelease } from '../src/patch-identity.mjs';
import * as laneRecords from '../src/lane-records.mjs';
import { assertDisjointReservation } from '../src/worktree.mjs';

function fixture(t, { state = 'published', pr = 17, changedReservedPath = false, addedReservedPath = false,
  unmountedPublished = false, localRefDrift = false, releasedOnlyScope = false } = {}) {
  const parent = mkdtempSync(join(tmpdir(), 'agentic-os-scope-release-'));
  const root = join(parent, 'repo'), lanePath = join(parent, 'lane'), originPath = join(parent, 'origin.git');
  mkdirSync(root);
  const run = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  run(['init', '--bare', '--quiet', originPath], parent);
  run(['init', '--quiet', '--initial-branch=main']);
  run(['config', 'user.email', 'test@example.invalid']);
  run(['config', 'user.name', 'ADLC Test']);
  run(['remote', 'add', 'origin', originPath]);
  mkdirSync(join(root, 'canvas', 'src'), { recursive: true });
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'canvas', 'src', 'App.tsx'), 'export const value = 1;\n');
  writeFileSync(join(root, 'docs', 'base.md'), 'base\n');
  run(['add', '.']);
  run(['commit', '--quiet', '--message', 'base']);
  const base = run(['rev-parse', 'HEAD']);
  run(['push', '--quiet', 'origin', 'main']);
  run(['update-ref', 'refs/remotes/origin/main', base]);
  const ref = 'agent/device-0232231d4a19/commerce-data-view-embed';
  run(['worktree', 'add', '--quiet', '-b', ref, lanePath, base]);
  if (changedReservedPath) writeFileSync(join(lanePath, 'canvas', 'src', 'App.tsx'), 'export const value = 2;\n');
  const addedPath = 'canvas/src/AddedReservation.ts';
  if (addedReservedPath) writeFileSync(join(lanePath, addedPath), 'export const added = true;\n');
  if (!releasedOnlyScope) writeFileSync(join(lanePath, 'docs', 'commerce.md'), 'commerce reservation\n');
  run(['add', '.'], lanePath);
  run(['commit', '--quiet', '--message', 'published candidate'], lanePath);
  const head = run(['rev-parse', 'HEAD'], lanePath);
  run(['push', '--quiet', 'origin', `refs/heads/${ref}`], lanePath);
  run(['update-ref', `refs/remotes/origin/${ref}`, head]);
  laneRecords.put({ ref, device: 'device-0232231d4a19', scope: 'commerce-data-view-embed',
    state, base: 'refs/remotes/origin/main', baseSha: base,
    worktree: lanePath, pr, createdAt: new Date(0).toISOString(),
    head: state === 'published' ? head : base,
    writePaths: ['canvas/src/App.tsx', ...(addedReservedPath ? [addedPath] : []),
      ...(!releasedOnlyScope ? ['docs/commerce.md'] : [])] }, lanePath);
  if (localRefDrift) {
    writeFileSync(join(lanePath, 'docs', 'local-successor.md'), 'retained local successor\n');
    run(['add', 'docs/local-successor.md'], lanePath);
    run(['commit', '--quiet', '--message', 'local ref advance'], lanePath);
  }
  if (unmountedPublished) run(['worktree', 'remove', '--force', lanePath]);
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  return { root, lanePath, originPath, ref, run, addedPath,
    localRefHead: run(['rev-parse', `refs/heads/${ref}`]) };
}

const request = (s) => ({ cwd: s.root, ref: s.ref, path: 'canvas/src/App.tsx',
  protectedBranch: 'main', protectedRef: 'refs/remotes/origin/main' });

test('release removes only the exact equal-byte claim and returns a retained receipt', (t) => {
  const s = fixture(t), plan = createReservationScopeReleasePlan(request(s));
  assert.equal(plan.authorizesEffects, false);
  assert.deepEqual(plan.resultingWritePaths, ['docs/commerce.md']);
  const receipt = applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.effectsRetained, true);
  assert.equal(receipt.branchBytesChanged, false);
  assert.equal(receipt.worktreeBytesChanged, false);
  assert.equal(receipt.retainedAuthoredBytes, false);
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths, ['docs/commerce.md']);
  assert.equal(s.run(['rev-parse', s.ref]), plan.laneHead);
  assert.equal(s.run(['rev-parse', 'HEAD'], s.lanePath), plan.laneHead);
  assert.equal(s.run(['status', '--porcelain=v1', '--untracked-files=all'], s.lanePath), '');
});

test('release retains exact authored bytes and frees only the handoff path for a successor reservation', (t) => {
  const s = fixture(t, { changedReservedPath: true }), plan = createReservationScopeReleasePlan(request(s));
  assert.equal(plan.retainedPathEvidence.bytesDiffer, true);
  assert.throws(() => assertDisjointReservation({ cwd: s.root,
    ref: 'agent/device-0232231d4a19/sequence-import-publication-race', writePaths: ['canvas/src/App.tsx'],
    protectedRef: 'refs/remotes/origin/main', records: laneRecords.load(s.root).lanes }),
  { reason: 'blocked-write-scope-overlap' });
  const receipt = applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.retainedAuthoredBytes, true);
  assert.equal(receipt.retainedPathEvidence.lanePathEntry.oid, plan.pathEntry.oid);
  const record = laneRecords.get(s.ref, s.root);
  assert.equal(record.handoff.reservationPathReleases[0].path, 'canvas/src/App.tsx');
  assertDisjointReservation({ cwd: s.root,
    ref: 'agent/device-0232231d4a19/sequence-import-publication-race', writePaths: ['canvas/src/App.tsx'],
    protectedRef: 'refs/remotes/origin/main', records: laneRecords.load(s.root).lanes });
  assert.throws(() => assertDisjointReservation({ cwd: s.root,
    ref: 'agent/device-0232231d4a19/sequence-import-publication-race', writePaths: ['canvas/src'],
    protectedRef: 'refs/remotes/origin/main', records: laneRecords.load(s.root).lanes }),
  { reason: 'blocked-write-scope-overlap' });
  assert.equal(s.run(['show', `${s.ref}:canvas/src/App.tsx`]), 'export const value = 2;');
});

test('release retains an added lane file when the protected tree has no entry', (t) => {
  const s = fixture(t, { addedReservedPath: true });
  const plan = createReservationScopeReleasePlan({ ...request(s), path: s.addedPath });
  assert.equal(plan.protectedPathEntry, null);
  assert.equal(plan.retainedPathEvidence.bytesDiffer, true);
  const receipt = applyReservationScopeRelease({ ...request(s), path: s.addedPath, plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.retainedAuthoredBytes, true);
  assert.equal(receipt.retainedPathEvidence.lanePathEntry.oid, plan.pathEntry.oid);
  assert.equal(receipt.retainedPathEvidence.protectedPathEntry, null);
  assertDisjointReservation({ cwd: s.root,
    ref: 'agent/device-0232231d4a19/sequence-import-publication-race', writePaths: [s.addedPath],
    protectedRef: 'refs/remotes/origin/main', records: laneRecords.load(s.root).lanes });
  assert.equal(s.run(['show', `${s.ref}:${s.addedPath}`]), 'export const added = true;');
});

test('a fully released integrated lane no longer blocks its exact path from readmission', (t) => {
  const s = fixture(t, { changedReservedPath: true, releasedOnlyScope: true });
  const plan = createReservationScopeReleasePlan(request(s));
  const receipt = applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  const record = laneRecords.get(s.ref, s.root);
  assert.equal(receipt.resultingLaneState, 'integrated');
  assert.deepEqual(record.writePaths, []);
  assert.equal(record.handoff.reservationPathReleases[0].path, 'canvas/src/App.tsx');
  assert.doesNotThrow(() => assertDisjointReservation({ cwd: s.root,
    ref: 'agent/device-0232231d4a19/sequence-import-publication-race', writePaths: ['canvas/src/App.tsx'],
    protectedRef: 'refs/remotes/origin/main', records: laneRecords.load(s.root).lanes }));
});

test('active unpublished lane releases a clean claim without adopting its candidate head', (t) => {
  const s = fixture(t, { state: 'active', pr: null }), plan = createReservationScopeReleasePlan(request(s));
  assert.equal(plan.laneState, 'active'); assert.notEqual(plan.laneRecordHead, plan.laneHead);
  const receipt = applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.laneState, 'active');
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths, ['docs/commerce.md']);
  assert.equal(s.run(['rev-parse', 'HEAD'], s.lanePath), plan.laneHead);
});

test('published unmounted projections release an exact remote-backed claim without touching a worktree', (t) => {
  const s = fixture(t, { unmountedPublished: true }), plan = createReservationScopeReleasePlan(request(s));
  assert.equal(plan.laneProjection, 'unmounted-published');
  assert.equal(plan.laneWorktree, s.lanePath);
  assert.equal(plan.laneLocalRefHead, plan.laneHead);
  const receipt = applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.worktreeBytesChanged, false);
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths, ['docs/commerce.md']);
  assert.equal(s.run(['rev-parse', `refs/remotes/origin/${s.ref}`]), plan.laneHead);
});

test('unmounted published claim releases when live remote matches the record and local ref is a retained descendant', (t) => {
  const s = fixture(t, { unmountedPublished: true, localRefDrift: true });
  const plan = createReservationScopeReleasePlan(request(s));
  assert.equal(plan.laneProjection, 'unmounted-published-ref-drift');
  assert.equal(plan.laneHead, plan.laneRecordHead);
  assert.equal(plan.laneRemoteHead, plan.laneRecordHead);
  assert.equal(plan.laneLocalRefHead, s.localRefHead);
  assert.notEqual(plan.laneLocalRefHead, plan.laneHead);
  const receipt = applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.branchBytesChanged, false);
  assert.equal(receipt.worktreeBytesChanged, false);
  assert.equal(receipt.laneLocalRefHead, s.localRefHead);
  assert.equal(receipt.laneRemoteHead, plan.laneRecordHead);
  assert.equal(s.run(['rev-parse', `refs/heads/${s.ref}`]), s.localRefHead);
  assert.equal(s.run(['--git-dir', s.originPath, 'rev-parse', `refs/heads/${s.ref}`]), plan.laneRecordHead);
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths, ['docs/commerce.md']);
});

test('local ref drift without exact remote identity does not release the claim', (t) => {
  const s = fixture(t, { unmountedPublished: true, localRefDrift: true });
  const plan = createReservationScopeReleasePlan(request(s));
  s.run(['push', '--quiet', 'origin', `refs/heads/${s.ref}`]);
  assert.throws(() => applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true }),
  { reason: 'blocked-reservation-remote-drift' });
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths,
    ['canvas/src/App.tsx', 'docs/commerce.md']);
  assert.equal(s.run(['rev-parse', `refs/heads/${s.ref}`]), s.localRefHead);
});

test('unrelated lane-cache updates do not stale an exact path-bound plan', (t) => {
  const s = fixture(t), plan = createReservationScopeReleasePlan(request(s));
  const prior = laneRecords.get(s.ref, s.root);
  laneRecords.put({ ...prior, ref: 'agent/device-0232231d4a19/unrelated-lane',
    scope: 'unrelated-lane', writePaths: ['docs/unrelated.md'] }, s.root);
  const receipt = applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.pathReleased, 'canvas/src/App.tsx');
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths, ['docs/commerce.md']);
  assert.deepEqual(laneRecords.get('agent/device-0232231d4a19/unrelated-lane', s.root).writePaths,
    ['docs/unrelated.md']);
});

test('unmounted published local ref drift must descend from the recorded head', (t) => {
  const s = fixture(t, { unmountedPublished: true, localRefDrift: true });
  const tree = s.run(['rev-parse', `refs/heads/${s.ref}^{tree}`]);
  const unrelated = s.run(['commit-tree', tree, '-m', 'unrelated ref']);
  s.run(['update-ref', `refs/heads/${s.ref}`, unrelated]);
  assert.throws(() => createReservationScopeReleasePlan(request(s)),
    { reason: 'blocked-lane-identity-drift' });
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths,
    ['canvas/src/App.tsx', 'docs/commerce.md']);
});

test('mounted published local ref drift remains blocked', (t) => {
  const s = fixture(t, { localRefDrift: true });
  assert.throws(() => createReservationScopeReleasePlan(request(s)),
    { reason: 'blocked-lane-identity-drift' });
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths,
    ['canvas/src/App.tsx', 'docs/commerce.md']);
  assert.equal(s.run(['rev-parse', 'HEAD'], s.lanePath), s.localRefHead);
});

test('changed reserved bytes stale the plan and preserve the claim', (t) => {
  const s = fixture(t), plan = createReservationScopeReleasePlan(request(s));
  writeFileSync(join(s.lanePath, 'canvas', 'src', 'App.tsx'), 'unpublished edit\n');
  assert.throws(() => applyReservationScopeRelease({ ...request(s), plan,
    authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true }),
  { reason: 'blocked-reservation-path-dirty' });
  assert.deepEqual(laneRecords.get(s.ref, s.root).writePaths,
    ['canvas/src/App.tsx', 'docs/commerce.md']);
});

test('arguments require digest authorization, exact path, and stopped state', async () => {
  const { validateCommandArguments } = await import('../bin/agentic-os-argv.mjs');
  assert.equal(validateCommandArguments('release-common', ['scope-release', 'plan', '--ref=agent/device-0232231d4a19/commerce-data-view-embed', '--path=canvas/src/App.tsx']), null);
  assert.match(validateCommandArguments('release-common', ['scope-release', 'apply', '--plan=x', '--authorize=x']), /missing --stopped/);
});

test('scope-release CLI accepts a bounded claim inventory larger than the former reader limit', (t) => {
  const s = fixture(t, { state: 'active', pr: null });
  for (let index = 0; index < 28; index += 1) {
    laneRecords.put({
      ref: `agent/device-0232231d4a19/claim-inventory-${index}`,
      device: 'device-0232231d4a19', scope: `claim-inventory-${index}`,
      state: 'published', base: 'refs/remotes/origin/main', baseSha: s.run(['rev-parse', 'main']),
      worktree: `/retained/claim-inventory-${index}`, pr: index + 100,
      createdAt: new Date(0).toISOString(), head: s.run(['rev-parse', 'main']),
      writePaths: ['canvas/src/App.tsx', `docs/${'x'.repeat(2_400)}-${index}.md`],
    }, s.root);
  }
  const plan = createReservationScopeReleasePlan(request(s));
  const bytes = Buffer.byteLength(JSON.stringify(plan));
  assert.equal(plan.exactClaims.count, 29);
  assert.match(plan.exactClaims.digest, /^[a-f0-9]{64}$/u);
  assert.ok(bytes <= 65_536);
  const planPath = join(s.root, 'scope-release-plan.json');
  writeFileSync(planPath, JSON.stringify(plan));
  const lines = [];
  assert.equal(runReservationScopeRelease(s.root, [
    'apply', `--plan=${planPath}`, `--authorize=agentic-os:scope-release:${plan.planDigest}`, '--stopped',
  ], { protectedBranch: 'main', protectedRef: 'refs/remotes/origin/main' }, line => lines.push(line)), 0);
  assert.equal(JSON.parse(lines[0]).pathReleased, 'canvas/src/App.tsx');
});
