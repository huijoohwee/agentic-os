/** Bounded, stable filesystem reads and manifests for quarantine-only cleanup. */
import { createHash } from 'node:crypto';
import {
  closeSync, constants, fstatSync, lstatSync, openSync, opendirSync, readlinkSync, readSync, realpathSync, rmSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { canonicalJson } from './governance.mjs';
import { commonDir, observeGit } from './git.mjs';
import { observeWorktreeCleanupTarget, verifyCleanWorktreeRemoval } from './cleanup-quarantine.mjs';

const BUFFER_SIZE = 64 * 1024;
function fail(reason, message) { throw Object.assign(new Error(message), { reason }); }
export function strictCleanupStat(path, label) {
  let result;
  try { result = lstatSync(path, { bigint: true }); }
  catch (error) { fail(`blocked-${label}`, `${label} cannot be observed: ${error.code ?? 'error'}`); }
  return result;
}
export function sameCleanupNode(left, right) {
  return Boolean(left && right) && left.dev === right.dev && left.ino === right.ino
    && left.mode === right.mode && left.nlink === right.nlink && left.size === right.size
    && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
}
export function boundedDirectoryEntries(path, ceiling, label) {
  if (!Number.isSafeInteger(ceiling) || ceiling < 0)
    fail('blocked-cleanup-manifest', `${label} directory ceiling is invalid`);
  const directory = opendirSync(path), entries = [];
  try {
    for (;;) {
      const entry = directory.readSync();
      if (entry === null) break;
      if (entries.length >= ceiling)
        fail('blocked-cleanup-manifest', `${label} directory entry ceiling exceeded`);
      if (!entry.name || entry.name === '.' || entry.name === '..')
        fail('blocked-cleanup-manifest', `${label} path is unsafe`);
      entries.push(entry);
    }
  } finally { directory.closeSync(); }
  return entries.sort((left, right) => left.name.localeCompare(right.name));
}
export function readBoundedStableFile(path, byteCeiling, label) {
  if (!Number.isSafeInteger(byteCeiling) || byteCeiling < 1)
    fail(`blocked-${label}`, `${label} byte ceiling is invalid`);
  const before = strictCleanupStat(path, label);
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n
    || before.size > BigInt(byteCeiling)) fail(`blocked-${label}`, `${label} is unsafe or oversized`);
  let descriptor = null;
  try {
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK
      | (constants.O_NOFOLLOW ?? 0));
    const opened = fstatSync(descriptor, { bigint: true });
    if (!sameCleanupNode(before, opened)) fail(`blocked-${label}`, `${label} identity changed`);
    const chunks = []; let total = 0;
    for (;;) {
      const buffer = Buffer.allocUnsafe(Math.min(BUFFER_SIZE, byteCeiling - total + 1));
      const count = readSync(descriptor, buffer, 0, buffer.length, null);
      if (count === 0) break;
      total += count;
      if (total > byteCeiling) fail(`blocked-${label}`, `${label} byte ceiling exceeded`);
      chunks.push(buffer.subarray(0, count));
    }
    const afterDescriptor = fstatSync(descriptor, { bigint: true });
    const afterPath = lstatSync(path, { bigint: true, throwIfNoEntry: false });
    if (!sameCleanupNode(opened, afterDescriptor) || !sameCleanupNode(afterDescriptor, afterPath))
      fail(`blocked-${label}`, `${label} changed while read`);
    return Buffer.concat(chunks, total);
  } finally { if (descriptor !== null) closeSync(descriptor); }
}
function frame(hash, value) {
  const bytes = Buffer.from(value);
  hash.update(String(bytes.length)).update(':').update(bytes).update(',');
}
function streamManifestFile(path, before, hash, budget) {
  let descriptor = null;
  try {
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK
      | (constants.O_NOFOLLOW ?? 0));
    const opened = fstatSync(descriptor, { bigint: true });
    if (!opened.isFile() || (!budget.retainedHardlinks && opened.nlink !== 1n)
      || !sameCleanupNode(before, opened))
      fail('blocked-cleanup-manifest', 'cleanup file identity is unsafe');
    const buffer = budget.buffer;
    for (;;) {
      const count = readSync(descriptor, buffer, 0, buffer.length, null);
      if (count === 0) break;
      budget.bytes += count;
      if (!Number.isSafeInteger(budget.bytes) || budget.bytes > budget.byteCeiling)
        fail('blocked-cleanup-manifest', 'cleanup manifest byte ceiling exceeded');
      hash.update(buffer.subarray(0, count));
    }
    const afterDescriptor = fstatSync(descriptor, { bigint: true });
    const afterPath = lstatSync(path, { bigint: true, throwIfNoEntry: false });
    if (!sameCleanupNode(opened, afterDescriptor) || !sameCleanupNode(afterDescriptor, afterPath))
      fail('blocked-cleanup-manifest', 'cleanup file changed during hashing');
  } finally { if (descriptor !== null) closeSync(descriptor); }
}
export function observeQuarantineManifest(root, { byteCeiling, entryCeiling, retainedHardlinks = false }) {
  if (!Number.isSafeInteger(byteCeiling) || byteCeiling < 1
    || !Number.isSafeInteger(entryCeiling) || entryCeiling < 1)
    fail('blocked-cleanup-manifest', 'cleanup manifest ceilings are invalid');
  const hash = createHash('sha256'), budget = { bytes: 0, entries: 0, buffer: Buffer.allocUnsafe(BUFFER_SIZE),
    byteCeiling, entryCeiling, retainedHardlinks: retainedHardlinks === true };
  hash.update('agentic-os/quarantine-manifest/v1\0');
  const visit = (path, relativePath) => {
    const before = strictCleanupStat(path, 'cleanup-manifest');
    budget.entries += 1;
    if (!Number.isSafeInteger(budget.entries) || budget.entries > budget.entryCeiling)
      fail('blocked-cleanup-manifest', 'cleanup manifest entry ceiling exceeded');
    const mode = (before.mode & 0o7777n).toString(8);
    if (before.isDirectory() && !before.isSymbolicLink()) {
      frame(hash, 'directory'); frame(hash, relativePath); frame(hash, mode);
      for (const entry of boundedDirectoryEntries(path,
        budget.entryCeiling - budget.entries, 'cleanup manifest'))
        visit(join(path, entry.name), relativePath ? `${relativePath}/${entry.name}` : entry.name);
      const after = lstatSync(path, { bigint: true, throwIfNoEntry: false });
      if (!sameCleanupNode(before, after))
        fail('blocked-cleanup-manifest', 'cleanup directory changed during hashing');
    } else if (before.isSymbolicLink() && before.nlink === 1n) {
      const target = readlinkSync(path, { encoding: 'buffer' });
      budget.bytes += target.length;
      if (budget.bytes > budget.byteCeiling)
        fail('blocked-cleanup-manifest', 'cleanup manifest byte ceiling exceeded');
      frame(hash, 'symlink'); frame(hash, relativePath); frame(hash, mode); frame(hash, target);
      const after = lstatSync(path, { bigint: true, throwIfNoEntry: false });
      if (!sameCleanupNode(before, after))
        fail('blocked-cleanup-manifest', 'cleanup symlink changed during hashing');
    } else if (before.isFile() && (before.nlink === 1n || budget.retainedHardlinks)) {
      // Read-only retained objects may be shared by local Git clones. Bind link count too.
      if (before.nlink !== 1n) { frame(hash, 'retained-hardlinks'); frame(hash, String(before.nlink)); }
      frame(hash, 'file'); frame(hash, relativePath); frame(hash, mode); frame(hash, String(before.size));
      streamManifestFile(path, before, hash, budget);
    } else fail('blocked-cleanup-manifest', 'cleanup manifest contains unsupported bytes');
  };
  visit(root, '');
  return Object.freeze({ digest: hash.digest('hex'), bytes: budget.bytes, entries: budget.entries });
}
/**
 * Removes installed packages a committed lockfile can rebuild, so they never reach a recovery copy.
 * Anything else stays. A target in use, or a reader scan that cannot finish, is left exactly as it was.
 */
export function releaseInstalledPackages(target, { createReaderProbe } = {}) {
  const list = args => observeGit(['ls-files', '-z', ...args], { cwd: target, raw: true }).split('\0').filter(Boolean);
  const committed = new Set(list(['--cached', '--', 'package-lock.json', '**/package-lock.json']));
  const rebuildable = folder => {
    for (let parent = dirname(folder); ; parent = dirname(parent)) {
      if (committed.has(join(parent, 'package-lock.json'))) return true;
      if (parent === '.') return false;
    }
  };
  // Git prints a trailing slash only for a real folder in which every file is ignored.
  const folders = list(['--others', '--ignored', '--exclude-standard', '--directory'])
    .filter(path => path.endsWith('/')).map(path => path.slice(0, -1))
    .filter(path => basename(path) === 'node_modules' && lstatSync(join(target, path)).isDirectory() && rebuildable(path));
  if (!folders.length) return { released: [], inUse: false };
  observeGit(['fsmonitor--daemon', 'stop'], { cwd: target, allowFail: true });
  try { createReaderProbe()(target); } catch (error) { return { released: [], inUse: true, users: error.users ?? [] }; }
  for (const path of folders) rmSync(join(target, path), { recursive: true });
  return { released: folders, inUse: false };
}
export function removeCleanWorktreeTarget(plan, before, {
  cwd = process.cwd(), authorizeEffects, observePolicy, createReaderProbe,
} = {}) {
  if (before.cleanupMode !== 'remove-clean' || before.cleanRemovalEligible !== true
    || typeof authorizeEffects !== 'function' || typeof createReaderProbe !== 'function')
    fail('blocked-clean-removal-ineligible', 'clean removal requires the selected policy and a clean byte inventory');
  const controller = realpathSync(cwd);
  if (realpathSync(commonDir(controller)) !== before.commonDirectory)
    fail('blocked-clean-removal-controller', 'cleanup controller clone changed');
  const executedAt = authorizeEffects();
  const fresh = observeWorktreeCleanupTarget(plan, { cwd: controller, observePolicy, forceFreshRecoveryInventory: true });
  if (canonicalJson(fresh) !== canonicalJson(before) || !fresh.cleanRemovalEligible)
    fail('blocked-clean-removal-drift', 'worktree bytes or shared Git state changed before removal');
  observeGit(['fsmonitor--daemon', 'stop'], { cwd: plan.targetPath, allowFail: true });
  createReaderProbe()(plan.targetPath);
  observeGit(['worktree', 'remove', '--', plan.targetPath], { cwd: controller });
  verifyCleanWorktreeRemoval(plan, before, { cwd: controller });
  return cleanRemovalResult(plan, executedAt);
}
/** An interrupted removal leaves neither the folder nor its registration; anything in between is not one. */
export function cleanRemovalInterrupted(plan) {
  const { targetPath, observation: { adminPath, cleanRemovalEligible } } = plan;
  return plan.cleanupDisposition === 'remove-clean' && cleanRemovalEligible === true
    && [targetPath, adminPath].every(path => !lstatSync(path, { throwIfNoEntry: false }));
}
/** Finishes the receipt of a removal that already happened, only while the branch still holds the exact commit. */
export function resumeCleanWorktreeRemoval(plan, { cwd = process.cwd(), authorizeEffects } = {}) {
  if (observeGit(['rev-parse', '--verify', `refs/heads/${plan.expectedBranch}^{commit}`], { cwd, allowFail: true })
    !== plan.expectedHeadRevision) fail('blocked-clean-removal-postcondition', 'the lane branch no longer holds the removed commit');
  return cleanRemovalResult(plan, authorizeEffects());
}
function cleanRemovalResult(plan, executedAt) {
  return {
    artifacts: { worktreeRemoved: true, registrationRemoved: true,
      branchRetained: true, objectsRetained: true, removalMode: 'git-worktree-remove-no-force' },
    result: Object.freeze({ targetPath: plan.targetPath, projectionQuarantinePath: null,
      registrationQuarantinePath: null, executedAt }),
  };
}
