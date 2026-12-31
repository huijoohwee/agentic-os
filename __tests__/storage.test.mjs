import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, realpathSync,
  rmSync, renameSync, symlinkSync, readlinkSync, chmodSync, linkSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { planStorage, applyStorage, runStorage } from '../bin/agentic-os-storage.mjs';
import { inventoryRecovery } from '../bin/agentic-os-storage-recovery.mjs';
import { observeQuarantineManifest } from '../src/cleanup-manifest.mjs';
import { acquireOperationLock, finishOperationLock } from '../src/git.mjs';

const NOW = Date.parse('2026-09-11T00:00:00Z');
const LIMITS = { byteCeiling: 512 * 1024 * 1024, entryCeiling: 25000 };
const git = (root, args, input) => execFileSync('git', args, { cwd: root, encoding: 'utf8',
  input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-storage-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, ['init', '-q', '--initial-branch=main']);
  git(root, ['config', 'user.name', 'Fixture']); git(root, ['config', 'user.email', 'fixture@example.invalid']);
  git(root, ['config', 'gc.auto', '0']);
  writeFileSync(join(root, 'file'), 'source\n'); git(root, ['add', '.']); git(root, ['commit', '-qm', 'base']);
  const plan = (kind, options = {}) => planStorage({ cwd: root, kind, ...options }, NOW);
  const apply = (p, options = {}) => applyStorage(p, { authorization: `agentic-os:storage:${p.planDigest}`,
    stopped: true, now: NOW, ...options });
  return { root, plan, apply };
}
function quarantine(s, eligibilitySchema = null) {
  const id = 'a'.repeat(64), q = join(s.root, '.git/agentic-os-cleanup-quarantine', id);
  const projection = join(q, 'projection'), registration = join(q, 'registration');
  mkdirSync(join(projection, 'node_modules/pkg'), { recursive: true }); mkdirSync(registration);
  writeFileSync(join(projection, 'source.txt'), 'authored work remains\n');
  writeFileSync(join(projection, 'node_modules/pkg/index.js'), 'export const x = "compressible";\n'.repeat(100000));
  chmodSync(join(projection, 'node_modules/pkg/index.js'), 0o755);
  symlinkSync('pkg/index.js', join(projection, 'node_modules/executable'));
  writeFileSync(join(registration, 'HEAD'), 'recovery metadata\n');
  const manifest = observeQuarantineManifest(projection, LIMITS);
  const eligibility = eligibilitySchema === 'local-owner-authorized-quarantine-eligibility/v1'
    ? { schema: eligibilitySchema, planDigest: id,
      projectionManifest: { digest: manifest.digest, bytes: manifest.bytes, entries: manifest.entries } }
    : { ...(eligibilitySchema ? { schema: eligibilitySchema } : {}),
      [eligibilitySchema === 'agentic-os/worktree-cleanup-eligibility/v1' || !eligibilitySchema
        ? 'cleanupPlanDigest' : 'planDigest']: id,
      projectionManifestDigest: manifest.digest, projectionBytes: manifest.bytes, projectionEntries: manifest.entries };
  writeFileSync(join(q, 'operation.json'), JSON.stringify({ schema: 'agentic-os/worktree-quarantine-operation/v1',
    eligibility }));
  return { id, q, projection, manifest,
    plan: () => planStorage({ cwd: s.root, kind: 'dependencies', quarantine: id }, NOW) };
}
test('Git compaction retains reachable, reflog-only and unreachable loose/packed objects and recovery pack', t => {
  const s = fixture(t), root = s.root;
  const base = git(root, ['rev-parse', 'HEAD']);
  writeFileSync(join(root, 'file'), 'reflog-only commit');
  git(root, ['commit', '-qam', 'reflog evidence']);
  const reflogOnly = git(root, ['rev-parse', 'HEAD']);
  git(root, ['reset', '--hard', base]);
  const peer = join(root, 'peer'); git(root, ['worktree', 'add', '-qb', 'peer', peer]);
  const loose = git(root, ['hash-object', '-w', '--stdin'], 'unreachable loose bytes');
  const packed = git(root, ['hash-object', '-w', '--stdin'], 'unreachable packed bytes');
  git(root, ['pack-objects', join(root, '.git/objects/pack/pack')], `${packed}\n`);
  git(root, ['prune-packed']);
  for (let i = 0; i < 160; i++) git(root, ['hash-object', '-w', '--stdin'], `${i} recoverable bytes\n`.repeat(300));
  const plan = s.plan('git'), refs = git(root, ['show-ref']);
  const receipt = s.apply(plan);
  assert.equal(receipt.objectIdsPreserved, true); assert.equal(receipt.refsPreserved, true);
  assert.equal(git(root, ['show-ref']), refs);
  assert.equal(git(root, ['cat-file', '-p', loose]), 'unreachable loose bytes');
  assert.equal(git(root, ['cat-file', '-p', packed]), 'unreachable packed bytes');
  assert.equal(git(root, ['cat-file', '-t', reflogOnly]), 'commit');
  assert.ok(existsSync(join(receipt.backupDirectory, 'worktrees/peer/HEAD')));
  assert.ok(existsSync(receipt.backupDirectory)); assert.ok(existsSync(receipt.receiptPath));
  assert.equal(s.plan('git').before.objectDigest, plan.before.objectDigest);
  assert.equal(s.apply(plan, { now: NOW + 3600001 }).replayed, true);
});
test('invalid consent, expiration, modified plans and busy clones refuse before compaction', t => {
  const s = fixture(t), plan = s.plan('git');
  assert.throws(() => s.apply(plan, { authorization: 'guess' }), /authorization/);
  assert.throws(() => s.apply(plan, { stopped: false }), /authorization/);
  assert.throws(() => s.apply(plan, { now: NOW + 3600000 }), /expired/);
  assert.throws(() => s.apply({ ...plan, target: s.root }), /binding/);
  const lock = acquireOperationLock('agentic-os-worktree-cleanup', s.root);
  try { assert.throws(() => s.apply(plan), /busy/); }
  finally { finishOperationLock(lock, { label: 'test', result: null }); }
  assert.ok(!existsSync(join(s.root, '.git/agentic-os-storage', plan.planDigest)));
});
test('new objects invalidate a plan, partial operations stay intact, and active Git locks block', t => {
  const s = fixture(t), stale = s.plan('git');
  git(s.root, ['hash-object', '-w', '--stdin'], 'new recovery data');
  assert.throws(() => s.apply(stale), /plan-drift/);
  const plan = s.plan('git'), partial = join(s.root, '.git/agentic-os-storage', plan.planDigest);
  mkdirSync(partial, { recursive: true }); writeFileSync(join(partial, 'evidence'), 'preserve');
  assert.throws(() => s.apply(plan), /partial-operation-retained/);
  assert.equal(readFileSync(join(partial, 'evidence'), 'utf8'), 'preserve');
  writeFileSync(join(s.root, '.git/index.lock'), 'other writer');
  assert.throws(() => s.apply(plan), /git-writer/);
});
test('APFS dependency compression preserves original projection manifest, modes, symlinks and receipt bytes',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), q = quarantine(s), plan = q.plan();
    const original = readFileSync(join(q.q, 'operation.json'));
    const receipt = s.apply(plan);
    assert.equal(receipt.contentPreserved, true);
    assert.deepEqual(observeQuarantineManifest(q.projection, LIMITS), q.manifest);
    assert.deepEqual(readFileSync(join(q.q, 'operation.json')), original);
    assert.equal(readlinkSync(join(q.projection, 'node_modules/executable')), 'pkg/index.js');
    assert.ok(receipt.afterAllocatedBytes <= receipt.beforeAllocatedBytes);
    assert.equal(s.apply(plan).replayed, true);
  });
test('dependency compression binds current cleanup eligibility schemas to their original manifests',
  { skip: process.platform !== 'darwin' }, t => {
    for (const schema of ['agentic-os/user-cleanup-eligibility/v1',
      'agentic-os/empty-active-lane-retirement-eligibility/v1',
      'local-owner-authorized-quarantine-eligibility/v1']) {
      const s = fixture(t), q = quarantine(s, schema), plan = q.plan();
      const original = readFileSync(join(q.q, 'operation.json'));
      const receipt = s.apply(plan);
      assert.equal(receipt.contentPreserved, true, schema);
      assert.deepEqual(observeQuarantineManifest(q.projection, LIMITS), q.manifest, schema);
      assert.deepEqual(readFileSync(join(q.q, 'operation.json')), original, schema);
      assert.equal(receipt.quarantineReceiptPreserved, true, schema);
    }
  });
test('dependency compression rejects current eligibility digest or projection drift', { skip: process.platform !== 'darwin' }, t => {
  const s = fixture(t), q = quarantine(s, 'agentic-os/user-cleanup-eligibility/v1');
  const operationPath = join(q.q, 'operation.json'), operation = JSON.parse(readFileSync(operationPath));
  operation.eligibility.planDigest = 'b'.repeat(64);
  writeFileSync(operationPath, JSON.stringify(operation));
  assert.throws(q.plan, /quarantine-operation/);
});
test('dependency drift, symlink targets and unrelated paths are rejected', { skip: process.platform !== 'darwin' }, t => {
  const s = fixture(t), q = quarantine(s);
  assert.throws(() => planStorage({ cwd: s.root, kind: 'dependencies', quarantine: '../escape' }, NOW), /quarantine-id/);
  writeFileSync(join(q.projection, 'source.txt'), 'changed authored bytes');
  assert.throws(q.plan, /quarantine-drift/);
  const other = fixture(t), otherQ = quarantine(other);
  rmSync(join(otherQ.projection, 'node_modules'), { recursive: true });
  symlinkSync(join(q.projection, 'node_modules'), join(otherQ.projection, 'node_modules'));
  assert.throws(otherQ.plan, /directory-alias/);
});
test('failure after dependency copy preserves original and blocks unsafe replay', { skip: process.platform !== 'darwin' }, t => {
  const s = fixture(t), q = quarantine(s), plan = q.plan();
  assert.throws(() => s.apply(plan, { progress() {
    writeFileSync(join(q.projection, 'node_modules/pkg/index.js'), 'changed during operation');
  } }), /compressed-content-mismatch/);
  assert.equal(readFileSync(join(q.projection, 'node_modules/pkg/index.js'), 'utf8'), 'changed during operation');
  assert.ok(existsSync(join(s.root, '.git/agentic-os-storage', plan.planDigest)));
});
test('CLI grammar rejects ambiguous, missing and unexpected flags', () => {
  for (const argv of [[], ['delete'], ['plan', '--repository=/tmp', '--kind=git', '--force'],
    ['plan', '--repository=/tmp', '--kind=git', '--kind=dependencies'], ['apply', '--plan=x'],
    ['apply', '--plan=x', '--authorize=x', '--stopped=false'],
    ['apply', '--plan=x', '--authorize=x', '--stopped', '--resume=false']]) assert.throws(() => runStorage(argv));
});
function installation(s) {
  const target = join(s.root, 'node_modules'); mkdirSync(join(target, '.bin'), { recursive: true });
  writeFileSync(join(s.root, 'package.json'), '{"private":true}\n');
  writeFileSync(join(s.root, 'package-lock.json'), '{"lockfileVersion":3}\n');
  writeFileSync(join(target, 'run'), '#!/bin/sh\nprintf "installed-ok\\n"\n' + '# compressible bytes\n'.repeat(150000));
  chmodSync(join(target, 'run'), 0o755); symlinkSync('../run', join(target, '.bin/run'));
  return { target, plan: () => s.plan('worktree-dependencies') };
}
async function hold(t, cwd, file = null) {
  const child = spawn(process.execPath, ['-e',
    'if(process.argv[1])require("fs").openSync(process.argv[1],"r");process.stdout.write("ready");setInterval(()=>{},1000)',
    ...(file ? [file] : [])], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) {
    const closed = once(child, 'exit'); child.kill(); await closed;
  } });
  await once(child.stdout, 'data'); return child;
}
test('idle checkout compression preserves executable packages, source bytes, links and replay',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), installed = installation(s), plan = installed.plan();
    const status = git(s.root, ['status', '--porcelain=v1', '-uall']);
    const receipt = s.apply(plan);
    assert.equal(receipt.contentPreserved, true); assert.equal(receipt.packageSourcesPreserved, true);
    assert.equal(receipt.dependenciesRemoved, false); assert.equal(receipt.quarantineReceiptPreserved, undefined);
    assert.deepEqual(observeQuarantineManifest(installed.target, LIMITS), plan.before.dependencies);
    assert.equal(execFileSync(join(installed.target, '.bin/run'), { encoding: 'utf8' }), 'installed-ok\n');
    assert.equal(git(s.root, ['status', '--porcelain=v1', '-uall']), status);
    assert.equal(s.apply(plan).replayed, true);
  });
test('checkout package manifest, lockfile and HEAD changes invalidate idle dependency plans',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), installed = installation(s);
    for (const name of ['package.json', 'package-lock.json']) {
      const plan = installed.plan(); writeFileSync(join(s.root, name), '{"changed":true}\n');
      assert.throws(() => s.apply(plan), /plan-drift/);
    }
    const plan = installed.plan(); git(s.root, ['commit', '--allow-empty', '-qm', 'new head']);
    assert.throws(() => s.apply(plan), /plan-drift/);
  });
test('checkout dependency plans bind local alternates while Git compaction rejects them',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), installed = installation(s), alternate = fixture(t);
    const alternates = join(s.root, '.git/objects/info/alternates');
    const source = `${join(alternate.root, '.git/objects')}\n`;
    writeFileSync(alternates, source);
    const plan = installed.plan();
    assert.equal(plan.before.objectAlternates.bytes, Buffer.byteLength(source));
    assert.match(plan.before.objectAlternates.digest, /^[a-f0-9]{64}$/u);
    writeFileSync(alternates, `${join(s.root, '.git/objects')}\n`);
    assert.throws(() => s.apply(plan), /object-alternates-drift/);
    assert.ok(!existsSync(join(s.root, '.git/agentic-os-storage', plan.planDigest)));
  });
test('Git object compaction remains fail-closed when local alternates exist', t => {
  const s = fixture(t), alternate = fixture(t);
  writeFileSync(join(s.root, '.git/objects/info/alternates'), `${join(alternate.root, '.git/objects')}\n`);
  assert.throws(() => s.plan('git'), /object-alternates/);
});
test('a checkout process blocks compression even when it holds no dependency file open',
  { skip: process.platform !== 'darwin' }, async t => {
    const s = fixture(t), installed = installation(s), plan = installed.plan();
    const child = await hold(t, s.root);
    assert.throws(() => s.apply(plan), new RegExp(`dependencies-in-use-pid-${child.pid}`));
    assert.ok(!existsSync(join(s.root, '.git/agentic-os-storage', plan.planDigest)));
    assert.deepEqual(observeQuarantineManifest(installed.target, LIMITS), plan.before.dependencies);
  });
test('open dependencies from a process outside the checkout block compression',
  { skip: process.platform !== 'darwin' }, async t => {
    const s = fixture(t), installed = installation(s), plan = installed.plan();
    const child = await hold(t, tmpdir(), join(installed.target, 'run'));
    assert.throws(() => s.apply(plan), new RegExp(`dependencies-in-use-pid-${child.pid}`));
    assert.ok(!existsSync(join(s.root, '.git/agentic-os-storage', plan.planDigest)));
  });
test('checkout compression rejects aliases, tracked installations and ambiguous targets',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), installed = installation(s);
    assert.throws(() => planStorage({ cwd: s.root, kind: 'worktree-dependencies', quarantine: 'a'.repeat(64) }), /kind/);
    git(s.root, ['add', 'node_modules/run']); assert.throws(installed.plan, /tracked-dependencies/);
    git(s.root, ['reset', '-q', '--', 'node_modules/run']);
    const source = join(s.root, 'package.json'); rmSync(source);
    symlinkSync('package-lock.json', source); assert.throws(installed.plan, /unsafe/);
    rmSync(source); writeFileSync(source, '{}');
    rmSync(installed.target, { recursive: true }); symlinkSync('.git', installed.target);
    assert.throws(installed.plan, /directory-alias/);
  });
test('verified pre-swap compression resumes after package source drift clears',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), installed = installation(s), plan = installed.plan();
    const lockPath = join(s.root, 'package-lock.json'), lockBytes = readFileSync(lockPath);
    assert.throws(() => s.apply(plan, { progress() {
      writeFileSync(lockPath, '{"changed":true}');
    } }), /drift-before-swap/);
    assert.deepEqual(observeQuarantineManifest(installed.target, LIMITS), plan.before.dependencies);
    const operation = join(s.root, '.git/agentic-os-storage', plan.planDigest);
    assert.ok(existsSync(join(operation, 'compressed'))); assert.ok(!existsSync(join(operation, 'original')));
    writeFileSync(lockPath, lockBytes);
    const stagedRun = join(operation, 'compressed/run'), stagedBytes = readFileSync(stagedRun);
    writeFileSync(stagedRun, 'changed prepared bytes');
    assert.throws(() => s.apply(plan, { resume: true }), /resume-staged-content/);
    assert.deepEqual(observeQuarantineManifest(installed.target, LIMITS), plan.before.dependencies);
    writeFileSync(stagedRun, stagedBytes);
    const receipt = s.apply(plan, { resume: true });
    assert.equal(receipt.resumed, true); assert.equal(receipt.contentPreserved, true);
    assert.ok(!existsSync(join(operation, 'compressed'))); assert.ok(!existsSync(join(operation, 'original')));
    assert.deepEqual(observeQuarantineManifest(installed.target, LIMITS), plan.before.dependencies);
    assert.equal(execFileSync(join(installed.target, '.bin/run'), { encoding: 'utf8' }), 'installed-ok\n');
  });
test('fresh dependency plan resumes verified staging after HEAD-only drift',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), installed = installation(s), original = installed.plan();
    assert.throws(() => s.apply(original, { progress() {
      git(s.root, ['commit', '--allow-empty', '-qm', 'unrelated source update']);
    } }), /drift-before-swap/);
    const operation = join(s.root, '.git/agentic-os-storage', original.planDigest);
    const originalPlanBytes = readFileSync(join(operation, 'plan.json'));
    const resumed = s.plan('worktree-dependencies', { resumeFrom: original.planDigest });
    assert.notEqual(resumed.before.checkoutHead, original.before.checkoutHead);
    assert.throws(() => s.apply(resumed, { resume: true, now: resumed.issuedAt,
      progress(message) { if (message.startsWith('Dependency swap complete;')) throw Error('simulated resumed interruption'); },
    }), /simulated resumed interruption/);
    assert.ok(existsSync(join(operation, 'swap.json')));
    const receipt = s.apply(resumed, { resume: true, now: resumed.issuedAt });
    assert.equal(receipt.resumed, true); assert.equal(receipt.planDigest, resumed.planDigest);
    assert.equal(receipt.contentPreserved, true); assert.equal(receipt.packageSourcesPreserved, true);
    assert.deepEqual(readFileSync(join(operation, 'plan.json')), originalPlanBytes);
    assert.deepEqual(JSON.parse(readFileSync(join(operation, 'swap.json'))).resumePlan, resumed);
    assert.ok(!existsSync(join(operation, 'compressed'))); assert.ok(!existsSync(join(operation, 'original')));
    assert.deepEqual(observeQuarantineManifest(installed.target, LIMITS), resumed.before.dependencies);
    assert.equal(execFileSync(join(installed.target, '.bin/run'), { encoding: 'utf8' }), 'installed-ok\n');
    assert.equal(s.apply(resumed, { resume: true, now: resumed.issuedAt + 3600001 }).replayed, true);
  });
test('fresh dependency resume rejects changed package inputs and preserves staged data',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), installed = installation(s), original = installed.plan();
    assert.throws(() => s.apply(original, { progress() {
      git(s.root, ['commit', '--allow-empty', '-qm', 'unrelated source update']);
    } }), /drift-before-swap/);
    const operation = join(s.root, '.git/agentic-os-storage', original.planDigest);
    writeFileSync(join(s.root, 'package-lock.json'), '{"changed":true}\n');
    assert.throws(() => s.plan('worktree-dependencies', { resumeFrom: original.planDigest }), /resume-source-drift/);
    assert.ok(existsSync(join(operation, 'compressed')));
    assert.deepEqual(observeQuarantineManifest(installed.target, LIMITS), original.before.dependencies);
  });
function interruptedSwap(s) {
  const installed = installation(s), plan = installed.plan();
  assert.throws(() => s.apply(plan, { progress(message) {
    if (message.startsWith('Dependency swap complete;')) throw Error('simulated interruption after swap');
  } }), /simulated interruption/);
  return { ...installed, plan, operation: join(s.root, '.git/agentic-os-storage', plan.planDigest) };
}
test('explicit resume finalizes an interrupted swap only after revalidating both copies and consent',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), i = interruptedSwap(s);
    assert.throws(() => s.apply(i.plan), /partial-operation-retained/);
    assert.throws(() => s.apply(i.plan, { resume: true, stopped: false }), /authorization/);
    const receipt = s.apply(i.plan, { resume: true });
    assert.equal(receipt.resumed, true); assert.equal(receipt.contentPreserved, true);
    assert.ok(!existsSync(join(i.operation, 'original')));
    assert.deepEqual(observeQuarantineManifest(i.target, LIMITS), i.plan.before.dependencies);
    assert.equal(s.apply(i.plan, { resume: true }).replayed, true);
  });
test('resume rejects altered recovery journals or copies while preserving all remaining bytes',
  { skip: process.platform !== 'darwin' }, t => {
    for (const path of ['swap.json', 'original/run']) {
      const s = fixture(t), i = interruptedSwap(s);
      writeFileSync(join(i.operation, path), path === 'swap.json' ? '{}' : 'authored changed bytes');
      assert.throws(() => s.apply(i.plan, { resume: true }), /resume-journal|drift-after-swap/);
      assert.ok(existsSync(join(i.operation, 'original'))); assert.ok(existsSync(i.target));
      assert.ok(!existsSync(join(i.operation, 'receipt.json')));
    }
  });
test('resume still refuses live checkout readers and cannot create an unplanned operation',
  { skip: process.platform !== 'darwin' }, async t => {
    const s = fixture(t), i = interruptedSwap(s), child = await hold(t, s.root);
    assert.throws(() => s.apply(i.plan, { resume: true }), new RegExp(`dependencies-in-use-pid-${child.pid}`));
    assert.ok(existsSync(join(i.operation, 'original')));
    const other = fixture(t), installed = installation(other);
    assert.throws(() => other.apply(installed.plan(), { resume: true }), /resume-missing-operation/);
  });

test('small or already packed stores do not accumulate recovery copies', t => {
  const s = fixture(t), receipt = s.apply(s.plan('git'));
  assert.equal(receipt.skipped, 'below-growth-threshold');
  assert.equal(receipt.backupAllocatedBytes, 0);
  assert.equal(receipt.netBytesReclaimed, 0);
  const next = planStorage({ cwd: s.root, kind: 'git' }, NOW + 1);
  assert.equal(s.apply(next, { now: NOW + 1 }).skipped, 'below-growth-threshold');
});
test('uneconomic repacks discard only the verified candidate and retain the source', t => {
  const s = fixture(t), root = s.root;
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(git(root, ['hash-object', '-w', '--stdin'], `object ${i}`));
  for (const group of [ids.slice(0, 3), ids.slice(3)])
    git(root, ['pack-objects', join(root, '.git/objects/pack/pack')], group.join('\n') + '\n');
  git(root, ['prune-packed']);
  const plan = s.plan('git'), receipt = s.apply(plan);
  assert.equal(receipt.skipped, 'no-estimated-net-saving');
  assert.equal(receipt.backupAllocatedBytes, 0);
  assert.equal(s.plan('git').before.objectDigest, plan.before.objectDigest);
  assert.equal(existsSync(join(root, '.git/agentic-os-storage', plan.planDigest, 'recovery')), false);
});
test('artifact archives restore complete bytes and reject tracked, state, alias and traversal targets',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), target = join(s.root, 'output'); mkdirSync(target);
    writeFileSync(join(target, 'payload'), 'recoverable output\n'.repeat(10000));
    chmodSync(join(target, 'payload'), 0o755); symlinkSync('payload', join(target, 'link'));
    const plan = planStorage({ cwd: s.root, kind: 'artifact-archive', artifact: 'output' }, NOW);
    const receipt = s.apply(plan);
    assert.equal(receipt.archived, true); assert.equal(existsSync(target), false);
    assert.ok(receipt.netBytesReclaimed > 0); assert.equal(s.apply(plan).replayed, true);
    const restored = join(s.root, 'restore'); mkdirSync(restored);
    execFileSync('tar', ['-xzpf', join(receipt.backupDirectory, 'artifact.tar.gz'), '-C', restored]);
    assert.deepEqual(observeQuarantineManifest(join(restored, 'output'), LIMITS), plan.before.artifactManifest);
    for (const artifact of ['../output', '/output', '.git/objects', '.wrangler', 'restore/../output'])
      assert.throws(() => planStorage({ cwd: s.root, kind: 'artifact-archive', artifact }, NOW));
    git(s.root, ['add', 'restore']); git(s.root, ['commit', '-qm', 'tracked source']);
    assert.throws(() => planStorage({ cwd: s.root, kind: 'artifact-archive', artifact: 'restore' }, NOW), /tracked-artifact/);
    symlinkSync(restored, join(s.root, 'alias'));
    assert.throws(() => planStorage({ cwd: s.root, kind: 'artifact-archive', artifact: 'alias' }, NOW), /directory-alias/);
  });
test('artifact changes or an open artifact block removal and retain recovery material',
  { skip: process.platform !== 'darwin' }, async t => {
    const s = fixture(t), target = join(s.root, 'output'); mkdirSync(target);
    const file = join(target, 'payload'); writeFileSync(file, 'preserve');
    const plan = planStorage({ cwd: s.root, kind: 'artifact-archive', artifact: 'output' }, NOW);
    const reader = await hold(t, tmpdir(), file);
    assert.throws(() => s.apply(plan), /dependencies-in-use-pid/);
    const closed = once(reader, 'exit'); reader.kill(); await closed;
    assert.throws(() => s.apply(plan, { progress() { writeFileSync(file, 'new author bytes'); } }), /archive-content-mismatch/);
    assert.equal(readFileSync(file, 'utf8'), 'new author bytes');
    assert.throws(() => s.apply(plan, { resume: true }), /partial-operation-retained/);
  });

test('canonical-sync quarantine compression preserves source slots and manifest bytes',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), quarantine = 'agentic-os-canonical-sync-quarantine-ABC123';
    const target = join(s.root, '.git', quarantine); mkdirSync(target);
    const receipt = JSON.stringify({ schema: 'agentic-os-canonical-sync-quarantine/v2',
      planDigest: 'a'.repeat(64), inventoryDigest: 'b'.repeat(64), chunks: [] });
    writeFileSync(join(target, 'manifest.json'), receipt);
    writeFileSync(join(target, '0'), 'recovery slot bytes\n'.repeat(100000));
    const before = observeQuarantineManifest(target, LIMITS);
    const plan = planStorage({ cwd: s.root, kind: 'canonical-quarantine', quarantine }, NOW);
    assert.equal(s.apply(plan).quarantineReceiptPreserved, true);
    assert.deepEqual(observeQuarantineManifest(target, LIMITS), before);
    assert.equal(readFileSync(join(target, 'manifest.json'), 'utf8'), receipt);
    assert.throws(() => planStorage({ cwd: s.root, kind: 'canonical-quarantine', quarantine: '../objects' }, NOW), /quarantine-id/);
    writeFileSync(join(target, 'manifest.json'), '{}');
    assert.throws(() => planStorage({ cwd: s.root, kind: 'canonical-quarantine', quarantine }, NOW), /quarantine-manifest/);
  });

test('contained hardlinks survive compression and allocation counts each inode once',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), deps = installation(s), run = join(deps.target, 'run');
    linkSync(run, join(deps.target, 'hardlink'));
    const plan = deps.plan(), receipt = s.apply(plan);
    assert.equal(receipt.contentPreserved, true);
    assert.equal(lstatSync(run).ino, lstatSync(join(deps.target, 'hardlink')).ino);
    assert.equal(lstatSync(run).nlink, 2);
    assert.ok(plan.beforeAllocatedBytes < 4 * 1024 * 1024);
    linkSync(run, join(s.root, 'outside-installation'));
    assert.throws(deps.plan, /external-hardlink/);
  });
test('exact untracked directory compression keeps generated data online and rejects source drift',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), target = join(s.root, 'cache'); mkdirSync(target);
    writeFileSync(join(target, 'data'), 'retained cached content\n'.repeat(100000));
    const before = observeQuarantineManifest(target, LIMITS);
    const plan = planStorage({ cwd: s.root, kind: 'artifact-compression', artifact: 'cache' }, NOW);
    const receipt = s.apply(plan);
    assert.equal(receipt.contentPreserved, true); assert.equal(receipt.trackedSourcePreserved, true);
    assert.ok(receipt.netBytesReclaimed > 0);
    assert.deepEqual(observeQuarantineManifest(target, LIMITS), before);
    assert.equal(s.apply(plan).replayed, true);
  });
const LATER = NOW + 3600000;
/** One installed package whose compression stops before the swap, or right after it. */
function failedCompression(s, swapped = false, extra = {}) {
  const target = join(s.root, 'node_modules'), pkg = join(target, '@scope/pkg'), lockPath = join(s.root, 'package-lock.json');
  mkdirSync(pkg, { recursive: true }); mkdirSync(join(target, '.vite')); writeFileSync(join(target, '.vite/state'), 'tool cache');
  writeFileSync(join(pkg, 'package.json'), '{"name":"@scope/pkg","version":"1.0.0"}');
  writeFileSync(join(pkg, 'index.js'), 'export const x = "compressible";\n'.repeat(100000));
  for (const [path, body] of Object.entries(extra)) { mkdirSync(join(target, path, '..'), { recursive: true }); writeFileSync(join(target, path), body); }
  writeFileSync(join(s.root, 'package.json'), '{"private":true}\n');
  const lock = version => writeFileSync(lockPath, JSON.stringify({ packages: { 'node_modules/@scope/pkg': { version } } }));
  const commit = () => { git(s.root, ['add', 'package.json', 'package-lock.json']); git(s.root, ['commit', '-qm', 'lock']); return git(s.root, ['rev-parse', 'HEAD']); };
  lock('1.0.0'); const locked = commit(), plan = s.plan('worktree-dependencies');
  assert.throws(() => s.apply(plan, { progress(message) {
    if (!swapped) lock('2.0.0');
    else if (message.startsWith('Dependency swap complete;')) throw Error('simulated interruption');
  } }), /drift-before-swap|simulated interruption/);
  const operation = join(s.root, '.git/agentic-os-storage', plan.planDigest);
  const discard = (options = {}, now = LATER) => planStorage({ cwd: s.root, kind: 'discard', operation: plan.planDigest, ...options }, now);
  return { target, plan, operation, copy: join(operation, swapped ? 'original' : 'compressed'), lock, commit, locked, discard };
}
test('an expired failed copy is discarded only with proof and consent, and the inventory then closes it',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), f = failedCompression(s), before = inventoryRecovery({ cwd: s.root });
    assert.ok(before.unclassifiedAllocatedBytes > 0 && before.retainedAllocatedBytes === 0);
    assert.throws(() => f.discard({}, LATER - 1), /discard-not-expired/);
    assert.equal(f.discard().proof.kind, 'duplicate-of-target');
    writeFileSync(join(f.target, 'later-install'), 'changed');
    const plan = f.discard();
    assert.deepEqual([plan.proof.kind, plan.proof.commit, plan.proof.packages, plan.payload], ['locked-packages', f.locked, 1, 'compressed']);
    const refused = [[{ authorization: 'agentic-os:storage:other' }, /authorization/], [{ stopped: false }, /authorization/],
      [{ resume: true }, /arguments/], [{ now: LATER + 3600000 }, /expired/]];
    for (const [options, reason] of refused) assert.throws(() => s.apply(plan, { now: LATER, ...options }), reason);
    assert.ok(existsSync(f.copy));
    const receipt = s.apply(plan, { now: LATER });
    assert.deepEqual([receipt.discarded, receipt.contentPreserved, receipt.bytesReclaimed], [true, false, plan.allocatedBytes]);
    assert.ok(!existsSync(f.copy) && existsSync(join(f.operation, 'plan.json')) && existsSync(join(f.target, 'later-install')));
    const after = inventoryRecovery({ cwd: s.root });
    assert.deepEqual([after.operations[0].state, after.unclassifiedAllocatedBytes], ['completed-no-payload', 0]);
    assert.throws(() => f.discard(), /discard-phase/);
  });
test('a failed copy that nothing proves rebuildable stays',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), f = failedCompression(s); rmSync(f.target, { recursive: true });
    const newer = f.commit();
    assert.throws(() => f.discard({ rebuildFrom: newer }), /discard-unlocked-node_modules\/@scope\/pkg/);
    assert.equal(f.discard({ rebuildFrom: f.locked }).proof.commit, f.locked);
    const loose = git(s.root, ['commit-tree', `${f.locked}^{tree}`, '-m', 'on no ref']);
    assert.throws(() => f.discard({ rebuildFrom: loose }), /discard-commit-unretained/);
    writeFileSync(join(f.copy, 'notes.txt'), 'authored'); assert.throws(() => f.discard(), /discard-content/);
    rmSync(join(f.copy, 'notes.txt')); writeFileSync(join(f.operation, 'unknown'), ''); assert.throws(() => f.discard(), /discard-phase/);
    assert.ok(existsSync(join(f.copy, '@scope/pkg/index.js')));
    assert.throws(() => planStorage({ cwd: s.root, kind: 'git', rebuildFrom: f.locked }, NOW), /arguments/);
  });
test('a copy with other files, or a package from another source, is not rebuildable',
  { skip: process.platform !== 'darwin' }, t => {
    const record = resolved => JSON.stringify({ packages: { 'node_modules/@scope/pkg': { version: '1.0.0', resolved } } });
    for (const extra of [{ '.cache/proof.png': 'only copy' }, { '.package-lock.json': record('https://example.invalid/other.tgz') }]) {
      const s = fixture(t), f = failedCompression(s, false, extra); rmSync(f.target, { recursive: true });
      assert.throws(() => f.discard(), /discard-unlocked-node_modules\//);
      assert.ok(existsSync(join(f.copy, Object.keys(extra)[0])));
    }
  });
test('an interrupted removal can finish, and a checkout without its packages keeps the copy',
  { skip: process.platform !== 'darwin' }, t => {
    const s = fixture(t), f = failedCompression(s, true), aside = join(s.root, 'aside');
    renameSync(f.target, aside); assert.throws(() => f.discard(), /discard-target-absent/); renameSync(aside, f.target);
    const plan = f.discard(); assert.deepEqual([plan.payload, plan.proof.kind], ['original', 'duplicate-of-target']);
    writeFileSync(join(f.operation, 'discard.json'), JSON.stringify(plan)); rmSync(join(f.copy, '@scope'), { recursive: true });
    assert.throws(() => s.apply(plan, { now: LATER }), /plan-drift/);
    assert.equal(s.apply(f.discard(), { now: LATER }).discarded, true);
    assert.ok(!existsSync(f.copy) && existsSync(join(f.target, '@scope/pkg/index.js')));
  });
