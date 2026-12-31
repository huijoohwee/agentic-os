import { createHash } from 'node:crypto';
import { graphQlUnavailable } from '../src/github-provider.mjs';

export const SOURCE_PROMOTION_SCHEMA = 'agentic-os/authorized-source-promotion/v1';
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const promotionFail = (reason, message) => {
  const error = new Error(message);
  error.reason = `blocked-source-promotion-${reason}`;
  throw error;
};

export function validateSourcePromotionPlan(plan, { repository, ref, head, base, profileDigest, requiredChecks }) {
  const { digest: supplied, ...core } = plan ?? {};
  if (plan?.schema !== SOURCE_PROMOTION_SCHEMA || plan.repository !== repository
    || plan.ref !== ref || plan.head !== head || plan.base !== base || plan.profileDigest !== profileDigest
    || !['merge', 'rebase', 'squash'].includes(plan.method) || !['direct', 'auto'].includes(plan.mode ?? 'direct')
    || (plan.mode !== 'auto' && plan.method !== 'squash')
    || (plan.mode === 'auto' && (!plan.ordering || plan.ordering.autoMerge !== true
      || !['fresh-base', 'merge-queue'].includes(plan.ordering.mode) || plan.method !== plan.ordering.mergeMethod))
    || JSON.stringify(plan.requiredChecks) !== JSON.stringify([...requiredChecks].sort())
    || supplied !== digest(core)) promotionFail('plan-binding', 'promotion plan does not match current repository, source, base, or required checks');
  return plan;
}

export function sourcePromotionOrdering(observation, profile) {
  const requiredChecks = [...profile.requiredChecks].sort(), visible = [...(observation?.requiredChecks ?? [])].sort();
  const queueSelected = profile.capabilities?.includes('tested-protected-ordering:merge-queue') === true
    || observation?.policy?.mergeQueueRequired === true;
  const methodName = observation?.queueRuleset?.rules?.find(rule => rule.type === 'merge_queue')?.parameters?.merge_method?.toUpperCase();
  const queueMethod = ({ MERGE: 'merge', REBASE: 'rebase', SQUASH: 'squash' })[methodName] ?? null;
  const queueReady = queueSelected && observation?.queueEnabled === true && observation?.queuePolicySatisfied === true
    && observation?.mergeGroupSupported === true && queueMethod !== null;
  const queueRequired = observation?.policy?.mergeQueueRequired === true;
  const mode = queueReady ? 'merge-queue' : !queueRequired && observation?.strict === true
    && observation?.effectiveMergeMethods?.includes('squash') ? 'fresh-base' : null;
  const mergeMethod = mode === 'merge-queue' ? queueMethod : mode === 'fresh-base' ? 'squash' : null;
  if (!observation || observation.available !== true || observation.identityBound !== true
    || observation.repo !== profile.repository || observation.observationErrors?.length !== 0
    || (observation.blockingObservationErrors?.length ?? 0) !== 0 || observation.autoMerge !== true
    || observation.handoffPolicySatisfied !== true || observation.pullRequestRequired !== true
    || observation.pullRequestPolicySatisfied !== true || !requiredChecks.every(check => visible.includes(check)) || !mode || !mergeMethod)
    promotionFail('auto-merge-policy', 'pending checks require enabled auto-merge, exact required checks, and observed fresh-base or tested queue protection');
  return { repository: observation.repo, mode, mergeMethod, strict: observation.strict, autoMerge: observation.autoMerge,
    pullRequestRequired: observation.pullRequestRequired, pullRequestPolicySatisfied: observation.pullRequestPolicySatisfied,
    requiredChecks, queueEnabled: observation.queueEnabled, queuePolicySatisfied: observation.queuePolicySatisfied,
    mergeGroupSupported: observation.mergeGroupSupported };
}

export function requestSourcePromotionAutoMerge({ plan, profile, root, provider, api, reviewObserver }) {
  const mergeFlag = { merge: '--merge', rebase: '--rebase', squash: '--squash' }[plan.method];
  let mergeResult;
  try { mergeResult = provider(['pr', 'merge', String(plan.pr), '--repo', plan.repository, '--auto', mergeFlag,
    '--match-head-commit', plan.head], false); } catch { mergeResult = null; }
  const unavailable = mergeResult === null && graphQlUnavailable();
  const after = api(`repos/${plan.repository}/pulls/${plan.pr}`);
  if (after?.merged === true && after?.head?.sha === plan.head) return { schema: SOURCE_PROMOTION_SCHEMA,
    state: 'merged', head: plan.head, mergeCommit: after.merge_commit_sha ?? null, authority: false };
  const observed = reviewObserver({ ref: plan.ref, expectedHead: plan.head, profile, cwd: root });
  const exact = observed?.sourceHeadBound === true && observed.review?.number === plan.pr
    && observed.review?.headRefOid === plan.head && observed.review?.state === 'OPEN';
  const armed = observed?.review?.autoMergeRequest != null || observed?.review?.mergeQueueEntry != null
    || observed?.review?.mergeStateStatus === 'QUEUED';
  if (unavailable && exact && !armed && after?.base?.sha === plan.base) return { schema: SOURCE_PROMOTION_SCHEMA, state: 'waiting',
    reason: 'Required checks are pending and auto-merge needs GitHub GraphQL, which is unavailable here; rerun END after they pass', authority: false };
  if (!exact || !armed || after?.head?.sha !== plan.head || after?.base?.sha !== plan.base)
    promotionFail(mergeResult === null ? 'provider-rejected' : 'auto-merge-unverified',
      'Provider did not verify an auto-merge or merge-queue request for the exact PR head');
  return { schema: SOURCE_PROMOTION_SCHEMA, state: 'auto-merge-armed', head: plan.head,
    pr: plan.pr, mode: plan.ordering.mode, method: plan.method,
    queueState: observed.review.mergeQueueEntry?.state ?? observed.review.mergeStateStatus ?? 'waiting', authority: false };
}
