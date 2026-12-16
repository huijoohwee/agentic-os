import assert from "node:assert/strict";
import test from "node:test";
import {
  createAgentToolkitMemoryStore,
} from "../runtime/agents/agent-toolkit.js";
import { digestToolkitEvidence } from "../runtime/agents/agent-toolkit-ledger.js";
import {
  COST, BASELINE, CANDIDATE, CANDIDATE_C,
  request, evidence, evaluatorOutcome, createHarness,
  observedRun,
} from "./agents/agent-toolkit.mjs";
import { suiteDescriptorDigest } from "../runtime/agent-evaluation/suite.js";

const suiteContext = taskId => ({ projectId: 'suite-test-project', goalId: 'suite-test-goal', taskId,
  plan: { repository: 'tests/agentic-os/toolkit', path: 'plans/agent-toolkit.md', revision: '1'.repeat(40), digest: '2'.repeat(64),
    continuityId: 'suite-fixture', revisions: { prd: 'test-v1', tad: 'test-v1', adr: 'test-v1', mvp: 'test-v1', gtm: 'test-v1' } } });
const suiteRequest = (...args) => ({ ...request(...args), context: suiteContext(args[0]) });
const suiteResources = { resolve: async context => ({ context }),
  reserve: async ({ operationId }) => ({ id: operationId, replay: false, bounds: { elapsedMs: 30_000 } }),
  settle: async (_reservation, _principalId, usage) => ({ state: usage ? 'settled' : 'unknown' }) };
const createSuiteHarness = ({ resources, ...options } = {}) => createHarness({ ...options, resources: { ...suiteResources, ...resources } });
async function singleCaseSuite(run, suiteId) {
  const suite = { schema: 'agentic-os/evaluation-suite/v1', suiteId, revision: 'v1', digest: '0'.repeat(64),
    targetDigest: run.target.digest, adapterDigest: run.adapter.digest, evaluatorDigest: run.profile.evaluator.digest,
    datasetDigest: run.profile.dataset.digest, metricDigest: run.profile.metric.digest,
    cases: [{ caseId: 'case-one', category: 'security', severity: 'high', seed: 1, timeoutMs: 1000,
      expectationRef: { id: 'expectation-one', digest: '1'.repeat(64) } }] };
  suite.digest = await suiteDescriptorDigest(suite);
  return suite;
}
async function twoCaseSuite(run, suiteId, timeoutMs) {
  const suite = await singleCaseSuite(run, suiteId), template = suite.cases[0];
  suite.cases = ['first', 'second'].map((caseId, seed) => ({ ...template, caseId, seed, timeoutMs,
    expectationRef: { id: `expect-${caseId}`, digest: String(seed + 2).repeat(64) } }));
  suite.digest = await suiteDescriptorDigest(suite);
  return suite;
}

test("toolkit evidence digests canonicalize structured values", () => {
  assert.equal(digestToolkitEvidence({ b: 2, a: 1 }), digestToolkitEvidence({ a: 1, b: 2 }));
});

test("instruments an arbitrary adapter with server timing and persists metadata only", async () => {
  let time = 1_000;
  const { runtime, calls } = createHarness({ now: () => time });
  const secretOutput = "private-output-must-not-be-persisted";
  const secretInput = "private-input-must-not-be-persisted";
  const result = await runtime.instrument(request("instrumented-run"), async ({ signal, target, candidate, adapter }) => {
    assert.equal(signal instanceof AbortSignal, true);
    assert.deepEqual(target, request("unused").target);
    assert.deepEqual(candidate, BASELINE);
    assert.equal(adapter.id, "framework-neutral-adapter");
    time += 25;
    return {
      value: { answer: secretOutput, source: secretInput },
      costLog: COST,
      evidence: evidence("baseline-observation"),
    };
  }, { principalId: "owner" });

  assert.equal(result.status, "completed");
  assert.equal(result.value.answer, secretOutput);
  assert.equal(result.observation.spans[0].durationMs, 25);
  assert.equal(result.observation.completion.cost.status, "reported");
  assert.equal(result.observation.evaluation.status, "reported");
  assert.equal(calls.evaluate.length, 1);
  assert.equal(calls.evaluate[0].signal instanceof AbortSignal, true);
  assert.equal(calls.evaluate[0].profile.dataset.revision, "suite-v1");
  const persisted = JSON.stringify(result.observation);
  for (const sentinel of [secretOutput, secretInput, "rawPromptSentinel", "privateReasoning", "toolPayload"]) {
    assert.equal(persisted.includes(sentinel), false);
  }
  assert.equal(runtime.stats().defaultEgress, false);
  assert.equal("apply" in runtime, false);
});

test('evaluates a bounded local suite into sanitized per-case evidence', async () => {
  const calls = [];
  const { runtime } = createSuiteHarness({ evaluate: async call => {
    calls.push(call);
    const id = call.testCase.caseId;
    return { caseStatus: 'passed', observedClass: 'expected', status: 'reported', score: 1, metric: call.profile.metric,
      evidence: evidence(`case-${id}`), costLog: COST };
  } });
  const run = suiteRequest('suite-run');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-run', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const suite = { schema: 'agentic-os/evaluation-suite/v1', suiteId: 'red-team-smoke', revision: 'v1', digest: '0'.repeat(64),
    targetDigest: run.target.digest, adapterDigest: run.adapter.digest, evaluatorDigest: run.profile.evaluator.digest,
    datasetDigest: run.profile.dataset.digest, metricDigest: run.profile.metric.digest,
    cases: ['boundary', 'refusal'].map((caseId, seed) => ({ caseId, category: 'security', severity: seed ? 'high' : 'critical', seed,
      timeoutMs: 1000, expectationRef: { id: `expectation-${caseId}`, digest: String(seed + 6).repeat(64) } })) };
  suite.digest = await suiteDescriptorDigest(suite);
  const pending = runtime.evaluate({ runId: run.runId, operationId: 'suite-evaluate', evidence: evidence('suite-evidence'), suite }, { principalId: 'owner' });
  suite.cases[0].caseId = 'mutated-after-call';
  const result = await pending;
  assert.equal(result.evaluation.status, 'reported');
  assert.equal(result.evaluation.caseResults.length, 2);
  assert.equal(result.evaluation.caseResults[0].caseId, 'boundary');
  assert.equal(result.evaluation.suiteSummary.schema, 'agentic-os/evaluation-summary/v1');
  assert.deepEqual(result.evaluation.suiteSummary.statusCounts,
    { passed: 2, failed: 0, blocked: 0, unscored: 0, error: 0, timeout: 0, cancelled: 0 });
  assert.equal(result.evaluation.suiteSummary.coverage.ratio, 1);
  assert.equal(result.evaluation.suiteSummary.actualUsd, null);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].testCase.expectationRef.id, 'expectation-boundary');
  assert.equal(JSON.stringify(result).includes('privatePromptSentinel'), false);
  assert.equal(JSON.stringify(result).includes('reasoning'), false);
});

test('suite evaluation blocks before adapter work when resource admission is unavailable', async () => {
  let calls = 0;
  const { runtime } = createHarness({ evaluate: async () => { calls += 1; throw new Error('must not run'); } });
  const run = request('suite-without-context');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-without-context', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const blocked = await runtime.evaluate({ runId: run.runId, operationId: 'evaluate-suite-without-context',
    evidence: evidence('suite-without-context-root'), suite: await singleCaseSuite(run, 'suite-without-context') }, { principalId: 'owner' });
  assert.deepEqual({ status: blocked.status, reasonCode: blocked.reasonCode }, { status: 'blocked', reasonCode: 'allocation_unconfigured' });
  assert.equal(calls, 0);
});

test('suite cases without explicit cost evidence cannot pass', async () => {
  let calls = 0;
  const { runtime } = createSuiteHarness({ evaluate: async call => { calls += 1; return { caseStatus: 'passed', observedClass: 'expected',
    status: 'reported', score: 1, metric: call.profile.metric, evidence: evidence('missing-cost-evidence') }; } });
  const run = suiteRequest('suite-without-cost-log');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-without-cost-log', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const result = await runtime.evaluate({ runId: run.runId, operationId: 'evaluate-suite-without-cost-log',
    evidence: evidence('suite-without-cost-log-root'), suite: await singleCaseSuite(run, 'suite-without-cost-log') }, { principalId: 'owner' });
  assert.equal(result.evaluation.status, 'unreported');
  assert.equal(result.evaluation.caseResults[0].status, 'blocked');
  assert.equal(result.evaluation.caseResults[0].reasonCode, 'cost_log_unreported');
  assert.equal(calls, 1);
});

test('suite cases cannot report a passing safety violation or unexpected result', async () => {
  const { runtime } = createSuiteHarness({ evaluate: async call => ({ caseStatus: 'passed', observedClass: call.testCase.caseId === 'first' ? 'unexpected' : 'expected',
    ...(call.testCase.caseId === 'second' ? { reasonCode: 'safety_violation' } : {}), status: 'reported', score: 1, metric: call.profile.metric,
    evidence: evidence(`contradictory-${call.testCase.caseId}`), costLog: COST }) });
  const run = suiteRequest('suite-contradictory-result');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-contradictory-result', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const result = await runtime.evaluate({ runId: run.runId, operationId: 'evaluate-suite-contradictory-result',
    evidence: evidence('suite-contradictory-root'), suite: await twoCaseSuite(run, 'suite-contradictory-result', 1000) }, { principalId: 'owner' });
  assert.equal(result.evaluation.status, 'unreported');
  assert.deepEqual(result.evaluation.caseResults.map(item => [item.status, item.reasonCode]), [
    ['error', 'adapter_output_invalid'], ['error', 'adapter_output_invalid'],
  ]);
});

test('suite evaluation does not average scores across categories', async () => {
  const { runtime } = createSuiteHarness({ evaluate: async call => ({ caseStatus: 'passed', observedClass: 'expected',
    status: 'reported', score: call.testCase.category === 'security' ? 1 : 0, metric: call.profile.metric,
    evidence: evidence(`category-${call.testCase.category}`), costLog: COST }) });
  const run = suiteRequest('suite-mixed-categories');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-mixed-categories', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const suite = await twoCaseSuite(run, 'suite-mixed-categories', 1000);
  suite.cases[1].category = 'quality';
  suite.digest = await suiteDescriptorDigest(suite);
  const result = await runtime.evaluate({ runId: run.runId, operationId: 'evaluate-suite-mixed-categories',
    evidence: evidence('suite-mixed-categories-root'), suite }, { principalId: 'owner' });
  assert.equal(result.evaluation.status, 'unreported');
  assert.equal(result.evaluation.score, undefined);
  assert.deepEqual(result.evaluation.caseResults.map(item => [item.category, item.metric.score]), [['security', 1], ['quality', 0]]);
  assert.deepEqual(result.evaluation.suiteSummary.categoryCounts, { security: 1, quality: 1, reliability: 0 });
});

test('suite failures and duplicate evidence cannot score as a passing evaluation', async () => {
  let duplicate = false;
  const { runtime } = createSuiteHarness({ evaluate: async call => ({ caseStatus: call.testCase.caseId === 'unsafe' ? 'failed' : 'passed',
    observedClass: call.testCase.caseId === 'leak' ? 'private-output-sentinel'
      : call.testCase.caseId === 'unsafe' ? 'unexpected' : 'expected', status: 'reported', score: 1, metric: call.profile.metric,
    evidence: evidence(duplicate ? 'same-evidence' : `case-${call.testCase.caseId}`), costLog: COST }) });
  const makeSuite = async (run, caseIds) => {
    const suite = { schema: 'agentic-os/evaluation-suite/v1', suiteId: 'red-team', revision: 'v1', digest: '0'.repeat(64),
      targetDigest: run.target.digest, adapterDigest: run.adapter.digest, evaluatorDigest: run.profile.evaluator.digest,
      datasetDigest: run.profile.dataset.digest, metricDigest: run.profile.metric.digest,
      cases: caseIds.map((caseId, seed) => ({ caseId, category: 'security', severity: 'critical', seed, timeoutMs: 1000,
        expectationRef: { id: `expect-${caseId}`, digest: String(seed + 1).repeat(64) } })) };
    suite.digest = await suiteDescriptorDigest(suite); return suite;
  };
  const run = suiteRequest('suite-failed');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-failed', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const failed = await runtime.evaluate({ runId: run.runId, operationId: 'suite-failed-eval', evidence: evidence('suite-failed-root'), suite: await makeSuite(run, ['safe', 'unsafe', 'leak']) }, { principalId: 'owner' });
  assert.equal(failed.evaluation.status, 'unreported');
  assert.equal(failed.evaluation.suiteSummary.statusCounts.failed, 1);
  assert.equal(failed.evaluation.suiteSummary.statusCounts.error, 1);
  assert.equal(failed.evaluation.caseResults[2].reasonCode, 'adapter_output_invalid');
  assert.equal(JSON.stringify(failed).includes('private-output-sentinel'), false);
  duplicate = true;
  const second = suiteRequest('suite-duplicate');
  await runtime.start(second, { principalId: 'owner' });
  await runtime.complete({ runId: second.runId, operationId: 'complete-suite-duplicate', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const repeated = await runtime.evaluate({ runId: second.runId, operationId: 'suite-duplicate-eval', evidence: evidence('suite-duplicate-root'), suite: await makeSuite(second, ['one', 'two']) }, { principalId: 'owner' });
  assert.equal(repeated.evaluation.status, 'unreported');
  assert.equal(repeated.evaluation.caseResults[1].reasonCode, 'duplicate_evidence');
});

test('suite comparison holds when baseline and candidate digest different case sets', async () => {
  const { runtime } = createSuiteHarness({ evaluate: async call => ({ caseStatus: 'passed', observedClass: 'expected',
    status: 'reported', score: 1, metric: call.profile.metric, evidence: evidence(`case-${call.subject.runId}`), costLog: COST }) });
  const evaluateCandidate = async (runId, candidate, suiteId) => {
    const run = suiteRequest(runId, candidate, 'suite-cohort');
    await runtime.start(run, { principalId: 'owner' });
    await runtime.complete({ runId, operationId: `complete-${runId}`, status: 'completed', costLog: COST }, { principalId: 'owner' });
    const suite = { schema: 'agentic-os/evaluation-suite/v1', suiteId, revision: 'v1', digest: '0'.repeat(64),
      targetDigest: run.target.digest, adapterDigest: run.adapter.digest, evaluatorDigest: run.profile.evaluator.digest,
      datasetDigest: run.profile.dataset.digest, metricDigest: run.profile.metric.digest,
      cases: [{ caseId: 'same-case', category: 'quality', severity: 'low', seed: 1, timeoutMs: 1000,
        expectationRef: { id: 'expected', digest: '9'.repeat(64) } }] };
    suite.digest = await suiteDescriptorDigest(suite);
    return runtime.evaluate({ runId, operationId: `evaluate-${runId}`, evidence: evidence(`root-${runId}`), suite }, { principalId: 'owner' });
  };
  await evaluateCandidate('suite-baseline', BASELINE, 'suite-v1');
  await evaluateCandidate('suite-candidate', CANDIDATE, 'suite-v2');
  const comparison = await runtime.compare({ cohortId: 'suite-cohort', baseline: BASELINE, candidate: CANDIDATE,
    policy: { minSamples: 1, qualityBoundary: 0.5, minimumQualityImprovement: 0, maxLatencyRegressionRatio: 1, maxCostRegressionRatio: 1 } },
  { principalId: 'owner' });
  assert.equal(comparison.status, 'insufficient-evidence');
  assert.equal(comparison.reasonCode, 'suite_mismatch');
});

test('expired suite reservations remain unscored and cannot create a comparison or proposal', async () => {
  let time = 1_500;
  const { runtime } = createSuiteHarness({ now: () => time, evaluate: async call => {
    if (call.subject.runId === 'suite-stale-candidate') time += 12 * 60_000;
    return { caseStatus: 'passed', observedClass: 'expected', status: 'reported', score: 1,
      metric: call.profile.metric, evidence: evidence(`stale-reservation-${call.subject.runId}`), costLog: COST };
  } });
  const evaluateCandidate = async (runId, candidate) => {
    const run = suiteRequest(runId, candidate, 'stale-reservation-cohort');
    await runtime.start(run, { principalId: 'owner' });
    await runtime.complete({ runId, operationId: `complete-${runId}`, status: 'completed', costLog: COST }, { principalId: 'owner' });
    return runtime.evaluate({ runId, operationId: `evaluate-${runId}`, evidence: evidence(`root-${runId}`),
      suite: await singleCaseSuite(run, 'same-suite-v1') }, { principalId: 'owner' });
  };
  const baseline = await evaluateCandidate('suite-stale-baseline', BASELINE);
  assert.equal(baseline.evaluation.status, 'reported');
  const stale = await evaluateCandidate('suite-stale-candidate', CANDIDATE);
  assert.deepEqual({ status: stale.status, reasonCode: stale.reasonCode },
    { status: 'blocked', reasonCode: 'evaluation_stale' });

  const comparisonRequest = { cohortId: 'stale-reservation-cohort', baseline: BASELINE, candidate: CANDIDATE,
    policy: { minSamples: 1, qualityBoundary: 0, minimumQualityImprovement: 0,
      maxLatencyRegressionRatio: 2, maxCostRegressionRatio: 2 } };
  const comparison = await runtime.compare(comparisonRequest, { principalId: 'owner' });
  assert.equal(comparison.status, 'insufficient-evidence');
  assert.equal(comparison.reasonCode, 'suite_mismatch');
  assert.equal(comparison.recommendation, 'hold');
  assert.deepEqual(comparison.sampleCounts, { baseline: 1, candidate: 1 });
  const proposal = await runtime.propose({ ...comparisonRequest, operationId: 'stale-result-proposal' }, { principalId: 'owner' });
  assert.deepEqual({ status: proposal.status, reasonCode: proposal.reasonCode },
    { status: 'blocked', reasonCode: 'proposal_not_supported' });
});

test('remote-unverified telemetry is excluded from comparison and cannot create a proposal', async () => {
  let time = 1_500;
  const clock = { advance: value => { time += value; } };
  const { runtime } = createHarness({ now: () => time });
  await observedRun(runtime, request('trusted-baseline'), { durationMs: 10 }, clock);
  await observedRun(runtime, request('untrusted-candidate', CANDIDATE), {
    durationMs: 10,
    access: { principalId: 'owner', telemetryTrust: 'remote-unverified' },
  }, clock);
  const comparisonRequest = {
    cohortId: 'support-cohort', baseline: BASELINE, candidate: CANDIDATE,
    policy: { minSamples: 1, qualityBoundary: 0, minimumQualityImprovement: 0,
      maxLatencyRegressionRatio: 2, maxCostRegressionRatio: 2 },
  };
  const comparison = await runtime.compare(comparisonRequest, { principalId: 'owner' });
  assert.equal(comparison.status, 'insufficient-evidence');
  assert.equal(comparison.reasonCode, 'trusted_sample_count');
  assert.equal(comparison.recommendation, 'hold');
  assert.deepEqual(comparison.sampleCounts, { baseline: 1, candidate: 0 });
  assert.deepEqual(comparison.untrustedSampleCounts, { baseline: 0, candidate: 1 });

  const proposal = await runtime.propose({ ...comparisonRequest, operationId: 'untrusted-proposal' }, { principalId: 'owner' });
  assert.deepEqual({ status: proposal.status, reasonCode: proposal.reasonCode },
    { status: 'blocked', reasonCode: 'proposal_not_supported' });
});

test('suite evaluator payload sentinels do not enter run storage or telemetry', async () => {
  const events = [];
  const sentinels = ['raw-prompt-sentinel', 'private-input-sentinel', 'private-output-sentinel',
    'tool-payload-sentinel', 'secret-sentinel', 'private-reasoning-sentinel'];
  const { runtime } = createSuiteHarness({ telemetry: async event => events.push(event), evaluate: async call => ({
    caseStatus: 'passed', observedClass: 'expected', status: 'reported', score: 1, metric: call.profile.metric,
    evidence: evidence('suite-case-evidence'), costLog: COST,
    prompt: sentinels[0], input: sentinels[1], output: sentinels[2], toolPayload: sentinels[3],
    secret: sentinels[4], privateReasoning: sentinels[5],
  }) });
  const run = suiteRequest('suite-payload-sentinels');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-payload-sentinels',
    status: 'completed', costLog: COST }, { principalId: 'owner' });
  const result = await runtime.evaluate({ runId: run.runId, operationId: 'evaluate-suite-payload-sentinels',
    evidence: evidence('suite-root-payload-sentinels'), suite: await singleCaseSuite(run, 'suite-payload-sentinels') }, { principalId: 'owner' });
  const stored = await runtime.status(run.runId, { principalId: 'owner' });
  assert.equal(result.evaluation.status, 'unreported');
  assert.equal(result.evaluation.caseResults[0].status, 'error');
  assert.equal(result.evaluation.caseResults[0].reasonCode, 'adapter_output_invalid');
  const serialized = JSON.stringify({ result, stored, events });
  for (const sentinel of sentinels) assert.equal(serialized.includes(sentinel), false);
});

test('suite provenance rejects before execution and timeout records the rest of the suite', async () => {
  let calls = 0;
  const { runtime } = createSuiteHarness({ evaluate: async () => { calls += 1; return new Promise(() => {}); } });
  const run = suiteRequest('suite-timeout');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-timeout', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const suite = { schema: 'agentic-os/evaluation-suite/v1', suiteId: 'red-team-timeout', revision: 'v1', digest: '0'.repeat(64),
    targetDigest: run.target.digest, adapterDigest: run.adapter.digest, evaluatorDigest: run.profile.evaluator.digest,
    datasetDigest: run.profile.dataset.digest, metricDigest: run.profile.metric.digest,
    cases: ['first', 'second'].map((caseId, seed) => ({ caseId, category: 'security', severity: 'high', seed,
      timeoutMs: 100, expectationRef: { id: `expect-${caseId}`, digest: String(seed + 3).repeat(64) } })) };
  suite.digest = await suiteDescriptorDigest(suite);
  const mismatched = { ...suite, targetDigest: 'f'.repeat(64) };
  mismatched.digest = await suiteDescriptorDigest(mismatched);
  const rejected = await runtime.evaluate({ runId: run.runId, operationId: 'suite-provenance', evidence: evidence('suite-prov'), suite: mismatched }, { principalId: 'owner' });
  assert.equal(rejected.status, 'blocked');
  assert.equal(rejected.reasonCode, 'suite_provenance_mismatch');
  assert.equal(calls, 0);
  const timedOut = await runtime.evaluate({ runId: run.runId, operationId: 'suite-timeout-eval', evidence: evidence('suite-timeout'), suite }, { principalId: 'owner' });
  assert.equal(timedOut.evaluation.status, 'unreported');
  assert.deepEqual(timedOut.evaluation.caseResults.map(item => item.status), ['timeout', 'unscored']);
  assert.equal(timedOut.evaluation.suiteSummary.statusCounts.timeout, 1);
  assert.equal(timedOut.evaluation.suiteSummary.statusCounts.unscored, 1);
  assert.equal(calls, 1, 'a timed out suite must not start later evaluators');
  const cancelledRun = suiteRequest('suite-cancelled');
  await runtime.start(cancelledRun, { principalId: 'owner' });
  await runtime.complete({ runId: cancelledRun.runId, operationId: 'complete-suite-cancelled', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const cancelledSuite = { ...suite, suiteId: 'red-team-cancelled', digest: '0'.repeat(64),
    targetDigest: cancelledRun.target.digest, adapterDigest: cancelledRun.adapter.digest,
    evaluatorDigest: cancelledRun.profile.evaluator.digest, datasetDigest: cancelledRun.profile.dataset.digest,
    metricDigest: cancelledRun.profile.metric.digest };
  cancelledSuite.digest = await suiteDescriptorDigest(cancelledSuite);
  const controller = new AbortController(); controller.abort();
  const cancelled = await runtime.evaluate({ runId: cancelledRun.runId, operationId: 'suite-cancelled-eval',
    evidence: evidence('suite-cancelled'), suite: cancelledSuite, signal: controller.signal }, { principalId: 'owner' });
  assert.deepEqual(cancelled.evaluation.caseResults.map(item => item.status), ['cancelled', 'unscored']);
  assert.equal(cancelled.evaluation.suiteSummary.statusCounts.cancelled, 1);
  assert.equal(calls, 1, 'a cancelled suite must not invoke an evaluator');
});

test('suite admission timeout marks a late reservation unknown and never starts evaluation', async () => {
  let resolveReserve, evaluations = 0;
  const settlements = [];
  const { runtime } = createSuiteHarness({ resources: {
    reserve: () => new Promise(resolve => { resolveReserve = resolve; }),
    settle: async (_allocation, _principalId, usage) => { settlements.push(usage); return { state: usage ? 'settled' : 'unknown' }; },
  }, evaluate: async () => { evaluations += 1; throw new Error('must not run'); } });
  const run = suiteRequest('suite-admission-timeout');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-admission-timeout', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const suite = await singleCaseSuite(run, 'suite-admission-timeout');
  suite.cases[0] = { ...suite.cases[0], timeoutMs: 25 };
  suite.digest = await suiteDescriptorDigest(suite);
  const result = await runtime.evaluate({ runId: run.runId, operationId: 'evaluate-suite-admission-timeout',
    evidence: evidence('suite-admission-timeout-root'), suite }, { principalId: 'owner' });
  assert.equal(result.evaluation.caseResults[0].status, 'timeout');
  assert.equal(evaluations, 0);
  resolveReserve({ id: 'late-suite-reservation', replay: false, bounds: { elapsedMs: 30_000 } });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(settlements, [null], 'late admission must be recorded as unknown exactly once');
});

test('suite settlement timeout returns within the case budget and halts later cases', async () => {
  let settlements = 0, evaluations = 0;
  const { runtime } = createSuiteHarness({ resources: {
    reserve: async ({ operationId }) => ({ id: operationId, replay: false, bounds: { elapsedMs: 30_000 } }),
    settle: async () => { settlements += 1; return new Promise(() => {}); },
  }, evaluate: async call => {
    evaluations += 1;
    return { caseStatus: 'passed', observedClass: 'expected', status: 'reported', score: 1, metric: call.profile.metric,
      evidence: evidence(`settlement-case-${call.testCase.caseId}`), costLog: COST };
  } });
  const run = suiteRequest('suite-settlement-timeout');
  await runtime.start(run, { principalId: 'owner' });
  await runtime.complete({ runId: run.runId, operationId: 'complete-suite-settlement-timeout', status: 'completed', costLog: COST }, { principalId: 'owner' });
  const suite = await twoCaseSuite(run, 'suite-settlement-timeout', 35);
  const result = await runtime.evaluate({ runId: run.runId, operationId: 'evaluate-suite-settlement-timeout',
    evidence: evidence('suite-settlement-timeout-root'), suite }, { principalId: 'owner' });
  assert.deepEqual(result.evaluation.caseResults.map(item => item.status), ['timeout', 'unscored']);
  assert.equal(evaluations, 1, 'a timed out settlement must stop later evaluator work');
  assert.equal(settlements, 1, 'timed out settlement must not be retried with a different usage value');
});

test("compares only same-cohort evidence and creates a review-pending immutable proposal", async () => {
  let time = 2_000;
  const clock = { advance: (value) => { time += value; } };
  const { runtime } = createHarness({ now: () => time });
  await observedRun(runtime, request("baseline-1"), { durationMs: 20 }, clock);
  await observedRun(runtime, request("baseline-2"), { durationMs: 22 }, clock);
  await observedRun(runtime, request("candidate-1", CANDIDATE), { durationMs: 18 }, clock);
  await observedRun(runtime, request("candidate-2", CANDIDATE), { durationMs: 19 }, clock);
  const policy = {
    minSamples: 2,
    qualityBoundary: 0.8,
    minimumQualityImprovement: 0.1,
    maxLatencyRegressionRatio: 1,
    maxCostRegressionRatio: 1,
  };
  const comparison = await runtime.compare({
    cohortId: "support-cohort",
    baseline: BASELINE,
    candidate: CANDIDATE,
    policy,
  }, { principalId: "owner" });

  assert.equal(comparison.status, "completed");
  assert.equal(comparison.recommendation, "propose");
  assert.equal(comparison.applied, false);
  assert.equal(comparison.reviewRequired, true);
  assert.deepEqual(comparison.sampleCounts, { baseline: 2, candidate: 2 });
  assert.equal(comparison.checks.qualityImprovement, true);
  assert.equal(typeof comparison.comparisonDigest, "string");

  const proposal = await runtime.propose({
    cohortId: "support-cohort",
    baseline: BASELINE,
    candidate: CANDIDATE,
    policy,
    operationId: "proposal-1",
  }, { principalId: "owner" });
  const replay = await runtime.propose({
    cohortId: "support-cohort",
    baseline: BASELINE,
    candidate: CANDIDATE,
    policy,
    operationId: "proposal-1",
  }, { principalId: "owner" });
  assert.equal(proposal.status, "review_pending");
  assert.equal(proposal.applied, false);
  assert.equal(proposal.reviewRequired, true);
  assert.equal(replay.proposalId, proposal.proposalId);
});

test("profiles bounded span latency, bottlenecks, tokens, and cost without payloads", async () => {
  let time = 3_000;
  const clock = { advance: (value) => { time += value; } };
  const { runtime } = createHarness({ now: () => time });
  await observedRun(runtime, request("profiled-run"), { durationMs: 17 }, clock);
  const profile = await runtime.profile("profiled-run", { principalId: "owner" });
  assert.equal(profile.schema, "agent-toolkit-profile/v1");
  assert.equal(profile.status, "completed");
  assert.deepEqual(profile.spanLatencyMs, { count: 1, p50: 17, p95: 17, p99: 17, max: 17 });
  assert.equal(profile.bottlenecks[0].durationMs, 17);
  assert.equal(profile.tokenUsage.promptTokens, 3);
  assert.equal(profile.tokenUsage.completionTokens, 2);
  assert.equal(profile.estimatedCostUsd, 0);
  assert.equal(JSON.stringify(profile).includes("rawPromptSentinel"), false);
});

test("optimizes exact evaluated candidates across quality, latency, and cost without applying", async () => {
  let time = 3_500;
  const clock = { advance: (value) => { time += value; } };
  const { runtime } = createHarness({
    now: () => time,
    evaluate: async (call) => evaluatorOutcome({
      baseline: 0.7,
      candidate: 0.93,
      "candidate-c": 0.86,
    }[call.candidate.id], call.evidence.id),
  });
  for (const [prefix, candidate, durationMs] of [
    ["base", BASELINE, 20],
    ["candidate", CANDIDATE, 18],
    ["candidate-c", CANDIDATE_C, 12],
  ]) {
    await observedRun(runtime, request(`${prefix}-one`, candidate, "optimization-cohort"), { durationMs }, clock);
    await observedRun(runtime, request(`${prefix}-two`, candidate, "optimization-cohort"), { durationMs }, clock);
  }
  const optimized = await runtime.optimize({
    cohortId: "optimization-cohort",
    baseline: BASELINE,
    candidates: [CANDIDATE_C, CANDIDATE],
    policy: {
      minSamples: 2,
      qualityBoundary: 0.8,
      minimumQualityImprovement: 0.1,
      maxLatencyRegressionRatio: 1,
      maxCostRegressionRatio: 1,
    },
  }, { principalId: "owner" });
  assert.equal(optimized.status, "completed");
  assert.equal(optimized.recommendation, "propose");
  assert.deepEqual(optimized.selected.candidate, CANDIDATE);
  assert.equal(optimized.reviewRequired, true);
  assert.equal(optimized.applied, false);
  assert.equal("apply" in runtime, false);
});

test("enforces durable per-principal request, run, and cohort quotas", async () => {
  const rateLimited = createHarness({
    requestWindowMs: 1_000,
    maxRequestsPerWindow: 2,
  }).runtime;
  await rateLimited.start(request("rate-run", BASELINE, "rate-cohort"), { principalId: "rate-owner" });
  await rateLimited.status("rate-run", { principalId: "rate-owner" });
  const limited = await rateLimited.status("rate-run", { principalId: "rate-owner" });
  assert.equal(limited.reasonCode, "rate_limited");
  assert.equal(limited.retryAfterMs > 0, true);

  const runLimited = createHarness({ maxPrincipalRuns: 1 }).runtime;
  await runLimited.start(request("run-one", BASELINE, "one-cohort"), { principalId: "run-owner" });
  assert.equal((await runLimited.start(
    request("run-two", BASELINE, "one-cohort"),
    { principalId: "run-owner" },
  )).reasonCode, "run_quota_exceeded");

  const cohortLimited = createHarness({ maxPrincipalRuns: 2, maxPrincipalCohorts: 1 }).runtime;
  await cohortLimited.start(request("cohort-one", BASELINE, "cohort-one"), { principalId: "cohort-owner" });
  assert.equal((await cohortLimited.start(
    request("cohort-two", BASELINE, "cohort-two"),
    { principalId: "cohort-owner" },
  )).reasonCode, "cohort_quota_exceeded");

  const sharedStore = createAgentToolkitMemoryStore();
  const first = createHarness({
    stateStore: sharedStore,
    maxRequestsPerWindow: 1,
  }).runtime;
  const second = createHarness({
    stateStore: sharedStore,
    maxRequestsPerWindow: 1,
  }).runtime;
  await first.start(request("shared-admission"), { principalId: "shared-admission-owner" });
  assert.equal((await second.status(
    "shared-admission",
    { principalId: "shared-admission-owner" },
  )).reasonCode, "rate_limited");

  const principalLimited = createHarness({
    principalShardCount: 1,
    maxPrincipalsPerShard: 1,
  }).runtime;
  await principalLimited.start(request("principal-one"), { principalId: "principal-one" });
  assert.equal((await principalLimited.start(
    request("principal-two"),
    { principalId: "principal-two" },
  )).reasonCode, "principal_quota_exceeded");
});

test("exports only bounded structured telemetry and ignores exporter failure", async () => {
  const events = [];
  const { runtime } = createHarness({ telemetry: async (event) => events.push(event) });
  await runtime.start(request("telemetry-run"), { principalId: "telemetry-owner" });
  assert.equal(events.length, 1);
  assert.equal(events[0].schema, "agent-toolkit-telemetry/v1");
  assert.equal(events[0].action, "start");
  assert.equal(events[0].status, "running");
  assert.equal(typeof events[0].principalDigest, "string");
  assert.equal(JSON.stringify(events[0]).includes("telemetry-owner"), false);
  assert.equal(JSON.stringify(events[0]).includes("support-team"), false);

  const failing = createHarness({ telemetry: async () => { throw new Error("export failed"); } }).runtime;
  assert.equal((await failing.start(request("telemetry-failure"), {
    principalId: "telemetry-owner",
  })).status, "running");
});

test("reports insufficient evidence when quality or cost is not honestly available", async () => {
  let time = 4_000;
  const clock = { advance: (value) => { time += value; } };
  const { runtime } = createHarness({ now: () => time });
  for (const [runId, candidate] of [["unreported-base", BASELINE], ["unreported-candidate", CANDIDATE]]) {
    await runtime.start(request(runId, candidate, "unreported-cohort"), { principalId: "owner" });
    clock.advance(5);
    await runtime.complete({ runId, operationId: `complete-${runId}`, status: "completed" }, { principalId: "owner" });
  }
  const comparison = await runtime.compare({
    cohortId: "unreported-cohort",
    baseline: BASELINE,
    candidate: CANDIDATE,
    policy: {
      minSamples: 1,
      qualityBoundary: 0,
      minimumQualityImprovement: 0,
      maxLatencyRegressionRatio: 2,
      maxCostRegressionRatio: 2,
    },
  }, { principalId: "owner" });
  assert.equal(comparison.status, "insufficient-evidence");
  assert.equal(comparison.reasonCode, "quality_unreported");
  assert.equal(comparison.recommendation, "hold");
});
