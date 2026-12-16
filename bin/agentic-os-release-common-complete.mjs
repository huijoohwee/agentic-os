/** Observe one published review until merge, then let existing closeout primitives run. */
import { TextDecoder } from 'node:util';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { currentBranch, worktreeInventory } from '../src/git.mjs'; import { governanceDigest } from '../src/governance.mjs';
import { loadRepositoryProfile } from '../src/git-repository.mjs';
import { readBoundedStableFile } from '../src/cleanup-manifest.mjs';
import { gh, observeGitHubReview } from '../src/github-provider.mjs';
import { inferMergedReviewWorkflow, observeMergedReview, githubRead } from './agentic-os-cleanup-review.mjs';
import { NO_CI_MODE, RECOVERY_MODE, sameHeadSuccessorPredecessor } from './agentic-os-cleanup-recovery.mjs';
import { applyUserCleanup, planUserCleanup } from './agentic-os-cleanup-user.mjs';
import { inspectCompletionStatus } from './agentic-os-completion-status.mjs';
import { cleanupWorkflowContext, releaseCommonLocalCleanupPolicy, removeInactiveProgressiveCompletionTarget, runReleaseCommonSuccessorComplete } from '../src/cleanup.mjs';
export { runReleaseCommonSuccessorComplete };
import { isLaneRef } from '../src/lane-id.mjs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { createWorkflowEffectGuard } from './agentic-os-workflow.mjs';
import { get } from '../src/lane-records.mjs';
import { option } from './agentic-os-argv.mjs';
import { classifyPromotion } from './agentic-os-auxiliary.mjs';
import { verifyReviewPreview } from '../lib/review-preview.mjs';
import { sourcePromotionChecks, sourcePromotionCheckProgress } from '../lib/dev-release.mjs';
import { observe as observeRepositoryMergePolicy } from '../src/queue.mjs';
export { sourcePromotionChecks, sourcePromotionCheckProgress };

export const RELEASE_COMMON_COMPLETE_SCHEMA = 'agentic-os/release-common-complete-observation/v1';
export const SOURCE_PROMOTION_SCHEMA = 'agentic-os/authorized-source-promotion/v1';

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const promotionFail = (reason, message) => fail(`blocked-source-promotion-${reason}`, message);

export function validateSourcePromotionPlan(plan, { repository, ref, head, base, profileDigest, requiredChecks }) {
  const { digest: supplied, ...core } = plan ?? {};
  if (plan?.schema !== SOURCE_PROMOTION_SCHEMA || plan.repository !== repository
    || plan.ref !== ref || plan.head !== head || plan.base !== base || plan.profileDigest !== profileDigest
    || !['merge', 'rebase', 'squash'].includes(plan.method) || !['direct', 'auto'].includes(plan.mode ?? 'direct')
    || (plan.mode !== 'auto' && plan.method !== 'squash')
    || (plan.mode === 'auto' && (!plan.ordering || plan.ordering.autoMerge !== true
      || !['fresh-base', 'merge-queue'].includes(plan.ordering.mode)
      || plan.method !== plan.ordering.mergeMethod))
    || JSON.stringify(plan.requiredChecks) !== JSON.stringify([...requiredChecks].sort())
    || supplied !== digest(core))
    promotionFail('plan-binding', 'promotion plan does not match current repository, source, base, or required checks');
  return plan;
}

export function sourcePromotionOrdering(observation, profile) {
  const requiredChecks = [...profile.requiredChecks].sort();
  const visibleChecks = [...(observation?.requiredChecks ?? [])].sort();
  const queueSelected = profile.capabilities?.includes('tested-protected-ordering:merge-queue') === true
    || observation?.policy?.mergeQueueRequired === true;
  const queueMethodName = observation?.queueRuleset?.rules?.find((rule) => rule.type === 'merge_queue')
    ?.parameters?.merge_method?.toUpperCase();
  const queueMethod = ({ MERGE: 'merge', REBASE: 'rebase', SQUASH: 'squash' })[queueMethodName] ?? null;
  const queueReady = queueSelected && observation?.queueEnabled === true
    && observation?.queuePolicySatisfied === true && observation?.mergeGroupSupported === true && queueMethod !== null;
  const queueRequired = observation?.policy?.mergeQueueRequired === true;
  const mode = queueReady ? 'merge-queue'
    : !queueRequired && observation?.strict === true
      && observation?.effectiveMergeMethods?.includes('squash') ? 'fresh-base' : null;
  const mergeMethod = mode === 'merge-queue' ? queueMethod : mode === 'fresh-base' ? 'squash' : null;
  if (!observation || observation.available !== true || observation.identityBound !== true
    || observation.repo !== profile.repository || observation.observationErrors?.length !== 0
    || (observation.blockingObservationErrors?.length ?? 0) !== 0
    || observation.autoMerge !== true || observation.handoffPolicySatisfied !== true
    || observation.pullRequestRequired !== true || observation.pullRequestPolicySatisfied !== true
    || !requiredChecks.every((check) => visibleChecks.includes(check)) || !mode || !mergeMethod)
    promotionFail('auto-merge-policy', 'pending checks require enabled auto-merge, exact required checks, and observed fresh-base or tested queue protection');
  return { repository: observation.repo, mode, mergeMethod, strict: observation.strict, autoMerge: observation.autoMerge,
    pullRequestRequired: observation.pullRequestRequired, pullRequestPolicySatisfied: observation.pullRequestPolicySatisfied,
    requiredChecks, queueEnabled: observation.queueEnabled, queuePolicySatisfied: observation.queuePolicySatisfied,
    mergeGroupSupported: observation.mergeGroupSupported };
}

export async function runSourcePromotion({ root, argv, profile,
  provider = (args, json = true) => gh(args, { cwd: root, json }), out = (line) => process.stdout.write(`${line}\n`),
  now = Date.now, observeOrdering = null, reviewObserver = observeGitHubReview } = {}) {
  const operation = argv[0];
  const readOrdering = () => observeOrdering
    ? observeOrdering({ root, profile }) : observeRepositoryMergePolicy({ cwd: root, profile });
  const api = (path) => {
    const result = provider(['api', path]);
    if (result === null || result === undefined) promotionFail('provider-unavailable', `provider read failed: ${path}`);
    return result;
  };
  const repository = profile.repository.replace(/^github.com\//u, '');
  if (operation === 'plan') {
    const ref = option(argv, 'ref');
    const protectedBranch = profile.canonical.localRef.replace('refs/heads/', '');
    if (!isLaneRef(ref) || currentBranch(root) !== protectedBranch)
      promotionFail('canonical-required', 'plan must run from canonical with one bound lane ref');
    const record = get(ref, root);
    const head = headSha(record?.head);
    if (!head || !Number.isSafeInteger(record?.pr)) promotionFail('lane-unpublished', 'lane has no exact published PR/head');
    const pull = api(`repos/${repository}/pulls/${record.pr}`);
    if (!pull || pull.state !== 'open' || pull.head?.sha !== head || pull.head?.repo?.full_name !== repository
      || pull.base?.repo?.full_name !== repository || pull.base?.ref !== protectedBranch)
      promotionFail('review-binding', 'PR is not open at the published source head and protected base');
    const checks = api(`repos/${repository}/commits/${head}/check-runs?filter=latest&per_page=100`);
    const requiredChecks = [...profile.requiredChecks].sort();
    if (!Number.isSafeInteger(checks?.total_count) || checks.total_count > 100 || !Array.isArray(checks.check_runs)
      || checks.total_count !== checks.check_runs.length) promotionFail('checks-incomplete', 'required check inventory is incomplete');
    const base = pull.base.sha;
    if (!/^[0-9a-f]{40}$/u.test(base ?? '')) promotionFail('base-unavailable', 'protected base revision is unavailable');
    let selected;
    try { selected = sourcePromotionChecks(checks.check_runs, requiredChecks, { allowPending: true }); }
    catch (error) {
      if (error.reason !== 'blocked-source-promotion-checks-failed') throw error;
      out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'blocked', reason: error.message, authority: false }));
      return 2;
    }
    const pending = selected.some((check) => check.status !== 'completed');
    let mode = 'direct', ordering = null;
    if (pending) {
      try { ordering = sourcePromotionOrdering(await readOrdering(), profile); }
      catch (error) {
        out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'waiting', reason: error.message, authority: false }));
        return 2;
      }
      mode = 'auto';
    }
    const authorityClass = classifyPromotion(root, base, head).class;
    const core = { schema: SOURCE_PROMOTION_SCHEMA, repository, ref, pr: pull.number, head, base,
      profileDigest: profile.profileDigest, authorityClass, requiredChecks, checks: selected, mode, ordering,
      method: mode === 'auto' ? ordering.mergeMethod : 'squash', createdAt: now(), expiresAt: now() + 300_000 };
    const plan = { ...core, digest: digest(core) };
    out(JSON.stringify({ plan, confirmation: `sha256:${plan.digest}`, authority: false }));
    return 0;
  }
  if (operation !== 'apply') promotionFail('operation', 'promote requires plan or apply');
  const saved = jsonFile(option(argv, 'plan'), 65_536, 'source-promotion-plan');
  const plan = saved?.plan ?? saved;
  const token = option(argv, 'authorize');
  if (!token || token !== `sha256:${plan.digest}`) promotionFail('confirmation', 'exact plan confirmation is required');
  const protectedBranch = profile.canonical.localRef.replace('refs/heads/', '');
  if (currentBranch(root) !== protectedBranch)
    promotionFail('canonical-required', 'apply must run from canonical trusted runtime');
  const ref = plan.ref, record = get(ref, root), head = headSha(record?.head);
  if (head !== plan.head || record.pr !== plan.pr) promotionFail('head-changed', 'published lane head or PR changed');
  validateSourcePromotionPlan(plan, { repository, ref, head, base: plan.base, profileDigest: profile.profileDigest,
    requiredChecks: profile.requiredChecks });
  if (!Number.isSafeInteger(plan.expiresAt) || plan.expiresAt < now())
    promotionFail('plan-expired', 'promotion plan expired; create a fresh plan');
  const pull = api(`repos/${repository}/pulls/${plan.pr}`);
  if (pull?.state === 'closed' && pull?.merged === true && pull?.head?.sha === plan.head) {
    out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'already-merged', head: plan.head, authority: false }));
    return 0;
  }
  if (!pull || pull.number !== plan.pr || pull.state !== 'open' || pull.head?.sha !== plan.head
      || pull.head?.repo?.full_name !== repository || pull.base?.repo?.full_name !== repository
      || pull.base?.sha !== plan.base || pull.base?.ref !== protectedBranch)
    promotionFail('source-or-base-changed', 'PR source or protected base changed since planning');
  const checks = api(`repos/${repository}/commits/${plan.head}/check-runs?filter=latest&per_page=100`);
  if (!Number.isSafeInteger(checks?.total_count) || checks.total_count > 100 || !Array.isArray(checks.check_runs)
    || checks.total_count !== checks.check_runs.length) promotionFail('checks-incomplete', 'required check inventory is incomplete');
  let selected;
  try { selected = sourcePromotionChecks(checks.check_runs, plan.requiredChecks, { allowPending: plan.mode === 'auto' }); }
  catch (error) {
    if (error.reason !== 'blocked-source-promotion-checks-pending') throw error;
    out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'waiting', reason: error.message, authority: false }));
    return 2;
  }
  if (plan.mode === 'auto') {
    sourcePromotionCheckProgress(plan.checks, selected);
    if (selected.every((check) => check.status === 'completed')) {
      out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'waiting', reason: 'Required checks completed; create a fresh direct plan', authority: false }));
      return 2;
    }
    let ordering;
    try { ordering = sourcePromotionOrdering(await readOrdering(), profile); }
    catch (error) { promotionFail('auto-merge-policy', error.message); }
    if (digest(ordering) !== digest(plan.ordering))
      promotionFail('auto-merge-policy-changed', 'protected merge ordering changed; create a fresh plan');
  } else if (JSON.stringify(selected) !== JSON.stringify(plan.checks))
    promotionFail('checks-changed', 'required check evidence changed; create a fresh plan');
  if (option(argv, 'authority-head') !== null && option(argv, 'authority-head') !== plan.head)
    promotionFail('authority-head', 'authority-head must exactly match candidate source');
  const promotion = classifyPromotion(root, plan.base, plan.head);
  if (promotion.class !== plan.authorityClass) promotionFail('authority-class-changed', 'candidate authority class changed; create a fresh plan');
  if (option(argv, 'authority-head') !== plan.head)
    promotionFail('preview-approval-required', 'Review the candidate and obtain explicit merge authorization for --authority-head=<exact head>');
  try { await verifyReviewPreview({ repository: profile.repository, cwd: root, ref, head: plan.head, base: plan.base }); }
  catch (error) { promotionFail('review-preview-required', error.message); }
  // Github fences the head, while this immediate base recheck reduces (but cannot CAS-fence) base races.
  const before = api(`repos/${repository}/pulls/${plan.pr}`);
  if (before?.state !== 'open' || before?.head?.sha !== plan.head || before?.head?.repo?.full_name !== repository
      || before?.base?.repo?.full_name !== repository || before?.base?.sha !== plan.base)
    promotionFail('pre-effect-drift', 'source or base moved before the protected merge effect');
  if (plan.mode === 'auto') {
    const mergeFlag = { merge: '--merge', rebase: '--rebase', squash: '--squash' }[plan.method];
    let mergeResult;
    try { mergeResult = provider(['pr', 'merge', String(plan.pr), '--repo', repository, '--auto', mergeFlag,
      '--match-head-commit', plan.head], false); } catch { mergeResult = null; }
    const after = api(`repos/${repository}/pulls/${plan.pr}`);
    if (after?.merged === true && after?.head?.sha === plan.head) {
      out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'merged', head: plan.head,
        mergeCommit: after.merge_commit_sha ?? null, authority: false }));
      return 0;
    }
    const observed = reviewObserver({ ref: plan.ref, expectedHead: plan.head, profile, cwd: root });
    const exact = observed?.sourceHeadBound === true && observed.review?.number === plan.pr
      && observed.review?.headRefOid === plan.head && observed.review?.state === 'OPEN';
    const armed = observed?.review?.autoMergeRequest != null || observed?.review?.mergeQueueEntry != null
      || observed?.review?.mergeStateStatus === 'QUEUED';
    if (!exact || !armed || after?.head?.sha !== plan.head || after?.base?.sha !== plan.base)
      promotionFail(mergeResult === null ? 'provider-rejected' : 'auto-merge-unverified',
        'Provider did not verify an auto-merge or merge-queue request for the exact PR head');
    out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'auto-merge-armed', head: plan.head,
      pr: plan.pr, mode: plan.ordering.mode, method: plan.method,
      queueState: observed.review.mergeQueueEntry?.state ?? observed.review.mergeStateStatus ?? 'waiting',
      authority: false }));
    return 0;
  }
  let mergeResult;
  try { mergeResult = provider(['pr', 'merge', String(plan.pr), '--repo', repository,
    '--squash', '--match-head-commit', plan.head], false); } catch { mergeResult = null; }
  if (mergeResult === null) {
    const observed = api(`repos/${repository}/pulls/${plan.pr}`);
    if (observed?.merged === true && observed?.head?.sha === plan.head) {
      out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'merged-after-uncertain-result', head: plan.head, authority: false }));
      return 0;
    }
    promotionFail('provider-rejected', 'provider rejected the protected merge; exact PR remains open');
  }
  const merged = api(`repos/${repository}/pulls/${plan.pr}`);
  if (merged?.merged !== true || merged?.head?.sha !== plan.head)
    promotionFail('merge-unverified', 'merge command returned but exact source integration is not verified');
  out(JSON.stringify({ schema: SOURCE_PROMOTION_SCHEMA, state: 'merged', head: plan.head,
    mergeCommit: merged.merge_commit_sha ?? null, authority: false }));
  return 0;
}

const COMPLETE_STATES = new Set(['published', 'queued', 'integrated']);
const completionPriority = state => state === 'integrated' ? 0 : state === 'queued' ? 1 : state === 'published' ? 2 : 3;

function fail(reason, message) {
  const error = new Error(message);
  error.reason = reason;
  throw error;
}

function integer(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    fail(`blocked-release-common-complete-${label}`, `${label} must be an integer from ${min} to ${max}`);
  return value;
}

function jsonFile(path, ceiling, label) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true })
      .decode(readBoundedStableFile(path, ceiling, label)));
  } catch (error) {
    fail('blocked-release-common-complete-bundle', `${label}: ${error.message}`);
  }
}

function branchFromLocalRef(localRef) {
  const match = typeof localRef === 'string' ? localRef.match(/^refs\/heads\/(.+)$/u) : null;
  if (!match) fail('blocked-release-common-complete-profile-invalid',
    'repository profile canonical local ref must be refs/heads/<branch>');
  return match[1];
}

function headSha(value) {
  return typeof value === 'string' && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(value) ? value : null;
}
export function resolveReleaseCommonCompleteBinding(root, ref, protectedBranch) {
  if (!isLaneRef(ref)) fail('blocked-invalid-lane-ref',
    'release-common complete requires --ref=<lane>');
  if (currentBranch(root) !== protectedBranch)
    fail('blocked-canonical-required',
      `release-common complete runs from the canonical ${protectedBranch} worktree`);
  const record = get(ref, root);
  if (!record || !COMPLETE_STATES.has(record.state))
    fail('blocked-release-common-complete-state',
      'release-common complete requires a published, queued, or integrated lane cache record');
  const head = headSha(record.head);
  if (!head)
    fail('blocked-release-common-complete-head',
      'release-common complete requires a cached published lane head');
  return Object.freeze({ ref, head, pr: Number.isSafeInteger(record.pr) ? record.pr : null });
}

export function resolveReleaseCommonCleanupRequest(argv) {
  const bundlePath = option(argv, 'bundle');
  const stopped = argv.includes('--stopped');
  if (bundlePath === null) {
    if (stopped)
      fail('blocked-release-common-complete-stopped',
        '--stopped is only valid together with --bundle=<json>');
    return Object.freeze({ bundlePath: null, stopped: false });
  }
  if (!stopped)
    fail('blocked-release-common-complete-stopped',
      'authenticated cleanup requires --stopped together with --bundle=<json>');
  return Object.freeze({ bundlePath, stopped: true });
}

export function resolveProgressiveCleanupRequest(argv) {
  const cleanup = argv.includes('--cleanup');
  const stopped = argv.includes('--stopped');
  if (!cleanup) {
    if (stopped)
      fail('blocked-progressive-completion-cleanup-stopped',
        '--stopped is only valid together with --cleanup');
    return Object.freeze({ cleanup: false, stopped: false });
  }
  if (!stopped)
    fail('blocked-progressive-completion-cleanup-stopped',
      '--cleanup requires --stopped to authorize exact path removal');
  return Object.freeze({ cleanup: true, stopped: true });
}

export async function watchReleaseCommonReview(binding, {
  timeoutMs = 60_000,
  once = false,
  initialMs = 5_000,
  now = () => performance.now(),
  sleep = delay,
  observeReview,
  emit = () => {},
} = {}) {
  if (typeof binding?.ref !== 'string' || headSha(binding?.head) === null)
    fail('blocked-release-common-complete-binding',
      'release-common complete review binding is invalid');
  if (typeof observeReview !== 'function')
    fail('blocked-release-common-complete-observer',
      'release-common complete requires a review observer');
  integer(timeoutMs, 1, 60_000, 'timeout-ms');
  integer(initialMs, 1, 60_000, 'initial-ms');

  const started = now();
  const deadline = started + timeoutMs;
  let polls = 0;
  let reason = 'observation-window-elapsed';
  let previous = null;

  const remainingMs = () => Math.max(0, Math.ceil(deadline - now()));
  while (remainingMs() > 0 && polls < 12) {
    const observation = await observeReview(binding, { remainingMs });
    polls += 1;
    if (remainingMs() === 0) break; // Late evidence cannot trigger closeout.
    const review = observation?.review ?? null;
    const merged = observation?.sourceHeadBound === true && review?.state === 'MERGED';
    const state = typeof review?.state === 'string' ? review.state : null;
    const signature = JSON.stringify([
      observation?.sourceHeadBound === true,
      observation?.reason ?? null,
      state,
      review?.mergeStateStatus ?? null,
    ]);
    const changed = signature !== previous;
    const event = {
      schema: RELEASE_COMMON_COMPLETE_SCHEMA, authority: false, ref: binding.ref, head: binding.head,
      pr: review?.number ?? binding.pr ?? null, state, mergeStateStatus: review?.mergeStateStatus ?? null,
      sourceHeadBound: observation?.sourceHeadBound === true, reason: observation?.reason ?? null,
      url: review?.url ?? null, polls, elapsedMs: Math.round(now() - started),
    };
    if (changed) { previous = signature; emit({ ...event, event: 'review_changed' }); }
    if (merged) {
      emit({ ...event, event: 'merged', nextAction: 'run_close' });
      return { code: 0, status: 'merged', review, polls, elapsedMs: Math.round(now() - started) };
    }
    if (observation?.sourceHeadBound !== true || state !== 'OPEN') {
      return {
        code: 1,
        status: 'blocked',
        reason: observation?.sourceHeadBound !== true
          ? observation?.reason ?? 'review-unbound'
          : `review-state-${String(state ?? 'unknown').toLowerCase()}`,
        review,
        polls,
        elapsedMs: Math.round(now() - started),
      };
    }
    if (once) { reason = 'single-observation'; break; }
    if (!changed) { reason = 'unchanged-state'; break; }
    if (polls === 12) { reason = 'observation-budget-elapsed'; break; }
    await sleep(Math.min(initialMs, remainingMs()));
  }

  emit({
    schema: RELEASE_COMMON_COMPLETE_SCHEMA,
    event: 'verified_wait',
    reason,
    authority: false,
    ref: binding.ref,
    head: binding.head,
    pr: binding.pr ?? null,
    polls,
    elapsedMs: Math.round(now() - started),
    recheckAfterMs: 60_000,
    nextAction: 'continue_independent_work',
  });
  return { code: 2, status: 'waiting', reason,
    polls, elapsedMs: Math.round(now() - started) };
}


export async function runReleaseCommonCleanup({
  root,
  ref,
  bundlePath,
  stopped,
  out = (line) => process.stdout.write(`${line}\n`),
  planCompletionClose,
  applyCompletionClose,
} = {}) {
  if (bundlePath === null) return 0;
  if (typeof planCompletionClose !== 'function' || typeof applyCompletionClose !== 'function') {
    const module = await import('./agentic-os-completion-close.mjs');
    planCompletionClose = module.planCompletionClose;
    applyCompletionClose = module.applyCompletionClose;
  }
  const bundle = jsonFile(bundlePath, 4_194_304, 'completion-bundle');
  const repository = loadRepositoryProfile({ repository: root }).repository;
  const assertWorkflowCurrent = createWorkflowEffectGuard(() => cleanupWorkflowContext(root, ref, repository));
  assertWorkflowCurrent();
  const planned = await planCompletionClose(root, ref, bundle);
  out(JSON.stringify(planned));
  if (planned.repository !== repository) fail('blocked-release-common-cleanup-repository', 'cleanup planning changed repository identity');
  assertWorkflowCurrent();
  const applied = await applyCompletionClose(root, ref, bundle, planned,
    planned.authorizationDigest, { stopped });
  out(JSON.stringify(applied));
  return 0;
}
export function resolveCloseoutCleanupPolicy(root, profile, { allowUntrackedCanonical = false } = {}) {
  const noCI = profile.requiredChecks.length === 0;
  const current = releaseCommonLocalCleanupPolicy(root, profile, { allowUntrackedCanonical, allowEmptyChecks: noCI });
  if (!noCI) return current;
  const { worktreeProjection, worktreeRegistration } = current.protectedCleanupPolicy;
  if (current.requiredChecks.length || worktreeProjection !== 'retain' || worktreeRegistration !== 'retain')
    fail('blocked-release-common-local-cleanup-policy', 'No-CI closeout requires an empty required-check policy and recoverable retention');
  return { ...current, mode: NO_CI_MODE };
}

export async function runReleaseCommonLocalCleanup({
  root, ref, profile, cleanupDisposition = undefined,
  out = (line) => process.stdout.write(`${line}\n`),
  err = (line) => process.stderr.write(`${line}\n`),
  now = Date.now,
  api = githubRead, allowUntrackedCanonical = false, observeReview = observeGitHubReview,
} = {}) {
  try {
    if (cleanupDisposition !== undefined && !['quarantine', 'remove-clean'].includes(cleanupDisposition)) fail('blocked-release-common-cleanup-disposition', 'cleanup disposition must be quarantine or remove-clean'); const current = resolveCloseoutCleanupPolicy(root, profile, { allowUntrackedCanonical });
    const noCI = current.mode === NO_CI_MODE;
    const status = inspectCompletionStatus(root, ref, { protectedBranch: 'main' }, profile, { allowUntrackedCanonical });
    if (status.findings.some(item => item.code === 'lane-dirty-state-unknown')) fail('blocked-release-common-lane-state-unknown', 'recover or disposition missing checkout bytes before closeout');
    const record = get(ref, root);
    let pr = record?.pr, cleanupRecord = record, inheritedReview = null;
    if (record && pr == null && COMPLETE_STATES.has(record.state) && headSha(record.head)) {
      const observed = observeReview({ ref, expectedHead: record.head, profile, cwd: root });
      if (observed.sourceHeadBound === true && observed.review?.state === 'MERGED')
        pr = observed.review.number;
    }
    if (record?.state === 'active' && pr == null && record.head === status.lane.head) { const predecessor = sameHeadSuccessorPredecessor({ root, ref, observed: record, targetPath: status.lane.path, head: status.lane.head });
      if (predecessor && !noCI && status.closeout.canonicalCurrent && status.closeout.sourceIntegrated === true && status.lane.mounted && status.lane.clean) { const observed = observeReview({ ref: predecessor.ref, expectedHead: status.lane.head, profile, cwd: root });
        if (observed.sourceHeadBound === true && observed.review?.state === 'MERGED' && observed.review.headRefName === predecessor.ref && observed.review.headRefOid === status.lane.head) { pr = observed.review.number; cleanupRecord = predecessor; inheritedReview = { ref: predecessor.ref, head: status.lane.head, pr }; } } }
    if (!Number.isSafeInteger(pr) || pr < 1)
      fail('blocked-release-common-local-cleanup-review', 'local cleanup requires one exact merged review record');
    if (!status.lane.path || status.lane.mounted !== true || status.lane.clean !== true)
      fail('blocked-release-common-local-cleanup-lane', 'local cleanup requires one exact mounted clean lane');
    const assertWorkflowCurrent = createWorkflowEffectGuard(() => cleanupWorkflowContext(root, ref, profile.repository));
    assertWorkflowCurrent();
    const workflow = noCI ? null : inferMergedReviewWorkflow({ repository: current.repository, pr, requiredChecks: [...current.requiredChecks].sort() }, { cwd: root, api });
    const observeInheritedReview = () => { const predecessor = sameHeadSuccessorPredecessor({ root, ref, observed: get(ref, root), targetPath: status.lane.path, head: inheritedReview?.head }),
      laneReview = observeReview({ ref: inheritedReview?.ref, expectedHead: inheritedReview?.head, profile, cwd: root }),
      review = observeMergedReview({ repository: current.repository, pr: inheritedReview?.pr, requiredChecks: [...current.requiredChecks].sort(), workflow, mode: RECOVERY_MODE }, { cwd: root, api });
      if (!predecessor || predecessor.ref !== inheritedReview.ref || predecessor.pr !== inheritedReview.pr || laneReview.sourceHeadBound !== true || laneReview.review?.state !== 'MERGED' || laneReview.review.number !== inheritedReview.pr || laneReview.review.headRefOid !== inheritedReview.head || laneReview.review.headRefName !== inheritedReview.ref || review.branch !== inheritedReview.ref || review.head !== inheritedReview.head) fail('blocked-release-common-local-cleanup-review', 'inherited predecessor review or successor lineage changed'); return review; };
    const inheritedReviewBeforePlan = inheritedReview ? observeInheritedReview() : null;
    const resolvePolicy = (policyRoot, mode) => { if (policyRoot !== root || mode !== current.mode) fail('blocked-release-common-local-cleanup-policy', 'local cleanup policy drifted'); return resolveCloseoutCleanupPolicy(root, profile, { allowUntrackedCanonical }); };
    const cleanupOptions = { now, api, resolvePolicy, ...(!noCI && { observeRemote: () => `${current.canonical}\trefs/heads/main` }) };
    const planWorkflow = inheritedReview ? null : workflow;
    const plan = planUserCleanup({ cwd: root, target: status.lane.path, pr, requiredChecks: [...current.requiredChecks].sort(), workflow: planWorkflow, noCI,
      recovery: !noCI, cleanupDisposition, ...(inheritedReview && { currentIntegrationRecord: { state: cleanupRecord.state, head: cleanupRecord.head, baseSha: cleanupRecord.baseSha, pr: cleanupRecord.pr } }),
    }, { ...cleanupOptions, maxContentEntries: current.limits.projectionEntryCeiling });
    if (plan.branch !== ref || plan.head !== status.lane.head) fail('blocked-release-common-local-cleanup-review', 'cleanup review does not match the exact lane');
    out(JSON.stringify(plan));
    assertWorkflowCurrent(); if (inheritedReview && governanceDigest(inheritedReviewBeforePlan) !== governanceDigest(observeInheritedReview())) fail('blocked-release-common-local-cleanup-review', 'inherited merged review or required-check evidence changed before cleanup');
    const receipt = applyUserCleanup(plan, {
      cwd: root,
      authorization: `agentic-os:user-cleanup:${plan.planDigest}`,
      stopped: true,
      ...cleanupOptions,
    });
    out(JSON.stringify(receipt));
    return 0;
  } catch (error) {
    err(`${error.reason ?? 'blocked-release-common-local-cleanup'}: ${error.message}`);
    return 1;
  }
}

export async function runReleaseCommonCompleteWait({
  root,
  argv,
  profile,
  protectedBranch = branchFromLocalRef(profile?.canonical?.localRef),
  once = false,
  out = (line) => process.stdout.write(`${line}\n`),
  err = (line) => process.stderr.write(`${line}\n`),
  observeReview = ({ ref, head }, { remainingMs }) => observeGitHubReview({
    ref, expectedHead: head, profile, cwd: root,
    provider: (args, options) => gh(args, { ...options, timeoutMs: Math.max(1, Math.min(15_000, remainingMs())) }),
  }),
} = {}) {
  try {
    const ref = option(argv, 'ref');
    const timeoutMs = Number(option(argv, 'timeout-ms', '60000'));
    const status = inspectCompletionStatus(root, ref, { protectedBranch }, profile);
    if (status.findings.some(item => item.code === 'lane-dirty-state-unknown'))
      fail('blocked-release-common-lane-state-unknown', 'recover or disposition missing checkout bytes before waiting on review');
    const binding = resolveReleaseCommonCompleteBinding(root, ref, protectedBranch);
    const result = await watchReleaseCommonReview(binding, {
      timeoutMs, once,
      observeReview,
      emit: (event) => out(JSON.stringify(event)),
    });
    if (result.code === 1) {
      err(`blocked-release-common-complete-review: ${result.reason}`);
    } else if (result.code === 2) {
      err('verified-wait-release-common-complete: exact review is still pending; continue independent work, or report the dependency and yield.');
    }
    return result.code;
  } catch (error) {
    err(`${error.reason ?? 'blocked-release-common-complete'}: ${error.message}`);
    return 1;
  }
}
/** One bounded pass over registered immediate children; existing owners govern every effect. */
export async function runProgressiveCompletion({ root, directory = null, ref = null, timeoutMs = 60_000, policy, profile, complete,
  out = line => process.stdout.write(`${line}\n`), now = () => performance.now(),
  inventory = worktreeInventory, record = get, status = inspectCompletionStatus, cleanup = { cleanup: false },
} = {}) {
  integer(timeoutMs, 1, 60_000, 'timeout-ms'); const selectedPath = directory === null && ref !== null ? inventory(root).find(row => row.branch === ref)?.path ?? null : null;
  if (directory === null) directory = selectedPath ? dirname(selectedPath) : null;
  if (directory === null) fail('blocked-progressive-completion-selection', 'ref must identify one registered worktree directly under --worktrees');
  if (currentBranch(root) !== policy.protectedBranch || !directory || !isAbsolute(directory)
    || realpathSync(directory) !== resolve(directory)) fail('blocked-progressive-completion-scope',
    'Use canonical main and one absolute directory without symbolic links');
  directory = resolve(directory);
  let targets = inventory(root).filter(row => row.path !== root && dirname(row.path) === directory)
    .map(target => ({ target, bound: isLaneRef(target.branch) ? record(target.branch, root) : null }))
    .sort((a, b) => completionPriority(a.bound?.state) - completionPriority(b.bound?.state) || a.target.path.localeCompare(b.target.path));
  if (ref !== null) {
    targets = targets.filter(({ target }) => target.branch === ref);
    if (targets.length !== 1) fail('blocked-progressive-completion-selection', 'ref must identify one registered worktree directly under --worktrees');
  }
  if (targets.length > 32) fail('blocked-progressive-completion-budget', 'Select at most 32 registered worktrees');
  const eligibleTarget = ({ target, bound }) => COMPLETE_STATES.has(bound?.state) && bound.head === target.head
    && bound.worktree === target.path && bound.recovery?.dirtyState !== 'unobservable-at-missing-path'
    && !target.locked && !target.prunable;
  let eligibleRemaining = targets.filter(eligibleTarget).length;
  const deadline = now() + timeoutMs, results = []; for (const { target, bound } of targets) {
    let result = { path: target.path, ref: target.branch, head: target.head, status: 'blocked', reason: null }; try {
      const remaining = Math.ceil(deadline - now());
      if (!bound || !COMPLETE_STATES.has(bound.state)) result = (await import('../src/completion.mjs')).projectProgressiveCloseout(target, target.branch ? status(root, target.branch, policy, profile) : null, bound);
      else if (bound.recovery?.dirtyState === 'unobservable-at-missing-path') result.reason = 'lane-dirty-state-unknown';
      else if (target.locked || target.prunable || bound.head !== target.head || bound.worktree !== target.path)
        result.reason = target.locked || target.prunable ? 'worktree-not-completable' : 'lane-binding-drift';
      else if (remaining <= 0) result = { ...result, status: 'deferred', reason: 'pass-budget' };
      else {
        const guard = () => {
          const fresh = inventory(root).find(row => row.path === target.path), current = record(target.branch, root);
          if (!fresh || fresh.branch !== target.branch || fresh.head !== target.head || fresh.locked || fresh.prunable
            || current?.head !== bound.head || current?.pr !== bound.pr || current?.worktree !== target.path)
            fail('worktree-binding-drift', 'Retain the changed worktree and reobserve its exact binding');
        };
        guard();
        const code = await complete(target.branch, Math.min(60_000, Math.max(1, Math.ceil(remaining / Math.max(1, eligibleRemaining--)))), guard);
          const settled = code === 0 ? status(root, target.branch, policy, profile) : null, closeout = settled?.closeout, adlcState = closeout?.adlcState ?? (closeout?.missionState === 'source_complete' ? 'complete' : null),
            sourceState = closeout?.sourceState ?? (adlcState === 'cleanup_pending' ? 'source_complete' : closeout?.missionState ?? null), retentionState = closeout?.retentionState ?? (adlcState === 'cleanup_pending' ? 'cleanup-pending' : null), residueDisposition = closeout?.residueDisposition ?? null,
            deliveryState = closeout?.deliveryState ?? (adlcState === 'delivery_pending' ? 'pending' : adlcState === 'delivery_scope_pending' ? 'scope-pending' : adlcState === 'complete' && ['delivery-bound', 'delivery-and-retirement-bound'].includes(closeout?.completionScope) ? 'deployed' : 'not-required'), settledState = sourceState === 'source_complete' && ['complete', 'source_complete', 'cleanup_pending', 'delivery_pending', 'delivery_scope_pending', 'retirement_pending'].includes(adlcState) ? adlcState : null;
          result = { ...result, status: code === 2 ? 'waiting' : code !== 0 ? 'blocked' : settledState ?? 'blocked', sourceState, missionState: closeout?.missionState ?? null, adlcState, retentionState, residueDisposition, cleanupSatisfied: closeout?.cleanupSatisfied ?? null, deliveryState, completionScope: closeout?.completionScope ?? null, nextAction: closeout?.nextAction ?? null, reason: code === 2 ? 'review-pending' : code !== 0 ? 'completion-refused' : settledState ? null : 'closeout-incomplete' };
      }
    } catch (error) { result.reason = error.reason ?? error.message; }
    results.push(result);
    out(JSON.stringify({ schema: 'agentic-os/progressive-completion/v2', authority: false, event: 'worktree', ...result }));
  }
  const completed = results.filter(row => ['complete', 'source_complete'].includes(row.status)).length, deliveryPending = results.filter(row => ['pending', 'scope-pending', 'invalid'].includes(row.deliveryState)).length, cleanupPending = results.filter(row => row.residueDisposition?.startsWith('stale-') || row.retentionState === 'cleanup-pending').length, deliberateRetained = results.filter(row => row.residueDisposition === 'deliberate-retained').length, nextActions = results.filter(row => row.nextAction).map(({ path, ref, adlcState, completionScope, residueDisposition, nextAction }) => ({ path, ref, adlcState, completionScope, residueDisposition, ...nextAction }));
  out(JSON.stringify({ schema: 'agentic-os/progressive-completion/v2', authority: false, event: 'summary', selected: targets.length, sourceComplete: results.filter(row => row.sourceState === 'source_complete').length, completed, deliveryComplete: results.filter(row => ['deployed', 'no-deploy'].includes(row.deliveryState)).length, deliveryPending, cleanupPending, deliberateRetained, retirementPending: results.filter(row => row.status === 'retirement_pending').length, remaining: targets.length - completed, nextActions, results }));
  const code = results.some(row => row.status === 'blocked') ? 1 : completed === targets.length ? 0 : 2;
  if (cleanup.cleanup === true) {
    const result = targets.length > 0
      ? { status: 'deferred', reason: 'selected-worktrees-remain' }
      : code !== 0 ? { status: 'deferred', reason: code === 2 ? 'completion-open' : 'completion-blocked' }
        : removeInactiveProgressiveCompletionTarget({ root, directory, inventory });
    out(JSON.stringify({ schema: 'agentic-os/progressive-completion/v2', authority: false,
      event: 'cleanup', path: directory, ...result }));
    if (result.status === 'deferred' && code === 0) return 2;
  }
  return code;
}
