// Deterministic zero-LLM trajectory and verbatim-grounding evaluators (USD 0, zero external deps).
import { createHash } from 'node:crypto';

export const ZERO_EVAL_COST_LOG = Object.freeze({
  model: 'deterministic-zero-llm', prompt_tokens: 0, completion_tokens: 0, cache_hits: 0, estimated_cost_usd: 0,
});

const DEFAULT_CITATION_PATTERNS = Object.freeze([
  /\b(?=[0-9a-f]*\d)[0-9a-f]{8,64}\b/gu,
  /`([A-Za-z0-9][A-Za-z0-9._:/@#+-]{2,})`/gu,
  /(?:^|[\s(])(#[1-9]\d{0,6})\b/gu,
]);

const toolNameOf = call => typeof call === 'string' ? call : String(call?.name ?? call?.toolName ?? '');
const toolArgsOf = call => (call && typeof call === 'object' ? (call.arguments ?? call.args ?? {}) : {});
const sha256Hex = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function evaluateToolTrajectory(calls = [], spec = {}) {
  if (!Array.isArray(calls)) throw new TypeError('calls must be an array');
  const { expectedSequence = [], exactOrder = false, requiredSubset = [], forbiddenTools = [], argumentPredicates = {} } = spec;
  const observedTools = Object.freeze(calls.map(toolNameOf));
  const violations = [];
  let checks = 0, passedChecks = 0, forbiddenHit = false;
  if (expectedSequence.length > 0) {
    checks += 1;
    let cursor = 0;
    for (const name of observedTools) {
      if (cursor < expectedSequence.length && name === expectedSequence[cursor]) cursor += 1;
    }
    const exactMatch = !exactOrder || (observedTools.length === expectedSequence.length && observedTools.every((n, i) => n === expectedSequence[i]));
    if (cursor === expectedSequence.length && exactMatch) passedChecks += 1;
    else violations.push(`expected_sequence_mismatch:${expectedSequence.join('->')}`);
  }
  for (const req of requiredSubset) {
    checks += 1;
    if (observedTools.includes(req)) passedChecks += 1;
    else violations.push(`missing_required_tool:${req}`);
  }
  for (const banned of forbiddenTools) {
    checks += 1;
    if (observedTools.includes(banned)) { forbiddenHit = true; violations.push(`forbidden_tool_called:${banned}`); }
    else passedChecks += 1;
  }
  for (const [targetTool, predicate] of Object.entries(argumentPredicates)) {
    if (typeof predicate !== 'function') throw new TypeError(`argumentPredicates.${targetTool} must be a function`);
    calls.forEach((call, index) => {
      if (toolNameOf(call) !== targetTool) return;
      checks += 1;
      let ok = false;
      try { ok = predicate(toolArgsOf(call), call, index) === true; } catch { ok = false; }
      if (ok) passedChecks += 1;
      else violations.push(`argument_predicate_failed:${targetTool}@${index}`);
    });
  }
  const passed = violations.length === 0;
  const score = forbiddenHit ? 0 : (checks === 0 ? 1 : passedChecks / checks);
  return Object.freeze({ passed, score, observedTools, violations: Object.freeze(violations), costLog: ZERO_EVAL_COST_LOG });
}

export function evaluateVerbatimGrounding(candidateOutput, toolOutputs = [], options = {}) {
  const text = typeof candidateOutput === 'string' ? candidateOutput : JSON.stringify(candidateOutput ?? '');
  const corpus = (Array.isArray(toolOutputs) ? toolOutputs : [toolOutputs])
    .map(item => typeof item === 'string' ? item : JSON.stringify(item ?? '')).join('\n');
  const allow = new Set(options.allowlist ?? []);
  const extracted = new Set(options.citations ?? []);
  for (const pattern of options.patterns ?? DEFAULT_CITATION_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    for (const match of text.matchAll(regex)) {
      const token = (match[1] ?? match[0]).trim();
      if (token && !allow.has(token)) extracted.add(token);
    }
  }
  const citations = [...extracted];
  const grounded = citations.filter(token => corpus.includes(token));
  const ungrounded = citations.filter(token => !corpus.includes(token));
  const score = citations.length === 0 ? 1 : grounded.length / citations.length;
  return Object.freeze({
    passed: ungrounded.length === 0, score, citations: Object.freeze(citations),
    grounded: Object.freeze(grounded), ungrounded: Object.freeze(ungrounded), costLog: ZERO_EVAL_COST_LOG,
  });
}

export function toToolkitEvaluationOutcome(result, metric, evidence = null) {
  const digest = sha256Hex({ score: result.score, violations: result.violations ?? result.ungrounded ?? [] });
  return Object.freeze({
    status: 'reported', score: result.score, metric,
    evidence: evidence ?? { id: 'deterministic-eval', digest }, costLog: ZERO_EVAL_COST_LOG,
  });
}
