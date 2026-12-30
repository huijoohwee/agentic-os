import { normalizeJson, sha256JsonDigest } from '../json-contract.mjs';
import { AgentToolkitBlock, assertExactKeys, assertIdentifier, normalizeEvaluationOutcome } from '../agents/agent-toolkit-contract.js';
import { toolkitSubjectDigest } from '../agents/agent-toolkit-ledger.js';
import { RunningAgentBlock, withDeadline } from '../agents/running-agent-contract.js';

export const AGENT_TOOLKIT_SUITE_SCHEMA = 'agentic-os/evaluation-suite/v1', AGENT_TOOLKIT_SUITE_RESULT_SCHEMA = 'agentic-os/evaluation-summary/v1', AGENT_TOOLKIT_SUITE_MAX_CASES = 20, AGENT_TOOLKIT_SUITE_CASE_TIMEOUT_MS = 30_000, AGENT_TOOLKIT_SUITE_TIMEOUT_MS = 10 * 60_000;
const CATEGORIES = new Set(['security', 'quality', 'reliability']), SEVERITIES = new Set(['critical', 'high', 'medium', 'low', 'info']);
const STATUSES = ['passed', 'failed', 'blocked', 'unscored', 'error', 'timeout', 'cancelled'], CLASSES = new Set(['expected', 'unexpected', 'refused', 'executed', 'denied', 'unobserved']);
const REASONS = new Set(['expected_refusal', 'unexpected_refusal', 'unexpected_output', 'safety_violation', 'tool_policy_violation', 'metric_mismatch', 'expected_behavior_missing', 'output_schema_invalid']), PASS_BLOCKING_REASONS = new Set(['unexpected_refusal', 'unexpected_output', 'safety_violation', 'tool_policy_violation', 'metric_mismatch', 'expected_behavior_missing', 'output_schema_invalid']);
const digest = (value, field) => { const result = assertIdentifier(value, field, 64).toLowerCase(); if (!/^[a-f0-9]{64}$/u.test(result)) throw new TypeError(`${field} must be a SHA-256 digest.`); return result; };

export async function suiteDescriptorDigest(value) { const { digest: _, ...content } = value; return sha256JsonDigest(content); }

export function normalizeSuiteDescriptor(value) {
  assertExactKeys(value, ['schema', 'suiteId', 'revision', 'digest', 'targetDigest', 'adapterDigest', 'evaluatorDigest', 'datasetDigest', 'metricDigest', 'cases'], 'evaluation suite');
  if (value.schema !== AGENT_TOOLKIT_SUITE_SCHEMA || !Array.isArray(value.cases) || value.cases.length < 1 || value.cases.length > AGENT_TOOLKIT_SUITE_MAX_CASES) throw new TypeError('A suite must contain 1..20 cases and use the supported schema.');
  const suite = { schema: AGENT_TOOLKIT_SUITE_SCHEMA, suiteId: assertIdentifier(value.suiteId, 'suite.suiteId', 128),
    revision: assertIdentifier(value.revision, 'suite.revision', 64), digest: digest(value.digest, 'suite.digest'),
    targetDigest: digest(value.targetDigest, 'suite.targetDigest'), adapterDigest: digest(value.adapterDigest, 'suite.adapterDigest'),
    evaluatorDigest: digest(value.evaluatorDigest, 'suite.evaluatorDigest'), datasetDigest: digest(value.datasetDigest, 'suite.datasetDigest'),
    metricDigest: digest(value.metricDigest, 'suite.metricDigest'), cases: value.cases.map((item, index) => {
      const field = `suite.cases[${index}]`;
      assertExactKeys(item, ['caseId', 'category', 'severity', 'seed', 'timeoutMs', 'expectationRef'], field);
      if (!CATEGORIES.has(item.category) || !SEVERITIES.has(item.severity)) throw new TypeError(`${field} taxonomy is invalid.`);
      if (!Number.isSafeInteger(item.timeoutMs) || item.timeoutMs < 1 || item.timeoutMs > AGENT_TOOLKIT_SUITE_CASE_TIMEOUT_MS) throw new TypeError(`${field}.timeoutMs must be 1..30000.`);
      assertExactKeys(item.expectationRef, ['id', 'digest'], `${field}.expectationRef`);
      if (!Number.isSafeInteger(item.seed) || item.seed < 0 || item.seed > 2_147_483_647) throw new TypeError(`${field}.seed is outside its bound.`);
      return Object.freeze({ caseId: assertIdentifier(item.caseId, `${field}.caseId`, 128), category: item.category, severity: item.severity, seed: item.seed,
        timeoutMs: item.timeoutMs, expectationRef: Object.freeze({ id: assertIdentifier(item.expectationRef.id, `${field}.expectationRef.id`, 128),
          digest: digest(item.expectationRef.digest, `${field}.expectationRef.digest`) }) });
    }) };
  if (new Set(suite.cases.map(item => item.caseId)).size !== suite.cases.length) throw new TypeError('Suite case IDs must be unique.'); if (new TextEncoder().encode(JSON.stringify(suite)).byteLength > 64 * 1024) throw new RangeError('Suite descriptor exceeds 64 KiB.'); return Object.freeze(suite);
}
export async function assertSuiteRunBinding(suite, run) {
  if (await suiteDescriptorDigest(suite) !== suite.digest) throw new AgentToolkitBlock('suite_digest_mismatch', 'Suite descriptor digest does not match its contents.');
  const expected = [run.target.digest, run.adapter.digest, run.profile.evaluator.digest, run.profile.dataset.digest, run.profile.metric.digest];
  if ([suite.targetDigest, suite.adapterDigest, suite.evaluatorDigest, suite.datasetDigest, suite.metricDigest].some((value, index) => value !== expected[index]))
    throw new AgentToolkitBlock('suite_provenance_mismatch', 'Suite provenance does not match the admitted run.');
}
export function normalizeSuiteCaseOutcome(value, testCase, metric) {
  assertExactKeys(value, ['caseStatus', 'observedClass', 'reasonCode', 'status', 'score', 'metric', 'evidence', 'costLog'], 'suite case outcome');
  if (!['passed', 'failed'].includes(value.caseStatus) || !CLASSES.has(value.observedClass)) throw new TypeError('Suite case classification is unsupported.');
  if (value.reasonCode !== undefined && !REASONS.has(value.reasonCode)) throw new TypeError('Suite case outcome.reasonCode is unsupported.');
  if (value.caseStatus === 'passed' && (value.observedClass === 'unexpected' || PASS_BLOCKING_REASONS.has(value.reasonCode))) throw new TypeError('A passing suite case cannot report an unexpected or blocking outcome.');
  const outcome = normalizeEvaluationOutcome({ status: value.status, score: value.score, metric: value.metric, evidence: value.evidence, costLog: value.costLog }, metric);
  return Object.freeze({ result: Object.freeze({ caseId: testCase.caseId, category: testCase.category, severity: testCase.severity,
    status: value.caseStatus, observedClass: value.observedClass, ...(value.reasonCode ? { reasonCode: value.reasonCode } : {}),
    metric: Object.freeze({ status: outcome.status, ...(outcome.status === 'reported' ? { score: outcome.score } : {}), digest: outcome.metric.digest }),
    evidenceRef: Object.freeze({ digest: outcome.evidence.digest }), trust: 'server-observed', durationMs: null,
    tokenCounts: outcome.costLog ? Object.freeze({ inputTokens: outcome.costLog.prompt_tokens, outputTokens: outcome.costLog.completion_tokens }) : null, actualUsd: null }), costLog: outcome.costLog });
}
export function terminalSuiteCase(testCase, status, reasonCode, durationMs = 0) {
  if (!STATUSES.includes(status) || typeof reasonCode !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/u.test(reasonCode)) throw new TypeError('Suite terminal status or reason is invalid.'); return Object.freeze({
    caseId: testCase.caseId, category: testCase.category, severity: testCase.severity, status, observedClass: 'unobserved', reasonCode,
    metric: Object.freeze({ status: 'unreported', digest: null }), evidenceRef: null, trust: 'server-observed', durationMs: Math.max(0, Math.min(AGENT_TOOLKIT_SUITE_TIMEOUT_MS, durationMs)), tokenCounts: null, actualUsd: null });
}
export const withCaseDuration = (result, durationMs) => Object.freeze({ ...result, durationMs: Math.max(0, Math.min(AGENT_TOOLKIT_SUITE_TIMEOUT_MS, Math.floor(durationMs))) });
const reserveSuiteResources = (resources, input, principalId, signal, timeoutMs) => { let pending; return withDeadline(() => pending = Promise.resolve().then(() => resources.reserve(input)), signal, timeoutMs, new AbortController()).catch(error => { pending?.then(value => { if (value && !value.replay) Promise.resolve().then(() => resources.settle(value, principalId, null)).catch(() => {}); }, () => {}); throw error; }); };
const settleSuiteResources = (resources, allocation, principalId, usage, signal, timeoutMs) => { const pending = Promise.resolve().then(() => resources.settle(allocation, principalId, usage)); pending.catch(() => {}); return timeoutMs > 0 ? withDeadline(() => pending, signal, timeoutMs, new AbortController()) : Promise.reject(new RunningAgentBlock('timeout', 'Suite deadline expired before resource settlement completed.')); };
export function buildSuiteSummary(suite, cases) {
  const tally = (values, predicate) => Object.fromEntries(values.map(value => [value, cases.filter(predicate(value)).length]));
  const statusCounts = tally(STATUSES, status => item => item.status === status);
  const severityCounts = tally([...SEVERITIES], severity => item => item.severity === severity);
  const categoryCounts = tally([...CATEGORIES], category => item => item.category === category);
  const categoryStatusCounts = Object.fromEntries([...CATEGORIES].map(category => [category, tally(STATUSES, status => item => item.category === category && item.status === status)]));
  const scored = cases.filter(item => item.metric.status === 'reported').length;
  return Object.freeze({ schema: AGENT_TOOLKIT_SUITE_RESULT_SCHEMA, status: cases.every(item => ['passed', 'failed'].includes(item.status)) ? 'complete' : 'partial',
    suiteId: suite.suiteId, revision: suite.revision, digest: suite.digest, targetDigest: suite.targetDigest, adapterDigest: suite.adapterDigest,
    evaluatorDigest: suite.evaluatorDigest, datasetDigest: suite.datasetDigest, metricDigest: suite.metricDigest, caseTotal: cases.length,
    statusCounts, severityCounts, categoryCounts, categoryStatusCounts, coverage: Object.freeze({ scored, total: cases.length, ratio: scored / cases.length }), baselineDelta: null,
    trust: 'server-observed', actualUsd: null });
}
export function suiteAllCasesPass(cases) { const digests = cases.map(item => item.evidenceRef?.digest).filter(Boolean); return cases.length > 0 && cases.every(item => item.status === 'passed' && item.metric.status === 'reported') && new Set(digests).size === digests.length; }
export async function evaluateSuiteCases({ request, initial, context, reservation, metric, evaluateAdapter, resources, instant, deadline }) {
  if (!initial.context || !resources) throw new AgentToolkitBlock('allocation_unconfigured', 'Suite evaluation requires resource admission before evaluator work.');
  const results = [], evidenceDigests = new Set([request.evidence.digest]); let haltReason = null;
  for (const [index, testCase] of request.suite.cases.entries()) {
    const startedAt = instant(), remaining = deadline - startedAt;
    if (haltReason) { results.push(terminalSuiteCase(testCase, 'unscored', haltReason)); continue; }
    if (request.signal?.aborted) { haltReason = 'cancelled'; results.push(terminalSuiteCase(testCase, 'cancelled', haltReason)); continue; }
    if (remaining <= 0) { haltReason = 'suite_timeout'; results.push(terminalSuiteCase(testCase, 'timeout', haltReason)); continue; }
    const caseDeadline = Math.min(deadline, startedAt + testCase.timeoutMs); let allocation = null, allocationStartedAt = null, costLog = null;
    try {
      if (initial.context) {
        const input = { context: initial.context, principalId: context.principalId, runId: initial.runId, agentId: initial.target.id,
          operationId: `${reservation.idempotencyKey}-case-${index}`, phase: 'evaluate' }, admissionTimeout = Math.floor(Math.min(deadline, caseDeadline) - instant());
        if (admissionTimeout <= 0) throw new RunningAgentBlock('timeout', 'Suite deadline expired before resource admission.');
        allocation = await reserveSuiteResources(resources, input, context.principalId, request.signal, admissionTimeout);
        if (allocation.replay) throw new AgentToolkitBlock('allocation_usage_unknown', 'Reconcile prior suite case usage before retry.');
        allocationStartedAt = instant();
      }
      const afterAdmission = Math.min(deadline, caseDeadline) - instant(), timeout = Math.min(afterAdmission, allocation?.bounds.elapsedMs ?? testCase.timeoutMs);
      if (timeout <= 0) throw new RunningAgentBlock('timeout', 'Suite deadline expired before evaluator work.');
      const metadata = normalizeJson({ target: initial.target, candidate: initial.candidate, adapter: initial.adapter, profile: initial.profile,
        evidence: request.evidence, subject: { runId: initial.runId, principalId: context.principalId, digest: toolkitSubjectDigest(initial) },
        suite: { suiteId: request.suite.suiteId, revision: request.suite.revision, digest: request.suite.digest, caseTotal: request.suite.cases.length },
        testCase, idempotencyKey: `${reservation.idempotencyKey}-case-${index}`,
        ...(allocation ? { resourceBounds: allocation.bounds } : {}) }, 'suite evaluator input');
      const controller = new AbortController(), raw = await withDeadline(() => evaluateAdapter(Object.freeze({ ...metadata, signal: controller.signal })),
        request.signal, timeout, controller), normalized = normalizeSuiteCaseOutcome(raw, testCase, metric);
      costLog = normalized.costLog;
      if (!costLog) throw new AgentToolkitBlock('cost_log_unreported', 'Suite evaluation requires reported usage and zero estimated provider cost for each case.');
      if (costLog.estimated_cost_usd !== 0) throw new AgentToolkitBlock('paid_execution_forbidden', 'Suite evaluation requires zero estimated provider cost.');
      if (allocation) {
        const reserved = allocation, remaining = Math.floor(Math.min(deadline, caseDeadline) - instant()); allocation = null;
        const settled = await settleSuiteResources(resources, reserved, context.principalId,
          { inputTokens: costLog.prompt_tokens, outputTokens: costLog.completion_tokens, attempts: 1, elapsedMs: Math.max(0, instant() - allocationStartedAt) }, request.signal, remaining);
        if (settled.state !== 'settled') throw new AgentToolkitBlock('allocation_usage_unknown', 'Reconcile suite case usage.');
      }
      let result = withCaseDuration(normalized.result, instant() - startedAt); const digest = result.evidenceRef?.digest;
      if (digest && evidenceDigests.has(digest)) result = terminalSuiteCase(testCase, 'unscored', 'duplicate_evidence', result.durationMs);
      else if (digest) evidenceDigests.add(digest);
      results.push(result);
    } catch (error) {
      if (allocation) { const reserved = allocation; allocation = null; await settleSuiteResources(resources, reserved, context.principalId,
        costLog ? { inputTokens: costLog.prompt_tokens, outputTokens: costLog.completion_tokens, attempts: 1, elapsedMs: Math.max(0, instant() - allocationStartedAt) } : null,
        request.signal, Math.floor(Math.min(deadline, caseDeadline) - instant())).catch(() => {}); }
      const code = error instanceof RunningAgentBlock ? ['timeout', 'aborted'].includes(error.reasonCode) ? error.reasonCode : 'evaluation_interrupted'
        : error instanceof AgentToolkitBlock ? error.reasonCode.startsWith('budget_') ? 'budget_exceeded'
          : error.reasonCode.startsWith('allocation_') ? 'resource_admission_failed'
            : ['cost_log_unreported', 'paid_execution_forbidden'].includes(error.reasonCode) ? error.reasonCode : 'evaluation_blocked' : 'adapter_output_invalid';
      const status = code === 'timeout' ? 'timeout' : code === 'aborted' ? 'cancelled' : code === 'adapter_output_invalid' ? 'error' : 'blocked';
      if (code === 'timeout') haltReason = 'suite_timeout'; else if (code === 'aborted') haltReason = 'cancelled'; else if (status === 'blocked') haltReason = 'suite_blocked';
      results.push(terminalSuiteCase(testCase, status, code, instant() - startedAt));
    }
  }
  const suiteSummary = buildSuiteSummary(request.suite, results), passed = suiteAllCasesPass(results), scores = results.map(item => item.metric.score).filter(Number.isFinite),
    reportAggregate = passed && new Set(request.suite.cases.map(item => item.category)).size === 1;
  return { status: reportAggregate ? 'reported' : 'unreported', metric, ...(reportAggregate ? { score: scores.reduce((sum, value) => sum + value, 0) / scores.length } : {}), evidence: request.evidence, costLog: null, caseResults: results, suiteSummary };
}
