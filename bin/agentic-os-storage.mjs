#!/usr/bin/env node
/** On-demand storage compaction. Content preservation is distinct from lifecycle cleanup. */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, readdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { acquireOperationLock, finishOperationLock } from '../src/git.mjs';
import { readBoundedStableFile } from '../src/cleanup-manifest.mjs';
import { MAX_OUTPUT, hash, digest, fail, same, direct, command, git, location, allocated,
  storageManifest, privateDirectory, flushDirectory, durableJson, flushTree } from './agentic-os-storage-files.mjs';
import { RECOVERY_KINDS, configureRecovery, planRecovery, applyRecovery, inventoryRecovery,
  recoveryLocation } from './agentic-os-storage-recovery.mjs';
import { reportStorage } from './agentic-os-storage-report.mjs';
import { workspaceLaneCache } from '../src/start-lock-recovery.mjs';

const SCHEMA = 'agentic-os/storage-plan/v1';
const KINDS = ['git', 'dependencies', 'worktree-dependencies', 'artifact-archive', 'artifact-compression', 'canonical-quarantine'];
function inventory(root, common) {
  const objects = git(root, ['cat-file', '--batch-all-objects', '--batch-check=%(objectname)'])
    .trim().split('\n').filter(Boolean).sort();
  if (objects.length > 500000 || objects.some(x => !/^[a-f0-9]{40,64}$/u.test(x))) fail('object-inventory');
  const refs = git(root, ['for-each-ref', '--format=%(refname) %(objectname) %(symref)']);
  const worktrees = git(root, ['worktree', 'list', '--porcelain']);
  const logs = existsSync(join(common, 'logs'))
    ? storageManifest(join(common, 'logs')) : null;
  const worktreeLogs = {}, admin = join(common, 'worktrees');
  if (existsSync(admin)) for (const name of readdirSync(direct(admin)).sort()) {
    const log = join(direct(join(admin, name)), 'logs');
    if (existsSync(log)) worktreeLogs[name] = storageManifest(log);
  }
  return { objects, refs, state: { objectDigest: digest(objects), objectCount: objects.length,
    refsDigest: hash(refs), worktreesDigest: hash(worktrees), logs, worktreeLogs } };
}
function dependencyState(common, quarantine) {
  if (!/^[a-f0-9]{64}$/u.test(quarantine ?? '')) fail('quarantine-id');
  const container = direct(join(common, 'agentic-os-cleanup-quarantine'));
  const coordinate = direct(join(container, quarantine)), projection = direct(join(coordinate, 'projection'));
  const target = direct(join(projection, 'node_modules'));
  const operationBytes = readBoundedStableFile(join(coordinate, 'operation.json'), 64000, 'storage-operation');
  const operation = JSON.parse(operationBytes), e = operation.eligibility;
  const digestField = ({ 'agentic-os/worktree-cleanup-eligibility/v1': 'cleanupPlanDigest',
    'agentic-os/user-cleanup-eligibility/v1': 'planDigest',
    'agentic-os/empty-active-lane-retirement-eligibility/v1': 'planDigest',
    'local-owner-authorized-quarantine-eligibility/v1': 'planDigest' })[e?.schema]
    ?? (e?.schema === undefined ? 'cleanupPlanDigest' : null);
  if (operation.schema !== 'agentic-os/worktree-quarantine-operation/v1'
    || !digestField || e[digestField] !== quarantine) fail('quarantine-operation');
  const expected = e.projectionManifest ?? e;
  const projectionManifest = storageManifest(projection);
  if (projectionManifest.digest !== (expected.digest ?? expected.projectionManifestDigest)
    || projectionManifest.bytes !== (expected.bytes ?? expected.projectionBytes)
    || projectionManifest.entries !== (expected.entries ?? expected.projectionEntries))
    fail('quarantine-drift');
  const registration = direct(join(coordinate, 'registration'));
  return { target, state: { operationDigest: hash(operationBytes), projectionManifest,
    registrationManifest: storageManifest(registration),
    dependencies: storageManifest(target) } };
}
function worktreeDependencyState(root, objectAlternates = undefined) {
  const target = direct(join(root, 'node_modules')), packageFiles = {};
  for (const name of ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml',
    'yarn.lock', 'bun.lock', 'bun.lockb', '.npmrc', '.yarnrc.yml']) {
    const path = join(root, name), present = lstatSync(path, { throwIfNoEntry: false });
    packageFiles[name] = present ? hash(readBoundedStableFile(path, MAX_OUTPUT, 'package-source')) : null;
  }
  if (packageFiles['package.json'] === null) fail('package-source');
  if (git(root, ['ls-files', '-z', '--', 'node_modules']).length) fail('tracked-dependencies');
  return { target, state: { checkoutHead: git(root, ['rev-parse', 'HEAD']).trim(), packageFiles,
    dependencies: storageManifest(target), ...(objectAlternates === undefined ? {} : { objectAlternates }) } };
}
function artifactState(root, artifact) {
  if (typeof artifact !== 'string' || artifact.split('/').some(p => !p || ['.', '..', '.git', '.wrangler'].includes(p)))
    fail('artifact-path');
  let target = root;
  for (const part of artifact.split('/')) target = direct(join(target, part));
  if (git(root, ['--literal-pathspecs', 'ls-files', '-z', '--', artifact]).length) fail('tracked-artifact');
  return { target, state: { checkoutHead: git(root, ['rev-parse', 'HEAD']).trim(),
    artifactManifest: storageManifest(target) } };
}
function canonicalQuarantineState(common, quarantine) {
  if (!/^agentic-os-canonical-sync-quarantine-[A-Za-z0-9]{6}$/u.test(quarantine ?? '')) fail('quarantine-id');
  const target = direct(join(common, quarantine));
  const bytes = readBoundedStableFile(join(target, 'manifest.json'), MAX_OUTPUT, 'quarantine-manifest');
  const manifest = JSON.parse(bytes);
  if (!['agentic-os-canonical-sync-quarantine/v1', 'agentic-os-canonical-sync-quarantine/v2'].includes(manifest.schema)
    || !/^[a-f0-9]{64}$/u.test(manifest.planDigest ?? '') || !/^[a-f0-9]{64}$/u.test(manifest.inventoryDigest ?? ''))
    fail('quarantine-manifest');
  return { target, state: { receiptDigest: hash(bytes), dependencies: storageManifest(target) } };
}
function dependencySelection(plan, objectAlternates = undefined) {
  if (plan.kind === 'canonical-quarantine') return canonicalQuarantineState(plan.common, plan.quarantine);
  return plan.kind === 'worktree-dependencies' ? worktreeDependencyState(plan.root, objectAlternates)
    : dependencyState(plan.common, plan.quarantine);
}
function idleWorktree(plan, original = null, prepared = null) {
  if (!['worktree-dependencies', 'artifact-archive', 'artifact-compression'].includes(plan.kind)) return;
  const within = (path, root) => path === root || path.startsWith(`${root}/`);
  const inspect = (args, relevant) => {
    const result = spawnSync('/usr/sbin/lsof', ['-nP', '-Fpn', ...args], { cwd: plan.common,
      encoding: 'utf8', timeout: 30000, maxBuffer: MAX_OUTPUT, stdio: ['ignore', 'pipe', 'pipe'] });
    // lsof may return 1 for unmatched entries even while reporting other open files.
    if (result.error || ![0, 1].includes(result.status) || result.stderr) fail('process-observation');
    let pid = null;
    for (const line of result.stdout.split('\n')) {
      if (/^p[0-9]+$/u.test(line)) pid = Number(line.slice(1));
      if (line.startsWith('n') && pid !== process.pid && relevant(line.slice(1)))
        fail(`dependencies-in-use-pid-${pid}`);
    }
  };
  // This is a bounded observation, not an OS-wide exclusion lock. --stopped remains required.
  inspect(['-d', 'cwd'], path => within(path, plan.kind === 'worktree-dependencies' ? plan.root : plan.target) && !within(path, plan.common));
  for (const target of [plan.target, original, prepared].filter(path => path && existsSync(path)))
    inspect(['+D', target], () => true);
}
function observed(plan) {
  const where = location(plan.root, { allowObjectAlternates: plan.kind === 'worktree-dependencies' });
  if (where.root !== plan.root || where.common !== plan.common) fail('repository-drift');
  return plan.kind === 'git' ? inventory(plan.root, plan.common).state
    : ['artifact-archive', 'artifact-compression'].includes(plan.kind) ? artifactState(plan.root, plan.artifact).state : dependencySelection(plan, Object.hasOwn(plan.before, 'objectAlternates') ? where.objectAlternates : undefined).state;
}
export function planStorage({ cwd = process.cwd(), kind, quarantine = null, artifact = null,
  operation, store, destination, resumeFrom = null, rebuildFrom = null }, now = Date.now()) {
  if (kind === 'discard') {
    if ([quarantine, artifact, resumeFrom].some(value => value !== null) || store !== undefined || destination !== undefined) fail('arguments');
    return planDiscard({ cwd, operation, rebuildFrom }, now);
  }
  if (rebuildFrom !== null) fail('arguments');
  if (RECOVERY_KINDS.includes(kind)) {
    if (quarantine !== null || artifact !== null || resumeFrom !== null) fail('arguments');
    return planRecovery({ cwd, kind, operation, store, destination }, now);
  }
  if (operation !== undefined || store !== undefined || destination !== undefined) fail('arguments');
  if (!KINDS.includes(kind) || !['dependencies', 'canonical-quarantine'].includes(kind) && quarantine !== null
    || !['artifact-archive', 'artifact-compression'].includes(kind) && artifact !== null) fail('kind');
  if (kind !== 'git' && process.platform !== 'darwin') fail('compression-platform');
  const { root, common, objectAlternates } = location(cwd, { allowObjectAlternates: kind === 'worktree-dependencies' });
  const selection = kind === 'git' ? { target: direct(join(common, 'objects')), state: inventory(root, common).state }
    : ['artifact-archive', 'artifact-compression'].includes(kind) ? artifactState(root, artifact)
      : dependencySelection({ root, common, kind, quarantine }, kind === 'worktree-dependencies' ? objectAlternates : undefined);
  const draft = { schema: SCHEMA, root, common, kind, quarantine, target: selection.target, issuedAt: now,
    expiresAt: now + 3600000, ...(['artifact-archive', 'artifact-compression'].includes(kind) ? { artifact } : {}),
    before: selection.state, beforeAllocatedBytes: allocated(selection.target), ...(resumeFrom === null ? {} : { resumeFrom }) };
  if (kind === 'worktree-dependencies' && !same(objectAlternates, location(root, { allowObjectAlternates: true }).objectAlternates)) fail('object-alternates-drift');
  const plan = { ...draft, planDigest: digest(draft) };
  if (resumeFrom !== null) verifyPreparedResume(plan, preparedDependencyOperation(plan));
  return plan;
}
function validate(plan) {
  const { planDigest, ...draft } = plan;
  const expectedKeys = [...(['artifact-archive', 'artifact-compression'].includes(plan.kind) ? ['artifact'] : []),
    'before', 'beforeAllocatedBytes', 'common', 'expiresAt', 'issuedAt', 'kind', 'planDigest', 'quarantine',
    ...(Object.hasOwn(plan, 'resumeFrom') ? ['resumeFrom'] : []), 'root', 'schema', 'target'].join(',');
  if (Object.keys(plan).sort().join(',') !== expectedKeys
    || plan.schema !== SCHEMA || !KINDS.includes(plan.kind)
    || !['dependencies', 'canonical-quarantine'].includes(plan.kind) && plan.quarantine !== null
    || Object.hasOwn(plan, 'resumeFrom') && (plan.kind !== 'worktree-dependencies'
      || !/^[a-f0-9]{64}$/u.test(plan.resumeFrom ?? '') || plan.resumeFrom === plan.planDigest)
    || digest(draft) !== planDigest || !/^[a-f0-9]{64}$/u.test(planDigest)
    || !Number.isSafeInteger(plan.issuedAt) || plan.expiresAt !== plan.issuedAt + 3600000)
    fail('plan-binding');
  const where = location(plan.root, { allowObjectAlternates: plan.kind === 'worktree-dependencies' }), alternatesDrift = plan.kind === 'worktree-dependencies' && !same(plan.before.objectAlternates ?? null, where.objectAlternates);
  if (where.root !== plan.root || where.common !== plan.common || alternatesDrift) fail(alternatesDrift ? 'object-alternates-drift' : 'repository-drift');
  const target = plan.kind === 'git' ? join(plan.common, 'objects')
    : plan.kind === 'worktree-dependencies' ? join(plan.root, 'node_modules')
      : plan.kind === 'dependencies' ? join(plan.common, 'agentic-os-cleanup-quarantine', plan.quarantine, 'projection/node_modules')
        : plan.kind === 'canonical-quarantine' ? join(plan.common, plan.quarantine) : resolve(plan.root, plan.artifact);
  if (plan.target !== target) fail('target-binding');
}
function originalDependencyPlan(plan, operation) {
  const original = JSON.parse(readBoundedStableFile(join(operation, 'plan.json'), 64000, 'storage-plan'));
  validate(original);
  if (original.kind !== 'worktree-dependencies' || original.resumeFrom !== undefined
    || original.planDigest !== plan.resumeFrom || original.root !== plan.root
    || original.common !== plan.common || original.target !== plan.target) fail('resume-source');
  return original;
}
function preparedDependencyOperation(plan) {
  if (plan.kind !== 'worktree-dependencies' || !/^[a-f0-9]{64}$/u.test(plan.resumeFrom ?? '')) fail('resume-source');
  const parent = direct(join(plan.common, 'agentic-os-storage'));
  const operation = direct(join(parent, plan.resumeFrom));
  if (lstatSync(operation).mode & 0o077) fail('resume-permissions');
  const original = originalDependencyPlan(plan, operation);
  if (existsSync(join(operation, 'receipt.json')) || existsSync(join(operation, 'swap.json'))
    || existsSync(join(operation, 'original')) || !existsSync(join(operation, 'compressed'))
    || !same(readdirSync(operation).sort(), ['compressed', 'plan.json'])) fail('resume-phase');
  return { operation, original };
}
function verifyPreparedResume(plan, { operation, original }) {
  if (original.before.checkoutHead === plan.before.checkoutHead
    || !same(original.before.packageFiles, plan.before.packageFiles) || !same(original.before.dependencies, plan.before.dependencies)
    || !same(original.before.objectAlternates ?? null, plan.before.objectAlternates ?? null)) fail('resume-source-drift');
  if (!same(observed(plan), plan.before)
    || !same(storageManifest(join(operation, 'compressed')), plan.before.dependencies)) fail('resume-staged-content');
}
function locksAbsent(common) {
  for (const name of ['gc.pid', 'index.lock', 'packed-refs.lock', 'shallow.lock', 'config.lock'])
    if (existsSync(join(common, name))) fail('git-writer');
}
function compactGit(plan, operation, progress) {
  const counts = Object.fromEntries(git(plan.root, ['count-objects', '-v']).trim().split('\n')
    .map(line => line.split(': ').map((x, i) => i ? Number(x) : x)));
  if (counts.packs <= 1 && counts.count < 128 && counts.size < 8192)
    return { skipped: 'below-growth-threshold', backupAllocatedBytes: 0 };
  const before = inventory(plan.root, plan.common);
  git(plan.root, ['fsck', '--full', '--no-dangling']);
  progress('Packing a recovery copy of every Git object, including unreachable objects.');
  const backup = privateDirectory(join(operation, 'recovery'));
  const packHash = git(plan.root, ['pack-objects', '--threads=2', '--window-memory=128m',
    join(backup, 'objects')], { input: `${before.objects.join('\n')}\n` }).trim();
  if (!/^[a-f0-9]{40,64}$/u.test(packHash)) fail('backup-pack');
  const prefix = join(backup, `objects-${packHash}`);
  git(plan.root, ['verify-pack', `${prefix}.idx`]);
  const index = readBoundedStableFile(`${prefix}.idx`, MAX_OUTPUT, 'pack-index');
  const packed = git(plan.root, ['show-index'], { input: index }).trim().split('\n')
    .filter(Boolean).map(x => x.split(' ')[1]).sort();
  if (!same(before.objects, packed)) fail('backup-inventory');
  const packBytes = allocated(backup);
  for (const name of ['HEAD', 'index', 'config', 'packed-refs', 'refs', 'logs', 'shallow']) {
    const source = join(plan.common, name);
    if (existsSync(source)) cpSync(source, join(backup, name), { recursive: true, preserveTimestamps: true });
  }
  const worktrees = join(plan.common, 'worktrees');
  if (existsSync(worktrees)) {
    const destination = privateDirectory(join(backup, 'worktrees'));
    for (const name of readdirSync(direct(worktrees))) {
      const source = direct(join(worktrees, name)), target = privateDirectory(join(destination, name));
      for (const file of ['HEAD', 'index', 'commondir', 'gitdir', 'logs', 'locked', 'config.worktree'])
        if (existsSync(join(source, file))) cpSync(join(source, file), join(target, file),
          { recursive: true, preserveTimestamps: true });
    }
  }
  if (!same(observed(plan), plan.before)) fail('drift-before-repack');
  const backupBytes = allocated(backup), estimatedRetainedBytes = backupBytes + packBytes;
  // This candidate is still a duplicate of the unchanged source; it is not committed recovery data.
  if (estimatedRetainedBytes >= plan.beforeAllocatedBytes) {
    rmSync(backup, { recursive: true }); flushDirectory(operation);
    return { skipped: 'no-estimated-net-saving', estimatedRetainedBytes, backupAllocatedBytes: 0 };
  }
  flushTree(backup);
  durableJson(join(operation, 'backup.json'), { pack: `${prefix}.pack`, index: `${prefix}.idx`,
    objectDigest: plan.before.objectDigest, objectCount: packed.length });
  if (!same(observed(plan), plan.before)) fail('drift-before-repack');
  locksAbsent(plan.common);
  progress('Recovery pack verified; compacting the original object store.');
  git(plan.root, ['repack', '-a', '-d', '--keep-unreachable', '--threads=2', '--window-memory=128m']);
  git(plan.root, ['fsck', '--full', '--no-dangling']);
  if (!same(observed(plan), plan.before)) fail('drift-after-repack');
  return { backupDirectory: backup, backupAllocatedBytes: allocated(backup),
    objectIdsPreserved: true, refsPreserved: true, reflogsPreserved: true };
}
function compressDependencies(plan, operation, progress) {
  if (process.platform !== 'darwin') fail('compression-platform');
  const prepared = join(operation, 'compressed'), original = join(operation, 'original');
  progress('Compressing the exact dependency directory using native filesystem compression.');
  command('/usr/bin/ditto', ['--hfsCompression', '--noclone', '--rsrc', '--extattr', '--acl', plan.target, prepared], plan.root);
  const manifest = storageManifest(prepared), compressedBytes = allocated(prepared);
  if (!same(manifest, (plan.before.dependencies ?? plan.before.artifactManifest))) fail('compressed-content-mismatch');
  if (compressedBytes >= plan.beforeAllocatedBytes) { rmSync(prepared, { recursive: true }); return { skipped: 'no-space-saving', contentPreserved: true }; }
  if (!same(observed(plan), plan.before)) fail('drift-before-swap'); flushTree(prepared);
  idleWorktree(plan, null, prepared);
  if (lstatSync(plan.target).dev !== lstatSync(operation).dev) fail('cross-device-swap');
  durableJson(join(operation, 'swap.json'), { target: plan.target, prepared, original, manifest, recovery: 'Restore original to target only if target is absent; otherwise verify both manifests first.' });
  // Both renames stay on the same filesystem. A partial swap retains the original and the journal.
  renameSync(plan.target, original); flushDirectory(resolve(plan.target, '..')); flushDirectory(operation);
  renameSync(prepared, plan.target); flushDirectory(resolve(plan.target, '..')); flushDirectory(operation);
  progress('Dependency swap complete; verifying the retained original before removal.');
  return finishDependencySwap(plan, operation);
}
function finishDependencySwap(plan, operation) {
  const original = direct(join(operation, 'original')), prepared = join(operation, 'compressed');
  if (existsSync(prepared)) fail('resume-phase');
  const manifest = (plan.before.dependencies ?? plan.before.artifactManifest), compressedBytes = allocated(plan.target);
  const journal = JSON.parse(readBoundedStableFile(join(operation, 'swap.json'), 64000, 'storage-swap'));
  const expectedJournal = { target: plan.target, prepared, original, manifest,
    recovery: 'Restore original to target only if target is absent; otherwise verify both manifests first.',
    ...(plan.resumeFrom === undefined ? {} : { planDigest: plan.planDigest, resumedFrom: plan.resumeFrom, resumePlan: plan }) };
  if (plan.resumeFrom !== undefined) originalDependencyPlan(plan, operation);
  if (!same(journal, expectedJournal)) fail('resume-journal');
  if (!same(observed(plan), plan.before) || !same(storageManifest(original), manifest)) fail('drift-after-swap');
  idleWorktree(plan, original);
  const verifiedPath = join(operation, 'verified.json'), verified = { manifest, compressedBytes, originalVerified: true };
  if (existsSync(verifiedPath)) {
    if (!same(JSON.parse(readBoundedStableFile(verifiedPath, 64000, 'storage-verified')), verified)) fail('resume-verified');
  } else durableJson(verifiedPath, verified);
  rmSync(original, { recursive: true }); flushDirectory(operation);
  return { contentPreserved: true,
    ...(['dependencies', 'canonical-quarantine'].includes(plan.kind) ? { quarantineReceiptPreserved: true }
      : { ...(plan.kind === 'worktree-dependencies' ? { packageSourcesPreserved: true } : { trackedSourcePreserved: true }),
        idleProcessObservation: true }), dependenciesRemoved: false };
}
function resumePreparedDependencySwap(plan, operation, progress = () => {}) {
  const prepared = join(operation, 'compressed'), original = join(operation, 'original'), manifest = plan.before.dependencies ?? plan.before.artifactManifest;
  if (!same(readdirSync(operation).sort(), ['compressed', 'plan.json']) || !existsSync(plan.target)
    || !existsSync(prepared) || existsSync(original)) fail('resume-phase');
  direct(prepared);
  if (plan.resumeFrom !== undefined) {
    if (existsSync(join(operation, 'swap.json'))) fail('resume-phase');
    verifyPreparedResume(plan, preparedDependencyOperation(plan));
  }
  if (plan.resumeFrom === undefined
    && (!same(observed(plan), plan.before) || !same(storageManifest(prepared), manifest))) fail('resume-staged-content');
  flushTree(prepared); idleWorktree(plan, null, prepared);
  if (lstatSync(plan.target).dev !== lstatSync(operation).dev) fail('cross-device-swap');
  durableJson(join(operation, 'swap.json'), { target: plan.target, prepared, original, manifest,
    recovery: 'Restore original to target only if target is absent; otherwise verify both manifests first.',
    ...(plan.resumeFrom === undefined ? {} : { planDigest: plan.planDigest, resumedFrom: plan.resumeFrom, resumePlan: plan }) });
  renameSync(plan.target, original); flushDirectory(resolve(plan.target, '..')); flushDirectory(operation);
  renameSync(prepared, plan.target); flushDirectory(resolve(plan.target, '..')); flushDirectory(operation);
  progress('Dependency swap complete; verifying the retained original before removal.');
  return finishDependencySwap(plan, operation);
}
function archiveArtifact(plan, operation, progress) {
  const archive = join(operation, 'artifact.tar.gz'), verification = privateDirectory(join(operation, 'verification'));
  progress('Archiving the exact untracked artifact and verifying a full extraction before removal.');
  command('tar', ['-czpf', archive, '-C', dirname(plan.target), '--', basename(plan.target)], plan.common);
  command('tar', ['-xzpf', archive, '-C', verification], plan.common);
  if (!same(storageManifest(join(verification, basename(plan.target))), plan.before.artifactManifest)) fail('archive-content-mismatch');
  flushTree(archive);
  if (!same(observed(plan), plan.before)) fail('drift-before-archive-removal');
  idleWorktree(plan);
  durableJson(join(operation, 'verified.json'), { archive, manifest: plan.before.artifactManifest,
    recovery: `Extract artifact.tar.gz in an empty directory; verify the manifest before restoring ${plan.artifact}.` });
  rmSync(verification, { recursive: true });
  // Recovery bytes and the manifest are durable before removing this exact selected directory.
  rmSync(plan.target, { recursive: true }); flushDirectory(dirname(plan.target));
  return { archived: true, backupDirectory: operation, backupAllocatedBytes: allocated(archive),
    contentPreserved: true, trackedSourcePreserved: true };
}
function storageReceipt(plan, operation, detail) {
  const afterAllocatedBytes = detail.archived ? 0 : allocated(plan.target);
  const result = { schema: 'agentic-os/storage-receipt/v1', planDigest: plan.planDigest, kind: plan.kind,
    target: plan.target, beforeAllocatedBytes: plan.beforeAllocatedBytes, afterAllocatedBytes,
    targetBytesReclaimed: plan.beforeAllocatedBytes - afterAllocatedBytes, ...detail,
    netBytesReclaimed: plan.beforeAllocatedBytes - afterAllocatedBytes - (detail.backupAllocatedBytes ?? 0),
    completedAt: new Date().toISOString(), authority: 'explicit-user-consent',
    providerAuthority: false, operatingSystemExclusivityProven: false };
  const receiptPath = join(operation, 'receipt.json'); durableJson(receiptPath, result);
  return { ...result, receiptPath };
}
const DISCARD_SCHEMA = 'agentic-os/storage-discard-plan/v1';
/** An unfinished compression holds one copy: `compressed` before the swap or `original` after it. Other states stay blocked. */
function unfinishedCompression(common, operation) {
  if (!/^[a-f0-9]{64}$/u.test(operation ?? '')) fail('discard-operation-id');
  const directory = direct(join(direct(join(common, 'agentic-os-storage')), operation)), names = readdirSync(directory);
  const origin = JSON.parse(readBoundedStableFile(join(directory, 'plan.json'), 64000, 'storage-plan'));
  const { planDigest, ...draft } = origin, copies = names.filter(name => ['compressed', 'original'].includes(name));
  if (origin.schema !== SCHEMA || planDigest !== operation || digest(draft) !== operation || origin.common !== common) fail('discard-origin');
  const known = ['compressed', 'original', 'plan.json', 'swap.json', 'verified.json', 'discard.json'];
  if (copies.length > 1 || names.some(name => !known.includes(name))) fail('discard-phase');
  const payload = copies[0] ?? null;
  // The checkout may still need this copy back when a stopped swap left it without its own.
  if (payload === 'original' && existsSync(origin.root) && !existsSync(origin.target)) fail('discard-target-absent');
  const started = names.includes('discard.json') ? JSON.parse(readBoundedStableFile(join(directory, 'discard.json'), 64000, 'storage-discard')) : null;
  if (started) { const { planDigest: bound, ...body } = started; if (body.schema !== DISCARD_SCHEMA || body.operation !== operation || digest(body) !== bound) fail('discard-journal'); }
  return { directory, origin, payload, started };
}
const REBUILT_ENTRIES = ['.bin', '.package-lock.json', '.vite', '.vite-temp'];
/** Counts installed packages, or refuses the first entry a new install would not restore. npm's own record names each package's exact source. */
function lockedPackages(folder, prefix, locked) {
  const record = join(folder, '.package-lock.json');
  const installed = prefix === 'node_modules' && existsSync(record) ? JSON.parse(readBoundedStableFile(record, MAX_OUTPUT, 'installed-lockfile')).packages ?? {} : null;
  let count = 0;
  const visit = (path, key) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, entry.name), name = `${key}/${entry.name}`, manifest = join(child, 'package.json');
      if (REBUILT_ENTRIES.includes(entry.name)) continue;
      if (entry.isSymbolicLink() && locked[name]?.link) continue;
      if (!entry.isDirectory()) fail(`discard-unlocked-${name}`);
      if (entry.name.startsWith('@')) { visit(child, name); continue; }
      const version = existsSync(manifest) ? JSON.parse(readBoundedStableFile(manifest, MAX_OUTPUT, 'installed-package')).version : null;
      if (!version || locked[name]?.version !== version
        || installed && ['resolved', 'integrity'].some(key => installed[name]?.[key] !== locked[name][key])) fail(`discard-unlocked-${name}`);
      count++;
      if (existsSync(join(child, 'node_modules'))) visit(join(child, 'node_modules'), `${name}/node_modules`);
    }
  };
  visit(folder, prefix); return count;
}
function discardProof(root, origin, copy, rebuildFrom) {
  const manifest = origin.before.dependencies ?? origin.before.artifactManifest;
  if (!same(storageManifest(copy), manifest)) fail('discard-content');
  if (existsSync(origin.target)) try { if (same(storageManifest(origin.target), manifest)) return { kind: 'duplicate-of-target' }; } catch { /* A changed target proves nothing. */ }
  const prefix = origin.kind === 'worktree-dependencies' ? 'node_modules' : origin.kind === 'artifact-compression' ? origin.artifact : '';
  if (basename(prefix) !== 'node_modules') fail('discard-unproven');
  const commit = git(root, ['rev-parse', '--verify', '--end-of-options', `${rebuildFrom ?? origin.before.checkoutHead}^{commit}`]).trim();
  if (!git(root, ['for-each-ref', '--count=1', `--contains=${commit}`, '--format=%(refname)']).trim()) fail('discard-commit-unretained');
  const lockfile = git(root, ['show', `${commit}:package-lock.json`]);
  return { kind: 'locked-packages', commit, lockfileDigest: hash(lockfile), packages: lockedPackages(copy, prefix, JSON.parse(lockfile).packages ?? {}) };
}
function planDiscard({ cwd, operation, rebuildFrom = null }, now) {
  const { root, common } = location(cwd), { directory, origin, payload, started } = unfinishedCompression(common, operation);
  if (now < origin.expiresAt) fail('discard-not-expired');
  // An interrupted removal leaves part of a copy that was already proven.
  const proof = started?.proof ?? (payload ? discardProof(root, origin, join(directory, payload), rebuildFrom) : { kind: 'no-copy' });
  const draft = { schema: DISCARD_SCHEMA, root, common, kind: 'discard', operation, target: origin.target, payload,
    allocatedBytes: payload ? allocated(join(directory, payload)) : 0, proof, issuedAt: now, expiresAt: now + 3600000 };
  return { ...draft, planDigest: digest(draft) };
}
function applyDiscard(plan, { authorization, stopped, now }) {
  if (authorization !== `agentic-os:storage:${plan.planDigest}` || stopped !== true) fail('authorization');
  const lock = acquireOperationLock('agentic-os-worktree-cleanup', plan.root);
  if (!lock) fail('busy');
  let result, error;
  try {
    locksAbsent(plan.common);
    if (now < plan.issuedAt || now >= plan.expiresAt) fail('expired');
    if (!same(planDiscard({ cwd: plan.root, operation: plan.operation, rebuildFrom: plan.proof.commit }, plan.issuedAt), plan)) fail('plan-drift');
    const { directory, origin, payload, started } = unfinishedCompression(plan.common, plan.operation);
    if (payload) {
      const copy = join(directory, payload);
      idleWorktree({ kind: 'artifact-compression', target: copy, common: plan.common });
      if (!started) durableJson(join(directory, 'discard.json'), plan);
      rmSync(copy, { recursive: true }); flushDirectory(directory);
    }
    const receiptPath = join(directory, 'receipt.json');
    result = { schema: 'agentic-os/storage-receipt/v1', planDigest: plan.operation, kind: origin.kind, target: origin.target,
      discarded: true, discardPlanDigest: plan.planDigest, payload, proof: plan.proof, bytesReclaimed: plan.allocatedBytes,
      contentPreserved: false, completedAt: new Date().toISOString(), authority: 'explicit-user-consent', providerAuthority: false };
    durableJson(receiptPath, result); result = { ...result, receiptPath };
  } catch (caught) { error = caught; }
  return finishOperationLock(lock, { label: 'storage', result, error });
}
export function applyStorage(plan, { authorization, stopped = false, resume = false, now = Date.now(), progress = () => {} } = {}) {
  if (plan.kind === 'discard') return resume ? fail('arguments') : applyDiscard(plan, { authorization, stopped, now });
  if (RECOVERY_KINDS.includes(plan.kind)) return applyRecovery(plan, { authorization, stopped, resume, now, progress });
  validate(plan);
  if (authorization !== `agentic-os:storage:${plan.planDigest}` || stopped !== true
    || typeof resume !== 'boolean') fail('authorization');
  const lock = acquireOperationLock('agentic-os-worktree-cleanup', plan.root);
  if (!lock) fail('busy');
  let result, error;
  try {
    locksAbsent(plan.common);
    const parent = privateDirectory(join(plan.common, 'agentic-os-storage'));
    const operation = join(parent, plan.resumeFrom ?? plan.planDigest), receiptPath = join(operation, 'receipt.json');
    if (existsSync(operation)) {
      direct(operation);
      if (!existsSync(receiptPath)) {
        if (!resume || ['git', 'artifact-archive'].includes(plan.kind)) fail('partial-operation-retained');
        if (now < plan.issuedAt || now >= plan.expiresAt) fail('expired');
        if (plan.resumeFrom === undefined
          ? !same(JSON.parse(readBoundedStableFile(join(operation, 'plan.json'), 64000, 'storage-plan')), plan)
          : existsSync(join(operation, 'swap.json')) && !same(JSON.parse(readBoundedStableFile(join(operation, 'swap.json'), 64000, 'storage-swap')).resumePlan, plan)) fail('resume-plan');
        progress('Revalidating the retained dependency copy and exact recovery state.');
        const swapped = existsSync(join(operation, 'swap.json'))
          ? finishDependencySwap(plan, operation) : resumePreparedDependencySwap(plan, operation, progress);
        result = storageReceipt(plan, operation, { ...swapped, resumed: true });
      } else {
        const receipt = JSON.parse(readBoundedStableFile(receiptPath, 64000, 'storage-receipt'));
        const unchanged = plan.kind === 'artifact-archive'
          ? !existsSync(plan.target) && git(plan.root, ['rev-parse', 'HEAD']).trim() === plan.before.checkoutHead
          : same(observed(plan), plan.before);
        if (receipt.planDigest !== plan.planDigest || !unchanged) fail('replay-drift');
        result = { ...receipt, replayed: true };
      }
    } else {
      if (resume) fail('resume-missing-operation');
      if (now < plan.issuedAt || now >= plan.expiresAt) fail('expired');
      if (!same(observed(plan), plan.before)) fail('plan-drift');
      idleWorktree(plan);
      privateDirectory(operation); durableJson(join(operation, 'plan.json'), plan);
      const detail = plan.kind === 'git' ? compactGit(plan, operation, progress)
        : plan.kind === 'artifact-archive' ? archiveArtifact(plan, operation, progress)
          : compressDependencies(plan, operation, progress);
      result = storageReceipt(plan, operation, detail);
    }
  } catch (caught) { error = caught; }
  if (!error && result.backupDirectory) {
    try {
      const recovery = recoveryLocation(plan.common, plan.planDigest);
      if (recovery) result = { ...result, recoveryLocation: recovery };
    } catch (caught) { error = caught; }
  }
  return finishOperationLock(lock, { label: 'storage', result, error });
}
export function runStorage(argv) {
  const [action, ...tokens] = argv, args = {};
  if (!['plan', 'apply', 'configure', 'inventory', 'report'].includes(action)) fail('action');
  for (const token of tokens) {
    const match = /^--([a-z-]+)(?:=(.+))?$/u.exec(token);
    if (!match || Object.hasOwn(args, match[1])) fail('arguments');
    args[match[1]] = match[2] ?? true;
  }
  const allowed = action === 'report' ? ['repository', 'directory', 'lane-cache', 'name', 'deep', 'category', 'max-entries', 'max-ms', 'max-roots']
    : action === 'plan' ? ['repository', 'kind', 'quarantine', 'artifact', 'operation', 'store', 'destination', 'resume-from', 'rebuild-from']
      : action === 'apply' ? ['plan', 'authorize', 'stopped', 'resume'] : action === 'inventory' ? ['repository', 'store', 'summary'] : ['repository', 'store'];
  if (Object.keys(args).some(k => !allowed.includes(k))) fail('arguments');
  let result;
  if (action === 'report') {
    const laneCache = args['lane-cache'] === true;
    if (args.repository !== undefined && typeof args.repository !== 'string' || args.directory !== undefined && typeof args.directory !== 'string'
      || args['lane-cache'] !== undefined && !laneCache
      || (laneCache ? typeof args.repository !== 'string' || args.directory !== undefined : (typeof args.repository === 'string') === (typeof args.directory === 'string'))
      || args.name !== undefined && typeof args.name !== 'string' || args.deep !== undefined && args.deep !== true || args.category !== undefined && typeof args.category !== 'string'
      || ['max-entries', 'max-ms', 'max-roots'].some(key => args[key] !== undefined && !/^[1-9][0-9]*$/u.test(args[key]))) fail('arguments');
    const location = laneCache ? workspaceLaneCache(args.repository) ?? fail('lane-cache-unenrolled') : null;
    result = reportStorage({ cwd: args.repository, directory: location?.directory ?? args.directory ?? null, name: args.name ?? null,
      deep: args.deep ?? false, category: args.category ?? null,
      ...(args['max-entries'] === undefined ? {} : { maxEntries: Number(args['max-entries']) }),
      ...(args['max-ms'] === undefined ? {} : { maxMs: Number(args['max-ms']) }),
      ...(args['max-roots'] === undefined ? {} : { maxRoots: Number(args['max-roots']) }) });
  } else if (action === 'configure' || action === 'inventory') {
    if (typeof args.repository !== 'string' || action === 'configure' && typeof args.store !== 'string'
      || args.store !== undefined && typeof args.store !== 'string'
      || action === 'inventory' && args.summary !== undefined && args.summary !== true) fail('arguments');
    result = args.summary === true ? summarizeRecoveryInventory(inventoryRecovery({ cwd: args.repository, store: args.store })) : (action === 'configure' ? configureRecovery : inventoryRecovery)({ cwd: args.repository, store: args.store });
  } else if (action === 'plan') {
    if (typeof args.repository !== 'string' || typeof args.kind !== 'string' || args.quarantine !== undefined && typeof args.quarantine !== 'string'
      || ['artifact', 'operation', 'store', 'destination', 'rebuild-from'].some(key => args[key] !== undefined && typeof args[key] !== 'string')) fail('arguments');
    result = planStorage({ cwd: args.repository, kind: args.kind, quarantine: args.quarantine ?? null,
      artifact: args.artifact ?? null, operation: args.operation, store: args.store, destination: args.destination,
      resumeFrom: args['resume-from'] ?? null, rebuildFrom: args['rebuild-from'] ?? null });
  } else {
    if (typeof args.plan !== 'string' || typeof args.authorize !== 'string' || args.stopped !== true || args.resume !== undefined && args.resume !== true) fail('arguments');
    const plan = JSON.parse(readBoundedStableFile(resolve(args.plan), 64000, 'storage-plan'));
    result = applyStorage(plan, { authorization: args.authorize, stopped: args.stopped, resume: args.resume ?? false,
      progress: message => process.stderr.write(`${message}\n`) });
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`); return 0;
}

function summarizeRecoveryInventory(inventory) {
  const operations = inventory.operations ?? [], counts = {};
  for (const row of operations) counts[row.state] = (counts[row.state] ?? 0) + 1;
  const exceptions = operations.filter(row => row.state !== 'completed-no-payload').sort((a, b) => a.operation.localeCompare(b.operation));
  const details = exceptions.slice(0, 32).map(row => Object.fromEntries(['operation', 'state', 'reason', 'kind', 'retention', 'allocatedBytes', 'verifiedAt'].filter(key => row[key] !== undefined).map(key => [key, row[key]])));
  return { schema: 'agentic-os/storage-inventory-summary/v1', repository: inventory.repository, store: inventory.store,
    automaticDeletion: false, verification: inventory.verification, summary: { operationCount: operations.length,
      countsByState: Object.fromEntries(Object.entries(counts).sort()), knownRetainedAllocatedBytes: inventory.retainedAllocatedBytes,
      unclassifiedAllocatedBytes: inventory.unclassifiedAllocatedBytes,
      detailCount: exceptions.length, details, detailsTruncated: exceptions.length > details.length }, operationsOmitted: true, grantsAuthority: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try { process.exitCode = runStorage(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
