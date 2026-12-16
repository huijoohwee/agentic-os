/** Bounded merge and recovery for reservation-bound worktree edits during provider refresh. */
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { assertDirectoryAncestors, commonDir, decodeNulFields, git, observeGit } from '../src/git.mjs';
import { parseTreeEntries } from '../src/canonical-resources.mjs';
import { assertPathIdentity, privateDirectoryIdentity, captureExactTree, removeExactTree,
  snapshotWorktreeEntry, pathIdentity, unlinkExactPath } from '../src/file-integrity.mjs';
import { installStagedEntries, removeStagedTree, stageTreeEntries } from '../src/canonical-staging.mjs';

const ENTRY = 1024 * 1024, TOTAL = 4 * ENTRY, PATHS = 1024;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const block = reason => { throw Object.assign(new Error(`dirty refresh blocked: ${reason}`), { reason: `blocked-lane-provider-rebind-${reason}` }); };
const paths = value => decodeNulFields(value ?? Buffer.alloc(0)).sort();
function tree(cwd, revision) {
  return parseTreeEntries(paths(git(['ls-tree', '-r', '-l', '-z', revision], { cwd, binary: true, maxBuffer: 4 * TOTAL })), 50_000);
}
function fingerprint(cwd, path) {
  assertDirectoryAncestors(path, cwd); const absolute = join(cwd, path), stat = lstatSync(absolute, { throwIfNoEntry: false });
  if (!stat) return { path, present: false, mode: null, size: 0, sha256: null, oid: null };
  if (!stat.isFile() || stat.isSymbolicLink()) block('path-kind'); const identity = pathIdentity(absolute, 'dirty file'); if (identity.kind !== 'file') block('path-kind');
  const value = snapshotWorktreeEntry(absolute, { maxBytes: ENTRY, aggregateBytes: TOTAL, label: 'dirty file' }); assertPathIdentity(identity, 'dirty file');
  return { path, present: true, mode: value.mode, size: value.bytes.length, sha256: digest(value.bytes), oid: git(['hash-object', '--stdin'], { cwd, input: value.bytes }), identity };
}
function dirtyInput(cwd, head, reservation) {
  const flags = paths(observeGit(['ls-files', '-v', '-z'], { cwd, binary: true }));
  if (observeGit(['diff', '--cached', '--quiet', head, '--'], { cwd, allowFail: true }) !== ''
    || observeGit(['ls-files', '--unmerged'], { cwd }) || flags.some(row => row[1] !== ' ' || row[0] === row[0].toLowerCase() || row[0] === 'S')) block('index-drift');
  const names = paths(observeGit(['diff', '--name-only', '--no-renames', '-z', head, '--'], { cwd, binary: true }));
  if (names.length > PATHS) block('path-limit'); const covered = path => reservation.some(parent => path === parent || path.startsWith(`${parent}/`));
  const before = tree(cwd, head), budget = { bytes: 0 }, files = new Map(), manifest = [];
  for (const path of names) {
    if (!covered(path)) block('unreserved-dirty'); const base = before.get(path); if (!base || base.type !== 'blob' || !['100644', '100755'].includes(base.mode)) block('untracked-dirty');
    if (base.size > ENTRY) block('file-limit'); const stat = lstatSync(join(cwd, path), { throwIfNoEntry: false });
    if (!stat) manifest.push({ path, status: 'deleted', mode: null, size: 0, sha256: null });
    else {
      const value = snapshotWorktreeEntry(join(cwd, path), { maxBytes: ENTRY, aggregateBytes: TOTAL, budget, label: 'dirty file' });
      if (value.kind !== 'file') block('path-kind');
      manifest.push({ path, status: 'modified', mode: value.mode, size: value.bytes.length, sha256: digest(value.bytes) }); files.set(path, value.bytes);
    }
  }
  return { manifest, files };
}
function commit(cwd, treeOid, parents, dateHead, message) {
  const seconds = observeGit(['show', '-s', '--format=%ct', dateHead], { cwd });
  return git(['-c', 'commit.gpgsign=false', 'commit-tree', treeOid, ...parents.flatMap(parent => ['-p', parent])], {
    cwd, input: `${message}\n`, env: { GIT_AUTHOR_NAME: 'agentic-os', GIT_AUTHOR_EMAIL: 'provider-refresh@agentic-os.invalid',
      GIT_COMMITTER_NAME: 'agentic-os', GIT_COMMITTER_EMAIL: 'provider-refresh@agentic-os.invalid',
      GIT_AUTHOR_DATE: `${seconds} +0000`, GIT_COMMITTER_DATE: `${seconds} +0000` },
  });
}
function indexTree(cwd, head, snapshot) {
  const dir = mkdtempSync(join(commonDir(cwd), 'agentic-os-provider-dirty-index-')),
    root = privateDirectoryIdentity(dir, 'dirty index'), index = join(dir, 'index'), env = { GIT_INDEX_FILE: index };
  if (!root) block('index-stage');
  try {
    git(['read-tree', head], { cwd, env });
    for (const row of snapshot.manifest) {
      if (row.status === 'deleted') git(['update-index', '--force-remove', '--', row.path], { cwd, env });
      else {
        const oid = git(['hash-object', '-w', '--stdin'], { cwd, input: snapshot.files.get(row.path) });
        git(['update-index', '-z', '--index-info'], { cwd, env, input: Buffer.from(`${row.mode} ${oid}\t${row.path}\0`) });
      }
    }
    return git(['write-tree'], { cwd, env });
  } finally {
    const entries = readdirSync(dir).map(name => join(dir, name));
    removeExactTree(root, captureExactTree(root, entries, 'dirty index'), 'dirty index');
  }
}
function treeState(cwd, path, entry) {
  if (!entry) return { path, present: false };
  return { path, present: true, mode: entry.mode, size: entry.size, oid: entry.oid };
}
function matches(actual, expected) { return actual.present === expected.present && (!actual.present
  || actual.mode === expected.mode && actual.size === expected.size && actual.oid === expected.oid); }
function checkPaths(pathsToCheck) {
  if (pathsToCheck.length > PATHS || pathsToCheck.some((path, i) => i && pathsToCheck[i].startsWith(`${pathsToCheck[i - 1]}/`))) block('path-topology');
}
export function planDirtyProviderRefresh({ cwd, previousHead, targetHead, reservation, changedPaths }) {
  const snapshot = dirtyInput(cwd, previousHead, reservation); if (!snapshot.manifest.length) return null;
  const installPaths = [...new Set([...changedPaths, ...snapshot.manifest.map(row => row.path)])].sort(); checkPaths(installPaths);
  const snapshotTree = indexTree(cwd, previousHead, snapshot), snapshotCommit = commit(cwd, snapshotTree, [previousHead], previousHead, 'save reserved worktree edits');
  let mergedTree;
  try { mergedTree = observeGit(['merge-tree', '--write-tree', snapshotCommit, targetHead], { cwd, allowFail: true })?.trim().split(/\s+/u)[0]; }
  catch { mergedTree = null; }
  if (!/^[0-9a-f]{40}$/u.test(mergedTree ?? '')) block('conflict');
  const merged = tree(cwd, mergedTree);
  const resultPaths = paths(observeGit(['diff', '--name-only', '--no-renames', '-z', targetHead, mergedTree], { cwd, binary: true }));
  const covered = path => reservation.some(parent => path === parent || path.startsWith(`${parent}/`));
  if (resultPaths.some(path => !covered(path))) block('unreserved-result');
  let total = 0; for (const path of installPaths) { const entry = merged.get(path); if (entry) { if (entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode) || !Number.isSafeInteger(entry.size) || entry.size > ENTRY || entry.size > TOTAL - total) block('file-limit'); total += entry.size; } }
  const resultCommit = commit(cwd, mergedTree, [snapshotCommit, targetHead], previousHead, 'merge reserved worktree edits');
  return { dirty: snapshot.manifest, snapshotCommit, resultCommit, resultTree: mergedTree };
}
export function assertDirtyProviderInput({ cwd, previousHead, reservation, expected }) {
  const actual = dirtyInput(cwd, previousHead, reservation).manifest;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) block('dirty-drift');
}
export function applyDirtyProviderTree({ cwd, plan, changedPaths, afterUnlink }) {
  const installPaths = [...new Set([...changedPaths, ...plan.dirty.map(row => row.path)])].sort(); checkPaths(installPaths);
  const beforeTree = tree(cwd, plan.snapshotCommit), resultTree = tree(cwd, plan.resultTree), current = new Map();
  for (const path of installPaths) {
    const actual = fingerprint(cwd, path), target = treeState(cwd, path, resultTree.get(path)), before = treeState(cwd, path, beforeTree.get(path));
    if (!matches(actual, target) && !matches(actual, before)
      && !(!actual.present && before.present && target.present && !matches(before, target))) block('dirty-drift');
    current.set(path, actual);
  }
  for (const path of installPaths) {
    const actual = current.get(path), target = treeState(cwd, path, resultTree.get(path));
    if (actual.present && !matches(actual, target)) {
      unlinkExactPath(actual.identity, 'dirty source'); afterUnlink?.(path);
    }
  }
  const entries = installPaths.map(path => ({ path, entry: resultTree.get(path) }))
    .filter(row => row.entry && !matches(current.get(row.path), treeState(cwd, row.path, row.entry)))
    .map(row => ({ path: row.path, mode: row.entry.mode, oid: row.entry.oid, size: row.entry.size }));
  let staging = null;
  try {
    if (entries.length) {
      staging = stageTreeEntries('provider-dirty-refresh', plan.resultTree, entries,
        { maxEntryBytes: ENTRY, maxAggregateBytes: TOTAL, maxParentDirectories: PATHS }, cwd);
      installStagedEntries(staging.path, entries, cwd,
        { maxEntryBytes: ENTRY, maxAggregateBytes: TOTAL, maxParentDirectories: PATHS });
    }
    for (const path of installPaths) if (!matches(fingerprint(cwd, path), treeState(cwd, path, resultTree.get(path)))) block('postcondition');
    if (staging) removeStagedTree(staging);
    return { installedPaths: installPaths };
  } catch (error) { if (staging) Object.assign(error, { stagingPath: staging.path }); throw error; }
}
export function verifyDirtyProviderTree({ cwd, plan, targetHead }) {
  if (observeGit(['diff', '--cached', '--quiet', targetHead, '--'], { cwd, allowFail: true }) !== '') return false;
  const resultTree = tree(cwd, plan.resultTree);
  const actual = paths(observeGit(['diff', '--name-only', '--no-renames', '-z', targetHead, '--'], { cwd, binary: true }));
  const expected = paths(observeGit(['diff', '--name-only', '--no-renames', '-z', targetHead, plan.resultTree], { cwd, binary: true }));
  return JSON.stringify(actual) === JSON.stringify(expected)
    && actual.every(path => matches(fingerprint(cwd, path), treeState(cwd, path, resultTree.get(path))));
}
