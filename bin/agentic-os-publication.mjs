import { privateBlockers } from '../lib/github-private-release.mjs';
import { checkFleetReuse } from '../scripts/check-fleet-reuse.mjs';
/** Native exact-candidate publication; lazy-loaded by both CLI publication routes. */
import { git, gitLines, repoRoot, currentBranch, remoteTransport, headSha, publishExactRef,
  bindPublishedUpstream, remoteRefSha, fetch as gitFetch, worktrees, isAncestor } from '../src/git.mjs';
import { checkoutId } from '../src/canonical-resources.mjs';
import { isLaneRef } from '../src/lane-id.mjs';
import { providerAdapterRequired, successorLineage, transition } from '../src/lane-state.mjs';
import * as store from '../src/lane-records.mjs';
import { providerAdapter } from '../lib/provider-adapter.mjs';
import { assertDisjointReservation, commitReservedChanges, parseWritePaths } from '../src/worktree.mjs';
import { integrationProof } from '../src/patch-identity.mjs';
import { isBoundLane } from '../src/guard-main.mjs';
import { providerKind } from '../lib/consumer-release-enforcement.mjs';
import * as report from './agentic-os-report.mjs';
import { assertPublicationPreflight, classifyPromotion, publicationByteRisks, assertFlightRequirements,
  pullRequestText, validateReviewBody, assertProfileCurrent, assertProtectedRefCurrent } from './agentic-os-auxiliary.mjs';
import { option } from './agentic-os-argv.mjs';
import { createWorkflowEffectGuard, rebindWorkflowCandidate } from './agentic-os-workflow.mjs';
export function cmdLand(cwd, argv, profile, policy, { out, err, projectCache, effectReceipt, remoteName, localChecks }) {
  const root = repoRoot(cwd), ref = currentBranch(root);
  if (!ref || !isLaneRef(ref)) {
    err(`land runs inside a lane worktree. current branch: ${ref ?? 'detached'}`);
    err('open one with: npm run lane -- <scope>');
    return 1;
  }
  if (!isBoundLane(ref, root)) {
    err('blocked-unbound-lane: land requires the registered linked worktree for this lane');
    return 1;
  }
  const laneStore = store.load(root);
  const record = laneStore.lanes[ref];
  const lineage = successorLineage(record);
  if (lineage === false) { err('blocked-successor-cache-race: successor lineage payload is invalid'); return 1; }
  if (record?.state === 'planned' && lineage) {
    err(`blocked-successor-recovery-required: rerun npm run successor -- ${record.scope} --expected-head=${lineage.predecessorHead}`);
    return 1;
  }
  let committingReservedCandidate = false;
  const workflowContext = () => {
    const registration = worktrees(root).find(row => row.path === root && row.branch === ref);
    if (!registration) throw new Error('blocked-publication-worktree-binding');
    return { root, repository: profile.repository, phase: 'ci', ref,
      worktreeId: checkoutId(registration.path), revision: headSha('HEAD', root),
      dirty: !committingReservedCandidate && Boolean(git(['status', '--porcelain', '--untracked-files=all'], { cwd: root })) };
  }, assertWorkflowCurrent = createWorkflowEffectGuard(workflowContext), message = option(argv, 'message');
  let configuredFlight = null, beforeCommit, expectedDecision;
  committingReservedCandidate = message !== null;
  try {
    if (message === null) assertWorkflowCurrent('dependencies');
    else { beforeCommit = workflowContext(); expectedDecision = assertWorkflowCurrent('dependencies'); }
    configuredFlight = assertFlightRequirements(root, 'pre');
  } finally { committingReservedCandidate = false; }
  const bodyFile = option(argv, 'body-file'), title = option(argv, 'title');
  validateReviewBody(root, ref, bodyFile, title);
  const writePaths = (record?.writePaths ?? []).flatMap((path) => parseWritePaths(path));
  const remote = remoteName(policy, root), capturedRemote = remoteTransport(remote, root);
  const kind = providerKind(profile), host = providerAdapter(profile);
  const assertUpdate = (prior) => {
    if (record?.state === 'queued') throw Object.assign(new Error('A queued candidate cannot be updated'), { reason: 'blocked-publication-review-update' });
    if (!isAncestor(prior, headSha('HEAD', root), root))
      throw Object.assign(new Error('Published source ancestry must be retained'), { reason: 'blocked-published-head-drift' });
    if (host && policy.pullRequestRequired)
      return host.assertOpenReviewUpdate({ ref, expectedHead: prior, expectedPr: record?.pr, profile, cwd: root });
    if (kind !== 'local' && providerAdapterRequired(policy)) throw new Error('blocked-publication-update-adapter');
  };
  if (message !== null) {
    if (writePaths.length === 0) {
      err('blocked-write-scope-missing: autonomous land requires an admitted --write reservation');
      return 1;
    }
    assertDisjointReservation({ cwd: root, ref, writePaths,
      protectedRef: policy.protectedRef, records: laneStore.lanes });
    const advertised = remoteRefSha(remote, ref, root, capturedRemote.fetchUrl);
    if (advertised && (advertised !== headSha('HEAD', root) || publicationByteRisks(root).blocked)) assertUpdate(advertised);
    const committed = commitReservedChanges({ cwd: root, writePaths, message });
    if (committed) {
      out(`committed ${committed.head.slice(0, 9)} (${committed.paths.length} path(s))`);
      rebindWorkflowCandidate({ root, repository: profile.repository, ref, worktreeId: beforeCommit.worktreeId, expectedDecision,
        previousRevision: beforeCommit.revision, revision: committed.head });
    }
  }
  if (providerAdapterRequired(policy) && !host && kind !== 'local') {
    err(`blocked-provider-adapter-${kind}: no landing adapter matches the selected profile policy`);
    return 1;
  }
  // A present invalid optional cache must fail before fetch mutates local provider evidence.
  store.load(root);
  assertWorkflowCurrent();
  const laneHeadSha = assertPublicationPreflight(root, null, configuredFlight);
  effectReceipt('fetch', gitFetch(remote, root, capturedRemote.fetchUrl));
  const baseSha = assertProfileCurrent(root, policy, profile);
  if (!baseSha) {
    err(`blocked-base-not-fetched: ${policy.protectedRef} is unavailable after fetch`);
    return 1;
  }
  if (kind === 'local') localChecks(root, profile, ref, writePaths, baseSha, laneHeadSha);
  assertWorkflowCurrent();
  checkFleetReuse({root, repository: profile.repository, revision: laneHeadSha, base: baseSha});
  const publishedHead = remoteRefSha(remote, ref, root, capturedRemote.fetchUrl);
  // An existing published revision remains immutable and recoverable. Only a new
  // publication must include the protected base just fetched by its native owner.
  if (!publishedHead && !isAncestor(baseSha, laneHeadSha, root)) {
    err('blocked-publication-stale-base: protected base is not an ancestor of this unpublished candidate; preserve source and refresh through native admission');
    return 1;
  }
  const commits = gitLines(['rev-list', `${baseSha}..${laneHeadSha}`], { cwd: root }).length;
  const reviewText = bodyFile !== null || host && policy.pullRequestRequired
    ? pullRequestText(root, ref, laneHeadSha, baseSha, bodyFile, title) : null;
  assertPublicationPreflight(root, laneHeadSha, configuredFlight);
  if (integrationProof(baseSha, laneHeadSha, { cwd: root })) {
    err('blocked-already-integrated: do not republish; reap can classify for public governance');
    return 1;
  }
  const publicationBlockers = observation => privateBlockers(observation,
    host.blockingReasons(observation, policy), {profile, root, ref, base: baseSha, head: laneHeadSha, out});
  const providerPreflight = host && providerAdapterRequired(policy)
    ? host.observe({ cwd: root, profile }) : null;
  const providerBlockers = providerPreflight
    ? publicationBlockers(providerPreflight) : [];
  if (providerPreflight && (providerPreflight.available !== true
      || providerPreflight.repo === null
      || providerBlockers.length > 0)) {
    err(`blocked-provider-observation-incomplete: ${providerBlockers.join(', ')}`);
    return 1;
  }
  const updating = publishedHead !== null && publishedHead !== laneHeadSha;
  if (updating) assertUpdate(publishedHead);
  const state = publishedHead ? 'published' : 'active';
  const publishFacts = {
    onCanonicalBranch: false, dirtyTracked: false, laneCommits: commits, pushed: false,
  };
  const preflight = state === 'active' ? transition('active', 'publish', publishFacts) : null;
  if (preflight && preflight.reason !== 'blocked-not-pushed') {
    err(report.formatRefusal(preflight, 'commit your work, then run npm run land again'));
    return 1;
  }
  if (state === 'active' || updating) {
    assertFlightRequirements(root, 'in', configuredFlight);
    assertProtectedRefCurrent(root, policy.protectedRef, baseSha);
    assertWorkflowCurrent();
    if (updating) assertUpdate(publishedHead);
    effectReceipt(updating ? 'publish-exact-fast-forward' : 'publish-exact-new-ref',
      publishExactRef(remote, ref, laneHeadSha, root, capturedRemote.fetchUrl, publishedHead));
    out(`pushed ${ref} @ ${laneHeadSha.slice(0, 9)}`);
  }
  const postPublishRisks = publicationByteRisks(root);
  if (headSha('HEAD', root) !== laneHeadSha || postPublishRisks.blocked) {
    err('blocked-lane-head-moved-after-publish: exact published revision retained; preserve this lane');
    return 1;
  }
  const observedRemoteHead = remoteRefSha(remote, ref, root, capturedRemote.fetchUrl);
  if (observedRemoteHead !== laneHeadSha) {
    err(`blocked-not-pushed: ${remote} advertises ${observedRemoteHead ?? 'no exact ref'}`);
    return 1;
  }
  if (state === 'active') {
    const publish = transition('active', 'publish', {
      ...publishFacts,
      pushed: true,
    });
    if (!publish.ok) {
      err(report.formatRefusal(publish, 'the pushed lane did not satisfy publication guards'));
      return 1;
    }
  }
  effectReceipt('publication-tracking', bindPublishedUpstream(remote, ref, laneHeadSha, root, capturedRemote.fetchUrl, updating ? publishedHead : record?.head));
  projectCache({ ref, state: 'published', head: laneHeadSha }, root);
  if (kind === 'local') {
    out(JSON.stringify({ state: 'published', ref, head: laneHeadSha, requiredChecks: profile.requiredChecks,
      next: `approve --ref=${ref} --expected-head=${laneHeadSha} --integrate` }));
    return 0;
  }
  if (!host || !policy.pullRequestRequired) {
    out('published exact lane ref; no pull-request integration capability selected');
    return 0;
  }
  const observed = host.observe({ cwd: root, profile });
  const promotion = classifyPromotion(root, baseSha, laneHeadSha);
  const observedBlockers = publicationBlockers(observed);
  if (observed.available !== true || observed.repo === null || observedBlockers.length > 0) {
    projectCache({ ref, state: 'published', head: laneHeadSha }, root);
    err('blocked-provider-observation-incomplete: exact published lane retained; exact repository and policy facts are required');
    return 1;
  }
  if (observed.remoteUrlDigest !== providerPreflight.remoteUrlDigest) {
    err('blocked-provider-remote-race: exact published lane retained; provider handoff refused');
    return 1;
  }
  assertProtectedRefCurrent(root, policy.protectedRef, baseSha);
  assertWorkflowCurrent();
  const handed = host.enqueue(ref, {
    cwd: root,
    expectedHead: laneHeadSha,
    expectedRepository: observed.repo,
    baseBranch: policy.protectedBranch, preserveExistingText: bodyFile === null,
    canAdvanceReviewHead: prior => prior !== laneHeadSha && isAncestor(prior, laneHeadSha, root),
    assertSourceHead: () => {
      assertWorkflowCurrent();
      assertFlightRequirements(root, 'in', configuredFlight);
      return remoteRefSha(remote, ref, root, capturedRemote.fetchUrl) === laneHeadSha;
    },
    ...reviewText,
  });
  let finalObserved;
  try {
    finalObserved = host.observe({ cwd: root, profile });
  } catch {
    projectCache({ ref, state: 'published', head: laneHeadSha,
      pr: handed.pr?.number ?? null, handoff: handed }, root);
    err('blocked-provider-final-observation: provider effects retained; final observation failed');
    return 1;
  }
  const finalProviderBlockers = publicationBlockers(finalObserved);
  if (finalObserved.available !== true || finalObserved.repo === null
      || finalProviderBlockers.length > 0) {
    projectCache({ ref, state: 'published', head: laneHeadSha,
      pr: handed.pr?.number ?? null, handoff: handed }, root);
    err('blocked-provider-observation-incomplete: provider effects retained; selected policy facts changed after handoff');
    return 1;
  }
  if (finalObserved.remoteUrlDigest !== observed.remoteUrlDigest) {
    projectCache({ ref, state: 'published', head: laneHeadSha,
      pr: handed.pr?.number ?? null, handoff: handed }, root);
    err('blocked-provider-remote-race: provider effects retained; final remote identity changed');
    return 1;
  }
  const finalRemoteHead = remoteRefSha(remote, ref, root, capturedRemote.fetchUrl);
  if (finalRemoteHead !== laneHeadSha) {
    projectCache({ ref, state: 'published', head: laneHeadSha,
      pr: handed.pr?.number ?? null, handoff: handed }, root);
    err(`blocked-provider-source-ref-race: provider effects retained; ${remote} advertises ${finalRemoteHead ?? 'no exact ref'}`);
    return 1;
  }
  const orderingFacts = {
    providerObservationComplete: true,
    handoffPolicySatisfied: finalObserved.handoffPolicySatisfied,
    queueEnabled: policy.mergeQueueRequired && finalObserved.queueEnabled,
    queuePolicySatisfied: finalObserved.queuePolicySatisfied,
    requiredChecksSatisfied: policy.requiredChecks.every(
      (check) => finalObserved.requiredChecks?.includes(check),
    ),
    mergeGroupSupported: finalObserved.mergeGroupSupported,
  };
  const toleratedReviewProjection = handed.ok === false
    && handed.reason === 'tested-ordering-unavailable'
    && handed.reviewRequiresAttention === false
    && handed.sourceHeadBound === true
    && handed.testedProtectedOrdering === false
    && handed.pr !== null;
  if (!handed.ok && !toleratedReviewProjection) {
    projectCache({ ref, state: 'published', head: laneHeadSha,
      pr: handed.pr?.number ?? null, handoff: handed }, root);
    if (handed.pr?.url) out(`projected exact review: ${handed.pr.url}`);
    err(`provider handoff refused: ${handed.reason ?? 'unknown'}`);
    return 1;
  }
  if (handed.testedProtectedOrdering) {
    const queued = transition('published', 'enqueue', {
      ...orderingFacts, laneHeadSha, providerReceipt: handed,
    });
    if (!queued.ok) {
      projectCache({ ref, state: 'published', head: laneHeadSha,
        pr: handed.pr?.number ?? null, handoff: handed }, root);
      err(report.formatRefusal(queued, 'observed ordering does not satisfy repository policy'));
      return 1;
    }
    projectCache({ ref, state: 'queued', head: laneHeadSha,
      pr: handed.pr?.number ?? null, handoff: handed, mode: 'merge-queue' }, root);
    out(handed.pr?.url ? `observed external queue entry: ${handed.pr.url}`
      : 'observed external queue entry');
    return 0;
  }
  projectCache({ ref, state: 'published', head: laneHeadSha,
    pr: handed.pr?.number ?? null, handoff: handed }, root);
  out(handed.pr?.url ? `projected exact review: ${handed.pr.url}` : 'projected exact review');
  out(`after exact-head review and green checks: npm run end -- --ref=${ref} --stopped${promotion.escalates ? ` --authority-head=${laneHeadSha}` : ''}`);
  out('For an in-scope source-END task, --authority-head binds the exact head to its existing task decision; ask once only if source END or scope/effect is uncovered. No Production deployment.');
  return 0;
}
