import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { integrate, retire, governanceDigest } from '../src/governance.mjs';
import { effectPlanByteDigest, encodeEffectPlan } from '../src/completion.mjs';
import { createCostVerifiedTransitionReceipt as createAuthenticatedTransitionOperationReceipt,
  createTestEffectPlan as createEffectPlan } from './lib/effect-cost-fixtures.mjs';
import { CLEANUP_EFFECTS, INTEGRATION_RECORD_EFFECTS, INTEGRATION_RECORD_RETAINED_EFFECTS,
  RETAINED_EFFECTS, createCleanupEvidenceReceipt, createWorktreeCleanupContinuation, createWorktreeCleanupPlan,
  deriveCleanupOwnerStateDigest, worktreeCleanupPlanByteDigest } from '../src/cleanup.mjs';
import { createGitHubTransitionInput } from '../src/github-transition-client.mjs';
import { classifyWriteSet } from '../src/autonomy-class.mjs';
import { integrationDraft, predecessorIssuance } from './lib/github-transition-fixture.mjs';
import { validateCompletionCloseArguments, validateCompletionCloseBundle,
  applyCompletionClose, completionCloseBundleDigest,
  materializeCompletionCloseBundle, deriveCompletionBundleFields, runAuthorizedCloseout,
  runCoreCloseout } from '../bin/agentic-os-completion-close.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { buildCompletionBundleScaffold, validateCompletionScaffoldArguments } from '../bin/agentic-os-completion-scaffold.mjs';
import { startWorkflow } from '../bin/agentic-os-workflow.mjs';

const REF = 'agent/device/feature';
const hash = char => char.repeat(64);
const transitionPlan = ({ repository = 'github.com/example/repository', transition, target, revision, claimId, leaseEpoch, fenceRevision,
  predecessorDigest, candidateDigest, snapshotDigest, parametersDigest, cleanup = false }) =>
  createEffectPlan({ target: { repository, resource: target,
    immutableRevision: revision }, authority: { requestedTransition: transition,
    authoritySubject: 'github-user:42', ownerSubject: 'github-user:42', claimId, leaseEpoch,
    fenceRevision, writeSetDigest: governanceDigest(['owner-bound-worktree']),
    reviewLocator: transition === 'integrate' ? target : null, predecessorDigest },
  candidateDigest, snapshotDigest,
  effectClass: cleanup ? 'claim-retirement-with-cleanup' : 'protected-integration-record',
  allowedEffects: cleanup ? [...CLEANUP_EFFECTS, 'retire-claim'] : INTEGRATION_RECORD_EFFECTS,
  forbiddenEffects: cleanup ? RETAINED_EFFECTS : INTEGRATION_RECORD_RETAINED_EFFECTS,
  parametersDigest });
async function closeBundleFixture() {
  const issuance = predecessorIssuance(), draft = integrationDraft(issuance, hash('d'));
  const repository = 'github.com/example/target', targetPath = '/tmp/lane',
    review = draft.plan.target.resource, candidateDigest = draft.plan.candidateDigest,
    snapshotDigest = draft.plan.snapshotDigest, mergedRevision = draft.plan.target.immutableRevision,
    now = Date.parse('2026-09-02T00:40:00.000Z');
  const makeRequest = (plan) => {
    const input = { repository, authoritySubject: 'github-user:42', ownerSubject: 'github-user:42',
      scope: ['owner-bound-worktree'], claimId: plan.authority.claimId,
      leaseEpoch: plan.authority.leaseEpoch, fenceRevision: plan.authority.fenceRevision,
      immutableRevision: plan.target.immutableRevision, reviewLocator: plan.authority.reviewLocator,
      dependentWork: [`effect-plan:sha256:${effectPlanByteDigest(encodeEffectPlan(plan))}`],
      observedAt: '2026-09-02T00:00:00.000Z', expiresAt: '2026-09-02T01:00:00.000Z' };
    return plan.authority.requestedTransition === 'integrate' ? integrate(input) : retire(input);
  };
  const makeReceipt = async (plan, exactRequest = null) => {
    const request = exactRequest ?? makeRequest(plan), planBytes = encodeEffectPlan(plan);
    const verify = async () => ({ adapter: { id: 'fixture-provider', version: '1' },
      authenticatedSubject: 'github-user:42', providerRecordLocator: 'provider://operation/1',
      providerRecordDigest: hash('4'), requestDigest: request.requestDigest,
      requestedTransition: request.requestedTransition, planDigest: plan.planDigest,
      planByteDigest: effectPlanByteDigest(planBytes), sourceClaimId: request.claimId,
      sourceLeaseEpoch: request.leaseEpoch, sourceFenceRevision: request.fenceRevision,
      resultClaimId: request.claimId, resultLeaseEpoch: request.leaseEpoch + 1,
      resultFenceRevision: hash(request.requestedTransition === 'integrate' ? '3' : '7'),
      resultState: request.requestedTransition === 'integrate' ? 'integrated' : 'retired',
      operationReceiptDigest: hash(request.requestedTransition === 'integrate' ? '5' : '8'),
      transitionedAt: new Date(now).toISOString(), verifiedAt: new Date(now).toISOString(),
      expiresAt: request.expiresAt });
    return { request, planBytes, receipt: await createAuthenticatedTransitionOperationReceipt(
      { request, planBytes }, verify, { now: () => now }) };
  };
  const integrationPlan = draft.plan;
  const integration = await makeReceipt(integrationPlan, draft.request);
  const ownerStateDigest = deriveCleanupOwnerStateDigest({
    claimId: integration.receipt.transitionReceipt.resultClaimId,
    leaseEpoch: integration.receipt.transitionReceipt.resultLeaseEpoch,
    fenceRevision: integration.receipt.transitionReceipt.resultFenceRevision, state: 'integrated' });
  const recoveryInventoryDigest = hash('f'), recoveryInventoryContentEntries = 1, archiveDigest = hash('e');
  const preservationReceipt = createCleanupEvidenceReceipt({ kind: 'preservation', repository,
    targetPath, candidateDigest, snapshotDigest, integrationReceiptDigest: integration.receipt.receiptDigest,
    recoveryInventoryDigest, recoveryInventoryContentEntries, ownerStateDigest, archiveDigest,
    preservationComplete: true, reachableFromRetainedRefs: null, unpreservedValueCount: null });
  const noRemainingValueReceipt = createCleanupEvidenceReceipt({ kind: 'no-remaining-value', repository,
    targetPath, candidateDigest, snapshotDigest, integrationReceiptDigest: integration.receipt.receiptDigest,
    recoveryInventoryDigest, recoveryInventoryContentEntries, ownerStateDigest, archiveDigest,
    preservationComplete: null, reachableFromRetainedRefs: true, unpreservedValueCount: 0 });
  const retiredPlan = createWorktreeCleanupPlan({ repository, targetPath, expectedBranch: REF,
    expectedHeadRevision: 'c'.repeat(40), expectedCanonicalRef: 'refs/heads/main',
    expectedCanonicalRevision: 'c'.repeat(40), integratedResource: review,
    integratedImmutableRevision: mergedRevision, candidateDigest, snapshotDigest,
    integrationProofDigest: hash('d'), profileDigest: hash('e'),
    recoveryInventoryDigest, recoveryInventoryContentEntries, ownerStateDigest,
    integrationReceiptDigest: integration.receipt.receiptDigest,
    integrationPlanByteDigest: effectPlanByteDigest(integration.planBytes),
    integrationPredecessorDigest: integrationPlan.authority.predecessorDigest,
    preservationReceiptDigest: preservationReceipt.receiptDigest,
    noRemainingValueReceiptDigest: noRemainingValueReceipt.receiptDigest, projectionByteCeiling: 1024,
    projectionEntryCeiling: 10, registrationByteCeiling: 1024, registrationEntryCeiling: 10,
    sharedStateByteCeiling: 1024, sharedStateEntryCeiling: 10,
    authorizedEffects: CLEANUP_EFFECTS, retainedEffects: RETAINED_EFFECTS,
    expiresAt: '2026-09-02T01:00:00.000Z' });
  const retiredPlanFields = Object.fromEntries(Object.entries(retiredPlan)
    .filter(([key]) => key !== 'planDigest'));
  const plan = createWorktreeCleanupPlan({ ...retiredPlanFields,
    expiresAt: '2026-09-02T02:00:00.000Z' });
  const retirementPlan = transitionPlan({ repository, transition: 'retire', target: targetPath,
    revision: mergedRevision, claimId: integration.receipt.transitionReceipt.resultClaimId,
    leaseEpoch: integration.receipt.transitionReceipt.resultLeaseEpoch,
    fenceRevision: integration.receipt.transitionReceipt.resultFenceRevision,
    predecessorDigest: integration.receipt.receiptDigest, candidateDigest, snapshotDigest,
    parametersDigest: worktreeCleanupPlanByteDigest(retiredPlan), cleanup: true });
  const retirement = await makeReceipt(retirementPlan);
  const integrationOperationInput = createGitHubTransitionInput({ request: integration.request,
    plan: integrationPlan, planByteDigest: effectPlanByteDigest(integration.planBytes),
    predecessorIssuance: issuance });
  const retirementOperationInput = createGitHubTransitionInput({ request: retirement.request,
    plan: retirementPlan, planByteDigest: effectPlanByteDigest(retirement.planBytes),
    predecessorIssuance: null });
  const verifier = operationInput => ({ repository: 'github.com/example/evidence', targetRepository: repository,
    operationInput, workflowRun: 'fixture', policy: {} });
  return { now, plan, integration, retirement, retirementPlan, integrationOperationInput,
    retirementOperationInput,
    bundle: { cleanup: { plan, integrationReceipt: integration.receipt,
      integrationPlanBytes: integration.planBytes, retirementReceipt: retirement.receipt,
      retirementPlanBytes: retirement.planBytes, integrationRequest: integration.request,
      retirementRequest: retirement.request, preservationReceipt, noRemainingValueReceipt },
    integrationVerifier: verifier(integrationOperationInput), retirementVerifier: verifier(retirementOperationInput) } };
}
test('completion close accepts only an exact plan or acknowledged apply invocation', () => {
  assert.deepEqual(validateCompletionCloseArguments(['plan', `--ref=${REF}`, '--bundle=/tmp/evidence.json']),
    { mode: 'plan', ref: REF, bundle: '/tmp/evidence.json', plan: undefined,
      authorize: undefined, confirm: undefined, stopped: false });
  assert.deepEqual(validateCompletionCloseArguments(['apply', `--ref=${REF}`,
    '--bundle=/tmp/evidence.json', '--confirm=sha256:abc', '--stopped']),
  { mode: 'apply', ref: REF, bundle: '/tmp/evidence.json', plan: undefined,
    authorize: undefined, confirm: 'sha256:abc', stopped: true });
  assert.throws(() => validateCompletionCloseArguments(['apply', `--ref=${REF}`]),
    { reason: 'blocked-completion-arguments' });
  assert.throws(() => validateCompletionCloseArguments(['plan', `--ref=${REF}`,
    '--bundle=/tmp/evidence.json', '--bundle=/tmp/other.json']),
  { reason: 'blocked-completion-arguments' });
  assert.throws(() => validateCompletionCloseArguments(['apply', `--ref=${REF}`,
    '--bundle=/tmp/evidence.json', '--plan=/tmp/plan.json', '--authorize=abc', '--stopped=true']),
  { reason: 'blocked-completion-arguments' });
  assert.throws(() => validateCompletionCloseArguments(['apply', `--ref=${REF}`,
    '--bundle=/tmp/evidence.json', '--confirm=abc', '--plan=/tmp/plan.json', '--stopped']),
  { reason: 'blocked-completion-arguments' });
});

test('bundle rejects invented or omitted evidence before any provider call', () => {
  const status = { repository: 'github.com/example/repo', ref: REF,
    lane: { path: '/tmp/lane', head: 'a'.repeat(40) }, canonicalRevision: 'b'.repeat(40) };
  assert.throws(() => validateCompletionCloseBundle({ cleanup: {} }, status),
    { reason: 'blocked-completion-input' });
  assert.throws(() => validateCompletionCloseBundle({ cleanup: {}, integrationVerifier: {},
    retirementVerifier: {} }, status), { reason: 'blocked-completion-input' });
});

test('apply requires the explicit stopped-writers acknowledgement before observation', async () => {
  await assert.rejects(applyCompletionClose('/nonexistent', REF, {}, {}, 'digest'),
    { reason: 'blocked-completion-stop-acknowledgement' });
});

test('JSON completion bundle digest is stable and unauthenticated evidence fails closed', () => {
  const bundle = { cleanup: { plan: {}, integrationReceipt: {}, integrationPlanBytes: Buffer.from([1, 2, 3]),
    retirementReceipt: {}, retirementPlanBytes: Uint8Array.from([4, 5]), integrationRequest: {},
    retirementRequest: {}, preservationReceipt: {}, noRemainingValueReceipt: {} },
  integrationVerifier: {}, retirementVerifier: {} };
  const serialized = JSON.parse(JSON.stringify({ ...bundle, cleanup: { ...bundle.cleanup,
    integrationPlanBytes: [...bundle.cleanup.integrationPlanBytes],
    retirementPlanBytes: [...bundle.cleanup.retirementPlanBytes] } }));
  assert.equal(completionCloseBundleDigest(bundle), completionCloseBundleDigest(serialized));
  assert.throws(() => materializeCompletionCloseBundle(serialized));
  assert.throws(() => materializeCompletionCloseBundle({ ...serialized, cleanup: {
    ...serialized.cleanup, integrationPlanBytes: [256] } }), { reason: 'blocked-completion-input' });
});

test('completion close derives a receipt-bound continuation through provider-window expiry', async () => {
  const fixture = await closeBundleFixture(), later = Date.parse('2026-09-02T01:10:00.000Z');
  const materialized = materializeCompletionCloseBundle(fixture.bundle, { now: () => later });
  const continuation = materialized.cleanup.cleanupContinuation;
  assert.equal(continuation.authorityKind, 'retired-cleanup-continuation');
  assert.equal(continuation.retirementReceiptDigest, fixture.retirement.receipt.receiptDigest);
  assert.equal(continuation.priorCleanupPlanByteDigest, fixture.retirementPlan.parametersDigest);
  assert.notEqual(continuation.priorCleanupPlanByteDigest,
    worktreeCleanupPlanByteDigest(fixture.plan));
  assert.equal(continuation.cleanupPlanDigest, fixture.plan.planDigest);
  assert.equal(continuation.issuedAt, new Date(later).toISOString());
  assert.equal(continuation.expiresAt, fixture.plan.expiresAt);
  const continuationFields = Object.fromEntries(Object.entries(continuation)
    .filter(([key]) => key !== 'authorityDigest'));
  const badContinuation = createWorktreeCleanupContinuation({ ...continuationFields,
    retirementReceiptDigest: hash('c') });
  assert.throws(() => materializeCompletionCloseBundle({ ...fixture.bundle, cleanup: {
    ...fixture.bundle.cleanup, cleanupContinuation: badContinuation } }, { now: () => later }),
  { reason: 'blocked-cleanup-continuation-unjoined' });
});

test('completion scaffold validates arguments and preserves known lane facts', () => {
  assert.deepEqual(validateCompletionScaffoldArguments([`--ref=${REF}`]), { ref: REF, derive: false });
  assert.throws(() => validateCompletionScaffoldArguments([`--ref=${REF}`, '--from=/tmp/scaffold.json']),
    { reason: 'blocked-completion-arguments' });
  assert.throws(() => validateCompletionScaffoldArguments([]),
    { reason: 'blocked-completion-arguments' });
  const scaffold = buildCompletionBundleScaffold({
    ref: REF,
    repository: 'github.com/example/repo',
    profileDigest: '1'.repeat(64),
    canonicalRevision: 'a'.repeat(40),
    lane: { path: null, mounted: false, head: 'b'.repeat(40), clean: null },
    integration: { kind: 'exact-tree-projection', pathCount: 3 },
    enrollment: { authorityRepository: 'github.com/example/repo', files: {}, localPolicyCandidate: true },
    findings: [{ code: 'lane-registration-detached', owner: 'lane-owner', action: 'Rebind the exact lane worktree path before cleanup planning.' }],
  }, { profileDigest: '1'.repeat(64), canonical: { localRef: 'refs/heads/main' } }, {
    transitionPolicy: { schema: 'agentic-os/github-transition-policy/v1' },
    integratedReview: { url: 'https://github.com/example/repo/pull/7', mergeCommit: 'c'.repeat(40), number: 7 },
  });
  assert.equal(scaffold.schema, 'agentic-os/completion-bundle-scaffold/v1');
  assert.equal(scaffold.bundleTemplate.cleanup.plan.expectedBranch, REF);
  assert.equal(scaffold.bundleTemplate.cleanup.plan.targetPath, 'REPLACE_WITH_REBOUND_WORKTREE_PATH');
  assert.equal(scaffold.bundleTemplate.cleanup.plan.integratedResource, 'https://github.com/example/repo/pull/7');
  assert.equal(scaffold.bundleTemplate.cleanup.plan.integratedImmutableRevision, 'c'.repeat(40));
  assert.equal(scaffold.bundleTemplate.cleanup.plan.projectionByteCeiling, 4 * 1024 ** 3);
  assert.equal(scaffold.bundleTemplate.integrationVerifier.policy.schema, 'agentic-os/github-transition-policy/v1');
  assert.equal(scaffold.hydrationInputs.length, 8);
  assert.equal(scaffold.requiredPlaceholders.includes('integrationVerifier.policy'), false);
  assert.equal(scaffold.requiredPlaceholders.includes('cleanup.plan.projectionByteCeiling'), false);
  assert.equal(scaffold.requiredPlaceholders.includes('cleanup.plan.integratedResource'), false);
  assert.equal(scaffold.requiredPlaceholders.includes('cleanup.plan.integratedImmutableRevision'), false);
  assert.ok(scaffold.hydrationInputs.includes('cleanup.integrationReceipt'));
  assert.deepEqual(scaffold.bundleTemplate.cleanup.plan.authorizedEffects, [
    'quarantine-worktree-projection',
    'quarantine-worktree-registration',
  ]);
  assert.deepEqual(scaffold.autoDerivedFields, ['cleanup.cleanupContinuation']);
  assert.equal(scaffold.bundleTemplate.cleanup.cleanupContinuation, null);
  assert.ok(scaffold.warnings.some((item) => item.code === 'lane-registration-detached'));
});

test('completion plan hydration derives duplicate requests, plan bytes, digests, and continuation', async () => {
  const fixture = await closeBundleFixture(), bundle = structuredClone(fixture.bundle);
  const run = id => ({ id: String(id),
    url: `https://api.github.com/repos/example/evidence/actions/runs/${id}`,
    ref: 'refs/heads/main', revision: 'a'.repeat(40), workflowRef: 'refs/heads/main',
    workflowPath: '.github/workflows/adlc-transition.yml', workflowRevision: 'a'.repeat(40),
    authoritySubject: 'github-user:42' });
  bundle.integrationVerifier = { repository: 'github.com/example/evidence',
    targetRepository: 'github.com/example/target',
    operationInput: fixture.integrationOperationInput, workflowRun: run(1), policy: {} };
  bundle.retirementVerifier = { repository: 'github.com/example/evidence',
    targetRepository: 'github.com/example/target',
    operationInput: fixture.retirementOperationInput, workflowRun: run(2), policy: {} };
  const hydrated = deriveCompletionBundleFields(bundle,
    { now: () => Date.parse('2026-09-02T01:10:00.000Z') });
  assert.equal(hydrated.cleanup.plan.candidateDigest, fixture.plan.candidateDigest);
  assert.equal(hydrated.cleanup.plan.integrationReceiptDigest, fixture.integration.receipt.receiptDigest);
  assert.deepEqual([...hydrated.cleanup.integrationPlanBytes], [...fixture.integration.planBytes]);
  assert.deepEqual(hydrated.cleanup.integrationRequest, fixture.integration.request);
  assert.ok(hydrated.cleanup.cleanupContinuation);
  assert.equal(hydrated.cleanup.plan.planDigest, fixture.plan.planDigest);
  assert.doesNotThrow(() => materializeCompletionCloseBundle(hydrated,
    { now: () => Date.parse('2026-09-02T01:10:00.000Z') }));
});

test('completion bundle hydration rejects conflicting duplicate evidence instead of overwriting it', async () => {
  const fixture = await closeBundleFixture(), bundle = structuredClone(fixture.bundle);
  const evidence = fixture.integration;
  bundle.integrationVerifier = { repository: 'github.com/example/evidence',
    targetRepository: 'github.com/example/target',
    operationInput: fixture.integrationOperationInput,
    workflowRun: 'REPLACE_WITH_INTEGRATION_WORKFLOW_RUN', policy: {} };
  bundle.retirementVerifier = { repository: 'github.com/example/evidence',
    targetRepository: 'github.com/example/target', operationInput: 'REPLACE_WITH_RETIREMENT_OPERATION_INPUT',
    workflowRun: 'REPLACE_WITH_RETIREMENT_WORKFLOW_RUN', policy: {} };
  bundle.cleanup.integrationRequest = { ...evidence.request, requestDigest: hash('9') };
  assert.throws(() => deriveCompletionBundleFields(bundle),
    /integrationRequest conflicts with authenticated evidence/u);
});

test('completion scaffold keeps verifier policy as a placeholder when no committed policy is available', () => {
  const scaffold = buildCompletionBundleScaffold({
    ref: REF,
    repository: 'github.com/example/repo',
    profileDigest: '1'.repeat(64),
    canonicalRevision: 'a'.repeat(40),
    lane: { path: '/tmp/lane', mounted: true, head: 'b'.repeat(40), clean: true },
    integration: { kind: 'exact-tree-projection', pathCount: 3 },
    findings: [],
  }, { profileDigest: '1'.repeat(64), canonical: { localRef: 'refs/heads/main' } });
  assert.equal(scaffold.bundleTemplate.integrationVerifier.policy, 'REPLACE_WITH_TRANSITION_POLICY_OBJECT');
  assert.ok(scaffold.hydrationInputs.includes('integrationVerifier.policy'));
  assert.ok(scaffold.hydrationInputs.includes('retirementVerifier.policy'));
  assert.ok(scaffold.hydrationInputs.includes('integrationVerifier.repository'));
  assert.ok(scaffold.hydrationInputs.includes('retirementVerifier.repository'));
  assert.equal(scaffold.requiredPlaceholders.includes('integrationVerifier.policy'), true);
});

function coreFixture() {
  const head = 'a'.repeat(40), receipts = new Map(), calls = [], summaries = [];
  const state = { ref: REF, head, reviewHead: head, reviewState: 'OPEN', canonicalCurrent: false,
    mounted: true, clean: true, cleanupSatisfied: false, deliveryState: 'pending' };
  const input = { ref: REF, expectedHead: head, effects: ['merge', 'sync', 'cleanup'], stopped: true,
    observe: () => ({ ...state }), readReceipt: name => receipts.get(name), saveReceipt: (name, value) => receipts.set(name, value),
    promote: async () => { calls.push('merge'); state.reviewState = 'MERGED'; return { code: 0, receipt: { merged: head } }; },
    synchronize: async () => { calls.push('sync'); state.canonicalCurrent = true; return { synced: head }; },
    integrate: async () => { calls.push('classify'); },
    cleanup: async () => { calls.push('cleanup'); state.mounted = false; state.cleanupSatisfied = true; return { code: 0, receipt: { quarantined: head } }; },
    release: async () => { calls.push('release'); return { released: true }; }, out: line => summaries.push(JSON.parse(line)) };
  return { input, state, calls, receipts, summaries };
}
test('END combines selected effects, keeps receipts separate, and leaves production pending', async () => {
  const f = coreFixture(); assert.equal(await runAuthorizedCloseout(f.input), 0);
  assert.deepEqual(f.calls, ['merge', 'sync', 'classify', 'cleanup', 'release']);
  assert.deepEqual([...f.receipts.keys()], ['merge', 'sync', 'cleanup', 'allocation']);
  assert.equal(f.summaries.at(-1).workspaceClosed, true); assert.equal(f.summaries.at(-1).nextAction, 'deploy-workflow');
  f.calls.length = 0; assert.equal(await runAuthorizedCloseout(f.input), 0);
  assert.deepEqual(f.calls, ['classify', 'release']); // Native release is idempotent; local receipts never authorize skipping proof.
});
test('cleanup-only END does not require a shared skill disposition or Skills proof', async () => {
  const head = 'a'.repeat(40), events = []; let cleaned = false;
  const observe = () => ({ ref: REF, head, reviewHead: head, reviewState: 'MERGED', canonicalCurrent: true,
    sourceComplete: true, mounted: !cleaned, clean: true, cleanupSatisfied: cleaned, closeoutPrd: { disposition: 'updated' } });
  const code = await runAuthorizedCloseout({ ref: REF, expectedHead: head, effects: ['cleanup'], stopped: true,
    observe, integrate() {}, verifySkills: () => assert.fail('generic END must not verify Skills'), cleanup: () => { events.push('cleanup'); cleaned = true; return { code: 0, receipt: { quarantined: head } }; },
    readReceipt: async () => null, saveReceipt() {}, release: () => ({ released: true }) });
  assert.equal(code, 0); assert.deepEqual(events, ['cleanup']);
});
test('GitHub END keeps Dev verification optional and has no shared Skills gate', () => {
  const source = readFileSync(new URL('../bin/agentic-os-completion-close.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /verifySharedSkillsCloseout|verifyCloseoutPrd/u);
  assert.match(source, /verifyDev:\s*hasDevReleasePolicy\(profile\.repository\)/u);
});
test('END timing diagnostics count observed stages without changing effects or receipts', async () => {
  const f = coreFixture(), metrics = []; let time = 0;
  f.input.now = () => time;
  f.input.onStageMetric = metric => metrics.push(metric);
  const observe = f.input.observe;
  f.input.observe = async () => { time += 2; return observe(); };
  for (const [key, duration] of [['promote', 3], ['synchronize', 4], ['integrate', 5], ['cleanup', 6], ['release', 7]]) {
    const operation = f.input[key];
    f.input[key] = async (...args) => { time += duration; return operation(...args); };
  }
  assert.equal(await runAuthorizedCloseout(f.input), 0);
  assert.deepEqual(f.calls, ['merge', 'sync', 'classify', 'cleanup', 'release']);
  assert.equal(metrics.filter(metric => metric.phase === 'observe').length, 5);
  assert.equal(metrics.find(metric => metric.phase === 'merge').elapsedMs, 3);
  assert.equal(metrics.find(metric => metric.phase === 'sync').elapsedMs, 4);
  assert.equal(metrics.find(metric => metric.phase === 'allocation-release').providerFacing, false);
  assert.equal(metrics.filter(metric => metric.providerFacing).reduce((sum, metric) => sum + metric.stageInvocations, 0), 9);
  assert.ok(metrics.every(metric => metric.schema === 'agentic-os/closeout-timing/v1' && metric.completed));
  assert.deepEqual([...f.receipts.keys()], ['merge', 'sync', 'cleanup', 'allocation']);
});
test('END resumes after an interrupted sync without repeating the merged effect', async () => {
  const f = coreFixture(), synchronize = f.input.synchronize;
  f.input.synchronize = async () => { throw new Error('interrupted'); };
  await assert.rejects(runAuthorizedCloseout(f.input), /interrupted/u);
  assert.equal(f.state.reviewState, 'MERGED'); f.input.synchronize = synchronize;
  assert.equal(await runAuthorizedCloseout(f.input), 0); assert.equal(f.calls.filter(call => call === 'merge').length, 1);
});
test('END never infers uncovered effects from checks, cached receipts, or elapsed time', async () => {
  for (const missing of ['merge', 'sync', 'cleanup']) {
    const f = coreFixture(); f.input.effects = f.input.effects.filter(value => value !== missing);
    f.receipts.set(missing, { purportedSuccess: true });
    assert.equal(await runAuthorizedCloseout(f.input), 2);
    assert.equal(f.calls.includes(missing), false); assert.equal(f.calls.includes('release'), false);
    assert.equal(f.summaries.at(-1).nextAction, `authorize-${missing}`);
  }
});
test('END preserves dirty work and rejects head drift at every reobservation', async () => {
  const dirty = coreFixture(); dirty.state.clean = false;
  await assert.rejects(runAuthorizedCloseout(dirty.input), { reason: 'blocked-closeout-dirty' });
  assert.equal(dirty.calls.includes('cleanup'), false);
  const drift = coreFixture(); drift.input.promote = async () => { drift.state.head = 'b'.repeat(40); return { code: 0 }; };
  await assert.rejects(runAuthorizedCloseout(drift.input), { reason: 'blocked-closeout-head-drift' });
  assert.equal(drift.calls.includes('sync'), false);
});
test('END returns a bounded waiting state and recovers cleanup after its effect but before the receipt', async () => {
  const waiting = coreFixture(); waiting.input.promote = async () => ({ code: 2 });
  assert.equal(await runAuthorizedCloseout(waiting.input), 2); assert.deepEqual(waiting.calls, []);
  const interrupted = coreFixture(); interrupted.state.reviewState = 'MERGED'; interrupted.state.canonicalCurrent = true;
  interrupted.state.mounted = false; interrupted.receipts.set('cleanup-plan', { retained: true });
  assert.equal(await runAuthorizedCloseout(interrupted.input), 0); assert.ok(interrupted.calls.includes('cleanup'));
});
test('END returns after a verified protected merge handoff and resumes on a later event', async () => {
  const f = coreFixture(); let sleeps = 0; f.input.timeoutMs = 30_000; f.input.sleep = async () => { sleeps += 1; }; f.input.promote = async () => ({ code: 0, receipt: { state: 'auto-merge-armed', head: f.state.head, mode: 'fresh-base' } });
  assert.equal(await runAuthorizedCloseout(f.input), 2); assert.equal(sleeps, 0); assert.deepEqual([...f.receipts.keys()], ['merge-request']); assert.deepEqual(f.calls, []); assert.equal(f.summaries.at(-1).nextAction, 'await-protected-merge');
});
test('END CLI requires exact selection and stopped writers; authority override must match the candidate', () => {
  const argv = ['complete-adlc', '--apply', `--ref=${REF}`, `--expected-head=${'a'.repeat(40)}`, '--effects=merge,sync,cleanup', '--stopped'];
  assert.equal(validateCommandArguments('release-common', argv), null);
  assert.match(validateCommandArguments('release-common', argv.slice(0, -1)), /stopped/u);
  assert.match(validateCommandArguments('release-common', [...argv, `--authority-head=${'b'.repeat(40)}`]), /match/u);
  assert.match(validateCommandArguments('release-common', argv.map(value => value === '--effects=merge,sync,cleanup' ? '--effects=merge,merge' : value)), /unique/u);
});
test('END treats changes to existing consumer tests and lifecycle policy as authority-controlling', () => {
  for (const path of ['canvas/src/__tests__/selectedRowClassAuthority.test.ts', 'ui/select.spec.tsx',
    '.agentic-os/autonomous-merge', 'docs/RELEASE-WORKFLOW.md', 'docs/collaboration-runtime-contract.md', 'guides/SYSTEM-PROMPT-RUNTIME.md'])
    assert.equal(classifyWriteSet([{ path, added: false }]).class, 'authority-controlling', path);
  assert.equal(classifyWriteSet([{ path: 'ui/select.spec.tsx', added: true }]).class, 'test-only');
});
// Real Git and native owners; provider and transport are isolated local fixtures.
for (const autonomous of [false, true]) test(`native END binds its plan, merges once and resumes with autonomous=${autonomous}`, async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync, statSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const source = (await import('node:url')).fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/u, '');
  const { runCoreCloseout } = await import(`${source}/bin/agentic-os-completion-close.mjs`);
  const { verifyCloseoutReviewBase } = await import(`${source}/lib/dev-release.mjs`);
  const { createRepositoryProfile } = await import(`${source}/src/governance.mjs`);
  const store = await import(`${source}/src/lane-records.mjs`);
  const { integrationProof } = await import(`${source}/src/patch-identity.mjs`);
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'core-closeout-native-'))), root = join(parent, 'core'), lane = join(parent, 'lane'), bare = join(parent, 'remote.git'), support = join(parent, 'bin');
  const realGit = execFileSync('/usr/bin/which', ['git'], { encoding: 'utf8' }).trim();
  const git = (cwd, ...args) => execFileSync(realGit, args, { cwd, encoding: 'utf8' }).trim();
  const ref = 'agent/device/core-e2e', url = 'https://github.com/example/core.git';
  const profile = createRepositoryProfile({ repository: 'github.com/example/core', canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' }, adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } }, requiredChecks: ['test'] });
  mkdirSync(root); mkdirSync(support);
  const oldPath = process.env.PATH;
  try {
    git(root, 'init', '--quiet', '--initial-branch=main'); git(root, 'config', 'user.name', 'Fixture'); git(root, 'config', 'user.email', 'fixture@example.invalid'); git(root, 'config', 'commit.gpgsign', 'false');
    const planningPath = 'prd-tad-adr-mvp-gtm-core.md', planning = '---\ndoc_type: PRD-TAD-ADR-MVP-GTM\n---\n# Core task\n';
    writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile)); writeFileSync(join(root, 'business.md'), 'base\n'); writeFileSync(join(root, planningPath), planning);
    if (autonomous) {
      mkdirSync(join(root, '.agentic-os'));
      writeFileSync(join(root, '.agentic-os/autonomous-merge'), 'docs-only\n');
    }
    git(root, 'add', '.'); git(root, 'commit', '--quiet', '-m', 'base');
    const base = git(root, 'rev-parse', 'HEAD');
    git(root, 'init', '--bare', '--quiet', bare); git(root, 'remote', 'add', 'origin', url); git(root, 'push', '--quiet', bare, 'main'); git(root, 'update-ref', 'refs/remotes/origin/main', base);
    git(root, 'worktree', 'add', '--quiet', '-b', ref, lane);
    const worktreeId = 'lane';
    if (autonomous) startWorkflow(root, profile.repository, { revision: base, planningPath, worktreeId,
      execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } },
      allocation: { worktreeId, ref, path: lane, baseRevision: base, headRevision: base,
        writeDigest: 'a'.repeat(64), state: 'active', operation: 'create' } });
    else git(root, 'config', 'agentic-os.workflowManifest', join(parent, 'unrelated', 'manifest.json'));
    writeFileSync(join(lane, 'business.md'), 'updated\n');
    writeFileSync(join(lane, planningPath), `${planning}\nShared-skill disposition: no-change — fixture has no reusable portable skill change\n`);
    git(lane, 'add', 'business.md', planningPath); git(lane, 'commit', '--quiet', '-m', 'change'); const staleHead = git(lane, 'rev-parse', 'HEAD'), unrelatedPrd = 'prd-tad-adr-mvp-gtm-unrelated.md'; writeFileSync(join(root, unrelatedPrd), `${planning}\nShared-skill disposition: no-change — unrelated protected plan change\n`);
    git(root, 'add', unrelatedPrd); git(root, 'commit', '--quiet', '-m', 'advance protected base'); const currentBase = git(root, 'rev-parse', 'HEAD'); git(root, 'push', '--quiet', bare, 'main'); git(root, 'update-ref', 'refs/remotes/origin/main', currentBase);
    assert.throws(() => verifyCloseoutReviewBase({ number: 1, state: 'open', head: { sha: staleHead, repo: { full_name: 'example/core' } }, base: { sha: currentBase, ref: 'main', repo: { full_name: 'example/core' } } }, { repository: 'example/core', protectedBranch: 'main', expectedNumber: 1, expectedHead: staleHead, laneBase: base, currentBase, cwd: root }), { reason: 'blocked-closeout-review-base' });
    git(lane, 'merge', '--quiet', '--no-edit', 'main');
    const head = git(lane, 'rev-parse', 'HEAD'); git(root, 'push', '--quiet', bare, ref);
    store.put({ ...store.newRecord({ ref, device: 'device', scope: 'core-e2e', base: 'refs/remotes/origin/main', baseSha: base, worktree: lane, writePaths: ['business.md', planningPath] }), state: 'published', head, pr: 1 }, root);
    const statePath = join(parent, 'provider.json'); writeFileSync(statePath, JSON.stringify({ base: currentBase, head, ref, bare, realGit, merged: false, merges: 0, strict: false }));
    // A shell stand-in: starting Node for each of this test's Git calls took most of the suite's time.
    const quote = value => `'${value.replaceAll("'", `'\\''`)}'`;
    writeFileSync(join(support, 'git'), `#!/bin/sh
network=
for value do case $value in fetch|push|ls-remote) network=1;; esac; done
count=$#
while [ "$count" -gt 0 ]; do
  value=$1; shift; count=$((count - 1))
  case $value in ${quote(url)}) value=${quote(bare)};; origin) [ -z "$network" ] || value=${quote(bare)};; esac
  set -- "$@" "$value"
done
exec ${quote(realGit)} "$@"
`, { mode: 0o700 });
    writeFileSync(join(support, 'gh'), `#!/usr/bin/env node
  const fs=require('node:fs'),cp=require('node:child_process'),p=${JSON.stringify(statePath)},s=JSON.parse(fs.readFileSync(p,'utf8')),a=process.argv.slice(2);
  const view={number:1,state:s.merged?'MERGED':'OPEN',url:'https://github.com/example/core/pull/1',headRefOid:s.head,headRefName:s.ref,baseRefName:'main',headRepository:{nameWithOwner:'example/core'},isCrossRepository:false,body:'Source-Head: '+s.head,autoMergeRequest:null};
  let value;if(a[0]==='pr'&&a[1]==='list')value=[view];
  else if(a[0]==='pr'&&a[1]==='merge'){if(a[a.indexOf('--match-head-commit')+1]!==s.head)process.exit(2);s.merged=true;s.merges++;cp.execFileSync(s.realGit,['--git-dir',s.bare,'update-ref','refs/heads/main',s.head]);fs.writeFileSync(p,JSON.stringify(s));process.exit(0);}
  else if(a[0]==='api'&&a[1].endsWith('/pulls/1'))value={number:1,state:s.merged?'closed':'open',merged:s.merged,head:{sha:s.head,repo:{full_name:'example/core'}},base:{sha:s.base,ref:'main',repo:{full_name:'example/core'}},merge_commit_sha:s.merged?s.head:null};
  else if(a[0]==='api'&&a[1]==='repos/huijoohwee/agentic-skills/branches/main')value={commit:{sha:'f'.repeat(40)}};
  else if(a[0]==='api'&&a[1].includes('/workflows/validate.yml/runs?')){const sha=new URLSearchParams(a[1].split('?')[1]).get('head_sha');value={workflow_runs:[{event:'push',head_branch:'main',head_sha:sha,repository:{full_name:'huijoohwee/agentic-skills'},path:'.github/workflows/validate.yml',id:83,run_attempt:1,html_url:'https://github.com/huijoohwee/agentic-skills/actions/runs/83',status:'completed',conclusion:'success'}]};}
  else if(a[0]==='api'&&a[1].includes('/attempts/1/jobs')){const sha='f'.repeat(40);value={total_count:3,jobs:['check','test','gateway-refresh'].map(name=>({name,status:'completed',conclusion:'success',head_sha:sha,run_id:83}))};}
  else if(a[0]==='api'&&a[1].includes('/check-runs'))value={total_count:1,check_runs:[{name:'test',id:9,status:'completed',conclusion:'success',started_at:'2026-11-05T00:00:00Z',completed_at:'2026-11-05T00:01:00Z',app:{slug:'github-actions',id:15368}}]};
  else if(a[0]==='api'&&a[1].endsWith('/branches/main/protection'))value={enforce_admins:{enabled:true},allow_force_pushes:{enabled:false},required_pull_request_reviews:{},required_status_checks:{strict:s.strict,contexts:['test']}};
  else {console.error('unexpected fixture provider call',a);process.exit(3);}process.stdout.write(JSON.stringify(value));
  `, { mode: 0o700 });
    process.env.PATH = `${support}:${oldPath}`;
    const privatePath = join(root, 'private.txt'); writeFileSync(privatePath, 'retained user data\n'); const inode = statSync(privatePath).ino, outputs = [];
    const { prepareReviewPreview } = await import('../lib/review-preview.mjs');
    await prepareReviewPreview({ repository: profile.repository, cwd: lane, base: currentBase });
    const input = { root, argv: ['--apply', `--ref=${ref}`, `--expected-head=${head}`, '--effects=merge,sync'], policy: { protectedBranch: 'main', protectedRef: 'refs/remotes/origin/main' }, profile,
      integrate: () => { assert.ok(integrationProof('refs/remotes/origin/main', head, { cwd: root })); return 0; }, out: line => outputs.push(line), err: line => outputs.push(line) };
    await assert.rejects(runCoreCloseout(input), { reason: autonomous
      ? 'blocked-closeout-merge-protection' : 'blocked-source-promotion-preview-approval-required' });
    const state = JSON.parse(readFileSync(statePath));
    assert.equal(state.merges, 0);
    if (autonomous) {
      writeFileSync(statePath, JSON.stringify({ ...state, strict: true }));
      const record = store.get(ref, root);
      store.putExact({ ...record, writePaths: ['other.md'] }, record, root);
      await assert.rejects(runCoreCloseout(input), { reason: 'blocked-closeout-merge-scope' });
      assert.equal(JSON.parse(readFileSync(statePath)).merges, 0);
      store.putExact(record, store.get(ref, root), root);
    }
    else input.argv.push(`--authority-head=${head}`);
    assert.equal(await runCoreCloseout(input), 2); assert.equal(git(root, 'rev-parse', 'HEAD'), head);
    assert.equal(JSON.parse(outputs.at(-1)).nextAction, 'authorize-cleanup'); assert.equal(statSync(privatePath).ino, inode);
    assert.equal(await runCoreCloseout(input), 2); assert.equal(JSON.parse(readFileSync(statePath)).merges, 1);
    const prior = store.get(ref, root); store.putExact({ ...prior, pr: 2 }, prior, root);
    await assert.rejects(runCoreCloseout(input), { reason: 'blocked-closeout-review' });
    assert.equal(JSON.parse(readFileSync(statePath)).merges, 1);
  } finally { process.env.PATH = oldPath; rmSync(parent, { recursive: true, force: true }); }
});
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from '../src/git.mjs';
import { put } from '../src/lane-records.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { providerPolicy } from '../src/lane-state.mjs';
import { inspectCompletionStatus } from '../bin/agentic-os-completion-status.mjs';
import { projectProgressiveCloseout } from '../src/completion.mjs';
import { runProgressiveCompletion } from '../bin/agentic-os-release-common-complete.mjs';

const target = { path: '/repo/lanes/task', branch: 'agent/device/task', head: 'a'.repeat(40) };
const record = { ref: target.branch, worktree: target.path, state: 'active', pr: null };
const observation = clean => ({
  ref: target.branch, authorizesEffects: false,
  lane: { path: target.path, head: target.head, mounted: true, clean },
  canonicalClean: true, canonicalRevision: 'b'.repeat(40), remoteTrackingRevision: 'b'.repeat(40),
  closeout: { schema: 'agentic-os/closeout-verdict/v1', observationOnly: true,
    authorizesEffects: false, canonicalCurrent: true, sourceState: 'continuable' },
});

for (const clean of [false, true]) test(`unfinished admitted lane names LAND, clean=${clean}`, () => {
  // Active records need not bind a head until LAND; clean committed work still needs publication.
  const result = projectProgressiveCloseout(target, observation(clean), record);
  assert.equal(result.status, 'blocked');
  assert.equal(result.reason, 'finish-and-publish');
  assert.equal(result.nextAction.owner, 'lane-owner');
  assert.match(result.nextAction.command, /affected checks.*agentic-os land/u);
});

test('empty integrated source retains its existing closeout action', () => {
  const observed = observation(true);
  Object.assign(observed.closeout, { sourceState: 'source_complete', sourceIntegrated: true,
    adlcState: 'cleanup_pending', nextAction: { id: 'workspace-cleanup' } });
  assert.equal(projectProgressiveCloseout(target, observed, record).nextAction.id, 'workspace-cleanup');
});
test('local END consumes exact approval, syncs canonical, and records retained workspace', async t => {
  const { execFileSync } = await import('node:child_process'), { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os'), { join } = await import('node:path'), { pathToFileURL } = await import('node:url');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-local-end-'))), root = join(parent, 'root'), lanePath = join(parent, 'lane'), remote = join(parent, 'remote.git'), ref = 'agent/fixture/local-end';
  t.after(() => rmSync(parent, { recursive: true, force: true })); mkdirSync(root); git(parent, 'init', '--bare', '--quiet', '--initial-branch=main', remote);
  git(root, 'init', '--quiet', '--initial-branch=main'); git(root, 'config', 'user.name', 'Fixture'); git(root, 'config', 'user.email', 'fixture@example.invalid'); git(root, 'remote', 'add', 'origin', remote);
  const { createRepositoryProfile } = await import('../src/governance.mjs'), { newRecord, put, get } = await import('../src/lane-records.mjs');
  const profile = createRepositoryProfile({ repository: pathToFileURL(remote).href, canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' }, adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'local', version: '1' } }, requiredChecks: ['check'], gates: ['approve'], capabilities: ['retain-all-cleanup'], cleanup: Object.fromEntries(['localBranch', 'remoteBranch', 'remoteTrackingRef', 'unreachableObjects', 'worktreeProjection', 'worktreeRegistration'].map(key => [key, 'retain'])) });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile)); writeFileSync(join(root, 'product.txt'), 'base\n'); git(root, 'add', '.'); git(root, 'commit', '--quiet', '-m', 'base');
  const base = git(root, 'rev-parse', 'HEAD'); git(root, 'push', '--quiet', 'origin', 'main'); git(root, 'fetch', '--quiet', 'origin');
  git(root, 'worktree', 'add', '--quiet', '-b', ref, lanePath, base); writeFileSync(join(lanePath, 'product.txt'), 'candidate\n'); git(lanePath, 'commit', '--quiet', '-am', 'candidate');
  const head = git(lanePath, 'rev-parse', 'HEAD'); git(lanePath, 'push', '--quiet', 'origin', ref);
  const lane = { ...newRecord({ ref, device: 'fixture', scope: 'local-end', base: 'refs/remotes/origin/main', baseSha: base, worktree: lanePath }), state: 'published', head, writePaths: ['product.txt'] }; put(lane, root);
  const { candidateBinding, recordChecks, approveOrIntegrate } = await import('../src/local-provider.mjs'), binding = candidateBinding(profile, ref, base, head, lane.writePaths);
  recordChecks(remote, profile, binding);
  const { runLocal } = await import('../bin/agentic-os-local.mjs'), { providerPolicy } = await import('../src/lane-state.mjs'), events = [], args = ['--apply', `--ref=${ref}`, `--expected-head=${head}`, '--effects=merge,sync,cleanup', '--stopped'];
  const runEnd = () => runLocal({ root, command: 'release-common', argv: ['complete-adlc', ...args], profile, projectCache: row => put(row, root), out: line => events.push(JSON.parse(line)) },
    () => runCoreCloseout({ root, argv: args, policy: providerPolicy(profile), profile, integrate: async () => 0, out: line => events.push(JSON.parse(line)) }));
  await assert.rejects(runEnd()); assert.equal(git(remote, 'rev-parse', 'refs/heads/main'), base);
  await approveOrIntegrate({ root, profile, ref, head, lane, approval: true, integrate: false });
  const code = await runEnd();
  assert.equal(code, 0); assert.equal(get(ref, root).state, 'integrated'); assert.equal(git(root, 'rev-parse', 'HEAD'), head);
  assert.equal(git(remote, 'rev-parse', 'refs/heads/main'), head); assert.equal(git(lanePath, 'rev-parse', 'HEAD'), head);
  assert.equal(events.at(-1).receipt.schema, 'agentic-os/local-end-adlc-receipt/v1'); assert.equal(events.at(-1).receipt.workspaceDisposition, 'retained');
  const status = inspectCompletionStatus(root, ref, providerPolicy(profile), profile);
  assert.equal(status.closeout.retentionSatisfied, true);
  assert.equal(status.closeout.adlcState, 'complete');
});

test('finish-and-publish requires exact admitted identity and observable current source', () => {
  for (const [selected, observed, bound] of [
    [{ ...target, branch: null }, null, null],
    [target, observation(true), null],
    [target, observation(true), { ...record, worktree: '/other' }],
    [target, observation(true), { ...record, state: 'published', pr: 1 }],
    [target, observation(true), { ...record, recovery: { dirtyState: 'unobservable-at-missing-path' } }],
    [target, { ...observation(true), canonicalClean: false }, record],
    [target, { ...observation(true), lane: { ...observation(true).lane, head: 'c'.repeat(40) } }, record],
    [target, observation(null), record],
    [{ ...target, locked: true }, observation(true), record],
  ]) assert.notEqual(projectProgressiveCloseout(selected, observed, bound).nextAction?.id, 'finish-and-publish');
});

for (const committed of [false, true]) test(`batch END preserves real unpublished source, committed=${committed}`, async t => {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-unpublished-')));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = join(parent, 'repo'), directory = join(parent, 'lanes'), path = join(directory, 'task');
  mkdirSync(root); mkdirSync(directory);
  const run = (args, cwd = root) => git(args, { cwd });
  run(['init', '--quiet', '--initial-branch=main']);
  run(['config', 'user.name', 'Fixture']); run(['config', 'user.email', 'fixture@example.invalid']);
  const profile = createRepositoryProfile({ repository: 'github.com/owner/repo',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    requiredChecks: ['test'] });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile));
  run(['add', '.']); run(['commit', '--quiet', '-m', 'base']);
  const baseSha = run(['rev-parse', 'HEAD']);
  run(['update-ref', 'refs/remotes/origin/main', baseSha]);
  run(['worktree', 'add', '--quiet', '-b', target.branch, path, baseSha]);
  put({ ...record, base: 'refs/remotes/origin/main', baseSha, worktree: path,
    writePaths: ['source.txt'] }, root);
  writeFileSync(join(path, 'source.txt'), 'unfinished source\n');
  if (committed) { run(['add', '.'], path); run(['commit', '--quiet', '-m', 'unpublished'], path); }
  const selected = { ...target, path, head: run(['rev-parse', 'HEAD'], path) };
  const events = [];
  let effects = 0;
  const code = await runProgressiveCompletion({ root, directory,
    policy: { protectedBranch: 'main' }, profile, out: line => events.push(JSON.parse(line)),
    inventory: () => [selected],
    complete: async () => { effects++; return 0; },
  });
  assert.equal(code, 1);
  assert.equal(effects, 0);
  assert.equal(events.at(-1).sourceComplete, 0);
  assert.equal(events.at(-1).completed, 0);
  assert.equal(events.at(-1).nextActions[0].id, 'finish-and-publish');
  assert.equal(events.at(-1).authority, false);
});

import { deriveCloseoutVerdict } from '../bin/agentic-os-completion-status.mjs';

test('routine integrated closeout directs sync and cleanup through the same END owner', () => {
  const base = { sourceIntegrated: true, canonicalCurrent: true, laneMounted: true,
    laneClean: true, laneHead: true, quarantineProfile: true, quarantineObserved: false,
    localPolicyCandidate: true, findingCodes: ['provider-authority-unverified'], ref: REF };
  const cleanup = deriveCloseoutVerdict(base);
  const sync = deriveCloseoutVerdict({ ...base, canonicalCurrent: false,
    findingCodes: ['canonical-not-current-clean', 'provider-authority-unverified'] });
  assert.equal(cleanup.nextAction.command, `npm run end -- --ref=${REF} --stopped`);
  assert.equal(sync.nextAction.command, cleanup.nextAction.command);
  assert.equal(sync.nextAction.id, 'canonical-sync-plan');
  assert.equal(cleanup.authorizesEffects, false);
});
