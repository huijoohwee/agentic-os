// Responsibility: Partition independently-authorized work without mutating any lane.
import { createHash } from "node:crypto";
import { canonicalizeJson } from "../json-contract.mjs";

export const COORDINATION_SCHEDULER_INPUT_SCHEMA = "agentic-coordination-scheduler-input/v1";
export const COORDINATION_SCHEDULER_REPORT_SCHEMA = "agentic-coordination-scheduler-report/v1";

const WRITE_BOUNDS = Object.freeze({ writeScopeItems: 128, textCharacters: 512 });
const AUTHORITY_STATES = new Set(["current", "waiting-successor", "reviewed", "integrated-preserved", "dormant-preserved", "retired"]);
const BLOCK_SCOPES = new Set(["candidate", "semantic-scope", "global"]);
const REPO_ID_PATTERN = /^[a-z0-9][a-z0-9.-]*\/[a-z0-9._-]+(?:\/[a-z0-9._-]+)+$/u;

class ProductContractError extends Error {
  constructor(code, message) { super(message); this.name = "ProductContractError"; this.code = code; }
}
const contractFail = (code, message) => { throw new ProductContractError(code, message); };

function boundedScopeText(value, field) {
  if (typeof value !== "string") contractFail("invalid_request", `${field} must be a string`);
  const normalized = value.normalize("NFC").trim();
  if (!normalized) contractFail("invalid_request", `${field} must not be empty`);
  if (normalized.length > WRITE_BOUNDS.textCharacters) contractFail("bound_exceeded", `${field} exceeds ${WRITE_BOUNDS.textCharacters} characters`);
  return normalized;
}

export const canonicalJson = (value) => JSON.stringify(canonicalizeJson(value));
export const digestValue = (value) => createHash("sha256").update(canonicalJson(value)).digest("hex");

function normalizeRelativePath(rawValue) {
  const value = rawValue.replaceAll("\\", "/").normalize("NFC").trim();
  if (!value) contractFail("invalid_write_scope", "path scope must not be empty");
  if (/[*?[\]{}!]/u.test(value)) contractFail("invalid_write_scope", "wildcards are ambiguous write scopes");
  if (value.startsWith("/") || /^[A-Za-z]:\//u.test(value)) contractFail("invalid_write_scope", "path scope must be repository-relative");
  const segments = [];
  for (const segment of value.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") contractFail("invalid_write_scope", "path scope must not traverse its repository");
    segments.push(segment);
  }
  return segments.length === 0 ? "." : segments.join("/");
}

function normalizeRepoScope(rawValue) {
  const colon = rawValue.indexOf(":");
  if (colon <= 0 || colon === rawValue.length - 1) contractFail("invalid_write_scope", "repo scope requires repo:<host/owner/name>:<relpath>");
  const repoId = rawValue.slice(0, colon).trim().toLowerCase();
  if (!REPO_ID_PATTERN.test(repoId) || repoId.endsWith(".git") || repoId.split("/").some(p => p === "." || p === "..")) {
    contractFail("invalid_write_scope", "repo scope requires a canonical lowercase host/owner/name identity");
  }
  return `repo:${repoId}:${normalizeRelativePath(rawValue.slice(colon + 1))}`;
}

function normalizeSemanticScope(rawValue) {
  const value = rawValue.normalize("NFC").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._:/-]*$/u.test(value)) {
    contractFail("invalid_write_scope", "semantic scope must use letters, digits, dot, colon, slash, underscore, or dash");
  }
  return `semantic:${value}`;
}

export function normalizeWriteSet(values) {
  if (!Array.isArray(values) || values.length === 0) contractFail("invalid_write_scope", "declaredWriteScope must be a non-empty array");
  if (values.length > WRITE_BOUNDS.writeScopeItems) contractFail("bound_exceeded", `declaredWriteScope exceeds ${WRITE_BOUNDS.writeScopeItems} items`);
  const normalized = values.map((item, index) => {
    const value = boundedScopeText(item, `declaredWriteScope[${index}]`);
    if (value.startsWith("semantic:")) return normalizeSemanticScope(value.slice(9));
    if (value.startsWith("repo:")) return normalizeRepoScope(value.slice(5));
    if (value.startsWith("path:")) return `path:${normalizeRelativePath(value.slice(5))}`;
    return `path:${normalizeRelativePath(value)}`;
  });
  if (normalized.some(s => s.startsWith("repo:")) && normalized.some(s => s.startsWith("path:"))) {
    contractFail("invalid_write_scope", "cannot mix repo-qualified repo: scopes with unqualified path: scopes");
  }
  return [...new Set(normalized)].sort();
}

const relativePathsOverlap = (a, b) => a === "." || b === "." || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

export function writeSetsOverlap(leftValues, rightValues) {
  const left = normalizeWriteSet(leftValues), right = normalizeWriteSet(rightValues);
  if ((left.some(s => s.startsWith("repo:")) && right.some(s => s.startsWith("path:")))
    || (right.some(s => s.startsWith("repo:")) && left.some(s => s.startsWith("path:")))) {
    contractFail("invalid_write_scope", "cannot compare repo-qualified repo: scopes against unqualified path: scopes");
  }
  return left.some((l) => right.some((r) => {
    if (l.startsWith("path:") && r.startsWith("path:")) return relativePathsOverlap(l.slice(5), r.slice(5));
    if (l.startsWith("repo:") && r.startsWith("repo:")) {
      const lr = l.slice(5), rr = r.slice(5), ls = lr.indexOf(":"), rs = rr.indexOf(":");
      return lr.slice(0, ls) === rr.slice(0, rs) && relativePathsOverlap(lr.slice(ls + 1), rr.slice(rs + 1));
    }
    return l === r;
  }));
}

export function buildCoordinationSchedule(source) {
  const input = normalizeInput(source);
  assertAcyclic(input.tasks);
  const disposition = new Map(), nonBlockingAttention = [];
  for (const task of input.tasks) {
    const blocking = [];
    for (const finding of task.findings) {
      if (finding.blockScope === "global" && finding.affectedWriteSet && !writeSetsOverlap(task.declaredWriteSet, finding.affectedWriteSet)) {
        nonBlockingAttention.push(Object.freeze({ taskId: task.id, ...finding }));
      } else blocking.push(finding);
    }
    if (blocking.length > 0) disposition.set(task.id, blocked(task, "admission-finding", blocking.map(item => item.code)));
    else if (task.authorityState === "waiting-successor") disposition.set(task.id, waiting(task, "cloud-waiting-successor"));
    else if (task.authorityState !== "current") disposition.set(task.id, blocked(task, "write-authority-unavailable", [task.authorityState]));
    else if (task.externalWait) disposition.set(task.id, waiting(task, "external-dependency", [task.externalWait.dependencyId]));
  }
  const retained = input.tasks.filter(task => task.externalWait || task.authorityState === "waiting-successor");
  for (const task of input.tasks) {
    if (disposition.has(task.id)) continue;
    const owners = retained.filter(peer => writeSetsOverlap(task.declaredWriteSet, peer.declaredWriteSet));
    if (owners.length) disposition.set(task.id, waiting(task, "write-set-reserved", owners.map(peer => peer.id)));
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const task of input.tasks) {
      if (disposition.has(task.id)) continue;
      const states = task.dependencies.map(id => disposition.get(id)).filter(Boolean);
      if (states.some(item => item.disposition === "blocked")) {
        disposition.set(task.id, blocked(task, "dependency-blocked", task.dependencies.filter(id => disposition.get(id)?.disposition === "blocked")));
        changed = true;
      } else if (states.some(item => item.disposition === "waiting")) {
        disposition.set(task.id, waiting(task, "dependency-waiting", task.dependencies.filter(id => disposition.get(id)?.disposition === "waiting")));
        changed = true;
      }
    }
  }
  const pending = input.tasks.filter(task => !disposition.has(task.id)), waves = [], scheduled = new Set();
  while (pending.some(task => !scheduled.has(task.id))) {
    const eligible = pending.filter(task => !scheduled.has(task.id) && task.dependencies.every(id => scheduled.has(id)));
    if (eligible.length === 0) break;
    const wave = [];
    for (const task of eligible.sort(compareTasks)) {
      if (wave.length >= input.capacity) break;
      if (wave.some(selected => writeSetsOverlap(selected.declaredWriteSet, task.declaredWriteSet))) continue;
      wave.push(task);
    }
    if (wave.length === 0) break;
    waves.push(Object.freeze({ index: waves.length, taskIds: wave.map(task => task.id) }));
    wave.forEach(task => scheduled.add(task.id));
  }
  for (const task of pending) {
    if (scheduled.has(task.id)) disposition.set(task.id, ready(task, waveFor(waves, task.id)));
    else disposition.set(task.id, waiting(task, "capacity-or-write-set-overlap",
      pending.filter(peer => peer.id !== task.id && writeSetsOverlap(peer.declaredWriteSet, task.declaredWriteSet)).map(peer => peer.id).sort()));
  }
  const ordered = input.tasks.map(task => disposition.get(task.id));
  const readyList = ordered.filter(item => item.disposition === "ready");
  const waitingList = ordered.filter(item => item.disposition === "waiting");
  const blockedList = ordered.filter(item => item.disposition === "blocked");
  const core = {
    schema: COORDINATION_SCHEDULER_REPORT_SCHEMA, inputDigest: digestValue(input), capacity: input.capacity, waves,
    ready: readyList, waiting: waitingList, blocked: blockedList,
    nonBlockingAttention: nonBlockingAttention.sort((a, b) => a.taskId.localeCompare(b.taskId) || a.code.localeCompare(b.code)),
    summary: { total: input.tasks.length, ready: readyList.length, waiting: waitingList.length, blocked: blockedList.length, waves: waves.length },
    mutation: false,
  };
  return Object.freeze({ ...core, reportDigest: digestValue(core) });
}

function normalizeInput(source) {
  requireObject(source, "scheduler input");
  if (source.schema !== COORDINATION_SCHEDULER_INPUT_SCHEMA) invalid("schema");
  const capacity = positiveInteger(source.capacity, "capacity");
  if (!Array.isArray(source.tasks) || source.tasks.length === 0 || source.tasks.length > 128) invalid("tasks");
  const tasks = source.tasks.map(normalizeTask);
  if (tasks.some(t => t.declaredWriteSet.some(s => s.startsWith("repo:"))) && tasks.some(t => t.declaredWriteSet.some(s => s.startsWith("path:")))) {
    invalid("mixed repo and unqualified path write scopes");
  }
  const ids = new Set(tasks.map(task => task.id));
  if (ids.size !== tasks.length) invalid("duplicate task id");
  for (const task of tasks) if (task.dependencies.some(id => !ids.has(id) || id === task.id)) invalid(`dependencies for ${task.id}`);
  return Object.freeze({ schema: COORDINATION_SCHEDULER_INPUT_SCHEMA, capacity, tasks });
}

function normalizeTask(value) {
  requireObject(value, "scheduler task");
  const id = text(value.id, "task id"), priority = value.priority === undefined ? 0 : nonnegativeInteger(value.priority, "priority");
  const dependencies = uniqueTextArray(value.dependencies || [], "dependencies").sort();
  const declaredWriteSet = normalizeWriteSet(value.declaredWriteSet), authorityState = text(value.authorityState, "authority state");
  if (!AUTHORITY_STATES.has(authorityState)) invalid(`authority state for ${id}`);
  const findings = (value.findings || []).map(normalizeFinding), externalWait = normalizeExternalWait(value.externalWait);
  return Object.freeze({ id, priority, dependencies, declaredWriteSet, authorityState, findings, ...(externalWait ? { externalWait } : {}) });
}

export function normalizeExternalWait(value) {
  if (value === undefined) return undefined;
  requireObject(value, "external wait");
  const keys = ["dependencyId", "condition", "observationDigest", "recheckTrigger"];
  if (Object.keys(value).some(key => !keys.includes(key))) invalid("external wait fields");
  return Object.freeze(Object.fromEntries(keys.map(key => {
    const item = key === "observationDigest" ? digest(value[key], "external wait observationDigest") : text(value[key], `external wait ${key}`);
    if (typeof item !== "string" || item.length > 1024) invalid(`external wait ${key}`);
    return [key, item];
  })));
}

function normalizeFinding(value) {
  requireObject(value, "finding");
  const code = text(value.code, "finding code"), blockScope = text(value.blockScope, "finding blockScope");
  if (!BLOCK_SCOPES.has(blockScope)) invalid("finding blockScope");
  const affectedWriteSet = value.affectedWriteSet === null || value.affectedWriteSet === undefined ? null : normalizeWriteSet(value.affectedWriteSet);
  return Object.freeze({ code, blockScope, affectedWriteSet, evidenceDigest: digest(value.evidenceDigest, "finding evidenceDigest") });
}

function assertAcyclic(tasks) {
  const dependencies = new Map(tasks.map(task => [task.id, task.dependencies])), visiting = new Set(), visited = new Set();
  const visit = id => {
    if (visiting.has(id)) invalid("dependency cycle");
    if (visited.has(id)) return;
    visiting.add(id); dependencies.get(id).forEach(visit); visiting.delete(id); visited.add(id);
  };
  tasks.forEach(task => visit(task.id));
}

const ready = (task, wave) => disposition(task, "ready", "scheduled", [], wave);
const waiting = (task, reason, related = []) => disposition(task, "waiting", reason, related, null);
const blocked = (task, reason, related = []) => disposition(task, "blocked", reason, related, null);
const disposition = (task, state, reason, related, wave) => Object.freeze({
  taskId: task.id, disposition: state, reason, related: [...related].sort(), wave, ...(task.externalWait ? { externalWait: task.externalWait } : {}),
});
const waveFor = (waves, id) => waves.find(wave => wave.taskIds.includes(id))?.index ?? null;
const compareTasks = (left, right) => right.priority - left.priority || left.id.localeCompare(right.id);
function uniqueTextArray(value, label) {
  if (!Array.isArray(value)) invalid(label);
  const result = value.map(item => text(item, label));
  if (new Set(result).size !== result.length) invalid(label);
  return result;
}
function requireObject(value, label) { if (!value || typeof value !== "object" || Array.isArray(value)) invalid(label); }
function text(value, label) { if (typeof value !== "string" || !value.trim()) invalid(label); return value; }
function digest(value, label) { if (!/^[0-9a-f]{64}$/u.test(String(value || ""))) invalid(label); return value; }
function positiveInteger(value, label) { if (!Number.isSafeInteger(value) || value < 1) invalid(label); return value; }
function nonnegativeInteger(value, label) { if (!Number.isSafeInteger(value) || value < 0) invalid(label); return value; }
function invalid(label) { throw new Error(`Coordination scheduler has invalid ${label}.`); }
