// Responsibility: Derive a deterministic, read-only goal advance from outcomes.
import {
  COORDINATION_SCHEDULER_INPUT_SCHEMA, buildCoordinationSchedule, digestValue,
  normalizeExternalWait, normalizeWriteSet,
} from "./coordination-scheduler-contract.mjs";
import { evaluateUpstreamDependencies } from "../adapters/upstream-dependency-admission.js";

export const GOAL_SCHEMA = "acos-goal-completion-goal/v1";
export const GOAL_RECEIPT_SCHEMA = "acos-goal-completion-receipt/v1";
export const HEURISTICS_SCHEMA = "acos-goal-completion-heuristics/v1";
export const UNIT_STATES = Object.freeze(["pending", "done", "abandoned"]);
export const GOAL_STATES = Object.freeze(["continuable", "stalled", "complete", "blocked"]);
export const GATE_FINDING = "goal-gate-unauthorized";
export const PRIORITY_CEILING = 1_000;
export const BASE_WEIGHT = 500;
export const RETRY_PENALTY = 50;
export const MAX_UNITS = 128;
export const MAX_OUTCOMES = 512;

export function deriveHeuristics(outcomes) {
  const records = normalizeOutcomes(outcomes), byKind = new Map();
  for (const record of records) {
    const bucket = byKind.get(record.kind) || { attempts: 0, successes: 0, retries: 0 };
    bucket.attempts += 1;
    if (record.result === "success") bucket.successes += 1;
    bucket.retries += record.retries;
    byKind.set(record.kind, bucket);
  }
  const weights = [...byKind.entries()].map(([kind, bucket]) => Object.freeze({
    kind, attempts: bucket.attempts, successes: bucket.successes,
    weight: clampWeight(Math.floor((PRIORITY_CEILING * bucket.successes) / bucket.attempts)
      - RETRY_PENALTY * Math.floor(bucket.retries / bucket.attempts)),
  })).sort((left, right) => left.kind.localeCompare(right.kind));
  const core = { schema: HEURISTICS_SCHEMA, baseWeight: BASE_WEIGHT, observedOutcomes: records.length, weights, mutation: false };
  return Object.freeze({ ...core, heuristicsDigest: digestValue(core) });
}

export function weightForKind(heuristics, kind) {
  const match = heuristics.weights.find((entry) => entry.kind === kind);
  return match ? match.weight : BASE_WEIGHT;
}

export function planGoalAdvance(source) {
  const goal = normalizeGoal(source), heuristics = deriveHeuristics(goal.outcomes);
  const done = goal.units.filter((u) => u.state === "done"), abandoned = goal.units.filter((u) => u.state === "abandoned");
  const terminalIds = new Set([...done, ...abandoned].map((u) => u.id));
  const active = goal.units.filter((u) => u.state === "pending");
  if (active.length === 0) {
    return receipt({ goal, heuristics, schedule: null, state: abandoned.length > 0 && done.length === 0 ? "blocked" : "complete",
      done, abandoned, ready: [], waiting: [], blocked: [], attention: [] });
  }
  const upstreamReport = goal.upstreamAdmission ? evaluateUpstreamDependencies(goal.upstreamAdmission) : null;
  const upstreamWaits = new Map(), upstreamBlockers = new Map();
  if (upstreamReport) {
    for (const d of upstreamReport.decisions) {
      for (const uid of d.waitingUnits) if (!upstreamWaits.has(uid)) {
        upstreamWaits.set(uid, Object.freeze({
          dependencyId: d.dependencyId, condition: `upstream-dependency-${d.status}`,
          observationDigest: upstreamReport.evidenceDigest, recheckTrigger: d.nextEvaluationAt || "upstream-protected-main-advance",
        }));
      }
    }
    for (const f of upstreamReport.findings) if (f.severity === "blocker") {
      for (const uid of f.consumers || []) {
        const unit = active.find((u) => u.id === uid);
        if (!unit) continue;
        const list = upstreamBlockers.get(uid) || [];
        list.push({ code: f.type, blockScope: "candidate", affectedWriteSet: unit.declaredWriteSet, evidenceDigest: upstreamReport.evidenceDigest });
        upstreamBlockers.set(uid, list);
      }
    }
  }
  const omittedSet = new Set(upstreamReport?.omittedUnits || []);
  const schedulable = active.filter((u) => !omittedSet.has(u.id));
  if (schedulable.length === 0) {
    return receipt({ goal, heuristics, schedule: null, state: "complete", done, abandoned, ready: [], waiting: [], blocked: [], attention: [] });
  }
  const schedule = buildCoordinationSchedule({
    schema: COORDINATION_SCHEDULER_INPUT_SCHEMA, capacity: goal.capacity,
    tasks: schedulable.map((unit) => {
      const effectiveWait = unit.externalWait || upstreamWaits.get(unit.id);
      return {
        id: unit.id, priority: weightForKind(heuristics, unit.kind),
        dependencies: unit.dependencies.filter((id) => !terminalIds.has(id) && !omittedSet.has(id)),
        declaredWriteSet: unit.declaredWriteSet, authorityState: unit.authorityState,
        findings: gateFindings(unit, goal.authorizations).concat(unit.findings).concat(upstreamBlockers.get(unit.id) || []),
        ...(effectiveWait ? { externalWait: effectiveWait } : {}),
      };
    }),
  });
  const state = schedule.ready.length > 0 ? "continuable" : schedule.waiting.length > 0 ? "stalled" : "blocked";
  return receipt({ goal, heuristics, schedule, state, done, abandoned,
    ready: schedule.ready, waiting: schedule.waiting, blocked: schedule.blocked, attention: schedule.nonBlockingAttention });
}

function gateFindings(unit, authorizations) {
  if (!unit.gate || authorizations.includes(unit.id)) return [];
  return [{ code: GATE_FINDING, blockScope: "candidate", affectedWriteSet: unit.declaredWriteSet,
    evidenceDigest: digestValue({ gate: unit.id, authorized: false }) }];
}

function receipt({ goal, heuristics, schedule, state, done, abandoned, ready, waiting, blocked, attention }) {
  const total = goal.units.length, terminal = done.length + abandoned.length;
  const core = {
    schema: GOAL_RECEIPT_SCHEMA, goalId: goal.goalId, goalDigest: digestValue(goal),
    heuristicsDigest: heuristics.heuristicsDigest, scheduleDigest: schedule ? schedule.reportDigest : null,
    state, continuable: ready.length > 0,
    progress: Object.freeze({
      total, terminal, done: done.length, abandoned: abandoned.length,
      ready: ready.length, waiting: waiting.length, blocked: blocked.length,
      completedPermille: total === 0 ? 1_000 : Math.floor((1_000 * terminal) / total),
    }),
    nextUnitIds: Object.freeze(orderForDispatch(ready, goal, heuristics)),
    nextAction: Object.freeze({
      id: ready.length ? "continue_independent_work" : waiting.length ? "wait_for_dependency"
        : state === "complete" ? "complete" : "resolve_blocker",
      unitIds: Object.freeze(orderForDispatch(ready.filter(item => item.wave === 0), goal, heuristics)),
    }),
    waves: schedule ? schedule.waves : Object.freeze([]),
    blockedUnits: Object.freeze(blocked.map(dispositionRecord)),
    waitingUnits: Object.freeze(waiting.map(dispositionRecord)),
    nonBlockingAttention: Object.freeze(attention.map((item) => Object.freeze({ unitId: item.taskId, code: item.code }))),
    appliedWeights: heuristics.weights, mutation: false,
  };
  return Object.freeze({ ...core, receiptDigest: digestValue(core) });
}

function orderForDispatch(ready, goal, heuristics) {
  const kindById = new Map(goal.units.map((unit) => [unit.id, unit.kind]));
  return ready
    .map((item) => ({ id: item.taskId, wave: item.wave ?? 0, weight: weightForKind(heuristics, kindById.get(item.taskId)) }))
    .sort((left, right) => left.wave - right.wave || right.weight - left.weight || left.id.localeCompare(right.id))
    .map((item) => item.id);
}

const dispositionRecord = (item) => Object.freeze({
  unitId: item.taskId, reason: item.reason, related: Object.freeze([...item.related]),
  ...(item.externalWait ? { externalWait: item.externalWait } : {}),
});

function normalizeGoal(source) {
  requireObject(source, "goal");
  if (source.schema !== GOAL_SCHEMA) invalid("schema");
  const goalId = text(source.goalId, "goalId"), capacity = positiveInteger(source.capacity, "capacity");
  if (!Array.isArray(source.units) || source.units.length === 0 || source.units.length > MAX_UNITS) invalid("units");
  const units = source.units.map(normalizeUnit), ids = new Set(units.map((u) => u.id));
  if (ids.size !== units.length) invalid("duplicate unit id");
  for (const unit of units) if (unit.dependencies.some((id) => !ids.has(id) || id === unit.id)) invalid(`dependencies for ${unit.id}`);
  const authorizations = uniqueTextArray(source.authorizations || [], "authorizations").sort();
  for (const id of authorizations) if (!ids.has(id)) invalid(`authorization for unknown unit ${id}`);
  const outcomes = normalizeOutcomes(source.outcomes || []);
  const upstreamAdmission = source.upstreamAdmission === undefined ? null : source.upstreamAdmission;
  return Object.freeze({ schema: GOAL_SCHEMA, goalId, capacity, units, authorizations, outcomes, ...(upstreamAdmission ? { upstreamAdmission } : {}) });
}

function normalizeUnit(value) {
  requireObject(value, "unit");
  const id = text(value.id, "unit id"), kind = text(value.kind, `kind for ${id}`), state = text(value.state, `state for ${id}`);
  if (!UNIT_STATES.includes(state)) invalid(`state for ${id}`);
  const externalWait = normalizeExternalWait(value.externalWait);
  if (externalWait && state !== "pending") invalid(`external wait for terminal unit ${id}`);
  return Object.freeze({
    id, kind, state, gate: value.gate === true,
    dependencies: uniqueTextArray(value.dependencies || [], `dependencies for ${id}`).sort(),
    declaredWriteSet: normalizeWriteSet(value.declaredWriteSet),
    authorityState: text(value.authorityState, `authorityState for ${id}`),
    findings: Array.isArray(value.findings) ? value.findings : [],
    ...(externalWait ? { externalWait } : {}),
  });
}

function normalizeOutcomes(value) {
  if (!Array.isArray(value)) invalid("outcomes");
  if (value.length > MAX_OUTCOMES) invalid("outcomes bound");
  return Object.freeze(value.map((item, index) => {
    requireObject(item, `outcome[${index}]`);
    const result = text(item.result, `outcome[${index}].result`);
    if (result !== "success" && result !== "failure") invalid(`outcome[${index}].result`);
    return Object.freeze({
      kind: text(item.kind, `outcome[${index}].kind`), result,
      retries: item.retries === undefined ? 0 : nonnegativeInteger(item.retries, `outcome[${index}].retries`),
    });
  }));
}

const clampWeight = (value) => Math.max(0, Math.min(PRIORITY_CEILING, value));
function uniqueTextArray(value, label) {
  if (!Array.isArray(value)) invalid(label);
  const result = value.map((item) => text(item, label));
  if (new Set(result).size !== result.length) invalid(label);
  return result;
}
function requireObject(value, label) { if (!value || typeof value !== "object" || Array.isArray(value)) invalid(label); }
function text(value, label) { if (typeof value !== "string" || !value.trim()) invalid(label); return value; }
function positiveInteger(value, label) { if (!Number.isSafeInteger(value) || value < 1) invalid(label); return value; }
function nonnegativeInteger(value, label) { if (!Number.isSafeInteger(value) || value < 0) invalid(label); return value; }
function invalid(label) { throw new Error(`Goal completion runtime has invalid ${label}.`); }
