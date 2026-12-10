import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { atomicAdvanceRef, currentBranch, fetch as gitFetch, git, headSha, isAncestor, observeGit, remoteTransport, worktreeInventory, worktrees } from './git.mjs';
import { canonicalJson, governanceDigest } from './governance.mjs';
import { isLaneRef } from './lane-id.mjs';
import { transition } from './lane-state.mjs';

/** Identify a bare repository from a filesystem transport without invoking any remote command. */
export function localRemote(root, url) {
  if (typeof url !== 'string' || /[\x00-\x1f\x7f]/u.test(url)) return null;
  let path;
  if (url.startsWith('file://')) {
    const parsed = new URL(url);
    if (parsed.host || parsed.search || parsed.hash) throw new Error('local remote requires a direct file URL');
    path = fileURLToPath(parsed);
  } else {
    if (!isAbsolute(url) && /^(?:[^/]*:|~|-)/u.test(url)) return null;
    path = resolve(worktrees(root)[0].path, url);
  }
  const directory = realpathSync(path);
  if (observeGit(['rev-parse', '--is-bare-repository'], { cwd: directory, allowFail: true }) !== 'true'
    || realpathSync(observeGit(['rev-parse', '--absolute-git-dir'], { cwd: directory })) !== directory)
    throw new Error('local remote must name the root of a bare Git repository');
  return { directory, repository: pathToFileURL(directory).href };
}

export function bindLocalRemote(root, profile) {
  const remote = profile.canonical.remoteRef.split('/')[2];
  const transport = remoteTransport(remote, root);
  const local = localRemote(root, transport.fetchUrl);
  if (!local || local.repository !== profile.repository || profile.adapters.provider?.version !== '1')
    throw Object.assign(new Error('local remote differs from the committed profile'), { reason: 'blocked-provider-repository-identity' });
  if (observeGit(['symbolic-ref', '--quiet', 'HEAD'], { cwd: local.directory, allowFail: true }) !== profile.canonical.localRef
    || !headSha(profile.canonical.localRef, local.directory)) fail('canonical', 'local remote default branch changed');
  return { ...local, transport };
}

function fail(reason, detail) {
  throw Object.assign(new Error(detail), { reason: 'blocked-local-' + reason });
}

export function candidateBinding(profile, ref, base, head, paths) {
  if (!isLaneRef(ref) || ![head, base].every(value => /^[a-f0-9]{40}$/u.test(value))
    || !Array.isArray(paths) || !paths.length) fail('candidate', 'expected an admitted lane, scope, base and full head');
  return { repository: profile.repository, profileDigest: profile.profileDigest, ref, base, head, paths: [...paths].sort() };
}

function recordRef(type, binding) {
  return 'refs/agentic-os/local/' + type + '/' + governanceDigest(binding);
}
function blob(directory, record, write = false) {
  return git(['hash-object', ...(write ? ['-w'] : []), '--stdin'], { cwd: directory, input: canonicalJson(record) });
}
function append(directory, ref, record) {
  const oid = blob(directory, record, true);
  if (headSha(ref, directory) !== oid) {
    const created = git(['update-ref', '--no-deref', ref, oid, '0'.repeat(oid.length)], { cwd: directory, allowFail: true });
    if (created === null && headSha(ref, directory) !== oid) fail('record-conflict', ref);
  }
  return oid;
}
const checkRecord = (profile, binding) => ({ schema: 'agentic-os/local-checks/v1', ...binding, passed: profile.requiredChecks });
export function recordChecks(directory, profile, binding) {
  return append(directory, recordRef('checks', binding), checkRecord(profile, binding));
}

/** Hold Git's own ref lock so a concurrent local commit cannot invalidate an in-flight promotion. */
async function withPublishedHead(root, branch, head, advance) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_')));
  const child = spawn('git', ['-c', 'core.hooksPath=/dev/null', 'update-ref', '--stdin'], {
    cwd: root, env: { ...env, GIT_ALLOW_PROTOCOL: 'file', GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1' },
    stdio: ['pipe', 'pipe', 'ignore'], timeout: 15_000,
  });
  const closed = new Promise((done, reject) => { child.once('error', reject); child.once('close', done); });
  child.stdin.on('error', () => { /* The transaction's exit status reports a closed input. */ });
  const lines = createInterface({ input: child.stdout });
  let prepared = false;
  try {
    child.stdin.write(['start', 'option no-deref', 'verify ' + branch + ' ' + head, 'prepare', ''].join('\n'));
    for await (const line of lines) {
      if (line !== 'prepare: ok') continue;
      prepared = true;
      advance();
      break;
    }
  } finally {
    child.stdin.end('abort\n');
    await closed;
  }
  if (!prepared) fail('head', 'local lane moved or is locked');
}

function readApproval(directory, binding, approvalOid, checkOid) {
  const { head } = binding;
  if (!approvalOid) fail('approval-required', 'approve the published head ' + head);
  const record = JSON.parse(observeGit(['cat-file', 'blob', approvalOid], { cwd: directory, maxBuffer: 64_000 }));
  if (typeof record.actor !== 'string' || !record.actor.trim() || blob(directory,
    { schema: 'agentic-os/local-approval/v1', ...binding, actor: record.actor, checks: checkOid }) !== approvalOid)
    fail('approval-invalid', 'approval record differs from ' + head);
  return record;
}

export function observeLocalIntegration(root, profile, lane, canonical, origin) {
  const { directory } = bindLocalRemote(root, profile);
  const binding = candidateBinding(profile, lane.ref, lane.baseSha, lane.head, lane.writePaths);
  if (directory !== origin || headSha(profile.canonical.localRef, directory) !== canonical
    || !isAncestor(binding.head, canonical, directory)) fail('integration-proof', 'retained canonical ancestry is missing');
  const check = headSha(recordRef('checks', binding), directory);
  if (!check || check !== blob(directory, checkRecord(profile, binding))) fail('checks', 'retained exact checks are missing');
  const approval = headSha(recordRef('approval', binding), directory);
  readApproval(directory, binding, approval, check);
  return { approval, checks: check };
}

export async function approveOrIntegrate({ root, profile, ref, head, lane, approval, integrate }) {
  const primary = worktrees(root)[0];
  if (primary?.path !== root || primary.branch !== profile.canonical.localRef.slice(11))
    fail('canonical', 'approval and integration require the primary canonical checkout');
  if (!lane || !['published', 'integrated'].includes(lane.state) || lane.head !== head ||
    headSha('refs/heads/' + ref, root) !== head || currentBranch(lane.worktree) !== ref)
    fail('head', 'expected the current published lane head ' + head);
  const { directory } = bindLocalRemote(root, profile);
  const canonical = profile.canonical.localRef, branch = 'refs/heads/' + ref;
  const binding = candidateBinding(profile, ref, lane.baseSha, head, lane.writePaths);
  if (headSha(branch, directory) !== head || !isAncestor(binding.base, head, directory))
    fail('head', 'published remote lane must match ' + head);
  const check = recordRef('checks', binding), checkOid = blob(directory, checkRecord(profile, binding));
  if (headSha(check, directory) !== checkOid) fail('checks', 'required checks missing for ' + head);
  const approvalRef = recordRef('approval', binding);
  let approvalOid = headSha(approvalRef, directory);
  const base = headSha(canonical, directory);
  if (base !== binding.base && base !== head) fail('base', 'canonical base changed after publication');
  if (approval && !approvalOid) {
    if (base !== binding.base) fail('base', 'candidate already integrated without this approval');
    const actor = observeGit(['var', 'GIT_COMMITTER_IDENT'], { cwd: root }).replace(/ [0-9]+ [+-]\d{4}$/u, '');
    approvalOid = append(directory, approvalRef, { schema: 'agentic-os/local-approval/v1', ...binding, actor, checks: checkOid });
  }
  const record = readApproval(directory, binding, approvalOid, checkOid);
  if (integrate && base !== head) {
    await withPublishedHead(root, branch, head, () =>
      atomicAdvanceRef(canonical, head, binding.base, [[branch, head], [check, checkOid], [approvalRef, approvalOid]], directory));
  }
  if (integrate && !transition('published', 'integrate', {
    integrationProof: isAncestor(head, headSha(canonical, directory), directory) ? 'ancestor' : null,
  }).ok) fail('integration-proof', 'verify the retained canonical ref');
  return { ...binding, actor: record.actor, approval: approvalOid, checks: checkOid, state: integrate ? 'integrated' : 'published' };
}

export async function completeRetainedLocalLane({ root, profile, ref, head, lane, policy, effects, finish, saveEvidence, readEvidence, projectCache }) {
  if (profile.adapters.provider.id !== 'local' || !profile.gates?.includes('approve'))
    fail('end-profile', 'Local END requires the local provider and exact-head approve gate');
  if (!Object.values(profile.cleanup ?? {}).every(value => value === 'retain'))
    fail('end-cleanup-policy', 'Local END currently supports retain-all cleanup only');
  const remote = profile.canonical.remoteRef.match(/^refs\/remotes\/([^/]+)\//u)?.[1];
  if (!remote) fail('end-remote', 'Canonical remote is missing');
  if (!lane || !['published', 'integrated'].includes(lane.state) || lane.head !== head
    || headSha(`refs/heads/${ref}`, root) !== head) fail('end-head', 'Local lane record and ref must match the exact selected head');
  const target = worktreeInventory(root).find(row => row.path === lane.worktree && row.branch === ref);
  if (!target || target.locked || target.prunable || target.head !== head)
    fail('end-worktree', 'Exact registered worktree is missing, locked, prunable, or at another head');
  if (observeGit(['status', '--porcelain', '--untracked-files=all'], { cwd: root })
    || observeGit(['status', '--porcelain', '--untracked-files=all'], { cwd: lane.worktree }))
    fail('end-dirty', 'Canonical and lane worktrees must be clean before local END');

  const { directory } = bindLocalRemote(root, profile);
  gitFetch(remote, root);
  const approval = await approveOrIntegrate({ root, profile, ref, head, lane, approval: false, integrate: false });
  let protectedHead = headSha(profile.canonical.localRef, directory);
  if (!protectedHead) fail('end-protected-ref', 'Local protected ref is unavailable');
  let integrated = isAncestor(head, protectedHead, directory);
  if (!integrated) {
    if (!effects.includes('merge')) return localEndProgress(ref, head, effects, [], false, 'authorize-merge');
    const receipt = await approveOrIntegrate({ root, profile, ref, head, lane, approval: false, integrate: true });
    protectedHead = headSha(profile.canonical.localRef, directory);
    integrated = receipt.state === 'integrated' && isAncestor(head, protectedHead, directory);
    if (!integrated) fail('end-integration', 'Local protected ref did not retain the exact candidate');
    projectCache?.({ ...lane, state: 'integrated' }, root);
    saveEvidence?.('merge', localIntegrationProof(ref, head, receipt.approval, receipt.checks, protectedHead));
  } else {
    const proof = observeLocalIntegration(root, profile, lane, protectedHead, directory);
    saveEvidence?.('merge', localIntegrationProof(ref, head, proof.approval, proof.checks, protectedHead));
    projectCache?.({ ...lane, state: 'integrated' }, root);
  }

  gitFetch(remote, root);
  const { planCanonicalSync, applyCanonicalSync } = await import('./canonical-sync.mjs');
  const syncPlan = planCanonicalSync({ cwd: root, branch: policy.protectedBranch,
    targetRef: profile.canonical.remoteRef, preserveUntracked: true, fastForwardClean: true });
  if (syncPlan.inventory.length) fail('end-dirty-canonical', 'Canonical authored bytes require the recovery workflow');
  let canonicalHead = headSha(profile.canonical.localRef, root), trackingHead = headSha(profile.canonical.remoteRef, root);
  let syncReceipt = readEvidence?.('sync') ?? null;
  if (canonicalHead !== trackingHead) {
    if (!effects.includes('sync')) return localEndProgress(ref, head, effects, ['merge'], false, 'authorize-sync');
    if (syncPlan.relation !== 'behind-fast-forwardable') fail('end-sync-plan', `Canonical sync is ${syncPlan.relation}; refresh the exact plan`);
    syncReceipt = applyCanonicalSync(syncPlan, { cwd: root, authorization: syncPlan.authorization, exclusive: syncPlan.exclusiveAuthorization });
  }
  canonicalHead = headSha(profile.canonical.localRef, root);
  trackingHead = headSha(profile.canonical.remoteRef, root);
  if (canonicalHead !== head || trackingHead !== head) fail('end-sync', 'Canonical and protected refs must equal the exact approved candidate');
  const syncProof = { schema: 'agentic-os/local-canonical-sync-proof/v1', ref, head,
    planDigest: syncReceipt?.planDigest ?? syncPlan.planDigest, canonicalRevision: canonicalHead, protectedRevision: trackingHead };
  saveEvidence?.('sync', syncProof);
  if (typeof finish === 'function' && await finish() !== 0)
    fail('end-finish', 'The existing finish verifier refused exact local integration');
  const finalTarget = worktreeInventory(root).find(row => row.path === lane.worktree && row.branch === ref);
  if (!finalTarget || finalTarget.head !== head || finalTarget.locked || finalTarget.prunable
    || observeGit(['status', '--porcelain', '--untracked-files=all'], { cwd: lane.worktree }))
    fail('end-finish', 'The retained lane changed during closeout');
  if (!effects.includes('cleanup')) return localEndProgress(ref, head, effects, ['merge', 'sync'], true, 'authorize-cleanup');

  const retention = { schema: 'agentic-os/local-retained-workspace/v1', ref, head,
    worktree: lane.worktree, projection: 'retained', registration: 'retained', clean: true, bytesDeleted: false };
  saveEvidence?.('cleanup', retention);
  const finishReceipt = { schema: 'agentic-os/sprint-finish/v1', ref, laneHead: head,
    integratedRevision: canonicalHead, worktree: lane.worktree, worktreeRemoved: false, branchRetained: true,
    grantsAuthority: false, profileDigest: profile.profileDigest, cleanupDisposition: 'retained' };
  const receipt = { schema: 'agentic-os/local-end-adlc-receipt/v1', authority: false, repository: profile.repository,
    profileDigest: profile.profileDigest, ref, base: lane.baseSha, head, completedEffects: ['merge', 'sync', 'cleanup'],
    integration: { approval: approval.approval, checks: approval.checks, protectedRevision: protectedHead },
    canonicalSync: { revision: canonicalHead, planDigest: syncPlan.planDigest }, finish: finishReceipt,
    cleanup: retention, sourceComplete: true, workspaceDisposition: 'retained', deliverySeparate: true };
  const receiptPath = saveEvidence?.('closeout', receipt);
  return { code: 0, summary: { schema: 'agentic-os/progressive-completion/v2', authority: false,
    event: 'summary', ref, head, selectedEffects: effects, completedEffects: ['merge', 'sync', 'cleanup'],
    sourceComplete: true, workspaceClosed: false, workspaceRetained: true, deliveryState: 'not-required',
    receipt, receiptDigest: governanceDigest(receipt), ...(receiptPath ? { receiptPath } : {}), nextAction: null } };
}

function localIntegrationProof(ref, head, approval, checks, protectedRevision) {
  return { schema: 'agentic-os/local-integration-proof/v1', ref, head, approval, checks, integratedRevision: protectedRevision };
}

function localEndProgress(ref, head, selectedEffects, completedEffects, sourceComplete, nextAction) {
  return { code: 2, summary: { schema: 'agentic-os/progressive-completion/v2', authority: false,
    event: 'summary', ref, head, selectedEffects, completedEffects, sourceComplete,
    workspaceClosed: false, workspaceRetained: true, deliveryState: 'not-required', nextAction } };
}
