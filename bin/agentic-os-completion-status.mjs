/** Exact local completion preflight. No provider call, fetch, authority or effect. */
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, realpathSync } from 'node:fs'; import { isAbsolute, join, relative, resolve, sep } from 'node:path'; import { commonDir, currentBranch, headSha, isAncestor, observeGit, repoRoot, worktrees } from '../src/git.mjs'; import { privateDirectoryIdentity } from '../src/file-integrity.mjs'; import { trustedRepositoryProfile } from './agentic-os-auxiliary.mjs';
import { isLaneRef } from '../src/lane-id.mjs'; import { providerPolicy, successorLineage } from '../src/lane-state.mjs';
import { exactCurrentIntegrationProof, integrationProof, successorIntegrationProof } from '../src/patch-identity.mjs';
import { observeRetainedQuarantineEvidence, observeRetainedWorktreeQuarantine, observeDiscardedQuarantineEvidence } from '../src/cleanup-quarantine.mjs';
import { verifySuccessorPreservation, readUserCleanupJson } from './agentic-os-cleanup-user.mjs';
import { validateGitHubTransitionPolicy } from '../src/github-transition-policy.mjs';
import { get as getLaneRecord } from '../src/lane-records.mjs';
import { governanceDigest } from '../src/governance.mjs';
import { DELIVERY_DISPOSITION_SET_PATH, bindIntegrationOperationReceipt, bindRetirementOperationReceipts,
  validateDeliveryDispositionSet } from '../src/completion.mjs';
import { LEGACY_WORKTREE_CLEANUP_RECEIPT_SCHEMA, WORKTREE_CLEANUP_RECEIPT_SCHEMA,
  validateWorktreeCleanupReceipt } from '../src/cleanup-records.mjs';
import { observeUnpublishedLaneAbandonment } from './agentic-os-lane-abandon.mjs';
import { LANE_BRANCH_LIMIT } from '../src/worktree.mjs';
const AUTHORITY_POLICY = '.github/adlc-authority-policy.json', TRANSITION_POLICY = '.agentic-os/github-transition-policy.json', AUTHORITY_WORKFLOW = '.github/workflows/adlc-authority.yml', TRANSITION_WORKFLOW = '.github/workflows/adlc-transition.yml';
const read = (cwd, args) => observeGit(args, { cwd, allowFail: true, maxBuffer: 131072 }), committed = (root, revision, path) => observeGit(['show', `${revision}:${path}`], { cwd: root, allowFail: true, raw: true, encoding: 'utf8', maxBuffer: 131072 });
export const retirementReviewLocator = (repository, laneRecord, preservationReceipt) => {
  const path = typeof repository === 'string' ? repository.replace(/^github\.com\//u, '') : '', lane = Number.isSafeInteger(laneRecord?.pr) && laneRecord.pr > 0 ? `https://github.com/${path}/pull/${laneRecord.pr}` : null, preserved = preservationReceipt?.adoption?.reviewLocator ?? null, locator = lane ?? preserved, match = typeof locator === 'string' ? /^https:\/\/github\.com\/([^/?#]+\/[^/?#]+)\/pull\/([1-9][0-9]*)$/u.exec(locator) : null; if (!/^[^/?#]+\/[^/?#]+$/u.test(path) || !match || match[1] !== path || lane && preserved !== lane) throw new TypeError('exact review locator is unavailable or inconsistent'); return locator;
};
const sha256 = (value) => createHash('sha256').update(value).digest('hex'), lanePaths = (root, branch, ref, head, remoteRef) => { const record = getLaneRecord(ref, root), lineage = successorLineage(record), predecessorHead = lineage && lineage !== false && isAncestor(lineage.predecessorHead, head, root) ? lineage.predecessorHead : null, recordedBase = record?.base === remoteRef && /^[a-f0-9]{40}$/u.test(record.baseSha ?? '') && isAncestor(record.baseSha, head, root) ? record.baseSha : null, protectedRef = `refs/heads/${branch}`, protectedHead = headSha(protectedRef, root), alreadyIntegrated = protectedHead && isAncestor(head, protectedHead, root), mergeBase = alreadyIntegrated ? null : observeGit(['merge-base', protectedRef, head], { cwd: root, allowFail: true }), base = predecessorHead ?? mergeBase ?? recordedBase ?? protectedRef, output = observeGit(['diff', '--name-only', '-z', '--no-renames', `${base}...${head}`], { cwd: root, allowFail: true, raw: true, encoding: 'utf8', maxBuffer: 131072 }); return output === null ? null : output.split('\0').filter(Boolean).sort(); };
function sourceSupersessionReceipt(root, ref, profile, laneHead, record) {
  const directory = join(commonDir(root), 'agentic-os-supersessions'), path = join(directory, `${sha256(ref)}.json`); if (!lstatSync(path, { throwIfNoEntry: false })) return { receipt: null, error: null };
  try {
    const r = readUserCleanupJson(path, 'source-supersession', privateDirectoryIdentity(directory)), { receiptDigest, ...payload } = r, s = r.successor,
      changed = observeGit(['diff', '--name-only', '-z', '--no-renames', `${record?.baseSha}...${laneHead}`], { cwd: root, allowFail: true, raw: true, encoding: 'utf8', maxBuffer: 131072 })?.split('\0').filter(Boolean).sort();
    const valid = r.schema === 'agentic-os/cross-repository-supersession-receipt/v1' && receiptDigest === governanceDigest(payload) && r.repository === profile.repository && r.profileDigest === profile.profileDigest && r.ref === ref && r.sourceBase === record?.baseSha && r.head === laneHead && r.worktree === record?.worktree && r.sourceIntegrated === false && r.sourceSuperseded === true && r.providerAuthority === false && r.claimRetired === false && r.archivePrivate === true && r.archiveArchived === true && JSON.stringify(r.changedPaths) === JSON.stringify(changed) && JSON.stringify(r.replacedPaths) === JSON.stringify(changed) && typeof r.reason === 'string' && r.reason.trim().length >= 12 && /^[a-f0-9]{40}$/u.test(s?.merge ?? '') && s?.branch === ref && Number.isSafeInteger(s?.pr) && Array.isArray(s?.checks) && s.checks.length > 0 && s.checks.every(check => check?.conclusion === 'success') && record?.state === 'active' && record?.pr === null;
    return valid ? { receipt: r, error: null } : { receipt: null, error: 'invalid' };
  } catch { return { receipt: null, error: 'invalid' }; }
}
const finding = (code, owner, action) => ({ code, owner, action }), quarantines = p => ['quarantine', 'remove-clean'].includes(p?.cleanup?.worktreeProjection) && p?.cleanup?.worktreeProjection === p?.cleanup?.worktreeRegistration, observeBranchDisposition = (root, ref, laneHead, profile) => { const remote = /^refs\/remotes\/([^/]+)\//u.exec(profile.canonical.remoteRef ?? '')?.[1] ?? null, remoteTrackingRef = remote ? `refs/remotes/${remote}/${ref}` : null, remoteTrackingHead = remoteTrackingRef ? headSha(remoteTrackingRef, root) : null, cleanup = profile.cleanup ?? {}; return Object.freeze({ schema: 'agentic-os/branch-disposition/v1', policy: Object.freeze({ localBranch: cleanup.localBranch ?? 'retain', remoteBranch: cleanup.remoteBranch ?? 'retain', remoteTrackingRef: cleanup.remoteTrackingRef ?? 'retain', unreachableObjects: cleanup.unreachableObjects ?? 'retain' }), localRef: Object.freeze({ ref: `refs/heads/${ref}`, state: laneHead ? 'present' : 'absent', head: laneHead ?? null }), remoteTrackingRef: Object.freeze({ ref: remoteTrackingRef, state: remoteTrackingRef ? remoteTrackingHead ? 'present' : 'absent' : 'unavailable', head: remoteTrackingHead }), liveRemoteState: 'not-observed', deletionReceiptDigest: null }); };

const DOCS_ONLY_GLOBS = [/^docs\//u, /^guides\//u, /\.md$/u, /^AGENTS\.md$/u, /^README\.md$/u, /^DOCUMENTS\.md$/u, /^FLEET\.md$/u, /^PRD-.*\.md$/u];
const isDeliveryEvidencePath = path => path === DELIVERY_DISPOSITION_SET_PATH || path.startsWith('docs/reports/');
function classifyChangeClass(root, ref, protectedBranch, remoteRef) { const head = headSha(`refs/heads/${ref}`, root); if (!head) return 'unknown'; const paths = lanePaths(root, protectedBranch, ref, head, remoteRef); if (!paths) return 'unknown'; return paths.length === 0 ? 'empty' : paths.length === 1 && paths[0] === DELIVERY_DISPOSITION_SET_PATH ? 'control-ledger-only' : paths.some(p => p.startsWith('docs/reports/')) && paths.every(isDeliveryEvidencePath) ? 'delivery-evidence-only' : paths.every(p => DOCS_ONLY_GLOBS.some(re => re.test(p))) ? 'docs-only' : 'mixed'; }
const APPLICABILITY = Object.freeze({ 'docs-only': { 'provider-authority-unverified': { applicable: false, reason: 'change-class: docs-only; local-consent sufficient per cleanup-user --no-ci' }, 'cleanup-receipt-unverified': { applicable: false, reason: 'change-class: docs-only; local-consent cleanup path available' } } });
const controlLedgerProof = row => row?.disposition === 'no-deploy' && row.evidencePath !== DELIVERY_DISPOSITION_SET_PATH && /excluded from (?:the )?product artifact/iu.test(row.reason);
function localCurrentIntegrationReceipt(receipt, root, ref, laneHead, laneRecord) {
  const binding = receipt?.currentIntegration;
  const record = binding?.record;
  const proof = binding?.proof;
  const proofKinds = ['ancestor', 'ancestor-content-inclusion', 'exact-tree-projection'];
  if (!binding || Object.keys(binding).sort().join(',') !== 'proof,record'
    || !record || Object.keys(record).sort().join(',') !== 'baseSha,head,pr,state'
    || !proof || !proofKinds.includes(proof.kind)) return false;
  const proofFields = proof.kind === 'ancestor'
    ? 'baseHead,detail,head,kind,pending'
    : 'baseHead,detail,head,kind,pathCount,pending';
  const shapeValid = Object.keys(proof).sort().join(',') === proofFields
    && /^[a-f0-9]{40}$/u.test(record.head ?? '')
    && /^[a-f0-9]{40}$/u.test(record.baseSha ?? '')
    && Number.isSafeInteger(record.pr) && record.pr === laneRecord?.pr
    && ['published', 'queued', 'integrated'].includes(record.state)
    && /^[a-f0-9]{40}$/u.test(proof.head ?? '')
    && /^[a-f0-9]{40}$/u.test(proof.baseHead ?? '')
    && typeof proof.detail === 'string' && proof.detail.length > 0
    && (proof.kind === 'ancestor' || Number.isSafeInteger(proof.pathCount) && proof.pathCount > 0)
    && Array.isArray(proof.pending) && proof.pending.length === 0
    && record.state === laneRecord?.state && record.head === laneRecord?.head
    && record.baseSha === laneRecord?.baseSha && proof.head === laneHead
    && proof.baseHead === receipt.canonicalRevision
    && receipt.review?.kind === 'local-current-integration'
    && Object.keys(receipt.review).sort().join(',') === 'branch,head,kind,merge'
    && receipt.review.branch === ref && receipt.review.head === laneHead && receipt.review.merge === proof.baseHead
    && (!receipt.providerReview || receipt.providerReview.branch === ref && receipt.providerReview.head === laneHead && receipt.providerReview.pr === record.pr && /^[a-f0-9]{40}$/u.test(receipt.providerReview.merge ?? '') && isAncestor(receipt.providerReview.merge, proof.baseHead, root) && Array.isArray(receipt.providerReview.checks) && receipt.providerReview.checks.length > 0 && receipt.providerReview.checks.every(check => check?.conclusion === 'success'))
    && receipt.selectedChecksVerified === false && receipt.providerAuthority === false
    && receipt.protectionProven === false && receipt.claimRetired === false
    && receipt.targetPath === laneRecord?.worktree && /^[a-f0-9]{64}$/u.test(receipt.planDigest ?? '')
    && isAncestor(record.baseSha, record.head, root)
    && isAncestor(record.head, laneHead, root) && isAncestor(record.baseSha, proof.baseHead, root);
  if (!shapeValid) return false;
  const observed = exactCurrentIntegrationProof(proof.baseHead, ref, { cwd: root });
  return Boolean(observed) && governanceDigest(observed) === governanceDigest(proof);
}
function localCleanupReceipt(receipt, root, ref, laneHead, laneRecord) {
  if (receipt?.schema !== 'agentic-os/user-cleanup-receipt/v1' || receipt.mode !== 'explicit-local-user-consent-recovery'
    || receipt.review?.branch !== ref || receipt.targetPath !== laneRecord?.worktree) return null;
  const valid = receipt.review.kind === 'local-current-integration'
    ? localCurrentIntegrationReceipt(receipt, root, ref, laneHead, laneRecord) : !Object.hasOwn(receipt, 'currentIntegration');
  return valid ? receipt : null;
}
function cleanRemovalRevisionMatches(root, revision, profile) {
  const canonical = headSha(profile.canonical.localRef, root);
  if (canonical && revision === canonical) return true;
  if (!/^[a-f0-9]{40}$/u.test(revision ?? '') || !canonical || canonical !== headSha(profile.canonical.remoteRef, root)) return false;
  const range = `${revision}..${canonical}`;
  const history = read(root, ['rev-list', '--first-parent', '--boundary', range]);
  if (!history || history.split('\n').at(-1) !== `-${revision}`) return false;
  // Inspect each protected commit so a runtime edit followed by a revert still invalidates the receipt.
  const paths = observeGit(['log', '--first-parent', '--diff-merges=first-parent', '--format=',
    '--name-only', '--no-renames', '--no-relative', '--ignore-submodules=none',
    '--no-ext-diff', '--no-textconv', '--no-show-signature', '-z', range], { cwd: root, allowFail: true, raw: true, encoding: 'utf8', maxBuffer: 131072 });
  return paths !== null && paths.split('\0').filter(Boolean).every(isDeliveryEvidencePath);
}
function cleanupObserved(root, ref, laneHead, laneRecord, value, profile) {
  if (!laneHead) return false;
  const canonicalRef = profile.canonical.localRef;
  try {
    const provider = value?.schema === WORKTREE_CLEANUP_RECEIPT_SCHEMA;
    const legacy = value?.schema === LEGACY_WORKTREE_CLEANUP_RECEIPT_SCHEMA;
    const receipt = provider ? validateWorktreeCleanupReceipt(value)
      : legacy ? value : localCleanupReceipt(value, root, ref, laneHead, laneRecord);
    if ((legacy || provider) && receipt.result === 'quarantined')
      return /^[a-f0-9]{64}$/u.test(receipt.cleanupPlanDigest ?? '')
        && Boolean(observeRetainedQuarantineEvidence(root, ref, laneHead, receipt.cleanupPlanDigest, { canonicalRef }));
    if (legacy) return false;
    if (receipt?.result !== 'removed-clean') return !provider && observeRetainedWorktreeQuarantine(root, ref, laneHead, receipt, canonicalRef);
    const { receiptDigest, ...payload } = receipt;
    return (provider || receiptDigest === governanceDigest(payload) && receipt.worktreeRemoved === true
      && receipt.registrationRemoved === true && receipt.branchRetained === true && receipt.objectsRetained === true
      && receipt.removalMode === 'git-worktree-remove-no-force' && receipt.bytesDeleted === true
      && receipt.branchRefsMutated === false && receipt.objectDatabaseMutated === false)
      && receipt.targetPath === laneRecord?.worktree && receipt.expectedBranch === ref && receipt.expectedHeadRevision === laneHead
      && receipt.profileDigest === profile.profileDigest && profile.cleanup?.worktreeProjection === 'remove-clean'
      && headSha(`refs/heads/${ref}`, root) === laneHead
      && !worktrees(root).some(row => row.path === receipt.targetPath || row.branch === ref)
      && !lstatSync(receipt.targetPath, { throwIfNoEntry: false }) && cleanRemovalRevisionMatches(root, receipt.canonicalRevision, profile);
  } catch { return false; }
}
function withApplicability(findings, changeClass) {
  const table = APPLICABILITY[changeClass] ?? {};
  return findings.map(item => { const entry = table[item.code]; return entry
    ? { ...item, applicableToChangeClass: { applicable: false, changeClass, reason: entry.reason } }
    : { ...item, applicableToChangeClass: { applicable: true, changeClass } }; });
}
function deployBound(root, revision) {
  const bytes = revision ? committed(root, revision, '.agentic-os-flight.json') : null;
  try { const value = bytes ? JSON.parse(bytes) : null; return Boolean(value) && [...value.operations ?? [], ...(value.checks ?? []).flatMap(item => item?.operations ?? [])].includes('production-activation'); } catch { return false; }
}
const enrollFail = (code, owner, action, extra = {}) => ({ authorityRepository: extra.authorityRepository ?? null, localPolicyCandidate: false, files: extra.files ?? {}, findings: [finding(code, owner, action)] });
function trustedAuthoritySource(targetRoot, targetRevision, repository, requestedRoot) { requestedRoot ??= process.env.AGENTIC_OS_AUTHORITY_ROOT ?? null; if (requestedRoot === null) return { root: targetRoot, revision: targetRevision, repository }; try { const root = realpathSync(requestedRoot), trusted = trustedRepositoryProfile(root), profile = trusted.profile, branch = /^refs\/heads\/([^/]+)$/u.exec(profile?.canonical?.localRef ?? '')?.[1], local = branch ? headSha(profile.canonical.localRef, root) : null;
  const current = isAbsolute(requestedRoot) && realpathSync(repoRoot(root)) === root && Boolean(branch) && profile.repository === trusted.trust.repository && currentBranch(root) === branch && local === trusted.revision && headSha(profile.canonical.remoteRef, root) === local && observeGit(['status', '--porcelain', '--untracked-files=all'], { cwd: root }) === ''; return current ? { root, revision: local, repository: profile.repository } : null; } catch { return null; } }
function enrollment(root, revision, repository, authorityRoot = null) { const source = trustedAuthoritySource(root, revision, repository, authorityRoot); if (!source) return enrollFail('authority-root-untrusted', 'authority-operator', 'Use an absolute trusted canonical authority checkout whose protected branch matches its remote-tracking ref and has no local changes.');
  const cache = new Map(); let cachedBytes = 0, readPolicy = (path) => { const key = `${source.revision}\0${path}`; if (cache.has(key)) return cache.get(key); const value = committed(source.root, source.revision, path), bytes = value === null ? 0 : Buffer.byteLength(value, 'utf8'); if (cache.size < 4 && bytes <= 64 * 1024 && cachedBytes + bytes <= 128 * 1024) { cache.set(key, value); cachedBytes += bytes; } return value; }, transitionBytes = readPolicy(TRANSITION_POLICY);
  if (transitionBytes === null) return enrollFail('authority-repository-unresolved', 'authority-operator', 'Identify an approved authority repository whose committed policy selects this target; local target files are not required.');
  let transition;
  try { transition = validateGitHubTransitionPolicy(JSON.parse(transitionBytes)); if (!transition.targetRepositories.includes(repository)) throw new Error('target not selected'); }
  catch { return enrollFail('transition-policy-invalid-or-target-unselected', 'authority-operator', 'Review the committed authority policy and target identity.'); }
  if (transition.authorityRepository !== source.repository) return enrollFail('external-authority-unverified', 'authority-operator', 'Verify that the selected authority repository identity matches the trusted policy root.', { authorityRepository: transition.authorityRepository });
  const files = [AUTHORITY_POLICY, TRANSITION_POLICY, AUTHORITY_WORKFLOW, TRANSITION_WORKFLOW];
  const present = Object.fromEntries(files.map((path) => [path, readPolicy(path) !== null]));
  const findings = files.filter((path) => !present[path]).map((path) => finding('enrollment-file-missing', 'repository-author', 'Enroll the reviewed authority or transition workflow through protected source integration.'));
  if (present[AUTHORITY_POLICY]) try { const candidate = JSON.parse(readPolicy(AUTHORITY_POLICY));
    if (typeof candidate.targetRepositoryPrefix !== 'string' || !repository.startsWith(candidate.targetRepositoryPrefix) || candidate.workflowPath !== AUTHORITY_WORKFLOW) throw new Error('target not selected');
  } catch { findings.push(finding('authority-policy-invalid-or-target-unselected', 'repository-author', 'Review the committed policy and target identity.')); }
  if (transition.workflowPath !== TRANSITION_WORKFLOW) findings.push(finding('transition-workflow-mismatch', 'authority-operator', 'Align the committed transition policy and workflow path.'));
  return { authorityRepository: source.repository, authorityRoot: source.root, authorityRevision: source.revision, files: present, localPolicyCandidate: findings.length === 0, findings };
}
export function deriveCloseoutVerdict({ sourceIntegrated, sourceSuperseded = false, sourceAbandoned = false, canonicalCurrent, laneMounted, laneClean, laneHead, quarantineProfile, quarantineObserved, cleanupDisposition = 'quarantined', reservationReleased = false, preservationObserved = false, preservationDisposition = 'successor-preserved', recoveryDispositionSatisfied = false, lossDispositionVerified = false, providerClaimObserved = false, retirementReceiptVerified = false, branchDisposition = null, deployBound: deploy, deliveryDisposition = null, deliveryDispositionInvalid = false, changeClass = 'unknown', noSourceChanges = false, localPolicyCandidate, findingCodes, lineagePredecessorRef = null, ref = null }) {
  const has = code => findingCodes.includes(code), blocked = has('lane-ref-missing') || has('lane-dirty') || has('lane-dirty-state-unknown') || has('provider-retirement-receipt-invalid');
  const laneDisposition = blocked ? 'blocked' : sourceAbandoned ? 'abandoned' : sourceSuperseded ? 'superseded' : lossDispositionVerified ? 'current-quarantine-discard-acknowledged' : recoveryDispositionSatisfied ? 'retained-unrecoverable-accepted' : preservationObserved ? preservationDisposition : quarantineObserved ? cleanupDisposition : reservationReleased ? 'released' : quarantineProfile && laneMounted ? 'awaiting-cleanup' : !quarantineProfile && laneMounted ? 'retained' : laneHead && !laneMounted ? 'unmounted' : 'blocked';
  const cleanupSatisfied = !blocked && !laneMounted && (reservationReleased || quarantineObserved === true || lossDispositionVerified === true), preservationSatisfied = preservationObserved === true, retirementSatisfied = retirementReceiptVerified === true, authoredBytesAccountedFor = reservationReleased || (laneMounted && laneClean === true) || cleanupSatisfied || preservationSatisfied || recoveryDispositionSatisfied || lossDispositionVerified;
  const sourceSatisfied = sourceIntegrated || sourceSuperseded || sourceAbandoned, sourceComplete = sourceSatisfied && canonicalCurrent && authoredBytesAccountedFor && !blocked, retentionState = blocked ? 'blocked' : reservationReleased ? 'not-required' : quarantineObserved ? cleanupDisposition : lossDispositionVerified ? 'discarded-with-ack' : recoveryDispositionSatisfied ? 'accepted-recovery' : preservationSatisfied ? 'preserved' : laneMounted && laneClean === true && !quarantineProfile ? 'retained' : quarantineProfile && laneMounted ? 'cleanup-pending' : 'not-required', missionComplete = sourceComplete && (!quarantineProfile || cleanupSatisfied || preservationSatisfied || recoveryDispositionSatisfied || lossDispositionVerified), sourceState = blocked ? 'blocked' : sourceComplete ? 'source_complete' : 'continuable', missionState = blocked ? 'blocked' : missionComplete ? 'source_complete' : 'continuable';
  const residueDisposition = blocked ? 'blocked' : cleanupSatisfied || preservationSatisfied || recoveryDispositionSatisfied || lossDispositionVerified || reservationReleased ? 'none' : quarantineProfile && laneMounted ? 'stale-mounted' : !quarantineProfile && laneMounted ? 'deliberate-retained' : quarantineProfile && laneHead ? 'stale-unmounted' : laneHead ? 'retained-unmounted' : 'none';
  const noDeliveryRequired = noSourceChanges && changeClass === 'empty' && !deliveryDispositionInvalid, deliveryPending = sourceComplete && deploy && !noDeliveryRequired && !deliveryDisposition, assessDeliveryScope = deliveryPending && changeClass === 'docs-only', deliveryState = deploy !== true ? 'not-required' : deliveryDispositionInvalid ? 'invalid' : noDeliveryRequired ? 'not-required' : !deliveryDisposition ? assessDeliveryScope ? 'scope-pending' : 'pending' : deliveryDisposition.disposition;
  const retirementBound = providerClaimObserved || retirementReceiptVerified;
  const completionScope = retirementBound ? deploy === true ? 'delivery-and-retirement-bound' : 'retirement-bound' : noDeliveryRequired ? 'source-only' : deploy === true ? 'delivery-bound' : sourceSuperseded ? 'supersession-bound' : sourceAbandoned ? 'abandonment-bound' : 'source-only';
  const next = has('lane-dirty-state-unknown') ? ['resolve-unknown-lane-bytes', 'lane-owner', 'Recover and verify the missing worktree bytes, or record an explicit owner disposition before closeout.']
    : has('lane-dirty') ? ['preserve-lane-bytes', 'lane-owner', 'Preserve and resolve authored or untracked bytes before cleanup planning.']
    : has('lane-ref-missing') ? ['recover-lane-ref', 'lane-owner', 'Recover the exact local lane ref before completion.']
    : has('predecessor-integration-not-classified') ? lineagePredecessorRef ? ['reap-predecessor', 'review-owner', `npm run reap -- --ref=${lineagePredecessorRef}`] : ['repair-successor-lineage', 'lane-owner', 'Repair the malformed successor lineage before closeout.']
    : has('integration-not-classified') ? ['reap', 'review-owner', 'npm run reap -- --ref=<lane>'] : laneDisposition === 'awaiting-cleanup' && localPolicyCandidate ? has('provider-authority-unverified') ? ['local-recovery-cleanup', 'cleanup-operator', 'git config --local agentic-os.userCleanup quarantine-recovery && node bin/agentic-os.mjs cleanup auto --ref=<lane>'] : ['completion-close', 'authority-operator', 'npm run completion:scaffold -- --ref=<lane>']
    : laneDisposition === 'awaiting-cleanup' ? ['release-common-complete', 'cleanup-operator', 'npm run release:common -- complete --ref=<lane>'] : has('canonical-not-current-clean') ? ['canonical-sync-plan', 'repository-operator', 'npm run sync:canonical -- plan'] : sourceComplete && deliveryDispositionInvalid ? ['repair-delivery-disposition', 'product-owner', 'Correct the committed product delivery disposition so its exact lane, candidate and evidence bindings validate.']
    : assessDeliveryScope ? ['assess-delivery-scope', 'product-owner', 'Check whether the exact documentation paths enter a deployed surface; retain product evidence before closing or deploying.'] : sourceComplete && retirementBound && !retirementSatisfied ? ['verify-preservation-retirement', 'authority-operator', 'Bind the exact integration and record-only retirement receipts with --integration-receipt and --retirement-receipt.']
    : deliveryPending ? ['deploy-workflow', 'product-owner', 'Follow guides/DEPLOY-WORKFLOW.md and record exact Dev, Prod and Runtime delivery evidence before closeout.'] : sourceComplete && !cleanupSatisfied ? ['workspace-cleanup', 'cleanup-operator', residueDisposition.startsWith('stale-') && ref ? `node bin/agentic-os.mjs cleanup auto --ref=${ref}` : 'Stop writers, unmount this exact lane with its authorized cleanup bundle, and retain the cleanup receipt.'] : null;
  return Object.freeze({ schema: 'agentic-os/closeout-verdict/v1', observationOnly: true, authorizesEffects: false, sourceIntegrated: sourceIntegrated === true, sourceSuperseded: sourceSuperseded === true, sourceAbandoned: sourceAbandoned === true, sourceDisposition: sourceIntegrated ? 'integrated' : sourceSuperseded ? 'superseded' : sourceAbandoned ? 'abandoned' : 'open', canonicalCurrent: canonicalCurrent === true, laneDisposition, residueDisposition, cleanupSatisfied, sourceState, missionState, retentionState, deliveryState, preservationSatisfied, lossDispositionVerified, providerClaimObserved: providerClaimObserved === true, retirementSatisfied, branchDisposition, completionScope, deployBinding: Object.freeze({ present: deploy === true, operation: deploy ? 'production-activation' : null }), deliveryDisposition: deliveryDisposition ? Object.freeze({ disposition: deliveryDisposition.disposition, receiptDigest: deliveryDisposition.receiptDigest, setDigest: deliveryDisposition.setDigest }) : null, adlcState: blocked ? 'blocked' : sourceComplete && retirementBound && !retirementSatisfied ? 'retirement_pending' : assessDeliveryScope ? 'delivery_scope_pending' : deliveryPending ? 'delivery_pending' : sourceComplete && !cleanupSatisfied ? 'cleanup_pending' : sourceComplete ? 'complete' : 'continuable', nextAction: next ? Object.freeze({ id: next[0], owner: next[1], command: next[2] }) : null });
}
export function inspectCompletionStatus(root, ref, policy, profile, { successor = null, preservationReceipt = null, cleanupReceipt = null, integrationReceipt = null, retirementReceipt = null, retirementReceiptError = null, authorityRoot = null, allowUntrackedCanonical = false } = {}) {
  if (!isLaneRef(ref)) throw Object.assign(new TypeError('completion requires an exact lane ref'), { reason: 'blocked-invalid-lane-ref' });
  if (currentBranch(root) !== policy.protectedBranch) throw Object.assign(new Error('completion status runs from the canonical checkout'), { reason: 'blocked-canonical-required' });
  const canonical = headSha(profile.canonical.localRef, root), tracking = headSha(profile.canonical.remoteRef, root), canonicalClean = read(root, ['status', '--porcelain', `--untracked-files=${allowUntrackedCanonical ? 'no' : 'all'}`]) === '';
  const registrations = worktrees(root), lane = registrations.find(entry => entry.branch === ref) ?? null,
    laneHead = headSha(`refs/heads/${ref}`, root), laneRecord = getLaneRecord(ref, root), lineage = successorLineage(laneRecord), branchDisposition = observeBranchDisposition(root, ref, laneHead, profile);
  const lanePath = lane?.path ?? null, laneMounted = lanePath !== null, laneClean = laneMounted ? read(lanePath, ['status', '--porcelain', '--untracked-files=all']) === '' : null, recoveryDisposition = laneRecord?.recovery?.disposition, retainedPath = (() => { try { return realpathSync(laneRecord?.worktree); } catch { return null; } })(), retainedRegistration = registrations.find(entry => entry.path === retainedPath) ?? null, retainedHead = retainedRegistration ? headSha('HEAD', retainedRegistration.path) : null, retainedClean = Boolean(retainedRegistration && read(retainedRegistration.path, ['status', '--porcelain', '--untracked-files=all']) === ''), retainedCheckout = retainedRegistration ? { path: retainedRegistration.path, branch: retainedRegistration.branch, head: retainedHead, clean: retainedClean } : null;
  const abandonmentReceipt = laneHead && !laneMounted ? observeUnpublishedLaneAbandonment(root, ref, laneHead, laneRecord, profile) : null;
  const quarantineProfile = quarantines(profile), quarantineObserved = Boolean(laneHead) && !laneMounted
    && (Boolean(abandonmentReceipt) || cleanupObserved(root, ref, laneHead, laneRecord, cleanupReceipt, profile)), cleanupDisposition = cleanupReceipt?.result === 'removed-clean' ? 'removed-clean' : 'quarantined', discardedEvidence = Boolean(laneHead) && !laneMounted && cleanupReceipt?.schema === 'agentic-os/quarantine-retirement-receipt/v2' ? observeDiscardedQuarantineEvidence(root, ref, laneHead, cleanupReceipt.coordinate, { originalReceipt: cleanupReceipt }) : null;
  const reservationReleased = laneRecord?.state === 'integrated' && Array.isArray(laneRecord?.writePaths) && laneRecord.writePaths.length === 0;
  const acceptedMissingBytes = Boolean((retainedClean || quarantineObserved) && recoveryDisposition?.outcome === 'unrecoverable-accepted' && recoveryDisposition.ref === ref && recoveryDisposition.head === laneHead && recoveryDisposition.worktree === laneRecord?.worktree && recoveryDisposition.preserveCheckout === true && recoveryDisposition.preserveRef === true && recoveryDisposition.cleanupAuthorized === false && recoveryDisposition.deploymentAuthorized === false);
  const preservation = preservationReceipt ? verifySuccessorPreservation(root, preservationReceipt, { localOnly: true }) : null;
  const lossDispositionVerified = preservation?.disposition === 'current-quarantine-discard-acknowledged' || Boolean(discardedEvidence), lossDispositionReceiptDigest = preservation?.receiptDigest ?? (discardedEvidence ? cleanupReceipt.receiptDigest : null);
  const unknownDirtyState = laneRecord?.recovery?.dirtyState === 'unobservable-at-missing-path'
    && !acceptedMissingBytes && !lossDispositionVerified;
  if (preservation && ((laneMounted && preservation.disposition !== 'standalone-lane-retained')
    || (preservation.adoption.schema === 'agentic-os/same-head-lane-retention-adoption/v1' ? (![preservation.adoption.reviewedRef, preservation.adoption.retainedRef].includes(ref) || preservation.adoption.headRevision !== laneHead)
      : (preservation.adoption.predecessorRef ?? preservation.adoption.targetRef) !== ref || (preservation.adoption.predecessorHead ?? preservation.adoption.targetHead) !== laneHead))) throw new TypeError('preservation does not bind this lane');
  successor ??= preservation?.adoption.predecessorRef ? { ...preservation.adoption, reviewedHead: preservation.adoption.successorHead,
    predecessorHead: preservation.adoption.predecessorHead, replacedPaths: preservation.adoption.replacedPaths } : null;
  const carriedIntegration = preservation?.retention?.originalReceipt, providerIntegrationReceipt = integrationReceipt ?? (carriedIntegration?.requestedTransition === 'integrate' ? carriedIntegration : null);
  let integrationReceiptBinding = null, retirementReceiptBinding = null;
  if (retirementReceipt !== null && providerIntegrationReceipt === null) retirementReceiptError ??= 'receipt-pair-required';
  if (providerIntegrationReceipt !== null && !retirementReceiptError) try {
    const reviewLocator = retirementReviewLocator(profile.repository, laneRecord, preservation);
    if (retirementReceipt !== null) retirementReceiptBinding = bindRetirementOperationReceipts(providerIntegrationReceipt, retirementReceipt, {
      repository: profile.repository, reviewLocator, preservationReceipt: preservation,
    });
    else integrationReceiptBinding = bindIntegrationOperationReceipt(providerIntegrationReceipt, {
      repository: profile.repository, reviewLocator,
    });
    const integratedRevision = retirementReceiptBinding?.integratedRevision ?? integrationReceiptBinding?.integratedRevision;
    if (!tracking || !isAncestor(integratedRevision, tracking, root))
      throw new TypeError('retirement merge is not retained by current canonical source');
  } catch { retirementReceiptError = 'retirement-receipt-binding-invalid'; }
  const direct = laneHead && tracking ? integrationProof(tracking, laneHead, { cwd: root }) : null;
  const historical = !direct && successor && laneHead === successor.predecessorHead
    && tracking && read(root, ['merge-base', '--is-ancestor', successor.merge, tracking]) === ''
    ? successorIntegrationProof(successor.merge, laneHead, successor.reviewedHead,
      successor.replacedPaths, { cwd: root }) : null;
  const predecessorRetained = Boolean(lineage && lineage !== false && laneHead && isAncestor(lineage.predecessorHead, laneHead, root)), predecessorIntegration = lineage && lineage !== false && tracking && !predecessorRetained ? integrationProof(tracking, lineage.predecessorHead, { cwd: root }) ?? (successor?.predecessorRef === lineage.predecessorRef && successor?.predecessorHead === lineage.predecessorHead && read(root, ['merge-base', '--is-ancestor', successor.merge, tracking]) === '' ? successorIntegrationProof(successor.merge, lineage.predecessorHead, successor.reviewedHead, successor.replacedPaths, { cwd: root }) : null) : null, unverifiedLineage = lineage === false || lineage !== null && !predecessorRetained && !predecessorIntegration, projection = unverifiedLineage ? null : direct ?? historical;
  const supersession = sourceSupersessionReceipt(root, ref, profile, laneHead, laneRecord), sourceSuperseded = Boolean(!projection && lineage === null && supersession.receipt && laneMounted && laneClean === true && lanePath === laneRecord?.worktree), sourceAbandoned = Boolean(!projection && !sourceSuperseded && abandonmentReceipt);
  const changeClass = classifyChangeClass(root, ref, policy.protectedBranch, profile.canonical.remoteRef),
    noSourceChanges = changeClass === 'empty' && laneRecord?.base === profile.canonical.remoteRef && laneRecord.baseSha === laneHead;
  const dispositionBytes = canonical ? committed(root, canonical, DELIVERY_DISPOSITION_SET_PATH) : null;
  let deliveryDisposition = null, deliveryDispositionError = null;
  if (dispositionBytes !== null) try {
    const paths = laneHead && lanePaths(root, policy.protectedBranch, ref, laneHead, profile.canonical.remoteRef);
    if (!paths) throw Object.assign(new Error('lane paths unavailable'), { reason: 'blocked-delivery-disposition-lane-paths' });
    const set = JSON.parse(dispositionBytes), expected = { repository: profile.repository, ref, laneHead, paths, changeClass, deployBound: revision => deployBound(root, revision), candidateIsCurrent: revision => Boolean(canonical && isAncestor(revision, canonical, root)), laneIntegratedAtCandidate: (revision, head) => Boolean(integrationProof(revision, head, { cwd: root })), readEvidence: path => committed(root, canonical, path), sha256 };
    deliveryDisposition = validateDeliveryDispositionSet(set, expected);
    if (changeClass === 'control-ledger-only' && !deliveryDisposition) {
      const proof = set.dispositions.find(row => controlLedgerProof(row) && JSON.stringify(row.paths) === JSON.stringify([DELIVERY_DISPOSITION_SET_PATH])), proofPaths = proof && lanePaths(root, policy.protectedBranch, proof.ref, proof.laneHead, profile.canonical.remoteRef), inherited = proof && validateDeliveryDispositionSet(set, { ...expected, ref: proof.ref, laneHead: proof.laneHead, paths: proofPaths });
      if (inherited) deliveryDisposition = Object.freeze({ ...inherited, ref, laneHead, paths, scopeRule: 'exact-control-ledger-artifact-exclusion', evidenceForRef: proof.ref });
    }
    if (deliveryDisposition && ((changeClass === 'control-ledger-only' || changeClass === 'delivery-evidence-only') && (deliveryDisposition.disposition !== 'no-deploy' || !controlLedgerProof(deliveryDisposition)))) throw Object.assign(new TypeError('delivery evidence no-deploy proof is incomplete'), { reason: `blocked-delivery-disposition-${changeClass === 'control-ledger-only' ? 'control-ledger' : 'evidence'}-exclusion-proof` });
  } catch (error) { deliveryDispositionError = error?.reason ?? 'blocked-delivery-disposition-invalid'; }
  const findings = [];
  if (!canonical || !tracking || canonical !== tracking || !canonicalClean) findings.push(finding('canonical-not-current-clean', 'repository-operator', 'Fetch and use the separately governed canonical synchronization workflow; preserve local bytes.'));
  if (!laneHead) findings.push(finding('lane-ref-missing', 'lane-owner', 'Recover the exact local lane ref before completion.'));
  else if (!laneMounted && !quarantineObserved && !reservationReleased && !preservation && !acceptedMissingBytes && !lossDispositionVerified && !sourceAbandoned) findings.push(finding('lane-registration-detached', 'lane-owner', 'Rebind the exact lane worktree path before cleanup planning.'));
  else if ((laneMounted && !laneClean) || (retainedCheckout && !retainedClean)) findings.push(finding('lane-dirty', 'lane-owner', 'Preserve and resolve authored or untracked bytes before cleanup planning.'));
  if (unknownDirtyState) findings.push(finding('lane-dirty-state-unknown', 'lane-owner', 'The worktree was reconstructed from the retained ref; recover or explicitly disposition bytes that may have existed only in the missing checkout.'));
  if (laneHead && !projection && !sourceSuperseded && !sourceAbandoned) findings.push(finding('integration-not-classified', 'review-owner', 'Run reap for this ref and complete the protected PR; a local match is not merge authority.'));
  if (supersession.error) findings.push(finding('source-supersession-receipt-invalid', 'lane-owner', 'Reconcile the exact supersession receipt with the unchanged lane, profile, and successor evidence.'));
  if (unverifiedLineage) findings.push(finding('predecessor-integration-not-classified', 'review-owner', lineage && lineage !== false ? `Run reap for predecessor ${lineage.predecessorRef}; the current successor's own integration does not prove that source content was retained.` : 'Repair the malformed successor lineage before closeout.'));
  const enrolled = canonical ? enrollment(root, canonical, profile.repository, authorityRoot) : null;
  if (enrolled) findings.push(...enrolled.findings);
  if (quarantineProfile && !quarantineObserved && !reservationReleased && !preservation && !acceptedMissingBytes && !lossDispositionVerified && enrolled?.localPolicyCandidate) findings.push(finding('provider-authority-unverified', 'authority-operator', 'Follow CLEANUP-AUTHORITY.md: bind the exact PR, checks, protection, issuance, integration and retirement winners.'));
  if (quarantineProfile && !quarantineObserved && !reservationReleased && !preservation && !acceptedMissingBytes && !lossDispositionVerified) findings.push(finding('cleanup-receipt-unverified', 'cleanup-operator', 'After live winner replay, assess and execute only the authorized exact quarantine plan.'));
  if (retirementReceiptError) findings.push(finding('provider-retirement-receipt-invalid', 'authority-operator',
    'Supply a valid integrate/retire receipt pair bound to this lane and its current merge.'));
  const providerClaimObserved = Boolean(integrationReceiptBinding || retirementReceiptBinding);
  if (deliveryDispositionError) findings.push(finding('delivery-disposition-invalid', 'product-owner',
    `Repair the exact committed delivery disposition (${deliveryDispositionError}); it must bind this lane, candidate, and committed evidence.`));
  const classifiedFindings = withApplicability(findings, changeClass);
  const closeout = deriveCloseoutVerdict({ sourceIntegrated: Boolean(projection), sourceSuperseded, sourceAbandoned, canonicalCurrent: Boolean(canonical && tracking && canonical === tracking && canonicalClean), laneMounted, laneClean, laneHead: Boolean(laneHead), quarantineProfile, quarantineObserved, cleanupDisposition, reservationReleased, preservationObserved: Boolean(preservation && !lossDispositionVerified), preservationDisposition: preservation?.disposition, recoveryDispositionSatisfied: acceptedMissingBytes, lossDispositionVerified, providerClaimObserved, retirementReceiptVerified: Boolean(retirementReceiptBinding), branchDisposition, deployBound: deployBound(root, canonical), deliveryDisposition, deliveryDispositionInvalid: Boolean(deliveryDispositionError), changeClass, noSourceChanges, localPolicyCandidate: enrolled?.localPolicyCandidate === true, findingCodes: classifiedFindings.map((item) => item.code), lineagePredecessorRef: lineage && lineage !== false ? lineage.predecessorRef : null, ref });
  return { schema: 'agentic-os/completion-status/v1', observationOnly: true, grantsAuthority: false, authorizesEffects: false, providerVerified: false, cleanupVerified: quarantineObserved, sourceSuperseded, sourceAbandoned, abandonment: sourceAbandoned ? { disposition: 'abandoned', receiptDigest: abandonmentReceipt.receiptDigest, sourceIntegrated: false, sourceSuperseded: false, archivePrivate: abandonmentReceipt.archivePrivate, archiveArchived: abandonmentReceipt.archiveArchived, branchRefsMutated: false, objectDatabaseMutated: false } : null, supersession: sourceSuperseded ? { disposition: 'superseded', receiptDigest: supersession.receipt.receiptDigest, sourceIntegrated: false, providerAuthority: false, claimRetired: false, profileDigest: supersession.receipt.profileDigest, reason: supersession.receipt.reason, successor: supersession.receipt.successor } : null, preservationDispositionVerified: Boolean(preservation && !lossDispositionVerified), lossDispositionVerified, retirementReceiptBinding, retirementReceiptError,
    deliveryDisposition, deliveryDispositionError,
    preservationSatisfied: Boolean(preservation && !lossDispositionVerified), recoveryDispositionSatisfied: acceptedMissingBytes, lossDispositionReceiptDigest, preservationReceiptDigest: preservation && !lossDispositionVerified ? preservation.receiptDigest : null, ref, repository: profile.repository, profileDigest: profile.profileDigest, changeClass, canonicalRevision: canonical, remoteTrackingRevision: tracking, canonicalClean, lane: { path: lanePath, mounted: laneMounted, head: laneHead, clean: laneClean, retainedCheckout, dirtyState: lossDispositionVerified ? 'prior-recovery-bytes-discarded' : acceptedMissingBytes ? 'unrecoverable-accepted' : unknownDirtyState ? 'unobservable-at-missing-path' : laneMounted ? laneClean ? 'clean' : 'dirty' : 'unobserved', recoveryDisposition: acceptedMissingBytes ? recoveryDisposition : null }, lineage: lineage === false ? { valid: false, predecessorRef: null, predecessorHead: null, retainedBySuccessor: false, integrated: false } : lineage ? { valid: true, predecessorRef: lineage.predecessorRef, predecessorHead: lineage.predecessorHead, retainedBySuccessor: predecessorRetained, integrated: Boolean(predecessorIntegration || predecessorRetained && direct) } : null, integration: projection ? { kind: projection.kind, pathCount: projection.pathCount ?? null, ...(historical ? { reviewedHead: historical.reviewedHead, merge: historical.merge, replacements: historical.replacements.map(row => row.path) } : {}) } : null, enrollment: enrolled ? { authorityRepository: enrolled.authorityRepository, authorityRoot: enrolled.authorityRoot ?? null, authorityRevision: enrolled.authorityRevision ?? null, files: enrolled.files, localPolicyCandidate: enrolled.localPolicyCandidate } : null, closeout, findings: classifiedFindings };
}
export function runCompletionStatus(root, ref, policy, profile, out = console.log, { preservationPath = null, cleanupReceiptPath = null, integrationReceiptPath = null, retirementReceiptPath = null, authorityRoot = null } = {}) {
  const preservationReceipt = preservationPath ? readUserCleanupJson(preservationPath, 'preservation-receipt') : null, cleanupReceipt = cleanupReceiptPath ? readUserCleanupJson(cleanupReceiptPath, 'cleanup-receipt') : null;
  let integrationReceipt = null, retirementReceipt = null, retirementReceiptError = null;
  if (retirementReceiptPath && !integrationReceiptPath && preservationReceipt?.retention?.originalReceipt?.requestedTransition !== 'integrate') retirementReceiptError = 'receipt-pair-required';
  try { if (integrationReceiptPath) integrationReceipt = readUserCleanupJson(integrationReceiptPath, 'integration-operation-receipt');
    if (retirementReceiptPath) retirementReceipt = readUserCleanupJson(retirementReceiptPath, 'retirement-operation-receipt');
  } catch { retirementReceiptError = 'receipt-file-unreadable'; }
  out(JSON.stringify(inspectCompletionStatus(root, ref, policy, profile,
    { preservationReceipt, cleanupReceipt, integrationReceipt, retirementReceipt, retirementReceiptError, authorityRoot })));
  return 0;
}

const PREFLIGHT_DEPTH = 3, PREFLIGHT_ENTRY_LIMIT = 8192;
function preflightError(reason, message) { return Object.assign(new Error(message), { reason: `blocked-worktree-preflight-${reason}` }); }
function discoverWorktrees(root) {
  const candidates = [], warnings = { symlinksSkipped: 0, depthLimitedPaths: [], unreadablePaths: [] }; let entriesSeen = 0;
  function visit(directory, depth) {
    const marker = lstatSync(join(directory, '.git'), { throwIfNoEntry: false });
    if (marker) { candidates.push({ path: directory, marker }); return; }
    if (depth >= PREFLIGHT_DEPTH) { warnings.depthLimitedPaths.push(directory); return; }
    let entries;
    try { entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)); }
    catch (error) { warnings.unreadablePaths.push({ path: directory, reason: error.code ?? 'directory-read-failed' }); return; }
    entriesSeen += entries.length;
    if (entriesSeen > PREFLIGHT_ENTRY_LIMIT) throw preflightError('entry-budget', `scan exceeds ${PREFLIGHT_ENTRY_LIMIT} directory entries`);
    for (const entry of entries) {
      if (entry.isSymbolicLink()) { warnings.symlinksSkipped += 1; continue; }
      if (entry.isDirectory()) visit(join(directory, entry.name), depth + 1);
    }
  }
  visit(root, 0);
  if (candidates.length > LANE_BRANCH_LIMIT)
    throw preflightError('candidate-budget', `scan exceeds ${LANE_BRANCH_LIMIT} candidate paths`);
  return { candidates, warnings };
}
function blockedPreflightRow(path, reason, message, details = {}) {
  return { path, status: 'blocked', reason, message, ...details };
}
function worktreeContext(path) {
  const root = repoRoot(path), key = realpathSync(commonDir(root)), registrations = worktrees(root),
    observed = trustedRepositoryProfile(root), profile = observed.profile;
  if (!profile) throw preflightError('profile-missing', 'trusted repository profile is unavailable');
  const policy = providerPolicy(profile), canonical = registrations.find(row => row.branch === policy.protectedBranch && !row.detached);
  if (!canonical) throw preflightError('canonical-missing', 'trusted canonical worktree is not registered');
  const canonicalRoot = realpathSync(canonical.path), canonicalProfile = trustedRepositoryProfile(canonicalRoot).profile;
  if (!canonicalProfile || canonicalProfile.repository !== profile.repository
    || canonicalProfile.profileDigest !== profile.profileDigest)
    throw preflightError('profile-drift', 'lane and canonical trusted profiles differ');
  return { key, root: canonicalRoot, profile: canonicalProfile, policy, registrations };
}
export function inspectWorktreeCompletionRoot(worktreesRoot) {
  if (typeof worktreesRoot !== 'string' || !isAbsolute(worktreesRoot))
    throw preflightError('root', 'worktrees root must be an absolute path');
  const root = resolve(worktreesRoot), stat = lstatSync(root, { throwIfNoEntry: false });
  if (!stat?.isDirectory() || stat.isSymbolicLink() || realpathSync(root) !== root)
    throw preflightError('root', 'worktrees root must be an existing direct directory without symlinks');
  if (lstatSync(join(root, '.git'), { throwIfNoEntry: false }))
    throw preflightError('root-is-repository', 'pass a directory containing worktrees, not a repository checkout');
  const { candidates, warnings } = discoverWorktrees(root), contexts = new Map(), rows = [];
  for (const candidate of candidates) {
    const path = candidate.path;
    if (candidate.marker.isSymbolicLink() || !(candidate.marker.isFile() || candidate.marker.isDirectory())) {
      rows.push(blockedPreflightRow(path, 'git-marker-unsafe', 'worktree Git marker is not a regular file or directory')); continue;
    }
    try {
      if (realpathSync(path) !== path || !relative(root, path) || relative(root, path).startsWith(`..${sep}`))
        throw preflightError('path-identity', 'candidate path escapes the requested root');
      repoRoot(path);
      const common = realpathSync(commonDir(path)), branch = currentBranch(path), head = headSha('HEAD', path);
      if (!branch || !head) { rows.push(blockedPreflightRow(path, 'detached-worktree', 'candidate has no attached branch and commit', { head })); continue; }
      if (!isLaneRef(branch)) { rows.push({ path, branch, head, status: 'not-lane', reason: 'branch-not-agent-lane' }); continue; }
      if (!contexts.has(common)) {
        try { contexts.set(common, { value: worktreeContext(path) }); }
        catch (error) { contexts.set(common, { error: { reason: error.reason ?? 'repository-observation-failed', message: error.message } }); }
      }
      const cached = contexts.get(common);
      if (cached.error) { rows.push(blockedPreflightRow(path, cached.error.reason, cached.error.message, { branch, head })); continue; }
      const context = cached.value;
      const registered = context.registrations.some(row => row.branch === branch && row.path === path && !row.detached);
      if (!registered) { rows.push(blockedPreflightRow(path, 'worktree-unregistered', 'candidate is not an exact registered worktree', { branch, head })); continue; }
      try {
        const report = inspectCompletionStatus(context.root, branch, context.policy, context.profile), closeout = report.closeout;
        rows.push({ path, repository: report.repository, profileDigest: report.profileDigest,
          ref: branch, head, canonicalRevision: report.canonicalRevision,
          remoteTrackingRevision: report.remoteTrackingRevision, status: closeout.adlcState,
          changeClass: report.changeClass, sourceIntegrated: closeout.sourceIntegrated,
          canonicalCurrent: closeout.canonicalCurrent, completionScope: closeout.completionScope,
          sourceState: closeout.sourceState, deliveryState: closeout.deliveryState, retentionState: closeout.retentionState,
          cleanupSatisfied: closeout.cleanupSatisfied, residueDisposition: closeout.residueDisposition,
          blockers: report.findings.filter(item => item.applicable !== false).map(item => item.code), nextAction: closeout.nextAction });
      } catch (error) { rows.push(blockedPreflightRow(path, error.reason ?? 'completion-observation-failed', error.message, { branch, head })); }
    } catch (error) { rows.push(blockedPreflightRow(path, error.reason ?? 'repository-identity-invalid', error.message)); }
  }
  rows.sort((a, b) => a.path.localeCompare(b.path));
  const counts = { candidates: candidates.length,
    worktrees: rows.filter(row => row.ref || row.branch).length,
    registeredLanes: rows.filter(row => row.ref).length,
    complete: rows.filter(row => ['complete', 'source_complete'].includes(row.status)).length,
    blocked: rows.filter(row => row.status === 'blocked').length,
    continuable: rows.filter(row => row.status === 'continuable').length,
    nonLane: rows.filter(row => row.status === 'not-lane').length,
    unclassified: rows.filter(row => !row.ref && !row.branch).length };
  return { schema: 'agentic-os/worktree-completion-preflight/v1', observationOnly: true, authorizesEffects: false,
    providerCalls: 0, effectsApplied: false, worktreesRoot: root,
    scanComplete: warnings.depthLimitedPaths.length === 0 && warnings.unreadablePaths.length === 0,
    counts, scanWarnings: warnings, rows };
}
export function runWorktreeCompletionPreflight(worktreesRoot, out = console.log) {
  try { out(JSON.stringify(inspectWorktreeCompletionRoot(worktreesRoot))); return 0; }
  catch (error) { out(JSON.stringify({ schema: 'agentic-os/worktree-completion-preflight/v1', observationOnly: true,
    authorizesEffects: false, providerCalls: 0, effectsApplied: false,
    error: error.reason ?? 'blocked-worktree-preflight', message: error.message })); return 1; }
}

/** Summarize local closeout from the exact lane or its registered canonical checkout. */
export function runCloseoutSummary(root, ref, policy, profile, out = console.log) {
  if (!isLaneRef(ref)) throw Object.assign(new TypeError('closeout requires an exact lane ref'), { reason: 'blocked-invalid-lane-ref' });
  const invocationRoot = realpathSync(repoRoot(root)), invocationBranch = currentBranch(invocationRoot), expectedCommon = realpathSync(commonDir(invocationRoot));
  if (invocationBranch !== policy.protectedBranch && invocationBranch !== ref)
    throw Object.assign(new Error(`run closeout from canonical ${policy.protectedBranch} or the exact lane ${ref}`), { reason: 'blocked-closeout-invocation-branch' });
  const registrations = worktrees(invocationRoot), canonicalEntry = registrations.find(row => row.branch === policy.protectedBranch && !row.detached);
  if (!canonicalEntry) throw Object.assign(new Error('the registered canonical checkout is unavailable'), { reason: 'blocked-closeout-canonical-missing' });
  const canonicalRoot = realpathSync(canonicalEntry.path);
  if (canonicalRoot !== canonicalEntry.path || realpathSync(repoRoot(canonicalRoot)) !== canonicalRoot
    || realpathSync(commonDir(canonicalRoot)) !== expectedCommon || currentBranch(canonicalRoot) !== policy.protectedBranch)
    throw Object.assign(new Error('the canonical checkout identity changed during closeout observation'), { reason: 'blocked-closeout-canonical-identity' });
  if (invocationBranch === ref) {
    const laneEntry = registrations.find(row => row.branch === ref);
    if (!laneEntry || realpathSync(laneEntry.path) !== invocationRoot)
      throw Object.assign(new Error('the invoked worktree is not the registered exact lane'), { reason: 'blocked-closeout-lane-identity' });
  }
  const canonicalProfile = trustedRepositoryProfile(canonicalRoot).profile;
  if (!canonicalProfile || canonicalProfile.repository !== profile.repository
    || canonicalProfile.profileDigest !== profile.profileDigest)
    throw Object.assign(new Error('lane and canonical trusted repository profiles do not match'), { reason: 'blocked-closeout-profile-mismatch' });
  const status = inspectCompletionStatus(canonicalRoot, ref, policy, canonicalProfile);
  const verdict = status.closeout, next = verdict.nextAction, branch = verdict.branchDisposition;
  out(`Closeout ${ref}: ${verdict.adlcState} (source ${verdict.sourceState}; delivery ${verdict.deliveryState}; retention ${verdict.retentionState}; residue ${verdict.residueDisposition}; ${verdict.completionScope})`); if (branch) out(`Branch disposition: local ${branch.policy.localBranch}; remote ${branch.policy.remoteBranch}; local ref ${branch.localRef.state}; remote-tracking ref ${branch.remoteTrackingRef.state}; live remote not observed.`);
  if (next) out(`Next owner: ${next.owner} (${next.id})`), out(`Next step: ${next.command}`);
  else out('Next owner: none reported by the local closeout observer.');
  const applicable = status.findings.filter(item => item.applicable !== false).slice(0, 3);
  if (applicable.length) out(`Findings: ${applicable.map(item => item.code).join(', ')}`);
  out('Read-only local observation; no provider refresh, integration, cleanup, deploy, promotion, or effect authorization.');
  return 0;
}
