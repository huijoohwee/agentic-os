#!/usr/bin/env node
import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { configuredRemote, currentBranch, fetch as gitFetch, git, headSha, repoRoot, worktrees, refExists } from '../src/git.mjs';
import { checkoutId } from '../src/canonical-resources.mjs';
import { assertDevice, deviceSegment, isLaneRef, parseLaneRef } from '../src/lane-id.mjs';
import { legalEvents, pipelineView, providerPolicy } from '../src/lane-state.mjs';
import * as store from '../src/lane-records.mjs';
import { inspectRegistered, reapLaneBranches, staleWorktrees, worktreeFor, parseWritePaths, runPublishedLaneSuccessor } from '../src/worktree.mjs';
import { integrationProof, surveyLanes } from '../src/patch-identity.mjs';
import { dispatchInvocation, isInvocationTuple, readPortableSkill, resolveInvocation, runAgentCommand } from './agentic-os-invocation.mjs';
import { isBoundLane } from '../src/guard-main.mjs';
import { consumerReleaseEnforcementFindings, providerKind } from '../lib/consumer-release-enforcement.mjs';
import * as report from './agentic-os-report.mjs';
import { REPOSITORY_PROFILE_FILENAME } from '../src/git-repository.mjs';
import { startProblems } from '../src/start-preflight.mjs';
import { validateCommandArguments, cmdHelp, flag, option, positional, parseReapRefBatch } from './agentic-os-argv.mjs';
const out = (text) => process.stdout.write(`${text}\n`);
const err = (text) => process.stderr.write(`${text}\n`);
function projectCache(record, root) {
  const projected = store.project(record, root);
  if (!projected.ok) {
    err(`warning-lane-cache-degraded: authoritative effects retained; cache projection failed (${projected.error.reason ?? projected.error.message})`);
    const retained = report.formatLaneProjectionRetained(record, projected.error);
    if (retained) err(retained);
  }
}
function effectReceipt(operation, receipt) {
  const rendered = receipt?.effectsRetained ? report.formatEffectReceipt(operation, receipt) : null;
  if (rendered) err(rendered);
  return receipt;
}
function remoteName(policy, root) {
  const name = policy.protectedRef.match(/^refs\/remotes\/([^/]+)\//u)?.[1];
  if (!name) throw new TypeError('repository profile remote-tracking ref has no remote name');
  return configuredRemote(name, root);
}
function requireCanonical(root, policy) {
  const branch = currentBranch(root);
  if (branch === policy.protectedBranch) return;
  throw Object.assign(new Error(`this command runs in the canonical ${policy.protectedBranch} worktree, not in a lane.\n` +
    `current branch: ${branch ?? 'detached'}`), { reason: 'blocked-canonical-worktree' });
}
function coversReservedPath(paths, target) {
  return paths.some((path) => path === target || target.startsWith(`${path}/`));
}
function consumerPinRepairScope(argv) {
  const requested = option(argv, 'write');
  if (requested === null) return false;
  let paths;
  try { paths = parseWritePaths(requested); } catch { return false; }
  return ['package.json', 'package-lock.json', '.github/workflows']
    .every((path) => coversReservedPath(paths, path));
}
function enforceConsumerReleaseCompatibility(root, profile, policy, argv, allowPinRepair) {
  const findings = consumerReleaseEnforcementFindings(root, profile, policy, {
    requireAosRevision: !allowPinRepair,
  }).filter(({ id }) => ['consumer-release-enforcement-action', 'consumer-os-package-pin',
    'consumer-exact-head-review'].includes(id));
  const failures = findings.filter((finding) => !finding.ok);
  if (failures.length === 0) return true;
  const repairable = failures.every(({ id }) => ['consumer-release-enforcement-action',
    'consumer-os-package-pin', 'consumer-exact-head-review'].includes(id));
  if (allowPinRepair && repairable && consumerPinRepairScope(argv)) {
    err('consumer compatibility refresh scope reserved; START may repair the action/runtime binding, while LAND and END remain blocked until the local contract passes');
    return true;
  }
  err(report.formatFindings('consumer release compatibility', findings));
  return false;
}
async function cmdStart(root, argv, policy, profile) {
  return (await import('./agentic-os-admission.mjs')).cmdStart(root, argv, policy, profile,
    { out, err, projectCache, effectReceipt, remoteName, requireCanonical, enforceCheckoutName: providerKind(profile) !== 'local' });
}
function cmdStartHelp() {
  out('Start one local lane.\n\nUsage: npm run lane -- <scope> --write=<paths> [--plan=<PRD-path> | --mission=<manifest>]\nRun from the primary canonical checkout. Edit only in the printed registered worktree.\nSTART does not publish, deploy, or clean up.');
  return 0;
}
function cmdReleaseCommonHelp({ advanced = false } = {}) {
  if (!advanced) {
    out(['agentic-os release-common\n\nDefault source path:',
      '  npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]',
      '  Work in the printed worktree; npm run land -- --message="feat: ..." commits and publishes; required CI gates integration.',
      '  Correct the same open PR with another npm run land; prior commits remain intact.',
      '  Share the exact candidate review before requesting merge approval.',
      '  agentic-os complete-adlc --apply --ref=<lane> --stopped',
      '  Default binds the published head and selects merge, sync, cleanup; explicit --expected-head/--effects overrides; merge requires --authority-head.\n  Retry the same END command after a wait; production release remains a separate selection. Add --timings to emit per-stage closeout metrics to stderr; metrics do not alter receipts.\n',
      'Load workspace context and specialized workflows only when needed.',
      'Read docs/RELEASE-WORKFLOW.md or use `agentic-os release-common help --advanced`.'].join('\n'));
    return 0;
  }
  out(['agentic-os release-common\n',
    'Default: start one lane, run npm run land -- --message=<commit>, complete protected review/checks, merge, then record exact integration.',
    '  npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]',
    '  agentic-os release-common publish | complete --ref=<lane>\n',
    'Optional commands, only when required: promote, scope-release, rebind, successor, lane-alignment,',
    '  closeout, close, finish, allocation-release, retire-empty-active, and complete-adlc.\n',
    'See docs/RELEASE-WORKFLOW.md for effect boundaries and docs/GOVERNANCE.md for exact command rules.'].join('\n'));
  return 0;
}
async function cmdLand(cwd, argv, profile, policy) {
  const localChecks = providerKind(profile) === 'local' ? (await import('./agentic-os-local.mjs')).checkCandidate : null;
  const before = headSha('HEAD', cwd);
  const result = await (await import('./agentic-os-publication.mjs')).cmdLand(cwd, argv, profile, policy, { out, err, projectCache, effectReceipt, remoteName, localChecks });
  if (result !== 0 && headSha('HEAD', cwd) === before) return result;
  try {
    const { prepareReviewPreview } = await import('../lib/review-preview.mjs');
    const proof = await prepareReviewPreview({ repository: profile.repository, cwd: repoRoot(cwd),
      base: headSha(policy.protectedRef, cwd) });
    if (proof.state === 'ready') err(JSON.stringify(proof));
  } catch (error) {
    err('blocked-review-preview: ' + error.message);
    return result || 2;
  }
  return result;
}
async function cmdSuccessor(root, argv, policy, profile) {
  const predecessorRef = currentBranch(root);
  if (!predecessorRef || !isLaneRef(predecessorRef) || !isBoundLane(predecessorRef, root)) return err('blocked-unbound-lane: successor requires a bound published lane worktree'), 1;
  const writeOption = option(argv, 'write'), expandedWritePaths = writeOption === null ? null : parseWritePaths(writeOption), message = option(argv, 'message'), reconcileCommitted = flag(argv, 'reconcile-committed');
  let committingReservedCandidate = false, beforeCommit = null, expectedDecision = null;
  const workflow = message === null ? null : await import('./agentic-os-workflow.mjs');
  const workflowContext = () => { const registration = worktrees(root).find(row => row.path === root && row.branch === predecessorRef); if (!registration) throw new Error('blocked-successor-worktree-binding'); return { root, repository: profile.repository, phase: 'ci', ref: predecessorRef, worktreeId: checkoutId(registration.path), revision: headSha('HEAD', root), dirty: !committingReservedCandidate && Boolean(git(['status', '--porcelain', '--untracked-files=all'], { cwd: root })) }; }, assertWorkflowCurrent = workflow?.createWorkflowEffectGuard(workflowContext);
  if (message !== null) { committingReservedCandidate = true; try { beforeCommit = workflowContext(); expectedDecision = assertWorkflowCurrent('dependencies'); } finally { committingReservedCandidate = false; } }
  return runPublishedLaneSuccessor({ cwd: root, predecessorRef, scope: positional(argv)[0], explicitHead: option(argv, 'expected-head'),
    remote: remoteName(policy, root), protectedRef: policy.protectedRef, out, expandedWritePaths, message, reconcileCommitted,
    onCommitted: beforeCommit === null ? null : ({ previousRevision, revision }) => { if (previousRevision !== beforeCommit.revision) throw new Error('blocked-successor-commit-drift'); workflow.rebindWorkflowCandidate({ root, repository: profile.repository, ref: predecessorRef, worktreeId: beforeCommit.worktreeId, expectedDecision, previousRevision, revision }); } });
}
async function cmdReleaseCommon(cwd, root, argv, policy, profile, once = false, beforeClose = () => {}) {
  const [action = 'help', ...rest] = argv;
  switch (action) {
    case 'help': case '--help': case '-h':
      return cmdReleaseCommonHelp({ advanced: flag(rest, 'advanced') });
    case 'start': return cmdStart(root, rest, policy, profile);
    case 'publish': return cmdLand(cwd, rest, profile, policy);
    case 'finish': return cmdFinishAndReap(root, rest, policy, profile);
    case 'close': {
      const status = await cmdFinishAndReap(root, rest, policy, profile);
      if (status !== 0) return status;
      return (await import('./agentic-os-completion-status.mjs'))
        .runCompletionStatus(root, option(rest, 'ref'), policy, profile, out, {
          preservationPath: option(rest, 'preservation'), integrationReceiptPath: option(rest, 'integration-receipt'),
          retirementReceiptPath: option(rest, 'retirement-receipt'),
        });
    }
    case 'closeout':
      return (await import('./agentic-os-completion-status.mjs'))
        .runCloseoutSummary(root, option(rest, 'ref'), policy, profile, out);
    case 'complete-adlc': case 'complete': {
      if (flag(rest, 'apply')) return (await import('./agentic-os-completion-close.mjs')).runCoreCloseout({
        root, argv: rest, policy, profile, out, err,
        integrate: () => cmdFinishAndReap(root, [`--ref=${option(rest, 'ref')}`], policy, profile),
      });
      const completeModule = await import('./agentic-os-release-common-complete.mjs');
      if (action === 'complete-adlc' || option(rest, 'worktrees') !== null) return completeModule.runProgressiveCompletion({
        root, directory: option(rest, 'worktrees'), ref: option(rest, 'ref'),
        timeoutMs: Number(option(rest, 'timeout-ms', '60000')), policy, profile, out,
        cleanup: completeModule.resolveProgressiveCleanupRequest(rest),
        complete: (ref, timeoutMs, guard) => cmdReleaseCommon(cwd, root, ['complete', `--ref=${ref}`, `--timeout-ms=${timeoutMs}`], policy, profile, true, guard),
      });
      if (option(rest, 'via-pr') !== null)
        return completeModule.runReleaseCommonSuccessorComplete({ root, argv: rest, profile, out, err });
      const cleanup = completeModule.resolveReleaseCommonCleanupRequest(rest);
      const waitStatus = await completeModule.runReleaseCommonCompleteWait({
        root, argv: rest, profile, protectedBranch: policy.protectedBranch, out, err, once,
      });
      if (waitStatus !== 0) return waitStatus;
      beforeClose();
      const status = await cmdFinishAndReap(root, rest, policy, profile);
      if (status !== 0) return status;
      const completionModule = await import('./agentic-os-completion-status.mjs');
      const completion = completionModule.inspectCompletionStatus(root, option(rest, 'ref'), policy, profile);
      out(JSON.stringify(completion));
      if (cleanup.bundlePath !== null) {
        beforeClose();
        const cleanupStatus = await completeModule.runReleaseCommonCleanup({ root, ref: option(rest, 'ref'), ...cleanup, out });
        if (cleanupStatus !== 0) return cleanupStatus;
        const settled = completionModule.inspectCompletionStatus(root, option(rest, 'ref'), policy, profile);
        out(JSON.stringify(settled));
        if (settled.lane.mounted) {
          err('blocked-release-common-complete-cleanup-retained: cleanup returned, but the exact lane is still mounted.');
          return 1;
        }
      }
      return 0;
    }
    case 'retire-empty-active':
      return (await import('./agentic-os-completion-close.mjs'))
        .runEmptyActiveLaneRetirement({ root, argv: rest, profile, out, err });
    case 'start-lock-recovery':
      requireCanonical(root, policy);
      return (await import('../src/start-lock-recovery.mjs')).runStartLockRecovery(root, rest, out);
    case 'allocation-release': {
      try {
        const completionModule = await import('./agentic-os-completion-status.mjs'), cleanupReceiptPath = option(rest, 'cleanup-receipt'), cleanupReceipt = cleanupReceiptPath === null ? null : (await import('./agentic-os-cleanup-user.mjs')).readUserCleanupJson(cleanupReceiptPath, 'cleanup-receipt');
        const ref = option(rest, 'ref'), status = completionModule.inspectCompletionStatus(root, ref, policy, profile, { cleanupReceipt });
        if (status.closeout.missionState !== 'source_complete' || status.closeout.cleanupSatisfied !== true || status.lane.mounted !== false) throw Object.assign(new Error('release requires an unmounted lane with current source-complete quarantine evidence'), { reason: 'blocked-allocation-release-closeout' });
        const { releaseWorkflowAllocation } = await import('./agentic-os-workflow.mjs');
        out(JSON.stringify(releaseWorkflowAllocation(root, profile.repository, ref))); return 0;
      } catch (error) { err(`${error.reason ?? 'blocked-allocation-release'}: ${error.message}`); return 1; }
    }
    case 'successor':
      return cmdSuccessor(root, rest, policy, profile);
    case 'rebind':
      if (option(rest, 'mode') === 'provider-refresh') return (await import('./agentic-os-lane-alignment.mjs'))
        .runProviderLaneRefresh(root, rest, profile, out);
      return (await import('./agentic-os-admission.mjs')).runLaneRebind(root, rest, out);
    case 'promote': {
      const completeModule = await import('./agentic-os-release-common-complete.mjs');
      return completeModule.runSourcePromotion({ root, argv: rest, profile });
    }
    case 'scope-release':
      requireCanonical(root, policy);
      return (await import('../src/patch-identity.mjs'))
        .runReservationScopeRelease(root, rest, policy, out);
    default:
      err(`unknown release-common action "${action}"`);
      return cmdReleaseCommonHelp();
  }
}
async function cmdFinishAndReap(root, argv, policy, profile) {
  return cmdFinish(root, argv, policy, profile, true);
}
async function cmdStatus(root, argv, profile, policy) {
  const device = assertDevice(option(argv, 'device') ?? deviceSegment());
  const cachedRecords = store.load(root).lanes;
  const registrations = worktrees(root)
    .filter(({ branch }) => parseLaneRef(branch)?.device === device);
  const lanes = registrations.map((registration) => {
    const { branch: ref, path } = registration;
    const record = cachedRecords[ref] ?? null;
    const state = record?.state ?? 'unregistered';
    if (!existsSync(path)) return {
      ref, path, state, commits: '-', untracked: 0, next: [], stale: true,
    };
    let observedLane;
    try {
      observedLane = inspectRegistered(registration, root, policy.protectedRef, { includeIgnored: false });
    } catch (error) {
      if (!existsSync(path)) return {
        ref, path, state, commits: '-', untracked: 0, next: [], stale: true,
      };
      throw error;
    }
      return { ref, state, commits: observedLane.commits, untracked: observedLane.untracked.length,
        next: record ? legalEvents(state) : ['recover lane record (guides/LANE-RECERTIFICATION.md)'] };
    });
    const kind = providerKind(profile);
    const observed = kind === 'github' ? (await import('../src/queue.mjs')).observe({ cwd: root, profile })
      : kind === 'unsupported' ? { available: false, reason: 'unsupported' } : null;
    out(report.formatStatus({ device, lanes, queue: observed }));
    return 0;
}
async function cmdReap(root, argv, policy, profile, fetchedBaseSha = undefined) {
  requireCanonical(root, policy);
  if (flag(argv, 'apply')) { err('blocked-authenticated-cleanup-required: reap is classification-only'); return 1; }
  const refs = option(argv, 'refs'), branches = refs === null ? reapLaneBranches(option(argv, 'ref'), root) : parseReapRefBatch(refs, root);
  const { assertProfileCurrent } = await import('./agentic-os-auxiliary.mjs');
  if (fetchedBaseSha === undefined) effectReceipt('fetch', gitFetch(remoteName(policy, root), root));
  const baseSha = fetchedBaseSha ?? assertProfileCurrent(root, policy, profile);
  if (!baseSha) { err(`blocked-base-not-fetched: ${policy.protectedRef} is unavailable after fetch`); return 1; }
  const survey = surveyLanes(baseSha, branches, { cwd: root });
  const stale = staleWorktrees(root).map((entry) => entry.path);
  out(report.formatSurvey(survey));
  if (stale.length > 0) { out(''); out(`${stale.length} stale worktree registration(s), preserved:`); for (const path of stale) out(`  ${path}`); }
  if (survey.integrated.length > 0 || stale.length > 0) { out(''); out('classification only; authenticated retire(claim) and cleanup receipts remain required.'); }
  return 0;
}
async function cmdFinish(root, argv, policy, profile, includeReap = false) {
  requireCanonical(root, policy);
  const ref = option(argv, 'ref');
  if (!ref || !isLaneRef(ref)) {
    err('blocked-invalid-lane-ref: finish requires --ref=<lane>');
    return 1;
  }
  const laneHead = headSha(`refs/heads/${ref}`, root);
  if (!laneHead || !refExists(`refs/heads/${ref}`, root)) {
    err(`blocked-lane-ref-missing: no local lane ref exists for ${ref}`);
    return 1;
  }
  const lane = worktreeFor(ref, root);
  const lanePath = lane && existsSync(lane.path) ? lane.path : null;
  if (lanePath && git(['status', '--porcelain'], { cwd: lanePath }).trim()) {
    err(`blocked-dirty-lane: preserve and commit or remove authored bytes in ${lane.path}`);
    return 1;
  }
  const { assertProfileCurrent } = await import('./agentic-os-auxiliary.mjs');
  effectReceipt('fetch', gitFetch(remoteName(policy, root), root));
  const baseSha = assertProfileCurrent(root, policy, profile);
  if (!baseSha || !integrationProof(baseSha, laneHead, { cwd: root })) {
    err(`blocked-not-integrated: ${ref} is not exactly projected into ${policy.protectedRef}`);
    return 1;
  }
  out(JSON.stringify({ schema: 'agentic-os/sprint-finish/v1', ref, laneHead,
    integratedRevision: baseSha, worktree: lanePath, worktreeRemoved: false,
    branchRetained: true, grantsAuthority: false, profileDigest: profile.profileDigest,
    cleanupDisposition: profile.cleanup.worktreeProjection === 'retain'
      ? 'retained' : 'authenticated-cleanup-required',
    cleanupOwner: 'agentic-os/adapters/worktree-cleanup' }));
  return includeReap ? cmdReap(root, argv, policy, profile, baseSha) : 0;
}
async function cmdQueue(root, argv, profile) {
  const [action = 'show'] = positional(argv);
  const kind = providerKind(profile);
  if (kind !== 'github') {
    err(`${kind === 'unsupported' ? 'blocked-provider-adapter-unsupported'
      : 'blocked-provider-adapter-unselected'}: queue commands require github adapter v1`);
    return 1;
  }
  const queue = await import('../src/queue.mjs');
  if (action === 'show') {
    const observed = queue.observe({ cwd: root, profile });
    out(report.formatFindings('remote configuration', queue.audit(observed, profile)));
    out('');
    out(report.formatPlan(queue.plan(profile)));
    return 0;
  }
  if (action === 'apply') {
    const applied = queue.apply({ cwd: root });
    for (const step of applied) {
      out(`${step.ok ? 'ok  ' : 'FAIL'} ${step.step}`);
      if (step.error) out(`       provider: ${step.error}`);
      if (step.note) out(`       ${step.note}`);
    }
    out('');
    out('Verify with: npm run doctor');
    return applied.length > 0 && applied.every((step) => step.ok) ? 0 : 1;
  }
  err(`unknown queue action "${action}". use: show | apply`);
  return 1;
}
export async function main(allowedCommands = null) {
  const supplied = process.argv.slice(2);
  let [command = 'help', ...argv] = supplied;
  if (allowedCommands) {
    if (['help', '--help'].includes(command)) { out('airvio ' + allowedCommands.join(' | ')); return 0; }
    if (!allowedCommands.includes(command)) { err('unsupported pipeline command: ' + command); return 1; }
  }
  if (isInvocationTuple(supplied)) {
    const resolution = resolveInvocation(supplied);
    const dispatch = dispatchInvocation(resolution);
    if (!dispatch.ok) {
      err(`invocation ${resolution.code}: ${JSON.stringify(resolution.detail ?? {})}`);
      return 1;
    }
    command = dispatch.command;
    argv = dispatch.argv;
  }
  if (command === 'complete-adlc') { command = 'release-common'; argv = ['complete-adlc', ...argv]; }
  if (command === 'start' && argv.length === 1 && ['--help', '-h'].includes(argv[0])) return cmdStartHelp();
  if (['cleanup-user', 'cleanup'].includes(command) && argv[0] === 'retire') return (await import('./agentic-os-cleanup-user.mjs')).runUserCleanup(repoRoot(process.cwd()), argv, out);
  const argumentError = command === 'branch-retirement' ? null
    : validateCommandArguments(command, argv);
  if (argumentError) {
    err(`blocked-invalid-arguments: ${command}: ${argumentError}`);
    return 1;
  }
  if (command === 'help') return cmdHelp({ advanced: flag(argv, 'advanced') });
  if (command === '--help') return cmdHelp();
  if (command === 'release-common' && argv.length === 0) return cmdReleaseCommonHelp();
  if (command === 'release-common' && argv[0] === 'help') return cmdReleaseCommonHelp({ advanced: flag(argv.slice(1), 'advanced') });
  if (command === 'release-common' && ['--help', '-h'].includes(argv[0])) return cmdReleaseCommonHelp();
  if (command === 'skill') {
    const result = readPortableSkill(argv[0], option(argv, 'skill'));
    out(JSON.stringify(result));
    return result.ok ? 0 : 1;
  }
  if (command === 'run') return runAgentCommand(argv, out);
  if (command === 'design-check') return (await import('./agentic-os-workspace-check.mjs')).runDesignCheck(argv, out);
  if (command === 'capabilities') return (await import('./agentic-os-fleet.mjs')).runCapabilityCli(argv);
  if (command === 'request') return (await import('./agentic-os-auxiliary.mjs')).runRequest(argv);
  if (command === 'pipeline') return (await import('./agentic-os-pipeline.mjs')).runPipeline(argv);
  if (command === 'workspace' && argv[0] === 'check')
    return (await import('./agentic-os-workspace-check.mjs')).runWorkspaceCheck(argv, out);
  const cwd = process.cwd(); let root;
  try { root = repoRoot(cwd); } catch { err('not inside a git repository.'); return 1; }
  if (command === 'start') {
    const found = startProblems(root, (await import('./agentic-os-auxiliary.mjs')).trustedRepositoryProfile);
    if (found.length > 1) { err(`blocked-start-refusals: ${found.length} start refusals, nothing was created:\n- ${found.join('\n- ')}`); return 1; }
  }
  if (command === 'profile') return (await import('./agentic-os-profile.mjs')).runProfileInit(root, argv, out);
  if (command === 'cleanup-user') return (await import('./agentic-os-cleanup-user.mjs')).runUserCleanup(root, argv, out);
  if (command === 'cleanup') return (await import('./agentic-os-cleanup-user.mjs')).runUnifiedCleanup(root, argv, out);
  if (command === 'pin') return (await import('./agentic-os-pin.mjs')).runPinCheck(root, argv, out);
  if (command === 'context') return (await import('./agentic-os-context-index.mjs')).runContext(root, argv, out);
  if (command === 'source-evidence') return (await import('./agentic-os-source-evidence.mjs')).runSourceEvidenceBundle(argv, out);
  const setupCommand = ['setup', 'git-configure', 'guard-install'].includes(command);
  if (command === 'setup' && flag(argv, 'adopt')) return (await import('./agentic-os-local.mjs')).adopt(root, out);
  const profileSupport = await import('./agentic-os-auxiliary.mjs');
  const view = command === 'status' && flag(argv, 'pipeline');
  const trustedProfile = profileSupport.trustedRepositoryProfile(root, { allowUnanchored: setupCommand || view });
  const { profile } = trustedProfile;
  if (!profile) {
    err(`blocked-repository-profile-missing: run agentic-os profile init, review and commit ${REPOSITORY_PROFILE_FILENAME} before setup`);
    return 1;
  }
  if (profileSupport.repositoryKind(profile) !== 'git') {
    err('blocked-repository-adapter-unsupported: operational commands require git adapter v1');
    return 1;
  }
  const policy = providerPolicy(profile);
  if (view) { out(JSON.stringify(pipelineView(profile), null, 2)); return 0; }
  const lifecycleAction = command === 'release-common' ? argv[0] : command;
  const lifecycleEffects = new Set(['start', 'land', 'finish', 'successor', 'canonical-sync', 'publish',
    'complete', 'complete-adlc', 'close', 'retire-empty-active', 'allocation-release', 'rebind',
    'promote', 'scope-release']);
  if (lifecycleEffects.has(lifecycleAction)
    && !enforceConsumerReleaseCompatibility(root, profile, policy,
      command === 'release-common' ? argv.slice(1) : argv,
      lifecycleAction === 'start')) return 1;
  if (providerKind(profile) === 'local') {
    if (command === 'review-preview') return dispatch();
    if (command === 'approve') {
      const { verifyReviewPreview } = await import('../lib/review-preview.mjs'), ref = option(argv, 'ref');
      await verifyReviewPreview({ repository: profile.repository, cwd: root, ref, head: option(argv, 'expected-head'), base: store.get(ref, root)?.baseSha });
    }
    const { runLocal } = await import('./agentic-os-local.mjs');
    return runLocal({ root, command, argv, profile, out, projectCache }, dispatch);
  }
  if (['approve', 'integrate'].includes(command) || profile.gates?.length
    && !['status', 'setup', 'guard-install', 'git-configure', 'doctor'].includes(command))
    throw new Error('blocked-provider-gate-unsupported: the local approval gate requires the local provider');
  return dispatch();
  async function dispatch() {
    switch (command) {
      case 'collaborate': return (await import('./agentic-os-collaboration-store.mjs'))
        .runCollaboration(root, policy, profile, argv, out);
      case 'setup':
      case 'git-configure':
      case 'guard-install':
        return (await import('./agentic-os-hooks.mjs')).runHookSetup(root, policy, profile, out, { allowTrustCreation: trustedProfile.trust === null });
      case 'doctor': return (await import('./agentic-os-auxiliary.mjs')).cmdDoctor(root, profile, policy, argv);
      case 'branch-retirement': {
        const protectedRevision = profileSupport.assertProfileCurrent(root, policy, profile);
        if (headSha(policy.protectedRef, root) !== protectedRevision)
          throw Object.assign(new Error('protected repository profile ref changed'), {
            reason: 'blocked-protected-ref-race',
          });
        return (await import('../src/branch-retirement.mjs'))
          .runBranchRetirement(root, profile, argv, out);
      }
      case 'start': return cmdStart(root, argv, policy, profile);
      case 'release-common': return cmdReleaseCommon(cwd, root, argv, policy, profile);
      case 'memory': case 'workspace': return (await import('./agentic-os-workspace-sync.mjs'))
        .runWorkspaceCommand(root, policy, command, argv, out);
      case 'land': return cmdLand(cwd, argv, profile, policy);
      case 'review-preview': {
        const { prepareReviewPreview } = await import('../lib/review-preview.mjs');
        const proof = await prepareReviewPreview({ repository: profile.repository, cwd: root,
          base: headSha(policy.protectedRef, root), url: option(argv, 'url') ?? undefined,
          route: option(argv, 'route') ?? undefined });
        out(JSON.stringify(proof));
        return 0;
      }
      case 'successor': return cmdSuccessor(root, argv, policy, profile);
      case 'status': return cmdStatus(root, argv, profile, policy);
      case 'reap': return cmdReap(root, argv, policy, profile);
      case 'finish': return cmdFinish(root, argv, policy, profile);
      case 'completion': return (await import('./agentic-os-completion-status.mjs'))
        .runCompletionStatus(root, option(argv, 'ref'), policy, profile, out, {
          preservationPath: option(argv, 'preservation'), cleanupReceiptPath: option(argv, 'cleanup-receipt'),
          integrationReceiptPath: option(argv, 'integration-receipt'), retirementReceiptPath: option(argv, 'retirement-receipt'),
        });
      case 'canonical-sync': return (await import('./agentic-os-auxiliary.mjs')).runCanonicalSync(root, argv, policy);
      case 'reconcile': requireCanonical(root, policy); return (await import('./agentic-os-auxiliary.mjs')).runReconcile(root, argv, policy);
      case 'queue': return cmdQueue(root, argv, profile);
      case 'autonomy-class': return (await import('./agentic-os-auxiliary.mjs')).runAutonomyClass(root, argv, policy, profile);
      case 'flight': return (await import('./agentic-os-auxiliary.mjs')).runFlight(root, argv, profile);
      case 'workflow': return (await import('./agentic-os-workflow.mjs')).runWorkflow(root, argv, profile, out);
      case 'observe': return (await import('./agentic-os-auxiliary.mjs')).runObserve(root, argv, profile);
      default:
        err(`unknown command "${command}"`);
        cmdHelp();
        return 1;
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  try {
    process.exit(await main());
  } catch (error) {
    const retained = report.formatRetainedOperation(error); if (retained) err(retained);
    err(`agentic-os: ${error.reason ? `${error.reason}: ` : ''}${error.message}`);
    process.exit(1);
  }
}
