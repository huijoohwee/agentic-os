import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { approveOrIntegrate, candidateBinding, recordChecks } from '../src/local-provider.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { ensureRepositoryTrust } from '../src/git-repository.mjs';
import { get, newRecord, put } from '../src/lane-records.mjs';
import { observeRetainedWorktreeQuarantine } from '../src/cleanup-quarantine.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { ARCHIVE_CLEANUP_SCHEMA, SNAPSHOT_CLEANUP_SCHEMA, applyDetachedMainSnapshotCleanup, planDetachedMainSnapshotCleanup, planLocalWorktreeCleanup, applyLocalWorktreeCleanup } from '../bin/agentic-os-cleanup-recovery.mjs';
import { planAutoUserCleanup } from '../bin/agentic-os-cleanup-user.mjs';

const NOW = Date.parse('2026-10-31T00:00:00Z');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function fixture(t, { local = false, detached = false, checked = false, archive = false, quarantineOptIn = true, archiveRef = 'archive/fixture/superseded', removeClean = false } = {}) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-snapshot-cleanup-'))), root = join(parent, 'root'), target = join(parent, 'snapshot');
  mkdirSync(root);
  git(root, 'init', '--quiet', '--initial-branch=main'); git(root, 'config', 'user.name', 'Fixture');
  git(root, 'config', 'user.email', 'fixture@example.invalid'); git(root, 'remote', 'add', 'origin', 'https://github.com/example/private.git');
  const ref = archive ? archiveRef : 'agent/fixture/schedule', origin = join(parent, 'origin.git');
  if (local) {
    git(parent, 'init', '--quiet', '--bare', '--initial-branch=main', origin);
    git(root, 'remote', 'set-url', 'origin', origin);
  }
  const profile = createRepositoryProfile({ repository: checked ? pathToFileURL(origin).href : 'github.com/example/private',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: checked ? { id: 'local', version: '1' } : local ? null : { id: 'github', version: '1' } },
    requiredChecks: checked ? ['check'] : [], ...(checked ? { gates: ['approve'] } : {}),
    capabilities: local ? ['retain-all-cleanup'] : archive && quarantineOptIn ? ['quarantine-worktree-cleanup-opt-in']
      : removeClean ? ['remove-clean-worktree-cleanup-opt-in'] : [], cleanup: { localBranch: 'retain', remoteBranch: 'retain',
      remoteTrackingRef: 'retain', unreachableObjects: 'retain', worktreeProjection: local || archive && !quarantineOptIn ? 'retain' : removeClean ? 'remove-clean' : 'quarantine',
      worktreeRegistration: local || archive && !quarantineOptIn ? 'retain' : removeClean ? 'remove-clean' : 'quarantine' } });
  writeFileSync(join(root, '.agentic-os.json'), `${JSON.stringify(profile)}\n`);
  writeFileSync(join(root, '.gitignore'), '.runtime/\n'); writeFileSync(join(root, 'product.txt'), 'canonical\n');
  git(root, 'add', '.'); git(root, 'commit', '--quiet', '-m', 'canonical main');
  const head = git(root, 'rev-parse', 'HEAD'); git(root, 'update-ref', 'refs/remotes/origin/main', head);
  ensureRepositoryTrust(root, profile, { allowCreate: true });
  if (archive) {
    git(root, 'worktree', 'add', '--quiet', '-b', ref, target, head);
    writeFileSync(join(target, 'archive-only.txt'), 'unmerged archived source\n');
    git(target, 'add', 'archive-only.txt'); git(target, 'commit', '--quiet', '-m', 'archived source');
  } else if (local && !detached) {
    git(root, 'worktree', 'add', '--quiet', '-b', ref, target, head);
    git(root, 'push', 'origin', 'main', ref);
    const record = newRecord({ ref, device: 'fixture', scope: 'schedule', base: 'refs/remotes/origin/main', baseSha: head, worktree: target });
    put({ ...record, state: 'published', head }, root);
  } else git(root, 'worktree', 'add', '--quiet', '--detach', target, head);
  mkdirSync(join(target, '.runtime')); writeFileSync(join(target, '.runtime/ignored.txt'), 'retained local bytes\n');
  const targetHead = git(target, 'rev-parse', 'HEAD');
  const options = { now: () => NOW, observeRemote: ({ canonical }) => `${canonical}\trefs/heads/main`, observeRemoteBranch: () => '' };
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  return { parent, root, target, head, targetHead, options, origin, ref, profile,
    plan: (overrides = {}) => archive
      ? planLocalWorktreeCleanup({ cwd: root, mode: 'local-archive', ref, target, expectedHead: targetHead, now: () => NOW, ...overrides }, options)
      : planDetachedMainSnapshotCleanup({ cwd: root, target, expectedHead: head, now: () => NOW, ...overrides }, options),
    apply: (plan, overrides = {}, runtimeOptions = options) => (archive ? applyLocalWorktreeCleanup : applyDetachedMainSnapshotCleanup)(plan, { cwd: root,
      authorization: `agentic-os:${archive ? 'local-archive' : 'local-snapshot'}-cleanup:${plan.planDigest}`, stopped: true, now: () => NOW, ...overrides }, runtimeOptions) };
}

test('exact detached main snapshots are quarantined recoverably without ref or object changes; replay is read-only', t => {
  const s = fixture(t), plan = s.plan(), refs = git(s.root, 'show-ref'), objects = git(s.root, 'count-objects', '-v');
  assert.equal(plan.snapshotHead, plan.canonical); assert.equal(plan.targetPath, s.target);
  const receipt = s.apply(plan);
  assert.equal(receipt.result, 'quarantined'); assert.equal(receipt.bytesDeleted, false);
  assert.equal(receipt.providerAuthority, false); assert.equal(receipt.deploymentAuthority, false);
  assert.equal(receipt.branchRefsMutated, false); assert.equal(receipt.objectDatabaseMutated, false);
  assert.equal(existsSync(s.target), false); assert.equal(git(s.root, 'show-ref'), refs);
  assert.equal(git(s.root, 'count-objects', '-v'), objects);
  assert.equal(readFileSync(join(receipt.projectionQuarantinePath, '.runtime/ignored.txt'), 'utf8'), 'retained local bytes\n');
  assert.equal(existsSync(receipt.registrationQuarantinePath), true);
  assert.equal(s.apply(plan, { now: () => NOW + 900001 }).replayed, true);
});

test('explicit snapshot cleanup preserves bytes under remove-clean and checks for readers', t => {
  const s = fixture(t, { removeClean: true }), plan = s.plan(), inspected = [];
  assert.equal(plan.policy.cleanup.worktreeProjection, 'remove-clean');
  assert.throws(() => s.apply(plan), /snapshot-reader-probe/);
  assert.equal(existsSync(s.target), true);
  const receipt = s.apply(plan, {}, { ...s.options, createReaderProbe: () => path => inspected.push(path) });
  assert.deepEqual(inspected, [s.target, plan.observation.adminPath]);
  assert.equal(receipt.bytesDeleted, false);
  assert.equal(receipt.result, 'quarantined');
  assert.equal(readFileSync(join(receipt.projectionQuarantinePath, '.runtime/ignored.txt'), 'utf8'), 'retained local bytes\n');
});

test('older detached main snapshots remain eligible while current main retains their exact commit', t => {
  const s = fixture(t);
  writeFileSync(join(s.root, 'next-main.txt'), 'current main\n');
  git(s.root, 'add', 'next-main.txt'); git(s.root, 'commit', '--quiet', '-m', 'advance protected main');
  const current = git(s.root, 'rev-parse', 'HEAD');
  git(s.root, 'update-ref', 'refs/remotes/origin/main', current);
  const plan = s.plan(), refs = git(s.root, 'show-ref'), objects = git(s.root, 'count-objects', '-v');
  assert.equal(plan.snapshotHead, s.head); assert.equal(plan.canonical, current);
  const receipt = s.apply(plan);
  assert.equal(receipt.result, 'quarantined'); assert.equal(receipt.bytesDeleted, false);
  assert.equal(existsSync(s.target), false); assert.equal(git(s.root, 'show-ref'), refs);
  assert.equal(git(s.root, 'count-objects', '-v'), objects);
  assert.equal(readFileSync(join(receipt.projectionQuarantinePath, '.runtime/ignored.txt'), 'utf8'), 'retained local bytes\n');
});

test('detached snapshots outside current main ancestry are refused without moving bytes', t => {
  const s = fixture(t);
  writeFileSync(join(s.target, 'divergent.txt'), 'outside main\n');
  git(s.target, 'add', 'divergent.txt'); git(s.target, 'commit', '--quiet', '-m', 'diverge from main');
  const divergent = git(s.target, 'rev-parse', 'HEAD');
  assert.throws(() => s.plan({ expectedHead: divergent }), /snapshot-controller-drift/);
  assert.equal(existsSync(s.target), true);
  assert.equal(git(s.target, 'status', '--porcelain', '--untracked-files=all'), '');
});

test('snapshot plans require exact consent, stop acknowledgement, current remote state, and an unexpired plan', t => {
  const s = fixture(t), plan = s.plan();
  assert.throws(() => s.apply(plan, { authorization: null }), /snapshot-authorization/);
  assert.throws(() => s.apply(plan, { stopped: false }), /snapshot-authorization/);
  assert.throws(() => s.apply(plan, { now: () => NOW + 900000 }), /snapshot-expired/);
  assert.throws(() => s.apply(plan, {}, { observeRemote: () => `${'a'.repeat(40)}\trefs/heads/main` }), /snapshot-remote-main-drift/);
  assert.equal(existsSync(s.target), true);
});

test('dirty, attached, mismatched, and aliased targets are refused before mutation', t => {
  const s = fixture(t);
  assert.throws(() => s.plan({ expectedHead: 'a'.repeat(40) }), /snapshot-controller/);
  const alias = join(s.parent, 'alias'); execFileSync('ln', ['-s', s.target, alias]);
  assert.throws(() => planDetachedMainSnapshotCleanup({ cwd: s.root, target: alias, expectedHead: s.head }, s.options), /snapshot-target-path/);
  writeFileSync(join(s.target, 'visible.txt'), 'untracked\n');
  assert.throws(s.plan, /snapshot-target-dirty/); assert.equal(existsSync(s.target), true);
  rmSync(join(s.target, 'visible.txt'));
  git(s.target, 'switch', '--quiet', '-c', 'agent/snapshot-test');
  assert.throws(s.plan, /snapshot-target-registration/); assert.equal(existsSync(s.target), true);
});

test('plan and apply argument contracts keep local snapshots on the unified cleanup command', t => {
  assert.equal(validateCommandArguments('cleanup', ['plan', '--mode=local-snapshot', '--target=/tmp/snapshot', `--expected-head=${'a'.repeat(40)}`]), null);
  assert.ok(validateCommandArguments('cleanup-user', ['plan', '--mode=local-snapshot', '--target=/tmp/snapshot', `--expected-head=${'a'.repeat(40)}`]));
  assert.ok(validateCommandArguments('cleanup', ['plan', '--mode=local-snapshot', '--target=/tmp/snapshot']));
  assert.equal(validateCommandArguments('cleanup', ['auto', '--target=/tmp/snapshot']), null);
  assert.match(validateCommandArguments('cleanup', ['auto']), /exactly one/u);
  assert.match(validateCommandArguments('cleanup', ['auto', '--ref=agent/fixture/schedule', '--target=/tmp/snapshot']), /exactly one/u);
});

test('cleanup auto resolves a detached canonical snapshot target', t => {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-cleanup-auto-snapshot-')));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const origin = join(parent, 'origin.git'), root = join(parent, 'root'), target = join(parent, 'snapshot');
  mkdirSync(origin); mkdirSync(root);
  git(origin, 'init', '--quiet', '--bare');
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'config', 'user.name', 'Fixture');
  git(root, 'config', 'user.email', 'fixture@example.invalid');
  const profile = createRepositoryProfile({ repository: 'github.com/example/GameXR',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    cleanup: {
      localBranch: 'retain', remoteBranch: 'retain', remoteTrackingRef: 'retain',
      unreachableObjects: 'retain', worktreeProjection: 'quarantine', worktreeRegistration: 'quarantine',
    },
    capabilities: ['quarantine-worktree-cleanup-opt-in'],
  });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile));
  writeFileSync(join(root, 'base.txt'), 'base\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', '--quiet', 'origin', 'main:main');
  git(root, 'fetch', '--quiet', 'origin', 'main:refs/remotes/origin/main');
  ensureRepositoryTrust(root, profile, { allowCreate: true });
  git(root, 'worktree', 'add', '--quiet', '--detach', target, 'HEAD');
  const plan = planAutoUserCleanup({ cwd: root, target });
  assert.equal(plan.schema, SNAPSHOT_CLEANUP_SCHEMA);
  assert.equal(plan.mode, 'local-snapshot');
  assert.equal(plan.targetPath, target);
});

test('explicit local archive cleanup quarantines one exact clean unmerged archive ref and retains all Git data', t => {
  const s = fixture(t, { archive: true }), plan = s.plan(), refs = git(s.root, 'show-ref'), objects = git(s.root, 'count-objects', '-v');
  assert.equal(plan.schema, ARCHIVE_CLEANUP_SCHEMA); assert.equal(plan.mode, 'local-archive');
  assert.equal(plan.ref, s.ref); assert.equal(plan.snapshotHead, s.targetHead);
  assert.equal(plan.policy.remoteArchiveRef, '');
  const receipt = s.apply(plan);
  assert.equal(receipt.schema, 'agentic-os/unmerged-archive-worktree-cleanup-receipt/v1');
  assert.equal(receipt.ref, s.ref); assert.equal(receipt.result, 'quarantined');
  assert.equal(receipt.sourceIntegrated, false); assert.equal(receipt.claimRetired, false);
  assert.equal(receipt.providerAuthority, false); assert.equal(receipt.deploymentAuthority, false);
  assert.equal(receipt.bytesDeleted, false); assert.equal(receipt.branchRefsMutated, false);
  assert.equal(receipt.objectDatabaseMutated, false); assert.equal(existsSync(s.target), false);
  assert.equal(git(s.root, 'show-ref'), refs); assert.equal(git(s.root, 'count-objects', '-v'), objects);
  assert.equal(git(s.root, 'rev-parse', `refs/heads/${s.ref}`), s.targetHead);
  assert.equal(readFileSync(join(receipt.projectionQuarantinePath, 'archive-only.txt'), 'utf8'), 'unmerged archived source\n');
  assert.equal(readFileSync(join(receipt.projectionQuarantinePath, '.runtime/ignored.txt'), 'utf8'), 'retained local bytes\n');
  assert.equal(existsSync(receipt.registrationQuarantinePath), true);
  assert.equal(s.apply(plan, { now: () => NOW + 900001 }).replayed, true);
});

test('archive cleanup rejects non-archive, integrated, published, dirty, and head-drifted targets', t => {
  const nonArchive = fixture(t, { archive: true, archiveRef: 'feature/fixture/old' });
  assert.throws(nonArchive.plan, /local-cleanup-mode/);
  assert.equal(existsSync(nonArchive.target), true);

  const retainedOnly = fixture(t, { archive: true, quarantineOptIn: false });
  assert.throws(retainedOnly.plan, /snapshot-cleanup-policy/);
  assert.equal(existsSync(retainedOnly.target), true);

  const integrated = fixture(t, { archive: true });
  git(integrated.root, 'merge', '--quiet', '--no-ff', `refs/heads/${integrated.ref}`, '-m', 'integrate archive');
  const integratedMain = git(integrated.root, 'rev-parse', 'HEAD');
  git(integrated.root, 'update-ref', 'refs/remotes/origin/main', integratedMain);
  assert.throws(integrated.plan, /archive-already-integrated/);
  assert.equal(existsSync(integrated.target), true);

  const published = fixture(t, { archive: true });
  assert.throws(() => planLocalWorktreeCleanup({ cwd: published.root, mode: 'local-archive', ref: published.ref,
    target: published.target, expectedHead: published.targetHead, now: () => NOW },
  { ...published.options, observeRemoteBranch: () => `${published.targetHead}\trefs/heads/${published.ref}` }), /archive-branch-published/);
  assert.equal(existsSync(published.target), true);

  const dirty = fixture(t, { archive: true });
  writeFileSync(join(dirty.target, 'visible.txt'), 'owner data\n');
  assert.throws(dirty.plan, /snapshot-target-dirty/);
  assert.equal(readFileSync(join(dirty.target, 'visible.txt'), 'utf8'), 'owner data\n');

  const drifted = fixture(t, { archive: true }), plan = drifted.plan();
  writeFileSync(join(drifted.target, 'later.txt'), 'new archived data\n');
  git(drifted.target, 'add', 'later.txt'); git(drifted.target, 'commit', '--quiet', '-m', 'archive head drift');
  assert.throws(() => drifted.apply(plan), /archive-head-drift/);
  assert.equal(existsSync(drifted.target), true);
});

test('archive cleanup requires exact local consent, a stopped writer, a current base and an explicit CLI mode', t => {
  const s = fixture(t, { archive: true }), plan = s.plan();
  assert.throws(() => s.apply(plan, { authorization: 'wrong' }), /snapshot-authorization/);
  assert.throws(() => s.apply(plan, { stopped: false }), /snapshot-authorization/);
  assert.throws(() => s.apply(plan, { now: () => NOW + 900000 }), /snapshot-expired/);
  assert.throws(() => s.apply(plan, {}, { ...s.options,
    observeRemote: () => `${'a'.repeat(40)}\trefs/heads/main` }), /snapshot-controller-drift|snapshot-remote-main-drift/);
  assert.equal(existsSync(s.target), true);
  assert.equal(validateCommandArguments('cleanup', ['plan', '--mode=local-archive', `--ref=${s.ref}`,
    `--target=${s.target}`, `--expected-head=${s.targetHead}`]), null);
  assert.ok(validateCommandArguments('cleanup', ['plan', '--mode=local-archive', `--target=${s.target}`,
    `--expected-head=${s.targetHead}`]));
  assert.ok(validateCommandArguments('cleanup-user', ['plan', '--mode=local-archive', `--ref=${s.ref}`,
    `--target=${s.target}`, `--expected-head=${s.targetHead}`]));
  assert.throws(() => planAutoUserCleanup({ cwd: s.root, target: s.target }, s.options), /auto-target/);
});

function localFixture(t) {
  const s = fixture(t, { local: true });
  const plan = (overrides = {}) => planLocalWorktreeCleanup({ cwd: s.root, mode: 'local-integrated', target: s.target,
    ref: s.ref, expectedHead: s.head, now: () => NOW, ...overrides });
  const apply = (p, probe, overrides = {}) => applyLocalWorktreeCleanup(p, { cwd: s.root, stopped: true,
    authorization: `agentic-os:local-integrated-cleanup:${p.planDigest}`, now: () => NOW, ...overrides },
  { createReaderProbe: () => probe });
  return { ...s, plan, apply };
}

test('Git-only consent quarantines one attached lane, retaining exact local and origin refs and recoverable bytes', t => {
  const s = localFixture(t), plan = s.plan(), localRefs = git(s.root, 'show-ref'), originRefs = git(s.origin, 'show-ref');
  const scanned = [];
  const receipt = s.apply(plan, path => scanned.push(path));
  assert.deepEqual(scanned, [s.target, plan.observation.adminPath]);
  assert.equal(receipt.schema, 'agentic-os/local-integrated-cleanup-receipt/v1');
  assert.equal(receipt.ref, s.ref);
  assert.equal(receipt.canonicalRevision, s.head);
  assert.equal(receipt.bytesDeleted, false);
  assert.equal(existsSync(s.target), false);
  assert.equal(readFileSync(join(receipt.projectionPath, '.runtime/ignored.txt'), 'utf8'), 'retained local bytes\n');
  assert.equal(readFileSync(join(receipt.registrationPath, 'HEAD'), 'utf8'), `ref: refs/heads/${s.ref}\n`);
  assert.equal(s.apply(plan, () => assert.fail('replay has no effects')).replayed, true);
  assert.equal(git(s.root, 'show-ref'), localRefs);
  assert.equal(git(s.origin, 'show-ref'), originRefs);
  assert.equal(observeRetainedWorktreeQuarantine(s.root, s.ref, s.head), true);
  renameSync(receipt.projectionPath, s.target);
  renameSync(receipt.registrationPath, plan.observation.adminPath);
  assert.equal(git(s.target, 'symbolic-ref', '--short', 'HEAD'), s.ref);
  assert.equal(git(s.target, 'status', '--porcelain'), '');
  assert.equal(git(s.root, 'show-ref'), localRefs);
});

test('integrated cleanup binds and preserves bounded canonical visible untracked bytes', t => {
  const s = localFixture(t), directory = join(s.root, '.local-plans'); mkdirSync(directory);
  writeFileSync(join(directory, 'one.md'), 'owner plan one\n');
  writeFileSync(join(s.root, 'keep.md'), 'owner plan two\n');
  const plan = s.plan(), bound = plan.policy.canonicalUntrackedInventory;
  assert.equal(bound.schema, 'agentic-os/canonical-untracked-inventory/v1');
  assert.equal(bound.entries, 2); assert.equal(bound.bytes, Buffer.byteLength('owner plan one\nowner plan two\n'));
  const receipt = s.apply(plan, () => {});
  assert.equal(receipt.result, 'quarantined'); assert.equal(receipt.bytesDeleted, false);
  assert.equal(readFileSync(join(directory, 'one.md'), 'utf8'), 'owner plan one\n');
  assert.equal(readFileSync(join(s.root, 'keep.md'), 'utf8'), 'owner plan two\n');
  assert.equal(git(s.root, 'status', '--porcelain', '--untracked-files=all'), '?? .local-plans/one.md\n?? keep.md');
});

test('integrated cleanup blocks when bound canonical untracked paths or bytes drift', t => {
  const content = localFixture(t); writeFileSync(join(content.root, 'keep.md'), 'before\n');
  const contentPlan = content.plan(); writeFileSync(join(content.root, 'keep.md'), 'after\n');
  assert.throws(() => content.apply(contentPlan, () => {}), /snapshot-policy-drift/);
  assert.equal(existsSync(content.target), true); assert.equal(readFileSync(join(content.root, 'keep.md'), 'utf8'), 'after\n');

  const path = localFixture(t), pathPlan = path.plan(); writeFileSync(join(path.root, 'new.md'), 'new owner plan\n');
  assert.throws(() => path.apply(pathPlan, () => {}), /snapshot-policy-drift/);
  assert.equal(existsSync(path.target), true); assert.equal(readFileSync(join(path.root, 'new.md'), 'utf8'), 'new owner plan\n');
});

test('detached cleanup binds canonical drafts and rejects changes before quarantine', t => {
  const s = fixture(t), draft = join(s.root, 'keep.md');
  const cleanPlan = s.plan();
  assert.equal(Object.hasOwn(cleanPlan.policy, 'canonicalUntrackedInventory'), false);
  writeFileSync(draft, 'first draft\n');
  assert.throws(() => s.apply(cleanPlan), /snapshot-policy-drift/);
  const plan = s.plan(); assert.equal(plan.policy.canonicalUntrackedInventory.entries, 1);
  writeFileSync(draft, 'other draft\n');
  assert.throws(() => s.apply(plan), /snapshot-policy-drift/);
  assert.equal(existsSync(s.target), true);
  assert.equal(s.apply(s.plan()).bytesDeleted, false);
  assert.equal(readFileSync(draft, 'utf8'), 'other draft\n');
});

test('tracked canonical edits block detached cleanup and archives still require a clean controller', t => {
  const snapshot = fixture(t), archive = fixture(t, { archive: true });
  writeFileSync(join(snapshot.root, 'product.txt'), 'in progress\n');
  writeFileSync(join(archive.root, 'keep.md'), 'archive draft\n');
  for (const s of [snapshot, archive]) {
    assert.throws(s.plan, /snapshot-controller-drift/);
    assert.equal(existsSync(s.target), true);
  }
});

test('Git-only cleanup rejects unknown lanes, head drift, open readers, wrong consent and origin changes before moving', t => {
  const s = localFixture(t), plan = s.plan();
  assert.throws(() => s.plan({ ref: 'agent/fixture/other' }), /integrated-lane-binding/);
  assert.throws(() => s.plan({ expectedHead: 'f'.repeat(40) }), /snapshot-controller-drift/);
  assert.throws(() => s.apply(plan, () => {}, { authorization: 'agentic-os:other' }), /authorization/);
  assert.throws(() => s.apply(plan, () => {}, { stopped: false }), /authorization/);
  assert.throws(() => s.apply(plan, path => { if (path === plan.observation.adminPath) throw Error('open reader'); }), /open reader/);
  git(s.origin, 'update-ref', '-d', `refs/heads/${s.ref}`);
  assert.throws(() => s.apply(plan, () => {}), /integrated-origin-ref-drift/);
  git(s.root, 'remote', 'set-url', 'origin', 'https://example.invalid/origin');
  assert.throws(s.plan, /integrated-local-origin/);
  assert.equal(existsSync(s.target), true);
  assert.equal(existsSync(plan.observation.adminPath), true);
});

test('Git-only cleanup requires all three target selectors on the unified command', () => {
  const selectors = ['--ref=agent/fixture/schedule', '--target=/tmp/target', `--expected-head=${'1'.repeat(40)}`];
  const command = ['plan', '--mode=local-integrated'];
  assert.equal(validateCommandArguments('cleanup', [...command, ...selectors]), null);
  for (const missing of selectors)
    assert.ok(validateCommandArguments('cleanup', [...command, ...selectors.filter(flag => flag !== missing)]));
  assert.ok(validateCommandArguments('cleanup-user', [...command, ...selectors]));
});


test('checked local provider quarantines an approved ancestor and refuses missing approval', async t => {
  const s = fixture(t, { local: true, checked: true });
  writeFileSync(join(s.target, 'product.txt'), 'approved change\n');
  git(s.target, 'commit', '-am', 'checked lane');
  const head = git(s.target, 'rev-parse', 'HEAD');
  git(s.target, 'push', 'origin', s.ref);
  const lane = { ...get(s.ref, s.root), head, writePaths: ['product.txt'] };
  put(lane, s.root);
  const binding = candidateBinding(s.profile, s.ref, s.head, head, lane.writePaths);
  recordChecks(s.origin, s.profile, binding);
  const approved = await approveOrIntegrate({ root: s.root, profile: s.profile, ref: s.ref,
    head, lane, approval: true, integrate: true });
  git(s.root, 'fetch', 'origin', 'main'); git(s.root, 'merge', '--ff-only', 'origin/main');
  writeFileSync(join(s.root, 'later.txt'), 'new protected work\n');
  git(s.root, 'add', 'later.txt'); git(s.root, 'commit', '-m', 'advance main'); git(s.root, 'push', 'origin', 'main');
  const canonical = git(s.root, 'rev-parse', 'HEAD');
  const plan = () => planLocalWorktreeCleanup({ cwd: s.root, mode: 'local-integrated',
    ref: s.ref, target: s.target, expectedHead: head, now: () => NOW });
  const planned = plan();
  assert.equal(planned.canonical, canonical);
  assert.equal(planned.snapshotHead, head);
  assert.deepEqual(planned.policy.integration.proof, { approval: approved.approval, checks: approved.checks });
  const approvalRef = git(s.origin, 'for-each-ref', '--format=%(refname)', 'refs/agentic-os/local/approval');
  git(s.origin, 'update-ref', '-d', approvalRef, approved.approval);
  assert.throws(plan, /approve the published head/u);
  git(s.origin, 'update-ref', approvalRef, approved.approval);
  const receipt = applyLocalWorktreeCleanup(planned, { cwd: s.root, stopped: true, now: () => NOW,
    authorization: `agentic-os:local-integrated-cleanup:${planned.planDigest}` }, { createReaderProbe: () => () => {} });
  assert.equal(receipt.snapshotHead, head);
  assert.equal(receipt.canonicalRevision, canonical);
  assert.equal(receipt.bytesDeleted, false);
});
