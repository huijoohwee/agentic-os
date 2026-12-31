import { createHash } from 'node:crypto'; import { lstatSync, mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { TextDecoder } from 'node:util';
import { canonicalJson, DEFAULT_CLEANUP, governanceDigest } from '../src/governance.mjs';
import { currentBranch, observeGit, repoRoot, remoteTransport, observeGitLines, worktrees, commonDir, isAncestor } from '../src/git.mjs';
import { loadRepositoryTrust } from '../src/git-repository.mjs';
import { collectRecoveryInventory } from '../src/recovery-inventory.mjs';
import { observeWorktreeCleanupTarget, classifyExistingWorktreeQuarantine, quarantineWorktreeTarget, observeRetainedQuarantineEvidence, observeDiscardedQuarantineEvidence, observeQuarantineManifest, retirementEligibility } from '../src/cleanup-quarantine.mjs';
import { readBoundedStableFile, cleanRemovalInterrupted, removeCleanWorktreeTarget, resumeCleanWorktreeRemoval } from '../src/cleanup-manifest.mjs';
import { privateDirectoryIdentity, legacyPrivateDirectoryIdentity, assertPrivateDirectoryIdentity, writePrivateFileExclusive,
  readPrivateFile, captureExactTree, pathIdentity, removeExactTree, unlinkExactPath,
  tightenLegacyPrivateDirectory } from '../src/file-integrity.mjs';
import { inferMergedReviewWorkflow, observeMergedReview, reviewOptions, refuse } from './agentic-os-cleanup-review.mjs';
import { option } from './agentic-os-argv.mjs';
import { RECOVERY_MODE, RECOVERY_LIMITS, SCHEMA, MODE, NO_CI_MODE, recoveryPolicy, recoveryIntegration, observeCanonicalUntrackedInventory,
  SNAPSHOT_CLEANUP_SCHEMA, INTEGRATED_CLEANUP_SCHEMA, ARCHIVE_CLEANUP_SCHEMA, planLocalWorktreeCleanup, applyLocalWorktreeCleanup,
  validateUserCleanupPlan, prepareCurrentIntegrationReview, cleanupEligibility as eligibility, withCleanupLock as locked, planFields as fields } from './agentic-os-cleanup-recovery.mjs';
import { classifyLaneChangeClass, SUPPORTED_CHANGE_CLASSES, successorIntegrationProof,
  exactCurrentIntegrationProof } from '../src/patch-identity.mjs';
import { get } from '../src/lane-records.mjs';
import { isLaneRef } from '../src/lane-id.mjs';
import { validateGitHubTransitionPolicy, selectPreservationAdoption } from '../src/github-transition-policy.mjs';
import { SUCCESSOR_PRESERVATION_SCHEMA, SUCCESSOR_PRESERVATION_PLAN_SCHEMA, CURRENT_QUARANTINE_SCHEMA, CURRENT_QUARANTINE_PLAN_SCHEMA, CURRENT_QUARANTINE_DISCARD_SCHEMA, CURRENT_QUARANTINE_DISCARD_PLAN_SCHEMA, SAME_HEAD_LANE_RETENTION_ADOPTION_SCHEMA, validateRetentionDispositionPlan, validateRetentionDispositionReceipt } from '../src/cleanup-records.mjs';
const KEY = 'agentic-os.userCleanup';
const validatePlan = input => validateUserCleanupPlan(input, reviewOptions);
const LIMITS = Object.freeze({ projectionByteCeiling: 16 * 1024 * 1024, projectionEntryCeiling: 10000,
  registrationByteCeiling: 16 * 1024 * 1024, registrationEntryCeiling: 10000,
  sharedStateByteCeiling: 256 * 1024 * 1024, sharedStateEntryCeiling: 100000 });
const read = (cwd, args, options = {}) => observeGit(args, { cwd, maxBuffer: 65536, ...options });
const same = (a, b) => canonicalJson(a) === canonicalJson(b); function holders(output) {
  let pid = null, name = null; const rows = [];
  for (const line of output.split('\n')) {
    const value = line.slice(1);
    if (line[0] === 'p') pid = value; else if (line[0] === 'c') name = value;
    else if (line[0] === 'f') rows.push({ pid, name, fd: value, type: null }); else if (line[0] === 't' && rows.length) rows.at(-1).type = value;
  }
  return rows;
}
/** The processes that started this one and wait for it, nearest first. Unknown means none, which keeps the strict scan. */
export function launcherProcesses({ pid = process.pid, execute = () => spawnSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8', timeout: 10000 }).stdout } = {}) {
  const parents = new Map((execute() ?? '').split('\n').map(line => line.trim().split(/\s+/u).map(Number))), chain = [];
  for (let next = parents.get(pid); next > 1 && next !== pid && !chain.includes(next); next = parents.get(next)) chain.push(next);
  return chain;
}
export function createRetirementOpenReaderProbe({ execute = args => spawnSync('lsof', args, { encoding: 'utf8', timeout: 120000 }), pid = process.pid, launchers = [] } = {}) { let cwdReaders; const waiting = new Set(launchers.map(String)); const read = args => { try { const result = execute(args); if (typeof result === 'string') return result; if (result.error || result.stderr?.length || result.status !== 0 && !(args.includes('+D') && result.status === 1)) refuse('retirement-open-scan'); return result.stdout ?? ''; } catch (error) { if (args[0] === '-t' && error.status === 1 && !error.stderr?.length && !error.stdout?.length) return ''; refuse('retirement-open-scan'); } }, parse = output => { let currentPid = null, cwd = false, callerObserved = false; const rows = []; for (const line of output.split('\n')) { if (line.startsWith('p')) { currentPid = line.slice(1); cwd = false; } else if (line === 'fcwd') cwd = true; else if (line.startsWith('f')) cwd = false; else if (line.startsWith('n') && cwd && currentPid && isAbsolute(line.slice(1))) { callerObserved ||= currentPid === String(pid); rows.push({ pid: currentPid, path: line.slice(1) }); } } if (!callerObserved) refuse('retirement-open-scan'); return rows; }, within = (root, path) => { const canonical = value => { try { return realpathSync(value); } catch { return resolve(value.replace(/ \(deleted\)$/u, '')); } }, rel = relative(canonical(root), canonical(path)); return rel === '' || rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel); }; return path => {
  // Working here counts, and so does any open file. Two holds do not: a launcher waiting for this command in its working
  // folder, and a folder that is merely open, which is how editors and agents watch for changes.
  const uses = row => row.fd === 'cwd' ? !waiting.has(row.pid) : row.type !== 'DIR';
  const users = waiting.size ? [...new Set(holders(read(['-nP', '-Fpcftn', '+D', path])).filter(uses).map(row => `${row.name ?? 'process'} ${row.pid}`))] : [];
  if (users.length) try { refuse('retirement-open-files'); } catch (error) { throw Object.assign(error, { users }); }
  if (!waiting.size && read(['-t', '+D', path]).trim()) refuse('retirement-open-files'); if (!cwdReaders) cwdReaders = parse(read(['-nP', '-Fpcfn', '-d', 'cwd'])); if (cwdReaders.some(row => !waiting.has(row.pid) && within(path, row.path))) refuse('retirement-open-files'); }; }
function refuseUnknownLaneBytes(targetPath, root, { recovery = false } = {}) {
  const branch = currentBranch(targetPath), record = branch && isLaneRef(branch) ? get(branch, root) : null, d = record?.recovery?.disposition;
  if (record?.recovery?.dirtyState === 'unobservable-at-missing-path' && !(recovery && record.ref === branch && record.worktree === targetPath && record.head === d?.head && d?.schema === 'agentic-os/lane-recovery-disposition/v1' && d.outcome === 'unrecoverable-accepted' && d.ref === branch && d.worktree === targetPath && d.preserveCheckout === true && d.preserveRef === true && d.cleanupAuthorized === false && d.deploymentAuthorized === false)) refuse('lane-dirty-state-unknown', 'reconstructed lane bytes remain unresolved; preserve and disposition them before cleanup');
}
export const readUserCleanupJson = (path, label, parent = null) => JSON.parse(new TextDecoder('utf-8', { fatal: true })
  .decode(parent ? readPrivateFile(path, 64000, label, parent) : readBoundedStableFile(path, 64000, label)));
function resolveChangeClass(declared, observed) {
  if (declared === undefined) return { declared: null, observed, fastPath: false };
  if (!SUPPORTED_CHANGE_CLASSES.includes(declared)) refuse('unsupported-change-class');
  const fastPath = declared === 'docs-only';
  if (fastPath && observed !== declared)
    refuse('change-class-mismatch', `declared --change-class=docs-only but observed ${observed}`);
  return { declared, observed, fastPath };
}
function policy(root, mode = MODE, { changeClass, successor } = {}) {
  if (realpathSync(repoRoot(root)) !== root || read(root, ['symbolic-ref', '--quiet', 'HEAD']) !== 'refs/heads/main')
    refuse('canonical-controller');
  const enrollment = mode === RECOVERY_MODE ? 'quarantine-recovery' : mode === NO_CI_MODE ? 'quarantine-no-ci' : 'quarantine';
  if (![MODE, NO_CI_MODE, RECOVERY_MODE].includes(mode)
    || read(root, ['config', '--local', '--get-all', KEY], { allowFail: true }) !== enrollment)
    refuse('local-enrollment-required');
  const governed = lstatSync(join(root, '.agentic-os.json'), { throwIfNoEntry: false })
    || read(root, ['ls-tree', 'refs/heads/main', '--', '.agentic-os.json'])
    || loadRepositoryTrust(root, { required: false });
  const profiledNoCI = mode === NO_CI_MODE && governed && loadRepositoryTrust(root, { required: false });
  if (mode !== RECOVERY_MODE && changeClass !== 'docs-only' && governed && !profiledNoCI)
    refuse('profile-governed-repository');
  const remoteUrl = remoteTransport('origin', root).fetchUrl;
  const match = remoteUrl.match(/^(?:https:\/\/github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/u);
  if (!match || match[1].split('/').some(s => s === '.' || s === '..')) refuse('remote-identity');
  const canonical = read(root, ['rev-parse', '--verify', 'refs/heads/main^{commit}']);
  const drafts = mode === RECOVERY_MODE && successor ? observeCanonicalUntrackedInventory(root) : null;
  if (read(root, ['rev-parse', '--verify', 'HEAD']) !== canonical
    || read(root, ['rev-parse', '--verify', 'refs/remotes/origin/main']) !== canonical
    || drafts && (drafts.headRevision !== canonical || drafts.branch !== 'main')
    || read(root, ['status', '--porcelain', drafts ? '--untracked-files=no' : '--untracked-files=all'])) refuse('canonical-not-clean');
  const noCIProfile = profiledNoCI ? recoveryPolicy(root, match[1], { requireChecks: false }) : null;
  if (noCIProfile?.requiredChecks.length) refuse('profile-checks-required');
  return { root, repository: match[1], remoteUrl, canonical, localRef: 'refs/heads/main',
    ...(drafts?.entries ? { canonicalUntrackedInventory: drafts } : {}), mode, enrollment: mode === MODE ? KEY : `${KEY}=${enrollment}`,
    ...(mode === RECOVERY_MODE ? recoveryPolicy(root, match[1]) : noCIProfile ?? {}),
    selectedEffects: ['remove-clean-projection', 'remove-clean-registration'] };
}
function resolvePolicy(root, mode, resolver = null, options = {}) {
  return typeof resolver === 'function' ? resolver(root, mode, options) : policy(root, mode, options);
}
function observePolicy(mechanics, root, resolver, options) {
  const current = resolvePolicy(root, mechanics.mode, resolver, options);
  if (governanceDigest(current) !== mechanics.profileDigest || current.canonical !== mechanics.expectedCanonicalRevision
    || `github.com/${current.repository}` !== mechanics.repository) refuse('local-policy-drift');
  return { root, canonicalRevision: current.canonical,
    profile: { profileDigest: current.repositoryProfileDigest ?? governanceDigest(current), canonical: { localRef: current.localRef }, cleanup: current.protectedCleanupPolicy ?? DEFAULT_CLEANUP } };
}
function mechanics(plan) {
  return { ...(plan.mode === RECOVERY_MODE ? RECOVERY_LIMITS : LIMITS), mode: plan.mode, repository: `github.com/${plan.repository}`, targetPath: plan.targetPath,
    expectedBranch: plan.detachedHead ? null : plan.successor?.predecessorRef ?? plan.mergedProjection?.branch ?? plan.branch,
    expectedHeadRevision: plan.detachedHead ?? plan.successor?.predecessorHead ?? plan.mergedProjection?.head ?? plan.head,
    detachedRecovery: Boolean(plan.detachedHead),
    expectedCanonicalRef: 'refs/heads/main',
    expectedCanonicalRevision: plan.canonical, profileDigest: plan.policyDigest,
    recoveryInventoryDigest: plan.inventoryDigest, recoveryInventoryContentEntries: plan.inventoryContentEntries,
    planDigest: plan.planDigest };
}
function validateCleanupReview(plan, options, observed) {
  const review = plan.currentIntegration ? observed?.proof ? observed : prepareCurrentIntegrationReview({
    root: plan.root, targetPath: plan.targetPath, record: plan.currentIntegration.record,
    canonical: plan.canonical, ref: plan.branch }).binding
    : observed ?? observeMergedReview(plan, { cwd: plan.root, ...options });
  if (!same(review, plan.currentIntegration ?? plan.review)) refuse(plan.currentIntegration ? 'integration-drift' : 'review-drift');
}
function mergedState(plan, options, observed = undefined) {
  validateCleanupReview(plan, options, observed);
  if (plan.mode === RECOVERY_MODE) {
    if (!same(recoveryIntegration(plan, read), plan.integration)) refuse('integration-drift');
  } else if (plan.changeClass?.fastPath !== true && read(plan.root, ['rev-parse', '--verify', `${plan.head}^{tree}`])
    !== read(plan.root, ['rev-parse', '--verify', `${plan.merge}^{tree}`])
    && !(plan.mode === NO_CI_MODE && recoveryIntegration(plan, read))) refuse('merge-tree-drift');
  if (read(plan.root, ['merge-base', '--is-ancestor', plan.merge, plan.canonical], { allowFail: true }) === null)
    refuse('merge-not-canonical');
  const advertisement = options.observeRemote ? options.observeRemote(plan)
    : read(plan.root, ['ls-remote', '--refs', '--', plan.remoteUrl, 'refs/heads/main']);
  if (advertisement !== `${plan.canonical}\trefs/heads/main`) refuse('remote-main-drift');
}
const RETIRE_SCHEMA = 'agentic-os/quarantine-retirement-plan/v3', RETIRE_RESUME_SCHEMA = 'agentic-os/quarantine-retirement-plan/v4';
function retirementPrivateDirectory(path, label) { const id = pathIdentity(path, label), mode = Number(id.mode & 0o7777n), checked = mode === 0o700 ? privateDirectoryIdentity(path, label) : mode === 0o755 ? legacyPrivateDirectoryIdentity(path, label) : null; if (id.kind !== 'directory' || typeof process.getuid === 'function' && id.uid !== BigInt(process.getuid()) || !checked || checked.dev !== id.dev || checked.ino !== id.ino || checked.uid !== id.uid || checked.mode !== id.mode) refuse('retirement-registration'); return [String(id.dev), String(id.ino), String(id.uid), mode]; } function retirementResumeFacts(root, common, coordinate, op, record, e, projection, registration, names) {
  const intentPath = join(op, 'retirement.intent.json'), intent = readUserCleanupJson(intentPath, 'retirement intent', privateDirectoryIdentity(op, 'cleanup operation'));
  let prior; try { fields(intent, 'authorizedAt,authorizationDigest,intentDigest,plan,planDigest,schema'); prior = intent.plan; fields(prior, 'authority,branch,branchTip,common,coordinate,eligibilityDigest,expiresAt,head,issuedAt,operationDigest,preservationReceiptDigest,projection,registration,registrationHead,registrationRoot,recoveryBytesDiscarded,retentionPolicy,root,schema,rootMode,planDigest'); }
  catch { refuse('retirement-state'); } const { planDigest, ...content } = prior;
  if (intent.schema !== 'agentic-os/quarantine-retirement-intent/v2' || governanceDigest(Object.fromEntries(Object.entries(intent).filter(([key]) => key !== 'intentDigest'))) !== intent.intentDigest || prior.schema !== RETIRE_SCHEMA || governanceDigest(content) !== planDigest || intent.planDigest !== planDigest || intent.authorizationDigest !== governanceDigest(`agentic-os:quarantine-retirement:${planDigest}`) || !Number.isSafeInteger(intent.authorizedAt) || intent.authorizedAt < prior.issuedAt || intent.authorizedAt >= prior.expiresAt) refuse('retirement-state');
  const registrationRoot = retirementPrivateDirectory(registration, 'retirement-registration'), projectionRoot = privateDirectoryIdentity(projection, 'retirement-projection'), expectedNames = ['operation.json','projection','registration','retirement.intent.json',...(names.includes('preservation.json') ? ['preservation.json'] : [])].sort();
  const headText = new TextDecoder('utf-8', { fatal: true }).decode(readBoundedStableFile(join(registration, 'HEAD'), 256, 'retirement-head')), log = new TextDecoder('utf-8', { fatal: true }).decode(readBoundedStableFile(join(registration, 'logs/HEAD'), 16 * 1024 ** 2, 'retirement-head-log')).trimEnd().split('\n').at(-1)?.split(' ') ?? [], head = /^0{40}(?:0{24})?$/u.test(log[1] ?? '') ? log[0] : log[1];
  const attached = headText === `ref: refs/heads/${prior.branch}\n`, detached = headText === `${prior.head}\n`, binding = retirementEligibility(e); if (!projectionRoot || (projectionRoot.mode & 0o7777n) !== 0o700n || !binding || !same(names, expectedNames) || prior.root !== root || prior.common !== common || prior.coordinate !== coordinate || prior.operationDigest !== governanceDigest(record) || prior.eligibilityDigest !== governanceDigest(e) || !Array.isArray(prior.registrationRoot) || prior.registrationRoot.length !== 4 || ![0o700, 0o755].includes(prior.registrationRoot[3]) || ![0o700, 0o755].includes(prior.rootMode) || prior.registrationRoot.slice(0, 3).some((value, index) => value !== registrationRoot[index]) || registrationRoot[3] !== 0o700 || !isLaneRef(prior.branch) || !/^[a-f0-9]{40}$/.test(prior.head) || !/^[a-f0-9]{40}$/.test(prior.branchTip) || headText !== prior.registrationHead || !(attached || detached) || head !== prior.head || worktrees(root).some(row => row.branch === prior.branch) || read(root, ['rev-parse', '--verify', `refs/heads/${prior.branch}^{commit}`], { allowFail: true }) !== prior.branchTip || !isAncestor(prior.head, prior.branchTip, root) || prior.preservationReceiptDigest !== (names.includes('preservation.json') ? governanceDigest(readUserCleanupJson(join(op, 'preservation.json'), 'retirement-preservation')) : null)) refuse('retirement-state');
  const projectionManifest = observeQuarantineManifest(projection, { byteCeiling: Math.max(binding.projection.bytes, LIMITS.projectionByteCeiling), entryCeiling: Math.max(binding.projection.entries, LIMITS.projectionEntryCeiling), retainedHardlinks: true }), projectionTree = retirementTree(projection), registrationTree = retirementTree(registration, { allowUnixSockets: true });
  if (!sameRetirementTree(projectionTree, retirementTree(projection)) || !sameRetirementTree(registrationTree, retirementTree(registration, { allowUnixSockets: true }))) refuse('retirement-drift');
  return { root: prior.root, common, coordinate, operationDigest: prior.operationDigest, eligibilityDigest: prior.eligibilityDigest, branch: prior.branch, head: prior.head, branchTip: prior.branchTip, registrationHead: prior.registrationHead, projection: projectionManifest, registration: prior.registration, registrationRoot: prior.registrationRoot, preservationReceiptDigest: prior.preservationReceiptDigest, operationPath: op, projectionPath: projection, registrationPath: registration, rootMode: prior.rootMode, resumeIntentDigest: intent.intentDigest, residualTreeDigest: retirementTreeDigest(projectionTree), residualRegistrationTreeDigest: retirementTreeDigest(registrationTree) };
}
function retirementFacts(root, coordinate) {
  if (!/^[a-f0-9]{64}$/u.test(coordinate ?? '')) refuse('retirement-coordinate'); const common = realpathSync(commonDir(root)), base = join(common, 'agentic-os-cleanup-quarantine'), op = join(base, coordinate);
  if (!privateDirectoryIdentity(base, 'cleanup quarantine') || !privateDirectoryIdentity(op, 'cleanup operation')) refuse('retirement-path');
  const record = readUserCleanupJson(join(op, 'operation.json'), 'retirement-operation'), e = record.eligibility, names = readdirSync(op).sort();
  if (record.schema !== 'agentic-os/worktree-quarantine-operation/v1') refuse('retirement-schema'); if (names.includes('retirement.intent.json')) return retirementResumeFacts(root, common, coordinate, op, record, e, join(op, 'projection'), join(op, 'registration'), names);
  const target = observeRetainedQuarantineEvidence(root, null, null, coordinate, { retirementTarget: true }); if (!target) refuse('retirement-evidence'); const { registrationRef: branch, retainedHead: head, branchTip, registrationHead, projectionManifest: projection, registrationManifest: registration } = target,
    projectionPath = join(op, 'projection'), registrationPath = join(op, 'registration'), registrationRoot = retirementPrivateDirectory(registrationPath, 'retirement-registration');
  if (worktrees(root).some(row => row.branch === branch)) refuse('retirement-evidence');
  const stat = lstatSync(projectionPath, { bigint: true }), mode = stat.mode & 0o7777n;
  if (!stat.isDirectory() || stat.isSymbolicLink() || typeof process.getuid === 'function' && stat.uid !== BigInt(process.getuid()) || ![0o700n, 0o755n].includes(mode)) refuse('retirement-projection');
  const expected = ['operation.json', 'projection', 'registration', ...(names.includes('preservation.json') ? ['preservation.json'] : [])].sort();
  if (!same(names, expected) || !same(registrationRoot, retirementPrivateDirectory(registrationPath, 'retirement-registration'))) refuse('retirement-state');
  return { root, common, coordinate, operationDigest: governanceDigest(record), eligibilityDigest: governanceDigest(e), branch, head, branchTip, registrationHead, projection, registration, registrationRoot,
    preservationReceiptDigest: names.includes('preservation.json') ? governanceDigest(readUserCleanupJson(join(op, 'preservation.json'), 'retirement-preservation')) : null,
    operationPath: op, projectionPath, registrationPath, rootMode: Number(mode) };
}
function retirementPathIdentity(path, allowUnixSockets) { const entry = lstatSync(path, { bigint: true, throwIfNoEntry: false }); if (entry?.isSocket() && allowUnixSockets && typeof process.getuid === 'function' && entry.uid === BigInt(process.getuid())) return { path, kind: 'socket', dev: entry.dev, ino: entry.ino, mode: entry.mode, nlink: entry.nlink, size: entry.size, uid: entry.uid, mtimeNs: entry.mtimeNs, ctimeNs: entry.ctimeNs }; return pathIdentity(path, 'retirement-tree'); }
function retirementTree(path, { allowUnixSockets = false } = {}) { const paths = [], visit = root => { for (const name of readdirSync(root).sort()) { const child = join(root, name), id = retirementPathIdentity(child, allowUnixSockets); paths.push(child); if (id.kind === 'directory') visit(child); } }; visit(path); return paths.map(value => retirementIdentity(retirementPathIdentity(value, allowUnixSockets))); }
const retirementIdentity = id => [id.path, id.kind, id.dev, id.ino, id.mode, id.nlink, id.size, id.uid, id.mtimeNs, id.ctimeNs].map(String); function sameRetirementTree(left, right) { return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((row, index) => Array.isArray(row) && Array.isArray(right[index]) && row.length === right[index].length && row.every((value, field) => value === right[index][field])); }
function retirementTreeDigest(tree) { const digest = createHash('sha256').update('agentic-os/retirement-tree/v1\n'); for (const row of tree) digest.update(canonicalJson(row)).update('\n'); return digest.update(`${tree.length}\n`).digest('hex'); }
export function planQuarantineRetirement({ cwd = process.cwd(), coordinate, now = Date.now } = {}) { const root = realpathSync(repoRoot(cwd)); if (currentBranch(root) !== 'main' || read(root, ['status', '--porcelain', '--untracked-files=all'])) refuse('retirement-controller');
  return locked(root, () => { const facts = retirementFacts(root, coordinate), time = now(); if (!Number.isSafeInteger(time)) refuse('retirement-clock'); const payload = { schema: facts.resumeIntentDigest ? RETIRE_RESUME_SCHEMA : RETIRE_SCHEMA, authority: 'explicit-local-user-consent', ...Object.fromEntries(Object.entries(facts).filter(([key]) => !['operationPath','projectionPath','registrationPath'].includes(key))), retentionPolicy: 'manual-per-coordinate-no-age-eviction', recoveryBytesDiscarded: true, issuedAt: time, expiresAt: time + 900000 };
    return { ...payload, planDigest: governanceDigest(payload) }; });
}
export function applyQuarantineRetirement(plan, { cwd = process.cwd(), authorization, stopped, discardRecovery, now = Date.now, probe = createRetirementOpenReaderProbe() } = {}) {
  const resume = plan?.schema === RETIRE_RESUME_SCHEMA; fields(plan, 'authority,branch,branchTip,common,coordinate,eligibilityDigest,expiresAt,head,issuedAt,operationDigest,preservationReceiptDigest,projection,registration,registrationHead,registrationRoot,recoveryBytesDiscarded,retentionPolicy,root,schema,rootMode,planDigest' + (resume ? ',residualRegistrationTreeDigest,residualTreeDigest,resumeIntentDigest' : ''));
  const root = realpathSync(repoRoot(cwd)), { planDigest, ...body } = plan; if ((!resume && body.schema !== RETIRE_SCHEMA) || (resume && body.schema !== RETIRE_RESUME_SCHEMA) || !/^[a-f0-9]{64}$/u.test(planDigest ?? '') || !Number.isSafeInteger(body.issuedAt) || !Number.isSafeInteger(body.expiresAt) || body.expiresAt - body.issuedAt !== 900000 || root !== body.root || governanceDigest(body) !== planDigest || authorization !== `agentic-os:quarantine-retirement:${planDigest}` || stopped !== true || discardRecovery !== true) refuse('retirement-authorization');
  if (currentBranch(root) !== 'main' || read(root, ['status', '--porcelain', '--untracked-files=all'])) refuse('retirement-controller');
  return locked(root, () => { const facts = retirementFacts(root, body.coordinate), expected = { ...body }; delete expected.issuedAt; delete expected.expiresAt;
    const observed = { ...facts }; ['operationPath','projectionPath','registrationPath'].forEach(key => delete observed[key]);
    const time = now(); if (!Number.isSafeInteger(time) || time < body.issuedAt || time >= body.expiresAt) refuse('retirement-expired');
    if (Object.keys(expected).some(key => !same(expected[key], key === 'schema' ? body.schema : key === 'authority' ? 'explicit-local-user-consent' : key === 'retentionPolicy' ? 'manual-per-coordinate-no-age-eviction' : key === 'recoveryBytesDiscarded' ? true : observed[key]))) refuse('retirement-drift');
    const projectionTree = retirementTree(facts.projectionPath), registrationTree = retirementTree(facts.registrationPath, { allowUnixSockets: true }); probe(facts.projectionPath); probe(facts.registrationPath);
    const fresh = retirementFacts(root, body.coordinate); if (!same(fresh.projection, body.projection) || !same(fresh.registration, body.registration) || !same(fresh.registrationRoot, body.registrationRoot) || fresh.preservationReceiptDigest !== body.preservationReceiptDigest || fresh.operationDigest !== body.operationDigest || fresh.branchTip !== body.branchTip || resume && (fresh.resumeIntentDigest !== body.resumeIntentDigest || fresh.residualTreeDigest !== body.residualTreeDigest || fresh.residualRegistrationTreeDigest !== body.residualRegistrationTreeDigest) || !sameRetirementTree(projectionTree, retirementTree(facts.projectionPath)) || !sameRetirementTree(registrationTree, retirementTree(facts.registrationPath, { allowUnixSockets: true }))) refuse('retirement-drift'); const intentPath = join(facts.operationPath, 'retirement.intent.json'), receiptPath = join(facts.operationPath, 'retirement.json'), priorIntent = resume ? readUserCleanupJson(intentPath, 'retirement intent', privateDirectoryIdentity(facts.operationPath, 'cleanup operation')) : null; if (Boolean(lstatSync(intentPath, { throwIfNoEntry: false })) !== resume || lstatSync(receiptPath, { throwIfNoEntry: false })) refuse('retirement-state');
    const intentContent = { schema: 'agentic-os/quarantine-retirement-intent/v2', planDigest, plan, authorizationDigest: governanceDigest(authorization), authorizedAt: time }, intent = resume ? priorIntent : { ...intentContent, intentDigest: governanceDigest(intentContent) }; if (!resume) writePrivateFileExclusive(intentPath, Buffer.from(canonicalJson(intent)), { maxBytes: 64000, label: 'retirement intent' });
    try { if (!resume && !same(retirementPrivateDirectory(facts.registrationPath, 'retirement registration'), body.registrationRoot)) refuse('retirement-registration-drift');
      if (!resume && body.registrationRoot[3] === 0o755) tightenLegacyPrivateDirectory(facts.registrationPath, 'retirement registration', { onTightenAttempt: e => { if (e.dev !== body.registrationRoot[0] || e.ino !== body.registrationRoot[1]) refuse('retirement-registration-drift'); } }); const privateRegistration = privateDirectoryIdentity(facts.registrationPath, 'retirement registration'); if (!privateRegistration || [String(privateRegistration.dev), String(privateRegistration.ino), String(privateRegistration.uid)].some((value, index) => value !== body.registrationRoot[index]) || (privateRegistration.mode & 0o7777n) !== 0o700n || !sameRetirementTree(registrationTree, retirementTree(facts.registrationPath, { allowUnixSockets: true }))) refuse('retirement-registration-drift'); if (!resume && facts.rootMode === 0o755) tightenLegacyPrivateDirectory(facts.projectionPath, 'retirement projection'); const tightenedTree = retirementTree(facts.projectionPath); if (!sameRetirementTree(projectionTree, tightenedTree)) refuse('retirement-tree-drift'); const rootId = privateDirectoryIdentity(facts.projectionPath, 'retirement projection'), entries = captureExactTree(rootId, tightenedTree.map(row => row[0]), 'retirement projection');
      if (!sameRetirementTree(tightenedTree, entries.map(retirementIdentity))) refuse('retirement-tree-drift'); removeExactTree(rootId, entries, 'retirement projection');
      if (!sameRetirementTree(registrationTree, retirementTree(facts.registrationPath, { allowUnixSockets: true })) || read(root, ['rev-parse', '--verify', `refs/heads/${facts.branch}^{commit}`], { allowFail: true }) !== body.branchTip) refuse('retirement-registration-drift');
      const receipt = { schema: 'agentic-os/quarantine-retirement-receipt/v2', planDigest, coordinate: body.coordinate, receiptPath,
        authorizationDigest: intent.authorizationDigest, ...(resume ? { originalPlanDigest: priorIntent.planDigest, originalIntentDigest: priorIntent.intentDigest, resumeAuthorizationDigest: governanceDigest(authorization), resumedLogicalBytesUnlinked: body.projection.bytes } : {}), branch: body.branch, retainedHead: body.head, branchTip: body.branchTip, operationDigest: body.operationDigest, eligibilityDigest: body.eligibilityDigest,
        logicalBytesUnlinked: resume ? priorIntent.plan.projection.bytes : body.projection.bytes, recoveryBytesDiscarded: true, stoppedAcknowledged: true, bytesDeleted: true, projectionRootModeBefore: body.rootMode,
        projectionRootPermissionsTightened: body.rootMode === 0o755, registrationRootModeBefore: body.registrationRoot[3], registrationRootPermissionsTightened: body.registrationRoot[3] === 0o755, physicalFreeSpaceIncreaseProven: false, registrationRetained: true,
        branchRefsMutated: false, objectDatabaseMutated: false, providerAuthority: false, claimRetired: false,
        operatingSystemExclusivityProven: false, executedAt: time };
      const signed = { ...receipt, receiptDigest: governanceDigest(receipt) }; writePrivateFileExclusive(receiptPath, Buffer.from(canonicalJson(signed)), { maxBytes: 64000, label: 'retirement receipt' }); unlinkExactPath(pathIdentity(intentPath, 'retirement intent'), 'retirement intent'); return signed;
    } catch (error) { Object.assign(error, { operationArtifacts: { intentPath, receiptPath, planDigest, effectMayBePartial: true } }); throw error; }
  });
}
export function planUserCleanup({ cwd = process.cwd(), target, pr, requiredChecks, workflow, noCI = false, recovery = false, detached = false, mergedProjection = false, historicalCheckGap = false, changeClass = undefined, successor = undefined, reviewedEquivalentCommit = undefined, currentIntegrationRecord = undefined, cleanupDisposition = undefined }, options = {}) {
  const policyResolver = options.resolvePolicy ?? null; if (cleanupDisposition !== undefined && !['quarantine', 'remove-clean'].includes(cleanupDisposition)) refuse('cleanup-disposition');
  if (noCI && recovery) refuse('incompatible-modes');
  if (typeof detached !== 'boolean' || detached && !recovery) refuse('detached-recovery-required');
  if (typeof mergedProjection !== 'boolean' || mergedProjection && (!recovery || detached || successor)) refuse('merged-projection-options');
  if (typeof historicalCheckGap !== 'boolean' || historicalCheckGap && (!recovery || (!mergedProjection && !detached))) refuse('historical-check-gap-options');
  if (reviewedEquivalentCommit !== undefined && (!recovery || !detached || successor || !/^[a-f0-9]{40}$/u.test(reviewedEquivalentCommit))) refuse('equivalent-options');
  if (recovery && changeClass !== undefined) refuse('incompatible-modes');
  if (successor && (!recovery || detached || typeof successor.predecessorRef !== 'string'
    || !/^[a-f0-9]{40}$/u.test(successor.predecessorHead ?? '')))
    refuse('successor-options');
  if (currentIntegrationRecord && (!recovery || detached || mergedProjection || historicalCheckGap || successor
    || reviewedEquivalentCommit || noCI || changeClass !== undefined || workflow !== null))
    refuse('current-integration-options');
  if (changeClass !== undefined && !SUPPORTED_CHANGE_CLASSES.includes(changeClass)) refuse('unsupported-change-class');
  const root = realpathSync(repoRoot(cwd));
  const mode = recovery ? RECOVERY_MODE : noCI ? NO_CI_MODE : MODE;
  if (currentIntegrationRecord) {
    if (!Number.isSafeInteger(pr) || pr < 1 || !Array.isArray(requiredChecks)
      || JSON.stringify([...new Set(requiredChecks)].sort()) !== JSON.stringify(requiredChecks)) refuse('review-options');
  } else reviewOptions({ repository: 'placeholder/repository', pr, requiredChecks, workflow, mode, historicalCheckGap });
  return locked(root, () => {
    const policyOptions = { changeClass, successor }, current = resolvePolicy(root, mode, policyResolver, policyOptions), targetPath = realpathSync(target);
    refuseUnknownLaneBytes(targetPath, root, { recovery });
    if (recovery && current.requiredChecks.some(name => !requiredChecks.includes(name))) refuse('profile-checks-missing');
    if (currentIntegrationRecord && !same(requiredChecks, [...current.requiredChecks].sort())) refuse('profile-checks-missing');
    if (targetPath !== target || targetPath === root || lstatSync(target).isSymbolicLink()) refuse('target-path');
    const currentReview = currentIntegrationRecord && prepareCurrentIntegrationReview({ root, targetPath,
      canonical: current.canonical, record: currentIntegrationRecord });
    const boundIntegration = currentReview?.binding ?? null, review = currentReview?.review
      ?? observeMergedReview({ ...current, pr, requiredChecks, workflow, historicalCheckGap }, { cwd: root, ...options });
    if (read(target, ['status', '--porcelain', '--untracked-files=all'])) refuse('target-not-clean');
    const inventory = collectRecoveryInventory({ cwd: target, canonicalRef: 'refs/heads/main',
      allowDetached: detached, maxContentEntries: options.maxContentEntries ?? (recovery ? RECOVERY_LIMITS : LIMITS).projectionEntryCeiling });
    if (successor && (inventory.branch !== successor.predecessorRef
      || inventory.headRevision !== successor.predecessorHead)) refuse('successor-target-drift');
    if (detached && inventory.branch !== null) refuse('target-not-detached');
      if (historicalCheckGap && detached && inventory.headRevision !== review.head) refuse('historical-check-gap-target');
    if (mergedProjection && (!isLaneRef(inventory.branch) || inventory.branch === review.branch || inventory.headRevision !== review.merge)) refuse('merged-projection-target');
    if (inventory.inventoryEntries.hidden || inventory.inventoryEntries.visibleUntracked) refuse('hidden-or-untracked-work');
    const observedChangeClass = classifyLaneChangeClass(targetPath);
    const changeClassInfo = resolveChangeClass(changeClass, observedChangeClass);
    const issuedAt = options.now?.() ?? Date.now();
    const plan = { schema: SCHEMA, mode, root, repository: current.repository, remoteUrl: current.remoteUrl,
      pr, requiredChecks, workflow, targetPath, branch: review.branch, head: review.head, canonical: current.canonical,
      merge: review.merge, review, inventoryDigest: governanceDigest(inventory),
      inventoryContentEntries: inventory.inventoryEntries.content, policyDigest: governanceDigest(current),
      observation: null, issuedAt, expiresAt: issuedAt + 900000,
      ...(detached ? { detachedHead: inventory.headRevision } : {}),
      ...(reviewedEquivalentCommit ? { reviewedEquivalentCommit } : {}),
      ...(successor ? { successor: { predecessorRef: successor.predecessorRef,
        predecessorHead: successor.predecessorHead, replacedPaths: successor.replacedPaths } } : {}),
      ...(mergedProjection ? { mergedProjection: { branch: inventory.branch, head: inventory.headRevision } } : {}),
      ...(historicalCheckGap ? { historicalCheckGap: true } : {}),
      ...(boundIntegration ? { currentIntegration: boundIntegration } : {}),
      ...(changeClassInfo.declared ? { changeClass: changeClassInfo } : {}), ...(cleanupDisposition ? { cleanupDisposition } : {}) };
    if (recovery) Object.assign(plan, { integration: recoveryIntegration(plan, read), recoveryPolicy: current });
    mergedState(plan, options, boundIntegration ?? review);
    plan.observation = observeWorktreeCleanupTarget(mechanics(plan), { cwd: root,
      observePolicy: (configured, configuredRoot) => observePolicy(configured, configuredRoot,
        policyResolver, policyOptions) });
    plan.planDigest = governanceDigest(plan);
    return validatePlan(plan);
  });
}
export function planRecoveryCleanupFromLane({ cwd = process.cwd(), ref, cleanupDisposition = undefined } = {}, options = {}) {
  const root = realpathSync(repoRoot(cwd));
  if (!isLaneRef(ref)) refuse('recovery-lane-ref');
  const current = resolvePolicy(root, RECOVERY_MODE, options.resolvePolicy ?? null), record = get(ref, root);
  if (!record || !['published', 'queued', 'integrated'].includes(record.state) || !Number.isSafeInteger(record.pr) || record.pr < 1
    || typeof record.worktree !== 'string' || !/^[a-f0-9]{40}$/u.test(record.head ?? ''))
    refuse('recovery-lane-binding');
  let targetPath; try { targetPath = realpathSync(record.worktree); } catch { refuse('recovery-lane-target'); }
  if (targetPath !== record.worktree || currentBranch(targetPath) !== ref) refuse('recovery-lane-binding');
  const requiredChecks = [...current.requiredChecks].sort();
  const laneHead = read(targetPath, ['rev-parse', '--verify', 'HEAD']);
  const currentIntegrationRecord = laneHead === record.head ? undefined
    : { state: record.state, head: record.head, baseSha: record.baseSha, pr: record.pr };
  const workflow = currentIntegrationRecord ? null
    : inferMergedReviewWorkflow({ repository: current.repository, pr: record.pr, requiredChecks }, { cwd: root, ...options });
  const plan = planUserCleanup({ cwd: root, target: targetPath, pr: record.pr, requiredChecks, workflow, recovery: true, currentIntegrationRecord, cleanupDisposition }, options);
  if (plan.targetPath !== targetPath || plan.pr !== record.pr || plan.branch !== ref || plan.head !== laneHead)
    refuse('recovery-lane-binding');
  return plan;
}
export function planAutoUserCleanup({ cwd = process.cwd(), ref = null, target = null } = {}, options = {}) {
  if ((ref === null) === (target === null)) refuse('auto-target');
  if (ref !== null) return planRecoveryCleanupFromLane({ cwd, ref }, options);
  let targetPath; try { targetPath = realpathSync(target); } catch { refuse('auto-target'); }
  const branch = currentBranch(targetPath), head = read(targetPath, ['rev-parse', '--verify', 'HEAD']), clean = read(targetPath, ['status', '--porcelain', '--untracked-files=all']) === '';
  if (clean && branch === null) try { return planLocalWorktreeCleanup({ cwd, mode: 'local-snapshot', target: targetPath, expectedHead: head }, options); } catch {}
  if (branch && isLaneRef(branch)) { if (clean) try { return planLocalWorktreeCleanup({ cwd, mode: 'local-integrated', ref: branch, target: targetPath, expectedHead: head }, options); } catch {} return planRecoveryCleanupFromLane({ cwd, ref: branch }, options); }
  refuse('auto-target');
}
export function applyUserCleanup(input, { cwd = process.cwd(), authorization, stopped, now = Date.now, ...options } = {}) {
  const plan = validatePlan(input), root = realpathSync(repoRoot(cwd)), policyResolver = options.resolvePolicy ?? null;
  if (root !== plan.root || authorization !== `agentic-os:user-cleanup:${plan.planDigest}` || stopped !== true) refuse('explicit-authorization-required');
  return locked(root, () => {
    const interrupted = cleanRemovalInterrupted(plan);
    if (!interrupted) refuseUnknownLaneBytes(plan.targetPath, root, { recovery: plan.mode === RECOVERY_MODE });
    const m = mechanics(plan), eligible = eligibility(plan);
    const policyOptions = { changeClass: plan.changeClass?.declared, successor: plan.successor };
    observePolicy(m, root, policyResolver, policyOptions); mergedState(plan, options);
    if (plan.mode === RECOVERY_MODE && (!same(resolvePolicy(root, plan.mode, policyResolver, policyOptions), plan.recoveryPolicy)
      || plan.recoveryPolicy.requiredChecks.some(name => !plan.requiredChecks.includes(name)))) refuse('recovery-policy-drift');
    const configuredObservePolicy = (configured, configuredRoot) =>
      observePolicy(configured, configuredRoot, policyResolver, policyOptions);
    let applied = classifyExistingWorktreeQuarantine(m, eligible, {
      cwd: root, observePolicy: configuredObservePolicy,
    }), removalIntegration = null, providerReview = null, removedClean = false, cleanRemovalObservation = null;
    if (!applied) {
      if (!interrupted && (now() < plan.issuedAt || now() >= plan.expiresAt)) refuse('expired');
      if (!interrupted && read(plan.targetPath, ['status', '--porcelain', '--untracked-files=all'])) refuse('target-not-clean');
      const before = interrupted ? plan.observation : observeWorktreeCleanupTarget(m, {
        cwd: root, observePolicy: configuredObservePolicy,
      });
      if (!same(before, plan.observation)) refuse('observation-drift');
      try {
        const authorizeEffects = () => { const time = now(); if (!interrupted && (time < plan.issuedAt || time >= plan.expiresAt)) refuse('expired'); observePolicy(m, root, policyResolver, policyOptions); return new Date(time).toISOString(); };
        const lane = plan.branch ? get(plan.branch, root) : null, current = plan.currentIntegration?.record ?? lane,
          reviewBound = plan.currentIntegration || plan.review?.branch === plan.branch && plan.review?.head === plan.head && plan.review?.pr === plan.pr
            && plan.review?.checks?.length === plan.requiredChecks.length && plan.review.checks.every((check, index) => check?.name === plan.requiredChecks[index] && check.conclusion === 'success'),
          removalRequested = plan.cleanupDisposition === 'remove-clean' || plan.cleanupDisposition === undefined && plan.mode !== RECOVERY_MODE, proof = removalRequested && before.cleanupMode === 'remove-clean' && before.cleanRemovalEligible && reviewBound && plan.branch && !plan.detachedHead ? exactCurrentIntegrationProof(plan.canonical, plan.branch, { cwd: root }) : null;
        removedClean = Boolean(proof && proof.head === plan.head && proof.baseHead === plan.canonical && current?.state === lane?.state && (plan.currentIntegration ? plan.currentIntegration.proof.head === plan.head && plan.currentIntegration.proof.baseHead === plan.canonical : current?.head === plan.head) && current?.baseSha && current?.pr === plan.pr);
        if (plan.cleanupDisposition === 'remove-clean' && !removedClean) refuse('remove-clean-not-eligible'); if (removedClean) { removalIntegration = plan.currentIntegration ?? { record: { state: current.state, head: current.head, baseSha: current.baseSha, pr: current.pr }, proof }; providerReview = plan.currentIntegration ? null : plan.review; cleanRemovalObservation = before; }
        applied = plan.cleanupDisposition === 'quarantine' ? quarantineWorktreeTarget(m, before, { cwd: root, eligibility: eligible, observePolicy: configuredObservePolicy, authorizeEffects }) : interrupted ? resumeCleanWorktreeRemoval(m, { cwd: root, authorizeEffects }) : removedClean ? removeCleanWorktreeTarget(m, before, { cwd: root, observePolicy: configuredObservePolicy, authorizeEffects, createReaderProbe: options.createReaderProbe ?? createRetirementOpenReaderProbe }) : quarantineWorktreeTarget(m, before, { cwd: root, eligibility: eligible, observePolicy: configuredObservePolicy, authorizeEffects });
      } catch (error) {
        Object.assign(error, { retainedOperation: true, operationResult: null,
          operationError: { reason: error.reason ?? null, message: error.message },
          operationArtifacts: { ...error.operationArtifacts, effectsRetained: true, planDigest: plan.planDigest,
            targetPath: plan.targetPath, mode: plan.mode } }); throw error;
      }
    }
    removedClean = applied.artifacts.worktreeRemoved === true;
    const receipt = { schema: 'agentic-os/user-cleanup-receipt/v1', mode: plan.mode, planDigest: plan.planDigest,
      authority: 'explicit-local-user-consent', providerAuthority: false, protectionProven: false, claimRetired: false,
      selectedChecksVerified: !removedClean && plan.mode !== NO_CI_MODE && !plan.historicalCheckGap && !plan.currentIntegration, noCI: plan.mode === NO_CI_MODE,
      ...(plan.changeClass?.fastPath ? { changeClass: plan.changeClass, authorityTerminalState: 'local-consent' } : {}),
      ...(plan.mode === RECOVERY_MODE ? { recoveryPolicy: plan.recoveryPolicy, integration: plan.integration, historicalIntegrationMethodProven: false, ...(plan.reviewedEquivalentCommit ? { sourceIntegrated: false, historicalDraft: 'superseded' } : {}) } : {}),
      localPolicyDigest: plan.policyDigest, stoppedAcknowledged: true, canonicalRevision: plan.canonical,
      ...(removedClean ? { expectedBranch: plan.branch, expectedHeadRevision: plan.head, profileDigest: cleanRemovalObservation?.profileDigest } : {}), review: removedClean ? { kind: 'local-current-integration', branch: plan.branch, head: plan.head, merge: plan.canonical } : plan.review,
      ...(removedClean ? { currentIntegration: removalIntegration, ...(providerReview ? { providerReview } : {}) } : plan.currentIntegration ? { currentIntegration: plan.currentIntegration } : {}),
      ...(plan.detachedHead ? { detachedHead: plan.detachedHead } : {}), ...(plan.mergedProjection ? { mergedProjection: plan.mergedProjection } : {}), ...(plan.historicalCheckGap ? { historicalCheckGap: { ...plan.review.historicalCheckGap, requiredChecks: [...plan.review.historicalCheckGap.requiredChecks] } } : {}), ...(plan.successor ? { successor: plan.successor } : {}),
      ...applied.result, ...applied.artifacts, result: removedClean ? 'removed-clean' : 'quarantined', cleanupDisposition: removedClean ? 'remove-clean' : 'quarantine', ...(plan.cleanupDisposition ? { requestedCleanupDisposition: plan.cleanupDisposition } : {}), projectionBytesRemoved: removedClean, bytesDeleted: removedClean, branchesMutated: false, objectsMutated: false, branchRefsMutated: false, objectDatabaseMutated: false, operatingSystemExclusivityProven: false };
    return removedClean ? { ...receipt, receiptDigest: governanceDigest(receipt) } : receipt;
  });
}
const UNIFIED_MODE_FLAGS = Object.freeze({ 'local-consent': [], recovery: ['--recovery'], 'no-ci': [], 'local-snapshot': [], 'local-integrated': [], 'local-archive': [] });
export function runUnifiedCleanup(root, argv, out = console.log) {
  if (!['plan', 'auto', 'apply', 'sweep', 'retire'].includes(argv[0])) refuse('cleanup-arguments', 'usage: cleanup <plan|auto|apply|sweep|retire> [options]');
  return runUserCleanup(root, argv, out, { unified: true });
}
export function runUserCleanup(root, argv, out = console.log, { unified = false } = {}) {
  const emit = result => { out(canonicalJson(result)); return 0; };
  const arg = key => option(argv, key);
  const consent = { cwd: root, authorization: arg('authorize'), stopped: argv.includes('--stopped') };
  if (argv[0] === 'retire') {
    if (argv[1] === 'plan' && argv.length === 3 && argv[2].startsWith('--coordinate=')) out(canonicalJson(planQuarantineRetirement({ cwd: root, coordinate: arg('coordinate') })));
    else if (argv[1] === 'apply' && argv.length === 6 && argv[2].startsWith('--plan=') && argv[3].startsWith('--authorize=') && argv[4] === '--stopped' && argv[5] === '--discard-recovery') out(canonicalJson(applyQuarantineRetirement(readUserCleanupJson(arg('plan'), 'retirement-plan'), { cwd: root, authorization: arg('authorize'), stopped: true, discardRecovery: true })));
    else refuse('retirement-arguments', 'usage: cleanup-user retire plan --coordinate=<digest> | apply --plan=<file> --authorize=<token> --stopped --discard-recovery');
    return 0;
  }
  if (['preservation-plan', 'preservation-apply'].includes(argv[0])) {
    const planning = argv[0] === 'preservation-plan';
    const input = readUserCleanupJson(arg(planning ? 'adoption' : 'plan'), planning ? 'preservation-adoption' : 'preservation-plan');
    if (planning && input.adoption) fields(input, 'adoption,originalReceipt');
    return emit(planning ? planSuccessorPreservation({ cwd: root, adoption: input.adoption ?? input,
      originalReceipt: input.originalReceipt, policyRoot: arg('policy-root'), workflow: arg('workflow') })
      : applySuccessorPreservation(input, consent));
  }
  if (argv[0] === 'sweep') return runUserCleanupSweep(root, argv, out);
  if (argv[0] === 'auto') return emit(planAutoUserCleanup({ cwd: root, ref: arg('ref'), target: arg('target') }));
  if (argv[0] === 'plan') {
    const modeFlag = unified ? arg('mode') || 'local-consent' : null;
    if (unified && !Object.hasOwn(UNIFIED_MODE_FLAGS, modeFlag)) refuse('cleanup-arguments', `unknown mode ${modeFlag}`);
    if (['local-snapshot', 'local-integrated', 'local-archive'].includes(modeFlag))
      return emit(planLocalWorktreeCleanup({ cwd: root, mode: modeFlag, ref: arg('ref'), target: arg('target'), expectedHead: arg('expected-head') }));
    const recovery = modeFlag === 'recovery' || (!unified && argv.includes('--recovery'));
    const ref = arg('ref');
    if (ref !== null && !recovery) refuse('recovery-lane-mode');
    if (ref !== null) return emit(planRecoveryCleanupFromLane({ cwd: root, ref }));
    const noCI = modeFlag === 'no-ci';
    return emit(planUserCleanup({ cwd: root, target: arg('target'), pr: Number(arg('pr')),
      requiredChecks: noCI ? [] : unified && !arg('checks') ? [] : arg('checks').split(','),
      workflow: noCI ? null : arg('workflow'), noCI,
      recovery, detached: argv.includes('--detached'),
      mergedProjection: argv.includes('--merged-projection'),
      historicalCheckGap: argv.includes('--historical-check-gap'),
      reviewedEquivalentCommit: arg('reviewed-equivalent-commit') || undefined,
      changeClass: arg('change-class') || undefined }));
  }
  const plan = readUserCleanupJson(arg('plan'), 'user-cleanup-plan');
  if (unified && [SNAPSHOT_CLEANUP_SCHEMA, INTEGRATED_CLEANUP_SCHEMA, ARCHIVE_CLEANUP_SCHEMA].includes(plan.schema))
    return emit(applyLocalWorktreeCleanup(plan, consent, { createReaderProbe: createRetirementOpenReaderProbe }));
  return emit(applyUserCleanup(plan, consent));
}
const SWEEP_SCHEMA = 'agentic-os/user-cleanup-sweep/v1';
const SWEEP_LIMIT = 256;
const sweepRefFormat = '%(refname:short)%09%(objectname)%09%(objecttype)%09%(committerdate:unix)';
export function projectUserCleanupSweep({ refs, mergedBranches, activeBranches, staleDays, now = Date.now() }) {
  if (!Array.isArray(refs) || !Array.isArray(mergedBranches) || !Array.isArray(activeBranches))
    refuse('sweep-inventory-shape');
  if (refs.length > SWEEP_LIMIT || mergedBranches.length > SWEEP_LIMIT) refuse('lane-inventory-over-budget');
  if (!Number.isSafeInteger(staleDays) || staleDays < 0) refuse('stale-days-invalid');
  if (!Number.isSafeInteger(now)) refuse('sweep-clock-invalid');
  const merged = new Set(mergedBranches), active = new Set(activeBranches), seen = new Set();
  if (merged.size !== mergedBranches.length || mergedBranches.some(branch => !isLaneRef(branch)))
    refuse('sweep-merged-inventory');
  const staleThreshold = staleDays > 0 ? now - staleDays * 86400000 : 0;
  const candidates = [];
  for (const row of refs) {
    if (typeof row !== 'string') refuse('sweep-ref-shape');
    const fields = row.split('\t');
    if (fields.length !== 4) refuse('sweep-ref-shape');
    const [branch, head, type, rawTime] = fields;
    if (!isLaneRef(branch) || seen.has(branch) || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u.test(head)
      || type !== 'commit' || !/^-?\d+$/u.test(rawTime)) refuse('sweep-ref-shape');
    seen.add(branch);
    const commitMs = Number(rawTime) * 1000;
    if (!Number.isSafeInteger(commitMs) || !Number.isFinite(new Date(commitMs).getTime())) refuse('sweep-commit-time');
    const isMerged = merged.has(branch), mounted = active.has(branch);
    const stale = staleDays > 0 ? commitMs < staleThreshold : true;
    if (!stale) continue;
    candidates.push({ branch, head, merged: isMerged, stale, mounted, cleanupCommand: `agentic-os cleanup auto --ref=${branch}`, commitTime: new Date(commitMs).toISOString() });
  }
  if (mergedBranches.some(branch => !seen.has(branch))) refuse('sweep-ref-drift');
  return candidates;
}
export function observeUserCleanupSweep(root, { staleDays, requireMerged = false,
  requireNoActiveWorktree = false, now = Date.now, observeLines = observeGitLines,
  listWorktrees = worktrees, observePolicy = cwd => policy(cwd, MODE) } = {}) {
  if (!Number.isSafeInteger(staleDays) || staleDays < 0) refuse('stale-days-invalid');
  const current = observePolicy(root), canonical = current.canonical;
  const refs = observeLines(['for-each-ref', `--format=${sweepRefFormat}`, '--count=257', 'refs/heads/agent'], { cwd: root });
  if (refs.length > SWEEP_LIMIT) refuse('lane-inventory-over-budget');
  const mergedBranches = observeLines(['for-each-ref', `--merged=${canonical}`,
    '--format=%(refname:short)', '--count=257', 'refs/heads/agent'], { cwd: root });
  if (mergedBranches.length > SWEEP_LIMIT) refuse('lane-inventory-over-budget');
  const activeBranches = listWorktrees(root).map(row => row.branch).filter(Boolean);
  const candidates = projectUserCleanupSweep({ refs, mergedBranches, activeBranches, staleDays, now: now() })
    .filter(candidate => !requireMerged || candidate.merged)
    .filter(candidate => !requireNoActiveWorktree || !candidate.mounted);
  return { current, candidates };
}
function runUserCleanupSweep(root, argv, out = console.log) {
  const staleDays = Number(option(argv, 'stale-older-than') ?? '0'), requireMerged = argv.includes('--merged'), requireNoActiveWorktree = argv.includes('--no-active-worktree'),
    { current, candidates } = observeUserCleanupSweep(root, { staleDays, requireMerged, requireNoActiveWorktree });
  out(canonicalJson({ schema: SWEEP_SCHEMA, observationOnly: true, authorizesEffects: false, repository: current.repository,
    canonicalRevision: current.canonical, staleOlderThanDays: staleDays, requireMerged, requireNoActiveWorktree,
    candidateCount: candidates.length, candidates, authority: 'explicit-local-user-consent', providerAuthority: false,
    nextAction: candidates.length ? 'For each exact stale lane, prefer agentic-os cleanup auto --ref=<lane>; if the lane no longer has an exact local binding, preserve or reap it explicitly.' : 'no stale lane refs match the sweep criteria' }));
  return 0;
}
function preservationPolicy(root) {
  root = realpathSync(repoRoot(root));
  const trust = loadRepositoryTrust(root), revision = read(root, ['rev-parse', 'refs/heads/main']);
  if (trust.canonical.localRef !== 'refs/heads/main' || trust.canonical.remoteRef !== 'refs/remotes/origin/main'
    || read(root, ['symbolic-ref', '--quiet', 'HEAD']) !== trust.canonical.localRef
    || read(root, ['rev-parse', 'HEAD']) !== revision
    || read(root, ['rev-parse', 'refs/remotes/origin/main']) !== revision
    || read(root, ['status', '--porcelain', '--untracked-files=all'])) refuse('preservation-policy-canonical');
  const bytes = read(root, ['show', `${revision}:.agentic-os/github-transition-policy.json`]);
  const policy = validateGitHubTransitionPolicy(JSON.parse(bytes));
  if (policy.authorityRepository !== trust.repository || policy.authorityRef !== 'refs/heads/main')
    refuse('preservation-policy-trust');
  return { root, revision, repository: trust.repository, policy };
}
function preservationObservation(root, adoption, policyRoot, workflow, options = {}) {
  const current = policy(root, RECOVERY_MODE, { successor: true }), authority = preservationPolicy(policyRoot);
  selectPreservationAdoption(authority.policy, adoption);
  if (adoption.repository !== `github.com/${current.repository}`) refuse('preservation-repository');
  const retained = adoption.schema === 'agentic-os/current-quarantine-adoption/v1', standalone = adoption.schema === 'agentic-os/standalone-lane-retention-adoption/v1', sameHead = adoption.schema === SAME_HEAD_LANE_RETENTION_ADOPTION_SCHEMA, mountedRetention = standalone || sameHead;
  const refs = sameHead ? [adoption.reviewedRef, adoption.retainedRef] : retained || standalone ? [adoption.targetRef, adoption.targetRef] : [adoption.predecessorRef, adoption.successorRef];
  if (refs.some(ref => !isLaneRef(ref)) || !retained && !mountedRetention && refs[0] === refs[1]) refuse('preservation-refs');
  const peers = worktrees(root), lane = mountedRetention && peers.find(peer => peer.branch === refs[1]), cacheDigest = governanceDigest(refs.map(ref => get(ref, root)));
  if (mountedRetention ? !lane || sameHead && peers.some(peer => peer.branch === refs[0]) || read(lane.path, ['status', '--porcelain', '--untracked-files=all']) || read(lane.path, ['rev-parse', '--verify', 'HEAD']) !== (sameHead ? adoption.headRevision : adoption.targetHead) : peers.some(peer => refs.includes(peer.branch))) refuse('preservation-mounted');
  const heads = refs.map(ref => read(root, ['rev-parse', '--verify', `refs/heads/${ref}^{commit}`]));
  if (heads[0] !== (sameHead ? adoption.headRevision : retained || standalone ? adoption.targetHead : adoption.predecessorHead)
    || heads[1] !== (sameHead ? adoption.headRevision : retained || standalone ? adoption.targetHead : adoption.successorHead))
    refuse('preservation-head-drift');
  const integration = retained || mountedRetention ? ((direct) => direct && { kind: standalone || sameHead ? 'standalone-lane-retained' : 'current-quarantined', predecessorHead: heads[0], reviewedHead: heads[1], merge: adoption.merge, pathCount: direct.pathCount, replacements: [] })(exactCurrentIntegrationProof(adoption.merge, heads[0], { cwd: root }))
    : successorIntegrationProof(adoption.merge, heads[0], heads[1], adoption.replacedPaths, { cwd: root });
  if (!integration || read(root, ['merge-base', '--is-ancestor', adoption.merge, current.canonical], { allowFail: true }) === null)
    refuse('preservation-integration');
  const review = options.localReview ?? observeMergedReview({ repository: current.repository,
    pr: Number(adoption.reviewLocator.split('/').at(-1)), requiredChecks: current.requiredChecks,
    workflow, mode: RECOVERY_MODE }, { cwd: root, ...options });
  if (review.url !== adoption.reviewLocator || review.head !== heads[1]
    || review.branch !== (sameHead ? adoption.reviewedRef : refs[1]) || review.merge !== adoption.merge) refuse('preservation-review');
  const discarded = retained && options.originalReceipt?.schema === 'agentic-os/quarantine-retirement-receipt/v2' && options.originalReceipt.bytesDeleted === true && options.originalReceipt.recoveryBytesDiscarded === true;
  const observed = mountedRetention ? null : discarded ? observeDiscardedQuarantineEvidence(root, refs[1], heads[1], adoption.quarantineCoordinate, { originalReceipt: options.originalReceipt })
    : observeRetainedQuarantineEvidence(root, refs[1], heads[1], adoption.quarantineCoordinate, retained ? { originalReceipt: options.originalReceipt, canonicalRef: current.localRef } : {});
  const retention = mountedRetention ? { branchRef: refs[1], retainedHead: heads[1], worktreePath: lane.path, worktreeClean: true, integrationReceiptDigest: adoption.integrationReceiptDigest } : observed && retained ? { ...observed, originalReceipt: options.originalReceipt } : observed;
  if (!retention) refuse('preservation-retention');
  if (retained && retention.originalReceiptDigest !== adoption.originalReceiptDigest) refuse('preservation-original-receipt');
  if (!same(current, policy(root, RECOVERY_MODE, { successor: true })) || !same(authority, preservationPolicy(policyRoot)) || !same(peers, worktrees(root))
    || cacheDigest !== governanceDigest(refs.map(ref => get(ref, root))) || refs.some((ref, index) => read(root, ['rev-parse', `refs/heads/${ref}`]) !== heads[index])
    || mountedRetention && (read(lane.path, ['rev-parse', '--verify', 'HEAD']) !== heads[1] || read(lane.path, ['status', '--porcelain', '--untracked-files=all']) || sameHead && worktrees(root).some(peer => peer.branch === refs[0])))
    refuse('preservation-observation-race');
  const state = { root, policyRoot: authority.root, policyRevision: authority.revision,
    policyRepository: authority.repository, workflow, predecessorHead: heads[0], successorHead: heads[1],
    peerRegistrationDigest: governanceDigest(peers), cacheDigest,
    ...(current.canonicalUntrackedInventory ? { canonicalUntrackedInventoryDigest: governanceDigest(current.canonicalUntrackedInventory) } : {}) };
  return { repository: adoption.repository, canonicalRevision: current.canonical,
    profileDigest: current.repositoryProfileDigest, policyDigest: governanceDigest(authority.policy),
    review, integration, retention, state };
}
export function planSuccessorPreservation({ cwd = process.cwd(), adoption, originalReceipt, policyRoot, workflow }, options = {}) {
  const root = realpathSync(repoRoot(cwd)), issued = (options.now ?? Date.now)();
  const retained = adoption.schema === 'agentic-os/current-quarantine-adoption/v1', standalone = adoption.schema === 'agentic-os/standalone-lane-retention-adoption/v1' || adoption.schema === SAME_HEAD_LANE_RETENTION_ADOPTION_SCHEMA;
  const facts = preservationObservation(root, adoption, policyRoot, workflow, { ...options, originalReceipt });
  const discarded = retained && facts.retention.projectionRetained === false;
  const payload = { schema: discarded ? CURRENT_QUARANTINE_DISCARD_PLAN_SCHEMA : retained ? CURRENT_QUARANTINE_PLAN_SCHEMA : SUCCESSOR_PRESERVATION_PLAN_SCHEMA,
    disposition: discarded ? 'current-quarantine-discard-acknowledged' : retained ? 'current-quarantine-retained' : standalone ? 'standalone-lane-retained' : 'successor-preserved',
    adoption, adoptionDigest: governanceDigest(adoption), ...facts,
    issuedAt: new Date(issued).toISOString(), expiresAt: new Date(issued + 900000).toISOString(),
    physicalCleanupPerformed: false, providerAuthority: false, claimRetired: false,
    [retained ? 'historicalQuarantineAuthorityProven' : 'historicalSuccessionAuthorityProven']: false };
  return validateRetentionDispositionPlan({ ...payload, planDigest: governanceDigest(payload) });
}
function preservationCarrier(root, planDigest) {
  return join(realpathSync(commonDir(root)), 'agentic-os-cleanup-quarantine', planDigest, 'preservation.json');
}
function readPreservationCarrier(path) {
  const base = privateDirectoryIdentity(dirname(dirname(path)), 'preservation base');
  const parent = privateDirectoryIdentity(dirname(path), 'preservation directory');
  if (!base || !parent) refuse('preservation-carrier');
  const stored = readUserCleanupJson(path, 'preservation-carrier', parent);
  assertPrivateDirectoryIdentity(base, 'preservation base');
  return stored;
}
export function verifySuccessorPreservation(root, input, options = {}) {
  const receipt = validateRetentionDispositionReceipt(input);
  const { planDigest, planIssuedAt, ...planState } = receipt.state;
  const { receiptDigest, ...content } = receipt;
  validateRetentionDispositionPlan({ ...content, schema: receipt.disposition === 'current-quarantine-discard-acknowledged' ? CURRENT_QUARANTINE_DISCARD_PLAN_SCHEMA
    : receipt.disposition === 'current-quarantine-retained' ? CURRENT_QUARANTINE_PLAN_SCHEMA : SUCCESSOR_PRESERVATION_PLAN_SCHEMA, state: planState, issuedAt: planIssuedAt, planDigest });
  if (!/^[a-f0-9]{64}$/u.test(planDigest ?? '')) refuse('preservation-carrier');
  const stored = readPreservationCarrier(preservationCarrier(root, planDigest));
  if (!same(receipt, stored)) refuse('preservation-carrier');
  const facts = preservationObservation(root, receipt.adoption, receipt.state.policyRoot, receipt.state.workflow,
    { ...options, originalReceipt: receipt.retention.originalReceipt, ...(options.localOnly ? { localReview: receipt.review } : {}) });
  for (const name of Object.keys(facts)) {
    const expected = name === 'state' ? { ...facts.state, planDigest, planIssuedAt } : facts[name];
    if (!same(receipt[name], expected)) refuse('preservation-drift');
  }
  if (!same(receipt, readPreservationCarrier(preservationCarrier(root, planDigest)))) refuse('preservation-carrier');
  return receipt;
}
export function applySuccessorPreservation(input, { cwd = process.cwd(), authorization, stopped, ...options } = {}) {
  const plan = validateRetentionDispositionPlan(input), root = realpathSync(repoRoot(cwd));
  options.originalReceipt = plan.retention.originalReceipt;
  if (root !== plan.state.root || stopped !== true
    || authorization !== `agentic-os:successor-preservation:${plan.planDigest}`) refuse('preservation-authorization');
  delete options.localOnly; delete options.localReview;
  return locked(root, () => {
    const path = preservationCarrier(root, plan.planDigest);
    const base = privateDirectoryIdentity(dirname(dirname(path)), 'preservation base');
    if (!base) refuse('preservation-carrier');
    if (lstatSync(path, { throwIfNoEntry: false })) {
      const stored = readPreservationCarrier(path);
      if (stored.state?.planDigest !== plan.planDigest || stored.state?.planIssuedAt !== plan.issuedAt)
        refuse('preservation-replay-plan');
      const verified = verifySuccessorPreservation(root, stored, options);
      assertPrivateDirectoryIdentity(base, 'preservation base');
      return verified;
    }
    const now = (options.now ?? Date.now)();
    if (!Number.isSafeInteger(now) || now < Date.parse(plan.issuedAt) || now >= Date.parse(plan.expiresAt))
      refuse('preservation-expired');
    const facts = preservationObservation(root, plan.adoption, plan.state.policyRoot, plan.state.workflow, options);
    if (Object.keys(facts).some(name => !same(facts[name], plan[name]))) refuse('preservation-drift');
    const issued = (options.now ?? Date.now)();
    if (!Number.isSafeInteger(issued) || issued < now || issued >= Date.parse(plan.expiresAt))
      refuse('preservation-expired');
    const { planDigest, ...content } = plan;
    const payload = { ...content, schema: plan.disposition === 'current-quarantine-discard-acknowledged' ? CURRENT_QUARANTINE_DISCARD_SCHEMA
      : plan.disposition === 'current-quarantine-retained' ? CURRENT_QUARANTINE_SCHEMA : SUCCESSOR_PRESERVATION_SCHEMA,
      state: { ...plan.state, planDigest, planIssuedAt: plan.issuedAt }, issuedAt: new Date(issued).toISOString() };
    const receipt = validateRetentionDispositionReceipt({ ...payload, receiptDigest: governanceDigest(payload) });
    assertPrivateDirectoryIdentity(base, 'preservation base');
    mkdirSync(dirname(path), { mode: 0o700 });
    assertPrivateDirectoryIdentity(base, 'preservation base');
    const parent = privateDirectoryIdentity(dirname(path), 'preservation directory');
    if (!parent) refuse('preservation-carrier');
    writePrivateFileExclusive(path, Buffer.from(canonicalJson(receipt)), { maxBytes: 64000, label: 'preservation carrier' });
    const stored = validateRetentionDispositionReceipt(readUserCleanupJson(path, 'preservation-carrier', parent));
    assertPrivateDirectoryIdentity(base, 'preservation base');
    if (!same(receipt, stored)) refuse('preservation-carrier');
    return stored;
  });
}
