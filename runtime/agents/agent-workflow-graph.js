import { normalizeJson, serializedJsonLength } from "../json-contract.mjs";

export const WORKFLOW_GRAPH_SCHEMA = "agent-workflow-graph/v1";
export const WORKFLOW_CHECKPOINT_SCHEMA = "agent-workflow-graph-checkpoint/v1";
export const DEFAULT_ROUTE = "$default";
export const WORKFLOW_NODE_KINDS = Object.freeze(["function", "tool", "human-review", "agent", "join"]);
export const WORKFLOW_LIMITS = Object.freeze({
  maxNodes: 64, maxEdges: 128, maxSteps: 256, maxJsonChars: 262_144, maxAttempts: 5, maxTimeoutMs: 120_000,
});
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const GRAPH_KEYS = new Set(["schema", "id", "entryNodeId", "maxSteps", "nodes", "edges"]);
const EDGE_KEYS = new Set(["from", "to", "route"]);
const NODE_KEYS = Object.freeze({
  function: new Set(["id", "kind", "agent", "handlerId", "run", "timeoutMs", "retry"]),
  tool: new Set(["id", "kind", "agent", "toolName", "timeoutMs", "retry"]),
  "human-review": new Set(["id", "kind", "agent", "prompt", "timeoutMs"]),
  agent: new Set(["id", "kind", "agent", "timeoutMs", "retry"]),
  join: new Set(["id", "kind", "agent", "expectedFrom"]),
});
export class WorkflowGraphError extends Error {
  constructor(message, { code = "workflow_graph_error", nodeId = null, data } = {}) {
    super(message);
    this.name = "WorkflowGraphError"; this.code = code; this.nodeId = nodeId;
    if (data !== undefined) this.data = data;
  }
}
const isPlain = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const makeUuid = () => (typeof globalThis.crypto?.randomUUID === "function"
  ? globalThis.crypto.randomUUID() : `wf-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`);
const cloneJson = (v) => JSON.parse(JSON.stringify(v));
const isClaimStore = (s) => Boolean(s && typeof s.claim === "function" && typeof s.replace === "function");
const fail = (msg, code, nodeId = null, data) => { throw new WorkflowGraphError(msg, { code, nodeId, data }); };
const assertId = (v, label, code = "workflow_invalid_identifier") => (typeof v === "string" && ID_RE.test(v) ? v : fail(`${label} must be a bounded identifier`, code));
function assertBoundedJson(v, label) {
  const norm = normalizeJson(v, label);
  if (serializedJsonLength(norm) > WORKFLOW_LIMITS.maxJsonChars) fail(`${label} exceeds JSON size limit`, "workflow_payload_too_large");
  return norm;
}
function applyStateDelta(delta, tempState, sessionState, nodeId) {
  if (delta === undefined) return;
  if (!isPlain(delta)) fail("stateDelta must be a plain object", "workflow_invalid_state_delta", nodeId);
  for (const scope of Object.keys(delta)) {
    if (scope !== "temp" && scope !== "session") fail(`unauthenticated state scope "${scope}" is forbidden`, "workflow_state_scope_forbidden", nodeId);
    const patch = delta[scope], target = scope === "temp" ? tempState : sessionState;
    if (!isPlain(patch)) fail(`stateDelta.${scope} must be a plain object`, "workflow_invalid_state_delta", nodeId);
    for (const [k, v] of Object.entries(patch)) {
      if (/^(?:app|user):/iu.test(k) || (scope === "session" && /^temp:/iu.test(k))) fail(`state key "${k}" violates scope isolation`, "workflow_state_scope_forbidden", nodeId);
      if (!k || k.length > 128) fail("invalid state key", "workflow_invalid_state_delta", nodeId);
      target[k] = assertBoundedJson(v, `state.${scope}.${k}`);
    }
  }
}

export function validateWorkflowGraph(graph) {
  if (!isPlain(graph)) fail("workflow graph must be a plain object", "workflow_invalid_graph");
  for (const k of Object.keys(graph)) if (!GRAPH_KEYS.has(k)) fail(`unknown graph field "${k}"`, "workflow_unknown_field");
  if (graph.schema !== undefined && graph.schema !== WORKFLOW_GRAPH_SCHEMA) fail("unsupported workflow graph schema", "workflow_invalid_schema");
  const id = assertId(graph.id, "graph.id"), entryNodeId = assertId(graph.entryNodeId, "graph.entryNodeId");
  if (!Array.isArray(graph.nodes) || !graph.nodes.length || graph.nodes.length > WORKFLOW_LIMITS.maxNodes) fail("graph.nodes must be a non-empty bounded array", "workflow_invalid_nodes");
  if (!Array.isArray(graph.edges) || graph.edges.length > WORKFLOW_LIMITS.maxEdges) fail("graph.edges must be a bounded array", "workflow_invalid_edges");
  if (graph.maxSteps !== undefined && (!Number.isInteger(graph.maxSteps) || graph.maxSteps < 1 || graph.maxSteps > WORKFLOW_LIMITS.maxSteps)) fail("graph.maxSteps out of bounds", "workflow_invalid_max_steps");
  const byId = new Map();
  for (const raw of graph.nodes) {
    if (!isPlain(raw) || !WORKFLOW_NODE_KINDS.includes(raw.kind)) fail("invalid workflow node kind", "workflow_invalid_node");
    for (const k of Object.keys(raw)) if (!NODE_KEYS[raw.kind].has(k)) fail(`unknown node field "${k}"`, "workflow_unknown_field", raw.id ?? null);
    const nodeId = assertId(raw.id, "node.id");
    if (byId.has(nodeId)) fail(`duplicate node id "${nodeId}"`, "workflow_duplicate_node", nodeId);
    if (raw.kind === "agent") {
      if (!isPlain(raw.agent) || Object.keys(raw.agent).sort().join(",") !== "agentId,revision") fail("agent node requires exact { agentId, revision }", "workflow_invalid_agent_ref", nodeId);
      assertId(raw.agent.agentId, "agent.agentId"); assertId(raw.agent.revision, "agent.revision");
    } else if (raw.agent !== undefined && raw.agent !== null) fail(`deterministic ${raw.kind} node must set agent: null`, "workflow_invalid_node", nodeId);
    if (raw.kind === "tool") assertId(raw.toolName, "node.toolName");
    if (raw.handlerId !== undefined) assertId(raw.handlerId, "node.handlerId");
    if (raw.run !== undefined && typeof raw.run !== "function") fail("node.run must be a function", "workflow_invalid_node", nodeId);
    if (raw.prompt !== undefined && (typeof raw.prompt !== "string" || raw.prompt.length > 4096)) fail("node.prompt must be a bounded string", "workflow_invalid_node", nodeId);
    if (raw.timeoutMs !== undefined && (!Number.isInteger(raw.timeoutMs) || raw.timeoutMs < 1 || raw.timeoutMs > WORKFLOW_LIMITS.maxTimeoutMs)) fail("node.timeoutMs out of range", "workflow_invalid_timeout", nodeId);
    let retry = { maxAttempts: 1, reconcile: false };
    if (raw.retry !== undefined) {
      if (!isPlain(raw.retry) || Object.keys(raw.retry).some((k) => k !== "maxAttempts" && k !== "reconcile")
        || !Number.isInteger(raw.retry.maxAttempts) || raw.retry.maxAttempts < 1 || raw.retry.maxAttempts > WORKFLOW_LIMITS.maxAttempts
        || (raw.retry.reconcile !== undefined && typeof raw.retry.reconcile !== "boolean")) fail("invalid node.retry policy", "workflow_invalid_retry", nodeId);
      retry = { maxAttempts: raw.retry.maxAttempts, reconcile: Boolean(raw.retry.reconcile) };
    }
    byId.set(nodeId, { ...raw, agent: raw.kind === "agent" ? Object.freeze({ ...raw.agent }) : null, retry: Object.freeze(retry) });
  }
  if (!byId.has(entryNodeId)) fail(`entryNodeId "${entryNodeId}" does not exist`, "workflow_missing_entry_node");
  const outgoing = new Map([...byId.keys()].map((k) => [k, []])), incoming = new Map([...byId.keys()].map((k) => [k, []]));
  const seenEdges = new Set(), edges = [];
  for (const rawEdge of graph.edges) {
    if (!isPlain(rawEdge)) fail("edge must be a plain object", "workflow_invalid_edge");
    for (const k of Object.keys(rawEdge)) if (!EDGE_KEYS.has(k)) fail(`unknown edge field "${k}"`, "workflow_unknown_field");
    const from = assertId(rawEdge.from, "edge.from"), to = assertId(rawEdge.to, "edge.to");
    if (!byId.has(from) || !byId.has(to)) fail(`edge "${from} -> ${to}" references missing node`, "workflow_missing_edge_target");
    const route = rawEdge.route === undefined || rawEdge.route === DEFAULT_ROUTE ? DEFAULT_ROUTE : assertId(rawEdge.route, "edge.route");
    const edgeKey = `${from}\0${to}\0${route}`;
    if (seenEdges.has(edgeKey)) fail(`duplicate edge "${from} -> ${to}" (${route})`, "workflow_duplicate_edge");
    seenEdges.add(edgeKey);
    const edge = Object.freeze({ from, to, route });
    edges.push(edge); outgoing.get(from).push(edge); incoming.get(to).push(edge);
  }
  for (const [nodeId, node] of byId) {
    if (node.kind !== "join") continue;
    const derived = [...new Set(incoming.get(nodeId).map((e) => e.from))], expected = node.expectedFrom ?? derived;
    if (!Array.isArray(expected) || expected.length < 2 || new Set(expected).size !== expected.length || expected.some((s) => !derived.includes(s))) {
      fail(`join node "${nodeId}" requires >=2 valid incoming upstream sources`, "workflow_invalid_join", nodeId);
    }
    node.expectedFrom = Object.freeze([...expected].sort());
  }
  const color = new Map(), cycleNodes = new Set();
  const dfs = (u, stack) => {
    color.set(u, 1); stack.push(u);
    for (const e of outgoing.get(u)) {
      const c = color.get(e.to) || 0;
      if (c === 1) for (let i = stack.indexOf(e.to); i < stack.length; i += 1) cycleNodes.add(stack[i]);
      else if (c === 0) dfs(e.to, stack);
    }
    stack.pop(); color.set(u, 2);
  };
  for (const nodeId of byId.keys()) if (!color.has(nodeId)) dfs(nodeId, []);
  if (cycleNodes.size > 0) {
    if (graph.maxSteps === undefined) fail("cyclic workflow requires explicit bounded maxSteps", "workflow_unbounded_cycle");
    for (const cid of cycleNodes) if (byId.get(cid).kind === "join") fail(`join node "${cid}" cannot participate in a cycle`, "workflow_unbounded_cycle", cid);
    const canExit = [...cycleNodes].some((cid) => byId.get(cid).kind === "human-review" || outgoing.get(cid).some((e) => !cycleNodes.has(e.to)));
    if (!canExit) fail("cycle has no conditional or terminal exit branch", "workflow_unbounded_cycle");
  }
  const maxSteps = graph.maxSteps ?? Math.min(WORKFLOW_LIMITS.maxSteps, Math.max(1, byId.size * 2));
  return Object.freeze({ schema: WORKFLOW_GRAPH_SCHEMA, id, entryNodeId, maxSteps, nodes: Object.freeze([...byId.values()].map((n) => Object.freeze(n))), edges: Object.freeze(edges), byId, outgoing });
}

function enqueueEdges(spec, fromNodeId, selectedRoute, output, joinBuffers, queue) {
  const outs = spec.outgoing.get(fromNodeId) || [];
  if (!outs.length) return;
  let matched = outs.filter((e) => e.route === selectedRoute);
  if (!matched.length && selectedRoute !== DEFAULT_ROUTE) matched = outs.filter((e) => e.route === DEFAULT_ROUTE);
  if (!matched.length) fail(`no matching route "${selectedRoute}" on node "${fromNodeId}"`, "workflow_unmatched_route", fromNodeId);
  for (const edge of matched) {
    const target = spec.byId.get(edge.to);
    if (target.kind === "join") {
      const buf = joinBuffers[target.id] || (joinBuffers[target.id] = {});
      buf[fromNodeId] = output;
      if (target.expectedFrom.every((src) => Object.hasOwn(buf, src))) {
        const joined = Object.fromEntries(target.expectedFrom.map((src) => [src, buf[src]]));
        delete joinBuffers[target.id];
        queue.push({ nodeId: target.id, input: assertBoundedJson(joined, `join.${target.id}`) });
      }
    } else queue.push({ nodeId: target.id, input: output });
  }
}

function runAttempt(fn, callerSignal, timeoutMs, nodeId) {
  if (callerSignal?.aborted) return Promise.reject(new WorkflowGraphError("workflow aborted", { code: "workflow_aborted", nodeId }));
  const ctl = new AbortController();
  let timer = null, timedOut = false;
  const onAbortCaller = () => ctl.abort(callerSignal.reason);
  if (callerSignal) callerSignal.addEventListener("abort", onAbortCaller, { once: true });
  return new Promise((resolve, reject) => {
    ctl.signal.addEventListener("abort", () => reject(new WorkflowGraphError(
      timedOut ? `node "${nodeId}" exceeded timeoutMs (${timeoutMs}ms)` : "workflow aborted",
      { code: timedOut ? "workflow_node_timeout" : "workflow_aborted", nodeId },
    )), { once: true });
    if (timeoutMs) timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
    Promise.resolve().then(() => fn(ctl.signal)).then(resolve, reject);
  }).finally(() => { if (timer !== null) clearTimeout(timer); if (callerSignal) callerSignal.removeEventListener("abort", onAbortCaller); });
}

async function executeLoop(spec, st, options) {
  const { functions = {}, callTool, runAgent, reconcileEffect, signal, stateStore, principalId = "workflow-local", now = () => Date.now(), checkpointTtlMs = 3_600_000 } = options;
  while (st.queue.length > 0) {
    if (signal?.aborted) fail("workflow aborted", "workflow_aborted");
    const item = st.queue.shift(), node = spec.byId.get(item.nodeId);
    if (st.stepCount >= spec.maxSteps) fail(`workflow exceeded maxSteps (${spec.maxSteps})`, "workflow_max_steps_exceeded", node.id);
    st.stepCount += 1;
    if (node.kind === "human-review") {
      st.metrics.deterministicSteps += 1;
      const resumeToken = makeUuid(), cp = assertBoundedJson({
        schema: WORKFLOW_CHECKPOINT_SCHEMA, status: "input_required", graphId: spec.id, runId: st.runId,
        pausedNodeId: node.id, resumeToken, stepCount: st.stepCount,
        requestedInput: { nodeId: node.id, prompt: node.prompt ?? null, input: item.input },
        sessionState: st.sessionState, completedOutputs: st.completedOutputs, joinBuffers: st.joinBuffers, queue: st.queue, trace: st.trace, metrics: st.metrics,
      }, "checkpoint");
      if (st.saveCheckpoint) await st.saveCheckpoint(cp);
      else if (stateStore) {
        if (isClaimStore(stateStore)) {
          if ((await stateStore.put({ runId: st.runId, ownerPrincipalId: principalId, status: cp.status, expiresAt: now() + checkpointTtlMs, payload: cp })) === false) fail("duplicate workflow runId", "workflow_duplicate_run");
        } else if (typeof stateStore.put === "function") await stateStore.put(st.runId, cp);
        else if (typeof stateStore.set === "function") await stateStore.set(st.runId, cp);
        else fail("unsupported stateStore contract", "workflow_invalid_store");
      }
      return Object.freeze({ status: "input_required", graphId: spec.id, runId: st.runId, pausedNodeId: node.id, resumeToken, requestedInput: cp.requestedInput, sessionState: cp.sessionState, trace: cp.trace, metrics: cp.metrics });
    }
    let rawResult;
    if (node.kind === "join") { st.metrics.deterministicSteps += 1; rawResult = { output: item.input }; }
    else {
      for (let attempt = 1; attempt <= node.retry.maxAttempts; attempt += 1) {
        try {
          rawResult = await runAttempt(async (nodeSignal) => {
            const ctx = { input: item.input, runId: st.runId, graphId: spec.id, nodeId: node.id, attempt, signal: nodeSignal, state: Object.freeze({ temp: normalizeJson(st.tempState), session: normalizeJson(st.sessionState) }) };
            if (node.kind === "function") {
              const fn = node.run || functions[node.handlerId ?? node.id];
              if (typeof fn !== "function") fail(`missing function handler for "${node.id}"`, "workflow_missing_handler", node.id);
              st.metrics.deterministicSteps += 1; return fn(ctx);
            }
            if (node.kind === "tool") {
              if (typeof callTool !== "function") fail("callTool host callback is required", "workflow_runtime_unconfigured", node.id);
              st.metrics.deterministicSteps += 1; st.metrics.toolCalls += 1; return { output: await callTool(node.toolName, item.input, ctx) };
            }
            if (typeof runAgent !== "function") fail("runAgent host callback is required", "workflow_runtime_unconfigured", node.id);
            st.metrics.agentCalls += 1; return runAgent({ ...ctx, agent: node.agent });
          }, signal, node.timeoutMs, node.id);
          break;
        } catch (err) {
          if (signal?.aborted || ["workflow_aborted", "workflow_runtime_unconfigured", "workflow_missing_handler"].includes(err?.code) || attempt >= node.retry.maxAttempts) throw err;
          st.metrics.retries += 1;
          if (node.retry.reconcile || err?.effectUnknown === true) {
            if (typeof reconcileEffect !== "function") fail(`unreconciled side effect on "${node.id}"`, "workflow_effect_unreconciled", node.id);
            const rec = await reconcileEffect({ runId: st.runId, graphId: spec.id, nodeId: node.id, attempt, error: err, signal });
            if (isPlain(rec) && rec.status === "applied") { rawResult = { output: rec.output }; break; }
            if (!isPlain(rec) || rec.status !== "absent" || rec.quiescent !== true) fail(`side effect on "${node.id}" could not be proven absent`, "workflow_effect_unreconciled", node.id);
          }
        }
      }
    }
    const env = isPlain(rawResult) && Object.hasOwn(rawResult, "output") && Object.keys(rawResult).every((k) => k === "output" || k === "route" || k === "stateDelta") ? rawResult : { output: rawResult ?? null };
    applyStateDelta(env.stateDelta, st.tempState, st.sessionState, node.id);
    const output = assertBoundedJson(env.output ?? null, `output.${node.id}`);
    const selectedRoute = env.route === undefined || env.route === DEFAULT_ROUTE ? DEFAULT_ROUTE : assertId(env.route, "route");
    st.completedOutputs[node.id] = output; st.trace.push({ step: st.stepCount, nodeId: node.id, kind: node.kind, route: selectedRoute }); st.lastOutput = output;
    enqueueEdges(spec, node.id, selectedRoute, output, st.joinBuffers, st.queue);
  }
  if (Object.keys(st.joinBuffers).length) fail(`join barrier "${Object.keys(st.joinBuffers)[0]}" incomplete`, "workflow_join_incomplete", Object.keys(st.joinBuffers)[0]);
  const done = assertBoundedJson({ schema: WORKFLOW_CHECKPOINT_SCHEMA, status: "completed", graphId: spec.id, runId: st.runId, stepCount: st.stepCount, output: st.lastOutput, sessionState: st.sessionState, completedOutputs: st.completedOutputs, trace: st.trace, metrics: st.metrics }, "completed");
  if (st.saveCheckpoint) await st.saveCheckpoint(done);
  return Object.freeze({ status: "completed", graphId: spec.id, runId: st.runId, output: done.output, sessionState: done.sessionState, trace: done.trace, metrics: done.metrics });
}

export async function runWorkflowGraph(graph, options = {}) {
  const spec = graph?.byId instanceof Map ? graph : validateWorkflowGraph(graph);
  const runId = options.runId === undefined ? makeUuid() : assertId(options.runId, "runId");
  const tempState = {}, sessionState = {}, initialInput = assertBoundedJson(options.input ?? null, "input");
  if (options.sessionState !== undefined) applyStateDelta({ session: options.sessionState }, tempState, sessionState, spec.entryNodeId);
  return executeLoop(spec, { runId, stepCount: 0, lastOutput: initialInput, tempState, sessionState, completedOutputs: {}, joinBuffers: {}, queue: [{ nodeId: spec.entryNodeId, input: initialInput }], trace: [], metrics: { deterministicSteps: 0, toolCalls: 0, agentCalls: 0, retries: 0 }, saveCheckpoint: null }, options);
}
export async function resumeWorkflowGraph(graph, options = {}) {
  const spec = graph?.byId instanceof Map ? graph : validateWorkflowGraph(graph);
  const runId = assertId(options.runId, "runId"), resumeToken = assertId(options.resumeToken, "resumeToken");
  const { stateStore, principalId = "workflow-local", now = () => Date.now(), checkpointTtlMs = 3_600_000 } = options;
  let claimId = null, raw = options.checkpoint ?? null;
  if (stateStore) {
    if (isClaimStore(stateStore)) {
      claimId = makeUuid();
      const claimed = await stateStore.claim(runId, claimId, now() + 30_000);
      if (!claimed) fail(`checkpoint "${runId}" not found or already claimed`, "workflow_checkpoint_not_found");
      raw = claimed.payload ?? claimed;
    } else if (typeof stateStore.get === "function") {
      const loaded = await stateStore.get(runId);
      raw = loaded?.payload ?? loaded ?? null;
    }
  }
  try {
    if (!isPlain(raw) || raw.schema !== WORKFLOW_CHECKPOINT_SCHEMA || raw.graphId !== spec.id) fail("checkpoint missing or mismatched", "workflow_checkpoint_not_found");
    if (raw.status !== "input_required" || raw.resumeToken !== resumeToken) fail("invalid or already-consumed resumeToken", "workflow_resume_token_invalid");
    const humanOutput = assertBoundedJson(options.input ?? null, `resume.${raw.pausedNodeId}`);
    const joinBuffers = cloneJson(raw.joinBuffers), queue = cloneJson(raw.queue);
    enqueueEdges(spec, raw.pausedNodeId, DEFAULT_ROUTE, humanOutput, joinBuffers, queue);
    const saveCheckpoint = stateStore ? async (nextRecord) => {
      if (isClaimStore(stateStore)) {
        if (!(await stateStore.replace(runId, claimId, { runId, ownerPrincipalId: principalId, status: nextRecord.status, expiresAt: now() + checkpointTtlMs, payload: nextRecord }))) fail("checkpoint claim expired during resume", "workflow_checkpoint_conflict");
        claimId = null;
      } else if (typeof stateStore.put === "function") await stateStore.put(runId, nextRecord);
      else if (typeof stateStore.set === "function") await stateStore.set(runId, nextRecord);
    } : null;
    return await executeLoop(spec, {
      runId, stepCount: raw.stepCount, lastOutput: humanOutput, tempState: {}, sessionState: cloneJson(raw.sessionState),
      completedOutputs: { ...cloneJson(raw.completedOutputs), [raw.pausedNodeId]: humanOutput }, joinBuffers, queue,
      trace: [...cloneJson(raw.trace), { step: raw.stepCount, nodeId: raw.pausedNodeId, kind: "human-review", route: DEFAULT_ROUTE }],
      metrics: cloneJson(raw.metrics), saveCheckpoint,
    }, options);
  } catch (err) {
    if (claimId && isClaimStore(stateStore) && typeof stateStore.release === "function") await stateStore.release(runId, claimId).catch(() => {});
    throw err;
  }
}
export function createWorkflowGraphRuntime(defaults = {}) {
  const graphs = new Map();
  const resolveSpec = (g) => (typeof g === "string" ? (graphs.get(g) || fail(`unregistered workflow "${g}"`, "workflow_not_found")) : g);
  return Object.freeze({
    register(graph) { const spec = validateWorkflowGraph(graph); graphs.set(spec.id, spec); return spec; },
    get: (id) => graphs.get(id) ?? null,
    run: (graphOrId, options = {}) => runWorkflowGraph(resolveSpec(graphOrId), { ...defaults, ...options }),
    resume: (graphOrId, options = {}) => resumeWorkflowGraph(resolveSpec(graphOrId), { ...defaults, ...options }),
    stats: () => Object.freeze({ registeredGraphs: graphs.size }),
  });
}
