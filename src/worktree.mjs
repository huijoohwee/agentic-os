/** Lane worktree lifecycle with atomic branch binding and external byte isolation. */
import { existsSync, lstatSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { acquireOperationLock, currentBranch, decodeNulFields, finishOperationLock, git, gitLines, headSha, isAncestor, observeGit, observeGitLines, refExists, remoteRefShas, remoteTransport, commonDir, untrackedPaths, worktrees, worktreeCleanupRisks } from './git.mjs';
import { isLaneRef, laneDirName, laneRef, parseLaneRef } from './lane-id.mjs';
import { canonicalCheckoutRoot, assertCheckoutPlacement } from './canonical-resources.mjs';
import { successorLineage, successorRecordPlan, transition } from './lane-state.mjs';
import { assertPreservedSuccessorJoins } from './patch-identity.mjs';
import { governanceDigest } from './governance.mjs';
import * as laneRecords from './lane-records.mjs';
export const LANE_BRANCH_LIMIT = 256;
function layout(cwd, lane) {
  const root = canonicalCheckoutRoot(commonDir(cwd)), repo = basename(root);
  const registry = join(dirname(root), '.worktrees', repo);
  return lane ? join(registry, lane) : registry;
}
export const worktreeRoot = (cwd = process.cwd()) => layout(cwd);
export const lanePath = (scope, device, cwd = process.cwd()) => layout(cwd, laneDirName(scope, device));
const listLaneBranches = cwd => observeGitLines(['for-each-ref', '--format=%(refname:short)', 'refs/heads/agent', `--count=${LANE_BRANCH_LIMIT + 1}`], { cwd });
export function laneBranches(cwd = process.cwd()) {
  const branches = listLaneBranches(cwd);
  if (branches.length > LANE_BRANCH_LIMIT) {
    throw Object.assign(new Error(`lane branch inventory exceeds ${LANE_BRANCH_LIMIT}; preserve every ref and recover or partition it before survey`),
      { reason: 'blocked-lane-inventory-over-budget' });
  }
  return branches;
}
export function laneBranchSummary(cwd = process.cwd()) {
  const branches = listLaneBranches(cwd);
  return Object.freeze({ count: branches.length, truncated: branches.length > LANE_BRANCH_LIMIT });
}
/** One exact lane selection bypasses only the unrelated global inventory count. */
export function reapLaneBranches(ref = null, cwd = process.cwd()) {
  if (ref === null) return laneBranches(cwd);
  if (!isLaneRef(ref)) throw Object.assign(new TypeError(`invalid lane ref ${JSON.stringify(ref)}`), { reason: 'blocked-invalid-lane-ref' });
  if (!refExists(`refs/heads/${ref}`, cwd)) throw Object.assign(new Error(`lane branch does not exist: ${ref}`), { reason: 'blocked-lane-ref-missing' });
  return [ref];
}
export const registeredLaneBranches = (cwd = process.cwd()) => worktrees(cwd).map((entry) => entry.branch).filter(isLaneRef);
export const worktreeFor = (ref, cwd = process.cwd()) => worktrees(cwd).find((entry) => entry.branch === ref) ?? null;
export const staleWorktrees = (cwd = process.cwd(), entries = worktrees(cwd)) => entries.filter((entry) => !existsSync(entry.path));
/** Refuse an already-occupied lane identity before any provider evidence is fetched. */
export function assertProvisionable({ ref, scope, device, cwd = process.cwd() }) {
  const path = lanePath(scope, device, cwd);
  const inventory = worktrees(cwd), registered = inventory.find((entry) => entry.branch === ref || entry.path === path);
  assertCheckoutPlacement(path, inventory, { canonical: canonicalCheckoutRoot(commonDir(cwd)), creating: true, lane: laneDirName(scope, device) });
  let detail = null;
  if (existsSync(path)) detail = `lane worktree already exists: ${path}`;
  else if (refExists(`refs/heads/${ref}`, cwd)) detail = `lane branch already exists: ${ref}`;
  else if (registered) detail = `lane worktree is already registered: ${registered.path}`;
  if (detail) throw Object.assign(new Error(detail), { reason: 'blocked-lane-already-exists' });
  return Object.freeze({ ref, path });
}
function directDirectory(path) {
  const metadata = lstatSync(path, { throwIfNoEntry: false });
  if (!metadata) return null;
  if (!metadata.isDirectory() || metadata.isSymbolicLink()) throw Object.assign(new Error(`worktree parent must be a direct directory: ${path}`), { reason: 'blocked-worktree-parent-identity' });
  return Object.freeze({ path, dev: metadata.dev, ino: metadata.ino, mode: metadata.mode });
}
function createWorktreeParents(path, created) {
  const missing = [];
  for (let cursor = dirname(path);;) { if (directDirectory(cursor)) break; missing.push(cursor); const parent = dirname(cursor);
    if (parent === cursor) throw new Error('worktree parent has no existing directory ancestor'); cursor = parent; }
  for (const directory of missing.reverse()) {
    try {
      mkdirSync(directory);
      const receipt = { path: directory, creationReturned: true, observationExact: false };
      created.push(receipt);
      Object.assign(receipt, directDirectory(directory), { observationExact: true });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      directDirectory(directory);
    }
  }
}
function provisionArtifacts({ ref, path, baseSha, cwd, createdParents, worktreeAddReturned, postconditionHead = null, postconditionBranch = null, provisionCompleted = false }) {
  let branchSha = null, branchObservationExact = true;
  try { branchSha = headSha(`refs/heads/${ref}`, cwd); } catch { branchObservationExact = false; }
  let registeredWorktree = null, registrationObservationExact = true;
  try { registeredWorktree = worktreeFor(ref, cwd); } catch { registrationObservationExact = false; }
  let pathIdentity = null, pathObservationExact = true;
  try {
    const metadata = lstatSync(path, { throwIfNoEntry: false });
    if (metadata) pathIdentity = Object.freeze({ path, dev: metadata.dev, ino: metadata.ino, mode: metadata.mode,
      kind: metadata.isDirectory() && !metadata.isSymbolicLink() ? 'directory' : metadata.isSymbolicLink() ? 'symlink' : 'other' });
  } catch { pathObservationExact = false; }
  const artifacts = {
    effectsRetained: createdParents.length > 0 || branchSha !== null
      || registeredWorktree !== null || pathIdentity !== null,
    operation: 'provision-worktree', ref, path, baseSha, worktreeAddReturned, provisionCompleted,
    createdParentPaths: createdParents.map((entry) => entry.path),
    createdParents: createdParents.map((entry) => Object.freeze({ ...entry })),
    branchSha, branchObservationExact, registeredWorktree, registrationObservationExact,
    pathExists: pathIdentity !== null, pathIdentity, pathObservationExact,
    postconditionHead, postconditionBranch,
  };
  return Object.freeze(artifacts);
}
/** Bind one worktree to the captured SHA; reobserve and retain checkout failures. */
export function provision({ ref, scope, device, baseSha, cwd = process.cwd() }) {
  if (typeof baseSha !== 'string' || !/^[0-9a-f]{40,64}$/u.test(baseSha)) {
    throw new TypeError('provision requires one captured base object ID');
  }
  const { path } = assertProvisionable({ ref, scope, device, cwd });
  const createdParents = [];
  let worktreeAddReturned = false, observed = null, branch = null;
  try {
    createWorktreeParents(path, createdParents);
    git(['worktree', 'add', '-b', ref, path, baseSha], { cwd });
    worktreeAddReturned = true;
    observed = observeGit(['rev-parse', 'HEAD'], { cwd: path });
    branch = observeGit(['branch', '--show-current'], { cwd: path });
    if (observed !== baseSha || branch !== ref) throw Object.assign(new Error('provisioned worktree does not match captured base and lane ref'), { reason: 'blocked-provision-postcondition' });
  } catch (cause) {
    const artifacts = provisionArtifacts({ ref, path, baseSha, cwd, createdParents,
      worktreeAddReturned, postconditionHead: observed, postconditionBranch: branch });
    throw Object.assign(new Error(
      `lane provisioning failed; recovery required; retained artifacts ${JSON.stringify(artifacts)}`,
      { cause }), {
      reason: 'blocked-provision-recovery-required', artifacts, retainedOperation: true,
      operationArtifacts: artifacts, operationError: cause, operationResult: null,
    });
  }
  const artifacts = provisionArtifacts({ ref, path, baseSha, cwd, createdParents,
    worktreeAddReturned, postconditionHead: observed, postconditionBranch: branch,
    provisionCompleted: true });
  return Object.freeze({ schema: 'agentic-os/git-provision/v1', ...artifacts });
}
export function inspect(ref, cwd = process.cwd(), baseRef, { includeIgnored = true } = {}) {
  return inspectRegistered(worktreeFor(ref, cwd), cwd, baseRef, { includeIgnored });
}
/** Reuse one registration within a read-only observation; never reuse it to authorize an effect. */
export function inspectRegistered(entry, cwd = process.cwd(), baseRef, { includeIgnored = true } = {}) {
  if (typeof baseRef !== 'string' || !baseRef) throw new TypeError('lane inspection requires an explicit canonical base ref');
  if (!entry) return { registered: false, path: null, untracked: [], commits: 0 };
  const path = entry.path;
  const count = observeGit(['rev-list', '--count', `${baseRef}..${entry.branch}`], { cwd, maxBuffer: 64 });
  if (!/^(0|[1-9][0-9]*)$/u.test(count) || !Number.isSafeInteger(Number(count)))
    throw new Error('invalid lane commit count');
  return { registered: true, path, untracked: untrackedPaths(path, { includeIgnored }),
    commits: Number(count) };
}
export function retire() {
  throw Object.assign(new Error('retirement requires an authenticated authority-transition receipt'), { reason: 'blocked-authenticated-cleanup-required' });
}
const writeScopeError = (reason, message, detail = {}) =>
  Object.assign(new Error(message), { reason, ...detail });
export function parseWritePaths(value) {
  if (typeof value !== 'string' || value.length === 0)
    throw new TypeError('at least one --write=<path[,path...]> reservation is required');
  const paths = [...new Set(value.split(',').map((path) => path.trim()))].sort();
  for (const path of paths) {
    const segments = path.split('/');
    if (!path || path.startsWith('/') || path.endsWith('/') || path.startsWith(':')
      || /[*?[]/u.test(path) || path.includes('\\') || path.includes('\0')
      || segments.some((part) => !part || part === '.' || part === '..'))
      throw writeScopeError('blocked-invalid-write-scope', 'invalid Git write scope. Use repo-relative paths. External artifacts alone need no START or END.');
  }
  return paths;
}
export const pathsOverlap = (left, right) => left === right
  || left.startsWith(`${right}/`) || right.startsWith(`${left}/`);
const pathIsReserved = (path, reservations) => reservations.some((reservation) =>
  path === reservation || path.startsWith(`${reservation}/`));
export const committedLanePaths = (ref, protectedSha, cwd) =>
  gitLines(['log', '--cc', '--format=', '--name-only', `${protectedSha}..${ref}`], { cwd })
    .concat(gitLines(['diff', '--name-only', `${protectedSha}...${ref}`], { cwd }));
function observedLanePaths(entry, record, protectedRef, cwd, writePaths) {
  const reserved = (record?.writePaths ?? []).flatMap((path) => parseWritePaths(path));
  if (writePaths.some(requested => reserved.some(path => pathsOverlap(requested, path)))) return reserved;
  const observed = worktreeCleanupRisks(entry.path, { includeIgnored: false });
  // A handoff authorizes one file; a broader reservation still overlaps retained bytes.
  const released = new Set((Array.isArray(record?.handoff?.reservationPathReleases) ? record.handoff.reservationPathReleases
    .map(item => item?.path).filter(path => typeof path === 'string') : []).filter(path => writePaths.includes(path)));
  return [...new Set([...reserved, ...observed.tracked, ...observed.owned, ...observed.hidden,
    ...committedLanePaths(`refs/heads/${entry.branch}`, protectedRef, cwd)])]
    .filter(path => !released.has(path)).sort();
}
// An unpublished lane at its base can release all claims without publishing.
// Reuse only exact, unchanged releases while its checkout remains clean.
function fullyReleasedActiveLane(entry, record, protectedSha, cwd) {
  const releases = record?.handoff?.reservationPathReleases, base = record?.baseSha;
  if (record?.state !== 'active' || record.pr !== null || record.writePaths?.length !== 0
    || !base || (record.head != null && record.head !== base) || headSha('HEAD', entry.path) !== base
    || currentBranch(entry.path) !== entry.branch || !protectedSha
    || !isAncestor(base, protectedSha, cwd) || !Array.isArray(releases)
    || releases.length < 1 || releases.length > 128) return false;
  const risks = worktreeCleanupRisks(entry.path, { includeIgnored: false });
  if (risks.dirtyTracked || risks.owned.length || risks.hidden.length) return false;
  const seen = new Set();
  return releases.every(evidence => {
    if (!evidence || typeof evidence !== 'object') return false;
    const { digest, ...body } = evidence, path = body.path;
    if (body.schema !== 'agentic-os/reservation-path-release/v1' || typeof path !== 'string'
      || !path || path.startsWith('/') || path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..')
      || seen.has(path) || body.laneHead !== base || body.bytesDiffer !== false
      || !/^[a-f0-9]{40}$/u.test(body.protectedHead ?? '') || !isAncestor(base, body.protectedHead, cwd)
      || !isAncestor(body.protectedHead, protectedSha, cwd) || governanceDigest(body) !== digest
      || !body.lanePathEntry || !body.protectedPathEntry
      || governanceDigest(body.lanePathEntry) !== governanceDigest(body.protectedPathEntry)) return false;
    // The release binds the tree at release time. Later protected changes do
    // not revive a claim on an unchanged, clean checkout at its admitted base.
    if (observeGit(['--literal-pathspecs', 'diff', '--quiet', base, body.protectedHead, '--', path],
      { cwd, allowFail: true }) === null) return false;
    const rows = decodeNulFields(observeGit(['--literal-pathspecs', 'ls-tree', '-z', base, '--', path], { cwd, binary: true }));
    const row = rows?.length === 1 ? rows[0] : '', tab = row.indexOf('\t');
    const [mode, type, oid] = row.slice(0, tab).split(' ');
    if (tab < 0 || row.slice(tab + 1) !== path || !['100644', '100755'].includes(mode)
      || type !== 'blob' || governanceDigest({ mode, type, oid }) !== governanceDigest(body.lanePathEntry)) return false;
    seen.add(path);
    return true;
  });
}
function assertDisjointReservationExcept({ cwd, ref, writePaths, protectedRef, records, predecessorRef = null }) {
  const protectedSha = headSha(protectedRef, cwd), excluded = new Set([ref, predecessorRef].filter(Boolean));
  const active = worktrees(cwd).filter((entry) =>
    isLaneRef(entry.branch) && !excluded.has(entry.branch));
  if (active.length > 0 && writePaths.length === 0) throw writeScopeError(
    'blocked-write-scope-missing', 'concurrent admission requires --write=<path[,path...]>');
  for (const entry of active) {
    const record = records[entry.branch], occupied = observedLanePaths(entry, record, protectedSha, cwd, writePaths);
    const fullyReleased = (record?.state === 'integrated' && record.writePaths?.length === 0
      && record.handoff?.reservationPathReleases?.length > 0) || fullyReleasedActiveLane(entry, record, protectedSha, cwd);
    if (occupied.length === 0 && !fullyReleased) throw writeScopeError('blocked-unproven-write-scope',
      `active lane has no declared or observable write scope: ${entry.branch}`, { ref: entry.branch });
    for (const requested of writePaths) for (const path of occupied) {
      if (pathsOverlap(requested, path)) throw writeScopeError('blocked-write-scope-overlap',
        `${ref} overlaps ${entry.branch}: ${requested} <> ${path}`,
        { ref: entry.branch, requested, occupied: path });
    }
  }
  return writePaths;
}
export const assertDisjointReservation = (input) => assertDisjointReservationExcept(input);
export function cleanSameHeadSuccessor({ predecessor, head, writePaths, records, cwd = process.cwd() }) {
  const candidates = Object.values(records).filter(row => {
    const link = successorLineage(row);
    return link && link !== false && row.state === 'active' && row.ref !== predecessor.ref
      && row.base === predecessor.base && row.baseSha === predecessor.baseSha && row.head === head
      && link.predecessorRef === predecessor.ref && link.predecessorHead === head
      && writePaths.every(path => row.writePaths?.some(scope => path === scope || path.startsWith(`${scope}/`)));
  });
  if (candidates.length !== 1) return null;
  const row = candidates[0], entries = worktrees(cwd).filter(entry => entry.branch === row.ref);
  if (!isLaneRef(row.ref) || entries.length !== 1 || row.worktree !== entries[0].path || !existsSync(row.worktree)
    || entries[0].head !== head || entries[0].locked || entries[0].prunable
    || currentBranch(row.worktree) !== row.ref || headSha('HEAD', row.worktree) !== head
    || headSha(`refs/heads/${row.ref}`, cwd) !== head
    || observeGit(['status', '--porcelain', '--untracked-files=all', '--ignored=traditional'], { cwd: row.worktree }) !== '') return null;
  return { ref: row.ref, head, worktree: row.worktree, writePaths: row.writePaths };
}
const successorError = (reason, message, detail = {}) => Object.assign(new Error(message),
  { reason, ...detail });
function successorBinding(predecessor, successor, tip, publishedHead, cwd) {
  const oldRef = `refs/heads/${predecessor}`, newRef = `refs/heads/${successor}`;
  const artifacts = { effectsRetained: false, operation: 'preserve-lane-successor', predecessorRef: oldRef,
    successorRef: newRef, tip, publishedHead, currentBranch: null, predecessorCurrentOid: null, successorCurrentOid: null };
  try {
    if (currentBranch(cwd) !== predecessor || headSha(oldRef, cwd) !== tip || refExists(newRef, cwd))
      throw successorError('blocked-successor-local-race', 'lane refs changed before successor binding');
    const input = ['start', `create ${newRef} ${tip}`, 'option no-deref', `symref-update HEAD ${newRef} oid ${tip}`,
      'prepare', 'commit', ''].join('\n');
    git(['update-ref', '--stdin'], { cwd, input });
    artifacts.effectsRetained = true;
  } catch (cause) {
    try { artifacts.currentBranch = currentBranch(cwd); } catch { /* retained state unknown */ }
    try { artifacts.predecessorCurrentOid = headSha(oldRef, cwd); } catch { /* unknown */ }
    try { artifacts.successorCurrentOid = headSha(newRef, cwd); } catch { /* unknown */ }
    artifacts.effectsRetained ||= artifacts.currentBranch === successor || artifacts.successorCurrentOid === tip;
    throw Object.assign(new Error('successor binding failed; exact retained refs are attached', { cause }), {
      reason: cause.reason ?? 'blocked-successor-binding', retainedOperation: true,
      artifacts: Object.freeze(artifacts), operationArtifacts: Object.freeze(artifacts) });
  }
  Object.assign(artifacts, { currentBranch: currentBranch(cwd), predecessorCurrentOid: headSha(oldRef, cwd), successorCurrentOid: headSha(newRef, cwd) });
  if (artifacts.currentBranch !== successor || artifacts.predecessorCurrentOid !== tip
    || artifacts.successorCurrentOid !== tip || headSha('HEAD', cwd) !== tip) throw Object.assign(
    new Error('successor binding exact postcondition failed'), { reason: 'blocked-successor-postcondition', retainedOperation: true,
      artifacts: Object.freeze(artifacts), operationArtifacts: Object.freeze(artifacts) });
  return Object.freeze({ schema: 'agentic-os/lane-successor-binding/v1', ...artifacts });
}
function assertSuccessorGit(cwd) {
  const match = /^git version (\d+)\.(\d+)/u.exec(git(['version'], { cwd }));
  if (!match || Number(match[1]) < 2 || Number(match[1]) === 2 && Number(match[2]) < 46) throw successorError(
    'blocked-git-symref-unsupported', 'successor requires Git 2.46 or newer for transactional symbolic refs');
}
/** Preserve a published lane and continue its clean descendant in the same linked worktree. */
export function runPublishedLaneSuccessor({ cwd, predecessorRef: boundRef, scope, explicitHead,
  remote, protectedRef, out, expandedWritePaths = null, message = null, onCommitted = null, reconcileCommitted = false }) {
  const bound = parseLaneRef(boundRef), successorRef = laneRef(scope, bound.device);
  const lock = acquireOperationLock('agentic-os-start', cwd);
  if (!lock) throw successorError('blocked-concurrent-successor', 'another admission owns the start lock');
  const artifacts = { effectsRetained: false, operation: 'successor', predecessorRef: boundRef,
    successorRef, expectedHead: null, tip: null, binding: null, cachePublication: null, cacheState: 'not-attempted', reconciledCommittedPaths: [], recoveryCommand: null };
  let result, error = null, plannedRecord = null;
  try { assertSuccessorGit(cwd);
    const currentStore = laneRecords.load(cwd);
    let tip = headSha('HEAD', cwd);
    const inheritedWritePaths = (currentStore.lanes[boundRef]?.writePaths ?? []).flatMap((path) => parseWritePaths(path)), retainedWritePaths = reconcileCommitted ? (currentStore.lanes[successorRef]?.writePaths ?? []).flatMap((path) => parseWritePaths(path)) : [];
    let requestedWritePaths = [...new Set([...inheritedWritePaths, ...(expandedWritePaths ?? []), ...retainedWritePaths])].sort();
    let plan = successorRecordPlan({ boundRef, successorRef, lanes: currentStore.lanes, explicitHead, protectedRef, tip,
      worktree: worktreeFor(boundRef, cwd)?.path, device: bound.device, scope, createdAt: new Date().toISOString(), writePaths: requestedWritePaths });
    if (plan.reason) throw successorError(plan.reason, plan.message);
    let { resuming, predecessorRef, predecessorRecord: currentRecord, expectedHead } = plan;
    plannedRecord = plan.plannedRecord;
    Object.assign(artifacts, { predecessorRef, cacheState: resuming ? plannedRecord.state : 'absent', expectedHead, tip });
    const transport = remoteTransport(remote, cwd);
    const remoteHeads = () => remoteRefShas(remote, [predecessorRef, successorRef], cwd, transport.fetchUrl);
    const initialHeads = remoteHeads();
    if (initialHeads[predecessorRef] !== expectedHead) throw successorError(
      'blocked-published-head-drift', 'predecessor remote ref differs from expected head');
    if (!isAncestor(currentRecord.baseSha, expectedHead, cwd)) throw successorError(
      'blocked-successor-predecessor', 'recorded base is not an ancestor of the published head');
    if (currentBranch(cwd) !== boundRef || headSha(`refs/heads/${boundRef}`, cwd) !== tip
      || resuming && headSha(`refs/heads/${predecessorRef}`, cwd) !== tip)
      throw successorError('blocked-successor-local-race', 'local lane ref changed before binding');
    const destinationAbsent = resuming || !refExists(`refs/heads/${successorRef}`, cwd)
      && !currentStore.lanes[successorRef];
    const dirtyTracked = git(['status', '--porcelain=v1', '-z'], { cwd, binary: true }).length !== 0;
    if (dirtyTracked && (typeof message !== 'string' || message.trim().length === 0)) throw successorError(
      'blocked-dirty', 'successor retains dirty bytes; supply --message to commit only reserved files before binding');
    const state = transition('published', 'successor', { onCanonicalBranch: false,
      dirtyTracked: dirtyTracked && message === null,
      predecessorExact: true, descendant: Boolean(tip && isAncestor(expectedHead, tip, cwd)),
      destinationAbsent: destinationAbsent && initialHeads[successorRef] === null });
    if (!state.ok) throw successorError(state.reason, `successor refused under lock by ${state.guard}`);
    const provision = transition('planned', 'provision', { baseFetched: true });
    if (!provision.ok) throw successorError(provision.reason, `activation refused by ${provision.guard}`);
    if (requestedWritePaths.length === 0) throw successorError('blocked-write-scope-missing', 'successor requires inherited write paths');
    const protectedSha = headSha(protectedRef, cwd); assertPreservedSuccessorJoins(expectedHead, tip, protectedSha, cwd);
    const committed = decodeNulFields(git(['log', '--format=', '--name-only', '-z',
      `${currentRecord.baseSha}..${tip}`, '--not', protectedSha], { cwd, binary: true }));
    if (committed === null) throw successorError('blocked-invalid-write-scope', 'committed path inventory is not strict UTF-8');
    const outside = [...new Set(committed)].filter((path) => !pathIsReserved(path, requestedWritePaths));
    if (outside.length > 0 && !reconcileCommitted) throw successorError('blocked-write-outside-reservation', `preserve ${outside.length} committed path(s) outside the successor reservation`, { paths: outside });
    if (outside.length > 0) {
      requestedWritePaths = [...new Set([...requestedWritePaths, ...outside])].sort();
      plan = successorRecordPlan({ boundRef, successorRef, lanes: currentStore.lanes, explicitHead, protectedRef, tip, worktree: worktreeFor(boundRef, cwd)?.path, device: bound.device, scope, createdAt: new Date().toISOString(), writePaths: requestedWritePaths });
      if (plan.reason) throw successorError(plan.reason, plan.message);
      ({ resuming, predecessorRef, predecessorRecord: currentRecord, expectedHead } = plan); plannedRecord = plan.plannedRecord; artifacts.reconciledCommittedPaths = outside;
    }
    assertDisjointReservationExcept({ cwd, ref: successorRef,
      writePaths: requestedWritePaths, protectedRef: currentRecord.base ?? protectedRef,
      records: currentStore.lanes, predecessorRef: boundRef });
    if (dirtyTracked) {
      const committed = commitReservedChanges({ cwd, writePaths: requestedWritePaths, message });
      if (!committed) throw successorError('blocked-empty-commit', 'reserved dirty successor bytes disappeared before commit');
      tip = committed.head; plannedRecord = { ...plannedRecord, head: tip }; artifacts.effectsRetained = true;
      if (!isAncestor(expectedHead, tip, cwd) || currentBranch(cwd) !== boundRef || headSha(`refs/heads/${boundRef}`, cwd) !== tip)
        throw successorError('blocked-successor-local-race', 'lane changed while committing the reserved successor bytes');
      if (onCommitted !== null) onCommitted(Object.freeze({ previousRevision: expectedHead, revision: tip }));
    }
    if (!plannedRecord.worktree) throw successorError('blocked-successor-postcondition',
      'bound worktree registration is unavailable');
    if (!resuming) {
      laneRecords.putExact(plannedRecord, null, cwd);
      artifacts.cacheState = 'planned';
    }
    if (boundRef !== successorRef) {
      const beforeBinding = remoteHeads();
      if (beforeBinding[predecessorRef] !== expectedHead || beforeBinding[successorRef] !== null
        || currentBranch(cwd) !== boundRef || headSha(`refs/heads/${boundRef}`, cwd) !== tip
        || refExists(`refs/heads/${successorRef}`, cwd)
        || git(['status', '--porcelain=v1', '-z'], { cwd, binary: true }).length !== 0
        || JSON.stringify(laneRecords.get(successorRef, cwd)) !== JSON.stringify(plannedRecord))
        throw successorError('blocked-successor-admission-race', 'successor admission changed before binding');
      artifacts.binding = successorBinding(predecessorRef, successorRef, tip, expectedHead, cwd);
      artifacts.effectsRetained = true;
    }
    if (boundRef === successorRef) artifacts.effectsRetained = true;
    const boundWorktree = worktreeFor(successorRef, cwd)?.path; if (boundWorktree !== plannedRecord.worktree)
      throw successorError(
      'blocked-successor-postcondition', 'successor worktree registration changed');
    const afterBinding = remoteHeads();
    if (afterBinding[predecessorRef] !== expectedHead || afterBinding[successorRef] !== null)
      throw successorError('blocked-successor-remote-race', 'remote refs changed during binding');
    if (currentBranch(cwd) !== successorRef || headSha('HEAD', cwd) !== tip) throw successorError(
      'blocked-successor-postcondition', 'successor drifted after cache publication');
    const activeRecord = { ...plannedRecord, state: 'active' }; if (plannedRecord.state !== 'active')
      laneRecords.putExact(activeRecord, plannedRecord, cwd);
    if (JSON.stringify(laneRecords.get(successorRef, cwd)) !== JSON.stringify(activeRecord))
      throw successorError('blocked-successor-cache-race', 'successor cache activation changed');
    artifacts.cacheState = 'active';
    out(`successor ${successorRef}`); out(`predecessor ${predecessorRef} @ ${expectedHead}`); if (artifacts.reconciledCommittedPaths.length > 0) out(JSON.stringify({ schema: 'agentic-os/successor-reconciliation/v1', paths: artifacts.reconciledCommittedPaths }));
    out(`worktree ${boundWorktree}`); result = 0;
  } catch (caught) {
    const retained = caught.operationArtifacts ?? caught.artifacts ?? null; if (retained?.operation === 'preserve-lane-successor') artifacts.binding = retained;
    artifacts.effectsRetained ||= retained?.operation === 'preserve-lane-successor' && retained.effectsRetained === true;
    if (caught.published === true || caught.publicationAttempted === true || retained?.refPublished === true) artifacts.effectsRetained = true;
    if (caught.publicationAttempted === true || caught.published === true || retained?.cacheRef) artifacts.cachePublication = {
      candidateOid: caught.candidateOid ?? retained?.candidateOid ?? null, expectedOid: caught.expectedOid ?? retained?.expectedOid ?? null,
      currentOid: caught.currentOid ?? retained?.currentOid ?? null,
      publicationAttempted: caught.publicationAttempted === true || caught.published === true || retained?.refPublished === true,
      refPublished: caught.published === true || retained?.refPublished === true };
    try { const projected = laneRecords.get(successorRef, cwd);
      if (!artifacts.effectsRetained && plannedRecord
        && JSON.stringify(projected) === JSON.stringify(plannedRecord)) artifacts.effectsRetained = true;
    } catch { /* final retained-state classification below */ }
    if (artifacts.effectsRetained) {
      try { const projected = laneRecords.get(successorRef, cwd), active = { ...plannedRecord, state: 'active' };
        artifacts.cacheState = !projected ? 'absent' : JSON.stringify(projected) === JSON.stringify(active)
          ? 'active' : JSON.stringify(projected) === JSON.stringify(plannedRecord) ? 'planned' : 'drifted';
      } catch { artifacts.cacheState = 'unreadable'; }
      artifacts.recoveryCommand = `npm run successor -- ${scope} --expected-head=${artifacts.expectedHead}${artifacts.reconciledCommittedPaths.length > 0 ? ' --reconcile-committed' : ''}`;
      const receipt = Object.freeze({ ...artifacts });
      error = Object.assign(new Error(`successor effects are preserved; without edits, rerun ${artifacts.recoveryCommand} after resolving any reported remote collision`,
        { cause: caught }), { reason: caught.reason ?? 'blocked-successor-retained',
        retainedOperation: true, artifacts: receipt, operationArtifacts: receipt,
        operationError: caught, operationResult: null });
    } else error = caught;
  }
  return finishOperationLock(lock, { label: 'successor', result, error, artifacts });
}
/** Early warning only: dirty paths outside this lane's reservation. Commit and land still refuse. */
export function outsideReservation(cwd) {
  try { const ref = currentBranch(cwd), record = isLaneRef(ref) ? laneRecords.get(ref, cwd) : null;
  if (!record?.writePaths?.length) return [];
  const reserved = record.writePaths.flatMap((path) => parseWritePaths(path)), risks = worktreeCleanupRisks(cwd, { includeIgnored: false });
  return [...new Set([...risks.tracked, ...risks.owned, ...risks.hidden])].filter((path) => !pathIsReserved(path, reserved)).sort();
  } catch { return []; } // shortcut: a warning must never abort check; unreadable lane state skips it
}
export function commitReservedChanges({ cwd, writePaths, message }) {
  if (typeof message !== 'string' || message.trim().length === 0 || message.length > 500)
    throw writeScopeError('blocked-invalid-commit-message', '--message must contain 1-500 characters');
  const before = worktreeCleanupRisks(cwd, { includeIgnored: false }), stagedBefore = decodeNulFields(git(['diff', '--cached', '--name-only', '--no-renames', '-z'], { cwd, binary: true })),
    changed = [...new Set([...before.tracked, ...before.owned, ...before.hidden, ...stagedBefore])].sort();
  if (changed.length === 0) return null;
  const outside = changed.filter((path) => !pathIsReserved(path, writePaths));
  if (outside.length > 0) throw writeScopeError('blocked-write-outside-reservation',
    `preserve ${outside.length} path(s) outside this lane reservation`, { paths: outside });
  const pending = [...new Set([...decodeNulFields(git(['diff', '--name-only', '--no-renames', '-z'], { cwd, binary: true })), ...before.owned])]
    .filter((path) => pathIsReserved(path, writePaths));
  if (pending.length > 0) git(['--literal-pathspecs', 'add', '--', ...pending], { cwd });
  const staged = decodeNulFields(git(['diff', '--cached', '--name-only', '--no-renames', '-z'], { cwd, binary: true })); if (staged.length === 0)
    throw writeScopeError('blocked-empty-commit', 'no reserved changes were staged');
  const stagedOutside = staged.filter((path) => !pathIsReserved(path, writePaths));
  if (stagedOutside.length > 0) throw writeScopeError('blocked-staged-outside-reservation',
    `index contains ${stagedOutside.length} path(s) outside this lane reservation`, { paths: stagedOutside });
  git(['commit', '--message', message], { cwd });
  return Object.freeze({ head: git(['rev-parse', 'HEAD'], { cwd }), paths: staged });
}
