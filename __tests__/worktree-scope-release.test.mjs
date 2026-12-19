import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReservationScopeReleasePlan, applyReservationScopeRelease } from '../src/patch-identity.mjs';
import * as laneRecords from '../src/lane-records.mjs';
import { assertDisjointReservation } from '../src/worktree.mjs';

function fixture(t) {
  const parent = mkdtempSync(join(tmpdir(), 'agentic-os-active-release-'));
  const root = join(parent, 'repo'), lane = join(parent, 'lane');
  mkdirSync(root);
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const git = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git(['init', '--quiet', '--initial-branch=main']);
  git(['config', 'user.email', 'test@example.invalid']);
  git(['config', 'user.name', 'ADLC Test']);
  writeFileSync(join(root, 'one.md'), 'one\n');
  writeFileSync(join(root, 'two.md'), 'two\n');
  git(['add', '.']);
  git(['commit', '--quiet', '--message', 'base']);
  const base = git(['rev-parse', 'HEAD']);
  git(['update-ref', 'refs/remotes/origin/main', base]);
  const ref = 'agent/device-0232231d4a19/released-scope';
  git(['worktree', 'add', '--quiet', '-b', ref, lane, base]);
  laneRecords.put({ ref, state: 'active', base: 'refs/remotes/origin/main', baseSha: base,
    worktree: lane, pr: null, writePaths: ['one.md', 'two.md'] }, root);
  for (const path of ['one.md', 'two.md']) {
    const request = { cwd: root, ref, path, protectedBranch: 'main', protectedRef: 'refs/remotes/origin/main' };
    const plan = createReservationScopeReleasePlan(request);
    applyReservationScopeRelease({ ...request, plan, authorization: `agentic-os:scope-release:${plan.planDigest}`, stopped: true });
  }
  const check = () => assertDisjointReservation({ cwd: root,
    ref: 'agent/device-0232231d4a19/next-scope', writePaths: ['one.md'],
    protectedRef: 'refs/remotes/origin/main', records: laneRecords.load(root).lanes });
  return { root, lane, ref, check, git };
}

test('a fully released clean unpublished lane permits a new reservation', t => {
  const s = fixture(t);
  assert.equal(laneRecords.get(s.ref, s.root).state, 'active');
  assert.doesNotThrow(s.check);
});

test('protected changes do not revive an unchanged released claim', t => {
  const s = fixture(t);
  writeFileSync(join(s.root, 'one.md'), 'new protected bytes\n');
  s.git(['add', 'one.md']);
  s.git(['commit', '--quiet', '--message', 'protected advance']);
  s.git(['update-ref', 'refs/remotes/origin/main', s.git(['rev-parse', 'HEAD'])]);
  assert.doesNotThrow(s.check);
});

test('a changed receipt or checkout cannot release an active lane', t => {
  const s = fixture(t);
  const before = laneRecords.get(s.ref, s.root);
  const changed = structuredClone(before);
  changed.handoff.reservationPathReleases[0].digest = '0'.repeat(64);
  laneRecords.putExact(changed, before, s.root);
  assert.throws(s.check, { reason: 'blocked-unproven-write-scope' });
  laneRecords.putExact(before, changed, s.root);
  writeFileSync(join(s.lane, 'one.md'), 'new owner bytes\n');
  assert.throws(s.check, { reason: 'blocked-unproven-write-scope' });
});
