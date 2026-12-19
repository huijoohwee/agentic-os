import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRepositoryProfile, RETAIN_ALL_CLEANUP } from '../src/governance.mjs';
import { ensureRepositoryTrust } from '../src/git-repository.mjs';
import { get, newRecord, put } from '../src/lane-records.mjs';
import { runEmptyActiveLaneRetirement } from '../bin/agentic-os-completion-close.mjs';
import { applyLaneAbandonment, laneAbandonmentAuthorization, observeLaneAbandonment,
  planLaneAbandonment } from '../bin/agentic-os-lane-abandon.mjs';

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function fixture(t) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-closed-quarantine-')));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = join(parent, 'repo'), target = join(parent, 'lane'), ref = 'agent/device/closed-review';
  mkdirSync(root);
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'config', 'user.name', 'Fixture');
  git(root, 'config', 'user.email', 'fixture@example.invalid');
  const profile = createRepositoryProfile({ repository: 'github.com/example/repository',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: null },
    cleanup: { ...RETAIN_ALL_CLEANUP, worktreeProjection: 'quarantine', worktreeRegistration: 'quarantine' } });
  writeFileSync(join(root, '.agentic-os.json'), `${JSON.stringify(profile)}\n`);
  writeFileSync(join(root, 'tracked.txt'), 'retained bytes\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'canonical');
  const head = git(root, 'rev-parse', 'HEAD');
  git(root, 'update-ref', 'refs/remotes/origin/main', head);
  ensureRepositoryTrust(root, profile, { allowCreate: true });
  git(root, 'worktree', 'add', '--quiet', '-b', ref, target, 'main');
  put({ ...newRecord({ ref, device: 'device', scope: 'closed-review', base: 'refs/remotes/origin/main',
    baseSha: head, worktree: target }), state: 'active' }, root);
  const errors = [];
  assert.equal(runEmptyActiveLaneRetirement({ root, argv: [`--ref=${ref}`], profile, out: () => {},
    err: line => errors.push(line) }), 0, errors.join('\n'));
  put({ ...get(ref, root), state: 'published', head, pr: 15 }, root);
  const closed = { number: 15, closedAt: '2026-12-18T14:31:59.000Z' };
  const publicationCheck = () => closed;
  const plan = planLaneAbandonment({ cwd: root, ref, closedOnly: true, publicationCheck,
    reason: 'Owner ended the redundant closed review' });
  return { root, target, ref, head, profile, plan, publicationCheck };
}

test('END adopts an exact existing quarantine without moving its bytes or refs', t => {
  const s = fixture(t), q = s.plan.retainedQuarantine;
  assert.equal(s.plan.schema, 'agentic-os/closed-review-retained-quarantine-plan/v1');
  const receipt = applyLaneAbandonment(s.plan, { cwd: s.root, stopped: true,
    authorization: laneAbandonmentAuthorization(s.plan), publicationCheck: s.publicationCheck });
  assert.equal(receipt.sourceAbandoned, true);
  assert.equal(receipt.dataDeleted, false);
  assert.equal(receipt.archivePath.endsWith(q.coordinate), true);
  assert.equal(existsSync(s.target), false);
  assert.equal(git(s.root, 'rev-parse', `refs/heads/${s.ref}`), s.head);
  assert.equal(observeLaneAbandonment(s.root, s.ref, s.head, get(s.ref, s.root), s.profile)?.receiptDigest, receipt.receiptDigest);
});

test('END rejects changed retained bytes and changed review identity', t => {
  const s = fixture(t), archive = join(s.root, '.git', 'agentic-os-cleanup-quarantine', s.plan.retainedQuarantine.coordinate);
  const options = { cwd: s.root, stopped: true, authorization: laneAbandonmentAuthorization(s.plan), publicationCheck: s.publicationCheck };
  assert.throws(() => applyLaneAbandonment(s.plan, { ...options, publicationCheck: () => ({ number: 16, closedAt: '2026-12-18T14:31:59.000Z' }) }), /closed review changed/u);
  writeFileSync(join(archive, 'projection', 'tracked.txt'), 'changed\n');
  assert.throws(() => applyLaneAbandonment(s.plan, options), /quarantine no longer verifies/u);
  assert.equal(observeLaneAbandonment(s.root, s.ref, s.head, get(s.ref, s.root), s.profile), null);
});
