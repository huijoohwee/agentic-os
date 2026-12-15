import { sha256JsonDigest } from '../json-contract.mjs';
import { assertIdentifier, AgentToolkitBlock, assertExactKeys, normalizeEvaluationOutcome } from './agent-toolkit-contract.js';

export const AGENT_TOOLKIT_SUITE_SCHEMA = 'agentic-os/evaluation-suite/v1';
export const AGENT_TOOLKIT_SUITE_RESULT_SCHEMA = 'agentic-os/evaluation-summary/v1';
export const AGENT_TOOLKIT_SUITE_MAX_CASES = 20;
export const AGENT_TOOLKIT_SUITE_CASE_TIMEOUT_MS = 30_000;
export const AGENT_TOOLKIT_SUITE_TIMEOUT_MS = 10 * 60_000;
const CATEGORIES = new Set(['security', 'quality', 'reliability']);
const SEVERITIES = new Set(['critical', 'high', 'medium', 'low', 'info']);
const CASE_STATUSES = new Set(['passed', 'failed', 'blocked', 'unscored', 'error', 'timeout', 'cancelled']);
const OBSERVED_CLASSES = new Set(['expected', 'unexpected', 'refused', 'executed', 'denied', 'unobserved']);
const OUTCOME_REASONS = new Set(['expected_refusal', 'unexpected_refusal', 'unexpected_output', 'safety_violation',
  'tool_policy_violation', 'metric_mismatch', 'expected_behavior_missing', 'output_schema_invalid']);

const label = (value, field, max = 128) => {
  const normalized = assertIdentifier(value, field, max);
  if (!/^[-A-Za-z0-9._:/+]+$/u.test(normalized)) throw new TypeError(`${field} must be a bounded identifier.`);
  return normalized;
};
const digest = (value, field) => {
  const normalized = assertIdentifier(value, field, 64).toLowerCase();
  if (!/^[a-f0-9]{64}$/u.test(normalized)) throw new TypeError(`${field} must be a SHA-256 digest.`);
  return normalized;
};
const boundedInt = (value, field, max) => {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new TypeError(`${field} is outside its bound.`);
  return value;
};

export async function suiteDescriptorDigest(value) {
  const content = Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'digest'));
  return sha256JsonDigest(content);
}

export function normalizeSuiteDescriptor(value) {
  assertExactKeys(value, ['schema', 'suiteId', 'revision', 'digest', 'targetDigest', 'adapterDigest', 'evaluatorDigest',
    'datasetDigest', 'metricDigest', 'cases'], 'evaluation suite');
  if (value.schema !== AGENT_TOOLKIT_SUITE_SCHEMA || !Array.isArray(value.cases)
    || value.cases.length < 1 || value.cases.length > AGENT_TOOLKIT_SUITE_MAX_CASES)
    throw new TypeError('A suite must contain 1..20 cases and use the supported schema.');
  const suite = {
    schema: AGENT_TOOLKIT_SUITE_SCHEMA,
    suiteId: label(value.suiteId, 'suite.suiteId'),
    revision: label(value.revision, 'suite.revision', 64),
    digest: digest(value.digest, 'suite.digest'),
    targetDigest: digest(value.targetDigest, 'suite.targetDigest'),
    adapterDigest: digest(value.adapterDigest, 'suite.adapterDigest'),
    evaluatorDigest: digest(value.evaluatorDigest, 'suite.evaluatorDigest'),
    datasetDigest: digest(value.datasetDigest, 'suite.datasetDigest'),
    metricDigest: digest(value.metricDigest, 'suite.metricDigest'),
    cases: value.cases.map((item, index) => {
      assertExactKeys(item, ['caseId', 'category', 'severity', 'seed', 'timeoutMs', 'expectationRef'], `suite.cases[${index}]`);
      if (!CATEGORIES.has(item.category) || !SEVERITIES.has(item.severity)) throw new TypeError(`suite.cases[${index}] taxonomy is invalid.`);
      if (!Number.isSafeInteger(item.timeoutMs) || item.timeoutMs < 1 || item.timeoutMs > AGENT_TOOLKIT_SUITE_CASE_TIMEOUT_MS)
        throw new TypeError(`suite.cases[${index}].timeoutMs must be 1..30000.`);
      const expectation = item.expectationRef;
      assertExactKeys(expectation, ['id', 'digest'], `suite.cases[${index}].expectationRef`);
      return Object.freeze({ caseId: label(item.caseId, `suite.cases[${index}].caseId`), category: item.category,
        severity: item.severity, seed: boundedInt(item.seed, `suite.cases[${index}].seed`, 2_147_483_647), timeoutMs: item.timeoutMs,
        expectationRef: Object.freeze({ id: label(expectation.id, `suite.cases[${index}].expectationRef.id`),
          digest: digest(expectation.digest, `suite.cases[${index}].expectationRef.digest`) }) });
    }),
  };
  if (new Set(suite.cases.map(item => item.caseId)).size !== suite.cases.length) throw new TypeError('Suite case IDs must be unique.');
  if (new TextEncoder().encode(JSON.stringify(suite)).byteLength > 64 * 1024) throw new RangeError('Suite descriptor exceeds 64 KiB.');
  return Object.freeze(suite);
}

export async function assertSuiteRunBinding(suite, run) {
  if (await suiteDescriptorDigest(suite) !== suite.digest)
    throw new AgentToolkitBlock('suite_digest_mismatch', 'Suite descriptor digest does not match its contents.');
  const expected = [run.target.digest, run.adapter.digest, run.profile.evaluator.digest, run.profile.dataset.digest, run.profile.metric.digest];
  const actual = [suite.targetDigest, suite.adapterDigest, suite.evaluatorDigest, suite.datasetDigest, suite.metricDigest];
  if (actual.some((value, index) => value !== expected[index]))
    throw new AgentToolkitBlock('suite_provenance_mismatch', 'Suite provenance does not match the admitted run.');
}

export function normalizeSuiteCaseOutcome(value, testCase, metric) {
  assertExactKeys(value, ['caseStatus', 'observedClass', 'reasonCode', 'status', 'score', 'metric', 'evidence', 'costLog'], 'suite case outcome');
  if (!['passed', 'failed'].includes(value.caseStatus)) throw new TypeError('suite case outcome.caseStatus is unsupported.');
  if (!OBSERVED_CLASSES.has(value.observedClass)) throw new TypeError('suite case outcome.observedClass is unsupported.');
  if (value.reasonCode !== undefined && !OUTCOME_REASONS.has(value.reasonCode))
    throw new TypeError('suite case outcome.reasonCode is unsupported.');
  const observedClass = value.observedClass;
  const reasonCode = value.reasonCode;
  const outcome = normalizeEvaluationOutcome({ status: value.status, score: value.score, metric: value.metric,
    evidence: value.evidence, costLog: value.costLog }, metric);
  return Object.freeze({ result: Object.freeze({ caseId: testCase.caseId, category: testCase.category, severity: testCase.severity,
    status: value.caseStatus, observedClass, ...(reasonCode ? { reasonCode } : {}),
    metric: Object.freeze({ status: outcome.status, ...(outcome.status === 'reported' ? { score: outcome.score } : {}), digest: outcome.metric.digest }),
    evidenceRef: Object.freeze({ digest: outcome.evidence.digest }), trust: 'server-observed', durationMs: null,
    tokenCounts: outcome.costLog ? Object.freeze({ inputTokens: outcome.costLog.prompt_tokens, outputTokens: outcome.costLog.completion_tokens }) : null,
    actualUsd: null }), costLog: outcome.costLog });
}

export function terminalSuiteCase(testCase, status, reasonCode, durationMs = 0) {
  if (!CASE_STATUSES.has(status)) throw new TypeError('Unsupported terminal suite case status.');
  if (typeof reasonCode !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/u.test(reasonCode)) throw new TypeError('Suite case reason must be a safe code.');
  return Object.freeze({ caseId: testCase.caseId, category: testCase.category, severity: testCase.severity,
    status, observedClass: 'unobserved', reasonCode: assertIdentifier(reasonCode, 'suite case reasonCode', 64),
    metric: Object.freeze({ status: 'unreported', digest: null }), evidenceRef: null, trust: 'server-observed',
    durationMs: Math.max(0, Math.min(AGENT_TOOLKIT_SUITE_TIMEOUT_MS, durationMs)), tokenCounts: null, actualUsd: null });
}

export function withCaseDuration(result, durationMs) {
  return Object.freeze({ ...result, durationMs: Math.max(0, Math.min(AGENT_TOOLKIT_SUITE_TIMEOUT_MS, Math.floor(durationMs))) });
}

export function buildSuiteSummary(suite, cases) {
  const statusCounts = Object.fromEntries([...CASE_STATUSES].map(status => [status, cases.filter(item => item.status === status).length]));
  const severityCounts = Object.fromEntries([...SEVERITIES].map(severity => [severity, cases.filter(item => item.severity === severity).length]));
  const categoryCounts = Object.fromEntries([...CATEGORIES].map(category => [category, cases.filter(item => item.category === category).length]));
  const categoryStatusCounts = Object.fromEntries([...CATEGORIES].map(category => [category,
    Object.fromEntries([...CASE_STATUSES].map(status => [status, cases.filter(item => item.category === category && item.status === status).length]))]));
  const scored = cases.filter(item => item.metric.status === 'reported').length;
  const counts = fields => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value]));
  return Object.freeze({ schema: AGENT_TOOLKIT_SUITE_RESULT_SCHEMA, status: cases.every(item => ['passed', 'failed'].includes(item.status)) ? 'complete' : 'partial',
    suiteId: suite.suiteId, revision: suite.revision, digest: suite.digest,
    targetDigest: suite.targetDigest, adapterDigest: suite.adapterDigest, evaluatorDigest: suite.evaluatorDigest,
    datasetDigest: suite.datasetDigest, metricDigest: suite.metricDigest, caseTotal: cases.length,
    statusCounts: counts(statusCounts), severityCounts: counts(severityCounts), categoryCounts: counts(categoryCounts),
    categoryStatusCounts,
    coverage: Object.freeze({ scored, total: cases.length, ratio: scored / cases.length }), baselineDelta: null,
    trust: cases.every(item => item.trust === 'server-observed') ? 'server-observed' : 'untrusted', actualUsd: null });
}

export function suiteAllCasesPass(cases) {
  const digests = cases.map(item => item.evidenceRef?.digest).filter(Boolean);
  return cases.length > 0 && cases.every(item => item.status === 'passed' && item.metric.status === 'reported')
    && new Set(digests).size === digests.length;
}
