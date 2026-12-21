import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readlinkSync, symlinkSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRepositoryProfile } from '../src/governance.mjs';
import { planUserCleanup, planRecoveryCleanupFromLane, applyUserCleanup } from '../bin/agentic-os-cleanup-user.mjs';
import { RECOVERY_MODE, deriveCurrentIntegrationBinding } from '../bin/agentic-os-cleanup-recovery.mjs';
import { ensureRepositoryTrust } from '../src/git-repository.mjs';
import { get, put } from '../src/lane-records.mjs';
import { inspectCompletionStatus } from '../bin/agentic-os-completion-status.mjs';
import { observeMergedReview, reviewOptions } from '../bin/agentic-os-cleanup-review.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { acquireOperationLock, finishOperationLock } from '../src/git.mjs';
const NOW = Date.parse('2026-09-11T00:00:00Z');
const g = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function fixture(t) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-user-cleanup-')));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = join(parent, 'repository'), target = join(parent, 'author'); mkdirSync(root);
  g(root, 'init', '--quiet', '--initial-branch=main');
  g(root, 'config', 'user.name', 'Fixture'); g(root, 'config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(root, '.gitignore'), 'runtime/\n.harness\n'); writeFileSync(join(root, 'file.txt'), 'base\n');
  g(root, 'add', '.'); g(root, 'commit', '--quiet', '-m', 'base');
  const branch = 'agent/device/task'; g(root, 'worktree', 'add', '--quiet', '-b', branch, target);
  writeFileSync(join(target, 'file.txt'), 'completed\n'); g(target, 'add', '.'); g(target, 'commit', '--quiet', '-m', 'candidate');
  const head = g(target, 'rev-parse', 'HEAD');
  g(root, 'merge', '--squash', '--quiet', branch); g(root, 'commit', '--quiet', '-m', 'merged review');
  const merge = g(root, 'rev-parse', 'HEAD'); g(root, 'update-ref', 'refs/remotes/origin/main', merge);
  g(root, 'remote', 'add', 'origin', 'https://github.com/example/private.git');
  g(root, 'config', '--local', 'agentic-os.userCleanup', 'quarantine');
  mkdirSync(join(target, 'runtime')); writeFileSync(join(target, 'runtime/state.txt'), 'local evidence\n');
  symlinkSync('/nonexistent/retained/harness', join(target, '.harness'));
  const repository = 'example/private', pr = 7, workflow = '.github/workflows/planning.yml';
  const values = {
    pull: { number: pr, merged: true, state: 'closed', html_url: `https://github.com/${repository}/pull/${pr}`,
      merged_at: '2026-09-10T00:00:00Z', merge_commit_sha: merge,
      base: { ref: 'main', repo: { full_name: repository } }, head: { sha: head, ref: branch, repo: { full_name: repository } } },
    checks: { total_count: 1, check_runs: [{ name: 'planning', id: 123, head_sha: head, status: 'completed',
      conclusion: 'success', app: { slug: 'github-actions' }, details_url: `https://github.com/${repository}/actions/runs/456/job/123` }] },
    run: { id: 456, head_sha: head, head_branch: branch, repository: { full_name: repository },
      head_repository: { full_name: repository }, event: 'pull_request', path: workflow, run_attempt: 1,
      status: 'completed', conclusion: 'success' },
  };
  const calls = [], api = path => {
    calls.push(path);
    const value = path === `repos/${repository}/pulls/${pr}` ? values.pull
      : path === `repos/${repository}/commits/${head}/check-runs?filter=latest&per_page=100` ? values.checks
        : path === `repos/${repository}/actions/runs/456` ? values.run : null;
    assert.ok(value, `unexpected provider read: ${path}`); return structuredClone(value);
  };
  const options = { api, observeRemote: () => `${merge}\trefs/heads/main`, now: () => NOW };
  const input = { cwd: root, target, pr, requiredChecks: ['planning'], workflow };
  return { root, target, parent, head, merge, branch, values, calls, input, options,
    plan: () => planUserCleanup(input, options),
    apply: (plan, overrides = {}) => applyUserCleanup(plan, { cwd: root, ...options,
      authorization: `agentic-os:user-cleanup:${plan.planDigest}`, stopped: true, ...overrides }) };
}
test('explicit local consent quarantines exact clean merged work and ignored bytes; replay is read-only and unprotected', t => {
  const s = fixture(t), plan = s.plan(), before = g(s.root, 'show-ref');
  const receipt = s.apply(plan);
  assert.equal(receipt.result, 'quarantined'); assert.equal(existsSync(s.target), false);
  assert.equal(receipt.authority, 'explicit-local-user-consent'); assert.equal(receipt.protectionProven, false);
  assert.equal(receipt.providerAuthority, false); assert.equal(receipt.claimRetired, false);
  assert.equal(receipt.bytesDeleted, false); assert.equal(receipt.branchesMutated, false);
  assert.equal(g(s.root, 'show-ref'), before); assert.equal(g(s.root, 'status', '--porcelain'), '');
  assert.equal(readFileSync(join(receipt.projectionQuarantinePath, 'runtime/state.txt'), 'utf8'), 'local evidence\n');
  assert.equal(readlinkSync(join(receipt.projectionQuarantinePath, '.harness')), '/nonexistent/retained/harness');
  assert.ok(existsSync(receipt.registrationQuarantinePath));
  assert.equal(s.apply(plan, { now: () => NOW + 900001 }).replayed, true);
  assert.equal(s.calls.some(p => /protection|rulesets|dispatch/.test(p)), false);
});
test('missing exact consent, stop acknowledgement, local enrollment and governed profiles refuse effects', t => {
  const s = fixture(t), plan = s.plan();
  for (const overrides of [{ authorization: null }, { stopped: false }, { authorization: plan.planDigest }])
    assert.throws(() => s.apply(plan, overrides), /explicit-authorization/);
  g(s.root, 'config', '--unset', 'agentic-os.userCleanup');
  assert.throws(() => s.apply(plan), /local-enrollment/);
  g(s.root, 'config', 'agentic-os.userCleanup', 'quarantine');
  writeFileSync(join(s.root, '.agentic-os.json'), '{}\n');
  assert.throws(() => s.apply(plan), /profile-governed/); assert.ok(existsSync(s.target));
});
test('a reviewed successor binds stable canonical drafts across plan and quarantine', t => {
  const s = fixture(t), predecessorRef = 'legacy-checkpoint', draft = join(s.root, 'draft.md');
  g(s.target, 'switch', '--quiet', '-c', predecessorRef);
  const profile = createRepositoryProfile({ repository: 'github.com/example/private',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    requiredChecks: ['planning'] });
  writeFileSync(join(s.root, '.agentic-os.json'), JSON.stringify(profile));
  g(s.root, 'add', '.agentic-os.json'); g(s.root, 'commit', '--quiet', '-m', 'enroll recovery');
  const canonical = g(s.root, 'rev-parse', 'HEAD'); g(s.root, 'update-ref', 'refs/remotes/origin/main', canonical);
  ensureRepositoryTrust(s.root, profile, { allowCreate: true });
  g(s.root, 'config', '--local', 'agentic-os.userCleanup', 'quarantine-recovery');
  Object.assign(s.values.checks.check_runs[0], { app: { id: 15368, slug: 'github-actions' }, completed_at: '2026-09-09T23:00:00Z' });
  const options = { ...s.options, observeRemote: () => canonical + '\trefs/heads/main' };
  const input = { ...s.input, recovery: true, successor: { predecessorRef, predecessorHead: s.head, replacedPaths: [] } };
  const plan = () => planUserCleanup(input, options);
  writeFileSync(draft, 'original\n');
  const first = plan(); assert.equal(first.recoveryPolicy.canonicalUntrackedInventory.entries, 1);
  assert.throws(() => planUserCleanup({ ...input, successor: undefined }, options), /canonical-not-clean/);
  writeFileSync(draft, 'modified\n');
  assert.throws(() => s.apply(first, options), /local-policy-drift/);
  assert.ok(existsSync(s.target));
  writeFileSync(join(s.root, 'file.txt'), 'tracked edit\n');
  assert.throws(plan, /canonical-not-clean/);
  g(s.root, 'restore', 'file.txt');
  const receipt = s.apply(plan(), options);
  assert.equal(receipt.integration.kind, 'reviewed-successor');
  assert.equal(receipt.bytesDeleted, false); assert.equal(existsSync(s.target), false);
  assert.equal(readFileSync(draft, 'utf8'), 'modified\n');
});
test('expired plans, changed ignored bytes and changed remote evidence fail before quarantine', t => {
  const s = fixture(t), plan = s.plan();
  assert.throws(() => s.apply(plan, { now: () => NOW + 900000 }), /expired/);
  assert.throws(() => s.apply(plan, { observeRemote: () => `${'a'.repeat(40)}\trefs/heads/main` }), /remote-main-drift/);
  writeFileSync(join(s.target, 'runtime/state.txt'), 'changed owner work\n');
  assert.throws(() => s.apply(plan), /inventory|observation/); assert.ok(existsSync(s.target));
});
test('canonical, aliased, dirty, hidden and foreign worktree targets are not eligible', t => {
  const s = fixture(t);
  assert.throws(() => planUserCleanup({ ...s.input, target: s.root }, s.options), /target-path/);
  const alias = join(s.parent, 'alias'); symlinkSync(s.target, alias);
  assert.throws(() => planUserCleanup({ ...s.input, target: alias }, s.options), /target-path/);
  writeFileSync(join(s.target, 'file.txt'), 'unfinished\n'); assert.throws(s.plan, /target-not-clean/);
  g(s.target, 'update-index', '--assume-unchanged', 'file.txt'); assert.throws(s.plan, /hidden-or-untracked/);
  const other = fixture(t); assert.throws(() => planUserCleanup({ ...s.input, target: other.target }, s.options));
});
test('provider observation binds exact source, check provenance, workflow and complete bounded result sets', t => {
  const s = fixture(t), observe = () => observeMergedReview({ ...s.input, repository: 'example/private' }, s.options);
  const original = structuredClone(s.values);
  for (const mutate of [v => { v.pull.merged = false; }, v => { v.pull.head.repo.full_name = 'fork/private'; },
    v => { v.checks.total_count = 101; }, v => { v.checks.check_runs[0].conclusion = 'failure'; },
    v => { v.checks.check_runs[0].head_sha = 'a'.repeat(40); }, v => { v.checks.check_runs[0].app.slug = 'other'; },
    v => { v.run.path = '.github/workflows/other.yml'; }, v => { v.run.head_sha = 'a'.repeat(40); },
    v => { v.run.event = 'workflow_dispatch'; }, v => { v.run.head_repository.full_name = 'fork/private'; },
    v => { v.checks.check_runs.push(structuredClone(v.checks.check_runs[0])); v.checks.total_count = 2; }]) {
    Object.assign(s.values, structuredClone(original)); mutate(s.values); assert.throws(observe);
  }
  Object.assign(s.values, original); assert.equal(observe().head, s.head);
});
test('a held clone lock or partial journal is not bypassed or automatically repaired', t => {
  const s = fixture(t), plan = s.plan(), lock = acquireOperationLock('agentic-os-worktree-cleanup', s.root);
  try { assert.throws(s.plan, /busy/); assert.throws(() => s.apply(plan), /busy/); }
  finally { finishOperationLock(lock, { label: 'fixture', result: null }); }
  const partial = join(s.root, '.git/agentic-os-cleanup-quarantine', plan.planDigest);
  mkdirSync(partial, { recursive: true, mode: 0o700 }); writeFileSync(join(partial, 'operation.json'), '{}');
  assert.throws(() => s.apply(plan), /metadata|quarantine|private directory/); assert.ok(existsSync(s.target));
});

function currentProjectionFixture(t, { ignored = false } = {}) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-current-projection-')));
  const root = join(parent, 'root'), target = join(parent, 'lane');
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  mkdirSync(root);
  g(root, 'init', '--quiet', '--initial-branch=main');
  g(root, 'config', 'user.name', 'Fixture');
  g(root, 'config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(root, '.gitignore'), 'runtime/\n');

  const repository = 'example/cleanup-projection';
  const branch = 'agent/device-0232231d4a19/current-projection';
  const pr = 19;
  const profile = createRepositoryProfile({ repository: `github.com/${repository}`,
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    requiredChecks: ['Integration Gate'], capabilities: ['integration-method:squash'] });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile));
  writeFileSync(join(root, 'source.txt'), 'base\n');
  g(root, 'add', '.');
  g(root, 'commit', '--quiet', '-m', 'base');
  const base = g(root, 'rev-parse', 'HEAD');
  g(root, 'update-ref', 'refs/remotes/origin/main', base);
  g(root, 'remote', 'add', 'origin', `https://github.com/${repository}.git`);
  ensureRepositoryTrust(root, profile, { allowCreate: true });

  g(root, 'worktree', 'add', '--quiet', '-b', branch, target);
  writeFileSync(join(target, 'source.txt'), 'integrated bytes\n');
  g(target, 'add', '.');
  g(target, 'commit', '--quiet', '-m', 'lane source');
  const priorHead = g(target, 'rev-parse', 'HEAD');
  g(root, 'switch', '--quiet', 'main');
  writeFileSync(join(root, 'source.txt'), 'integrated bytes\n');
  g(root, 'add', '.');
  g(root, 'commit', '--quiet', '-m', 'same source on main');

  writeFileSync(join(target, 'second.txt'), 'also integrated\n');
  g(target, 'add', '.');
  g(target, 'commit', '--quiet', '-m', 'lane cache advanced');
  const head = g(target, 'rev-parse', 'HEAD');
  g(root, 'switch', '--quiet', 'main');
  writeFileSync(join(root, 'second.txt'), 'also integrated\n');
  g(root, 'add', '.');
  g(root, 'commit', '--quiet', '-m', 'same second source on main');

  const canonical = g(root, 'rev-parse', 'HEAD');
  g(root, 'update-ref', 'refs/remotes/origin/main', canonical);
  if (ignored) {
    mkdirSync(join(target, 'runtime'));
    writeFileSync(join(target, 'runtime/state.txt'), 'local evidence\n');
  }
  g(root, 'config', '--local', 'agentic-os.userCleanup', 'quarantine-recovery');
  put({ ref: branch, state: 'published', base: 'refs/remotes/origin/main', baseSha: base,
    worktree: target, pr, head: priorHead, writePaths: ['source.txt'] }, root);
  return { root, target, profile, branch, base, canonical, head, priorHead,
    options: { observeRemote: () => `${canonical}\trefs/heads/main` } };
}
test('governed recovery quarantines a clean current integration and retains refs', t => {
  const s = currentProjectionFixture(t), refs = g(s.root, 'show-ref');
  const plan = planRecoveryCleanupFromLane({ cwd: s.root, ref: s.branch, cleanupDisposition: 'quarantine' }, s.options);
  assert.equal(plan.mode, RECOVERY_MODE);
  assert.equal(plan.cleanupDisposition, 'quarantine');
  assert.equal(plan.head, s.head);
  assert.equal(plan.currentIntegration.record.head, s.priorHead);
  assert.equal(plan.currentIntegration.proof.kind, 'exact-tree-projection');
  assert.equal(plan.observation.cleanupMode, 'remove-clean');
  assert.equal(plan.observation.cleanRemovalEligible, true);
  const receipt = applyUserCleanup(plan, { cwd: s.root, ...s.options,
    authorization: `agentic-os:user-cleanup:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.cleanupDisposition, 'quarantine');
  assert.equal(receipt.requestedCleanupDisposition, 'quarantine');
  assert.equal(receipt.selectedChecksVerified, false);
  assert.equal(receipt.providerAuthority, false);
  assert.equal(receipt.result, 'quarantined');
  assert.equal(receipt.bytesDeleted, false);
  assert.equal(receipt.projectionBytesRemoved, false);
  assert.equal(receipt.claimRetired, false);
  assert.equal(receipt.branchRefsMutated, false);
  assert.equal(receipt.objectDatabaseMutated, false);
  assert.equal(existsSync(s.target), false);
  assert.ok(existsSync(receipt.projectionQuarantinePath));
  assert.ok(existsSync(receipt.registrationQuarantinePath));
  assert.equal(g(s.root, 'show-ref'), refs);
  assert.equal(get(s.branch, s.root).head, s.priorHead);
  const status = inspectCompletionStatus(s.root, s.branch, { protectedBranch: 'main' }, s.profile,
    { cleanupReceipt: receipt });
  assert.equal(status.closeout.sourceIntegrated, true);
  assert.equal(status.cleanupVerified, true);
  assert.equal(status.closeout.canonicalCurrent, true);

  const observe = () => inspectCompletionStatus(s.root, s.branch, { protectedBranch: 'main' }, s.profile,
    { cleanupReceipt: receipt });
  g(s.root, 'switch', '-c', 'delivery-evidence');
  mkdirSync(join(s.root, 'docs/reports'), { recursive: true });
  writeFileSync(join(s.root, 'docs/reports/release.json'), '{}\n');
  g(s.root, 'add', '.');
  g(s.root, 'commit', '-m', 'record delivery evidence');
  g(s.root, 'switch', 'main');
  g(s.root, 'merge', '--no-ff', '--quiet', 'delivery-evidence');
  assert.equal(observe().closeout.canonicalCurrent, false, 'protected tracking has not advanced');
  assert.equal(observe().cleanupVerified, true, 'the quarantined checkout remains verified');
  g(s.root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.equal(observe().closeout.canonicalCurrent, true);
  assert.equal(observe().cleanupVerified, true);
  assert.equal(observe().closeout.cleanupSatisfied, true);

  writeFileSync(join(s.root, '.agentic-os-delivery-dispositions.json'), '{}\n');
  g(s.root, 'add', '.');
  g(s.root, 'commit', '-m', 'record delivery disposition');
  g(s.root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.equal(observe().cleanupVerified, true, 'additional evidence retains quarantine verification');

  writeFileSync(join(s.root, 'new-runtime.js'), 'export {};\n');
  g(s.root, 'add', '.');
  g(s.root, 'commit', '-m', 'change runtime');
  g(s.root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.equal(observe().cleanupVerified, true, 'runtime changes do not invalidate preserved quarantine bytes');
  g(s.root, 'revert', '--no-edit', 'HEAD');
  g(s.root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.equal(observe().cleanupVerified, true);
});
test('explicit remove-clean refuses before effects when ignored checkout bytes remain', t => {
  const s = currentProjectionFixture(t, { ignored: true }), plan = planRecoveryCleanupFromLane({
    cwd: s.root, ref: s.branch, cleanupDisposition: 'remove-clean' }, s.options);
  assert.equal(plan.cleanupDisposition, 'remove-clean');
  assert.equal(plan.observation.cleanRemovalEligible, false);
  assert.throws(() => applyUserCleanup(plan, { cwd: s.root, ...s.options,
    authorization: `agentic-os:user-cleanup:${plan.planDigest}`, stopped: true }), /remove-clean-not-eligible/);
  assert.equal(existsSync(s.target), true);
  assert.equal(readFileSync(join(s.target, 'runtime/state.txt'), 'utf8'), 'local evidence\n');
});
test('ignored local-only bytes are preserved in quarantine under the remove-clean default', t => {
  const s = currentProjectionFixture(t, { ignored: true });
  const plan = planRecoveryCleanupFromLane({ cwd: s.root, ref: s.branch }, s.options);
  const receipt = applyUserCleanup(plan, { cwd: s.root, ...s.options,
    authorization: `agentic-os:user-cleanup:${plan.planDigest}`, stopped: true });
  assert.equal(receipt.result, 'quarantined');
  assert.equal(receipt.providerAuthority, false);
  assert.equal(receipt.claimRetired, false);
  assert.equal(readFileSync(join(receipt.projectionQuarantinePath, 'runtime/state.txt'), 'utf8'), 'local evidence\n');
  const status = inspectCompletionStatus(s.root, s.branch, { protectedBranch: 'main' }, s.profile,
    { cleanupReceipt: receipt });
  assert.equal(status.cleanupVerified, true);
});
test('cleanup integration may inherit only an exact same-head immediate predecessor review', t => {
  const s = currentProjectionFixture(t), predecessorRef = s.branch, successorRef = `${s.branch}-successor`;
  g(s.target, 'branch', '-m', successorRef);
  const predecessor = get(predecessorRef, s.root);
  put({ ...predecessor, head: s.head }, s.root);
  const current = { ref: successorRef, state: 'active', base: predecessor.base, baseSha: predecessor.baseSha,
    worktree: s.target, head: s.head, pr: null, handoff: { schema: 'agentic-os-lane-successor/v1',
      predecessorRef, predecessorHead: s.head } };
  put(current, s.root);
  const expected = { state: predecessor.state, head: s.head, baseSha: predecessor.baseSha, pr: predecessor.pr };
  const binding = deriveCurrentIntegrationBinding({ root: s.root, targetPath: s.target,
    ref: successorRef, canonical: s.canonical, record: expected });
  assert.equal(binding.proof.head, s.head);
  assert.equal(binding.record.pr, predecessor.pr);
  put({ ...current, handoff: { ...current.handoff, predecessorHead: 'a'.repeat(40) } }, s.root);
  assert.throws(() => deriveCurrentIntegrationBinding({ root: s.root, targetPath: s.target,
    ref: successorRef, canonical: s.canonical, record: expected }), /recovery-lane-binding/);
});
test('stale published cache refuses an unrelated descendant checkout', t => {
  const s = currentProjectionFixture(t);
  g(s.target, 'reset', '--hard', s.base);
  g(s.target, 'commit', '--allow-empty', '--quiet', '-m', 'unrelated checkout');
  assert.throws(() => planRecoveryCleanupFromLane({ cwd: s.root, ref: s.branch }, s.options),
    /recovery-lane-binding|integration-not-current/);
  assert.ok(existsSync(s.target));
});
test('plan bytes and CLI arguments are closed; neither missing profile nor unknown options widen authority', t => {
  const s = fixture(t), plan = s.plan();
  assert.throws(() => s.apply({ ...plan, targetPath: s.root }), /plan-binding/);
  assert.throws(() => s.apply({ ...plan, extra: true }), /shape/);
  assert.throws(() => reviewOptions({ repository: 'x/y', pr: 1, workflow: '../x', requiredChecks: [] }));
  assert.equal(validateCommandArguments('cleanup-user', ['plan', '--target=/tmp/one', '--pr=1', '--checks=planning',
    '--workflow=.github/workflows/planning.yml']), null);
  for (const args of [['apply', '--plan=x', '--authorize=y'], ['apply', '--plan=x', '--authorize=y', '--stopped', '--force'],
    ['plan', '--target=x', '--pr=1', '--checks=planning'], ['remove', '--plan=x']])
    assert.ok(validateCommandArguments('cleanup-user', args));
  const entry = fileURLToPath(new URL('../bin/agentic-os.mjs', import.meta.url));
  assert.throws(() => execFileSync(process.execPath, [entry, 'cleanup-user', 'apply', '--plan=x', '--authorize=y'],
    { cwd: s.root, stdio: ['ignore', 'pipe', 'pipe'] }), e => /missing --stopped/.test(e.stderr.toString()));
});
