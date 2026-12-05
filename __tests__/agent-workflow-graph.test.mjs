import assert from "node:assert/strict";
import test from "node:test";
import { createMemoryRecordStore } from "../runtime/agents/agent-swarm-store.js";
import {
  DEFAULT_ROUTE,
  WORKFLOW_CHECKPOINT_SCHEMA,
  WORKFLOW_GRAPH_SCHEMA,
  WorkflowGraphError,
  createWorkflowGraphRuntime,
  resumeWorkflowGraph,
  runWorkflowGraph,
  validateWorkflowGraph,
} from "../runtime/agents/agent-workflow-graph.js";

test("validateWorkflowGraph fails closed on unknown fields, duplicate IDs, missing targets, and unbounded cycles", () => {
  const valid = {
    schema: WORKFLOW_GRAPH_SCHEMA,
    id: "valid-dag",
    entryNodeId: "step-1",
    maxSteps: 4,
    nodes: [{ id: "step-1", kind: "function", agent: null }],
    edges: [],
  };
  assert.equal(validateWorkflowGraph(valid).id, "valid-dag");

  assert.throws(() => validateWorkflowGraph({ ...valid, extra: true }),
    (e) => e instanceof WorkflowGraphError && e.code === "workflow_unknown_field");
  assert.throws(() => validateWorkflowGraph({
    ...valid,
    nodes: [{ id: "step-1", kind: "function", agent: null, hidden: 1 }],
  }), (e) => e.code === "workflow_unknown_field");
  assert.throws(() => validateWorkflowGraph({
    ...valid,
    nodes: [
      { id: "dup", kind: "function", agent: null },
      { id: "dup", kind: "function", agent: null },
    ],
    entryNodeId: "dup",
  }), (e) => e.code === "workflow_duplicate_node");
  assert.throws(() => validateWorkflowGraph({
    ...valid,
    edges: [{ from: "step-1", to: "missing" }],
  }), (e) => e.code === "workflow_missing_edge_target");
  assert.throws(() => validateWorkflowGraph({
    ...valid,
    nodes: [{ id: "step-1", kind: "function", agent: { agentId: "a", revision: "1" } }],
  }), (e) => e.code === "workflow_invalid_node");
  assert.throws(() => validateWorkflowGraph({
    ...valid,
    nodes: [{ id: "step-1", kind: "agent", agent: null }],
  }), (e) => e.code === "workflow_invalid_agent_ref");

  // Cycle without maxSteps -> rejected fail-closed
  assert.throws(() => validateWorkflowGraph({
    id: "cycle-no-max",
    entryNodeId: "a",
    nodes: [
      { id: "a", kind: "function", agent: null },
      { id: "b", kind: "function", agent: null },
      { id: "done", kind: "function", agent: null },
    ],
    edges: [
      { from: "a", to: "b" },
      { from: "b", to: "a", route: "retry" },
      { from: "b", to: "done", route: "ok" },
    ],
  }), (e) => e.code === "workflow_unbounded_cycle");

  // Cycle with no exit branch -> rejected even when maxSteps is set
  assert.throws(() => validateWorkflowGraph({
    id: "cycle-no-exit",
    entryNodeId: "a",
    maxSteps: 6,
    nodes: [
      { id: "a", kind: "function", agent: null },
      { id: "b", kind: "function", agent: null },
    ],
    edges: [{ from: "a", to: "b" }, { from: "b", to: "a" }],
  }), (e) => e.code === "workflow_unbounded_cycle");
});

test("executes mixed $0 deterministic function/tool nodes and injected agent nodes with direct edge outputs", async () => {
  const graph = {
    id: "mixed-pipeline",
    entryNodeId: "prepare",
    maxSteps: 8,
    nodes: [
      { id: "prepare", kind: "function", agent: null },
      { id: "fetch-index", kind: "tool", agent: null, toolName: "graph.search" },
      { id: "summarize", kind: "agent", agent: { agentId: "summarizer", revision: "v2" } },
    ],
    edges: [
      { from: "prepare", to: "fetch-index" },
      { from: "fetch-index", to: "summarize" },
    ],
  };

  const result = await runWorkflowGraph(graph, {
    input: { query: "  ADK workflow  " },
    functions: {
      prepare: ({ input }) => ({ query: input.query.trim(), limit: 2 }),
    },
    callTool: async (toolName, input) => {
      assert.equal(toolName, "graph.search");
      assert.deepEqual(input, { query: "ADK workflow", limit: 2 });
      return { hits: ["doc-1", "doc-2"] };
    },
    runAgent: async ({ agent, input, state }) => {
      assert.deepEqual(agent, { agentId: "summarizer", revision: "v2" });
      assert.deepEqual(input, { hits: ["doc-1", "doc-2"] });
      assert.deepEqual(state.session, {});
      return { output: { summary: `Found ${input.hits.length} docs` } };
    },
  });

  assert.equal(result.status, "completed");
  assert.deepEqual(result.output, { summary: "Found 2 docs" });
  assert.deepEqual(result.sessionState, {});
  assert.deepEqual(result.metrics, { deterministicSteps: 2, toolCalls: 1, agentCalls: 1, retries: 0 });
});

test("isolates temp vs session state scopes and rejects app:/user: writes fail-closed", async () => {
  const graph = {
    id: "scoped-state",
    entryNodeId: "step-a",
    maxSteps: 6,
    nodes: [
      { id: "step-a", kind: "function", agent: null },
      { id: "step-b", kind: "function", agent: null },
    ],
    edges: [{ from: "step-a", to: "step-b" }],
  };

  const ok = await runWorkflowGraph(graph, {
    functions: {
      "step-a": () => ({
        output: { step: 1 },
        stateDelta: { temp: { scratchToken: "ephemeral-1" }, session: { turnCount: 1 } },
      }),
      "step-b": ({ state, input }) => {
        assert.equal(state.temp.scratchToken, "ephemeral-1");
        assert.equal(state.session.turnCount, 1);
        return { output: { prev: input.step, seenScratch: Boolean(state.temp.scratchToken) } };
      },
    },
  });
  assert.deepEqual(ok.output, { prev: 1, seenScratch: true });
  assert.deepEqual(ok.sessionState, { turnCount: 1 });
  assert.equal("scratchToken" in ok.sessionState, false);

  for (const badDelta of [
    { app: { feature: true } },
    { user: { role: "admin" } },
    { session: { "app:global": 1 } },
    { session: { "user:secret": 1 } },
    { session: { "temp:leak": 1 } },
  ]) {
    await assert.rejects(() => runWorkflowGraph({
      id: "bad-scope",
      entryNodeId: "only",
      maxSteps: 2,
      nodes: [{ id: "only", kind: "function", agent: null }],
      edges: [],
    }, {
      functions: { only: () => ({ output: null, stateDelta: badDelta }) },
    }), (e) => e.code === "workflow_state_scope_forbidden");
  }
});

test("supports conditional routes, DEFAULT_ROUTE fallback, deterministic join fan-in, and bounded loops", async () => {
  const fanGraph = {
    id: "route-and-join",
    entryNodeId: "router",
    maxSteps: 10,
    nodes: [
      { id: "router", kind: "function", agent: null },
      { id: "fast", kind: "function", agent: null },
      { id: "split", kind: "function", agent: null },
      { id: "left", kind: "function", agent: null },
      { id: "right", kind: "function", agent: null },
      { id: "converge", kind: "join", agent: null },
      { id: "finish", kind: "function", agent: null },
    ],
    edges: [
      { from: "router", to: "fast", route: "fast" },
      { from: "router", to: "split", route: DEFAULT_ROUTE },
      { from: "split", to: "left" },
      { from: "split", to: "right" },
      { from: "left", to: "converge" },
      { from: "right", to: "converge" },
      { from: "converge", to: "finish" },
    ],
  };

  const runtime = createWorkflowGraphRuntime({
    functions: {
      router: ({ input }) => ({ output: input.value, route: input.mode }),
      fast: ({ input }) => ({ mode: "fast", value: input * 2 }),
      split: ({ input }) => input,
      left: ({ input }) => ({ side: "L", v: input + 1 }),
      right: ({ input }) => ({ side: "R", v: input + 10 }),
      finish: ({ input }) => ({ merged: [input.left.v, input.right.v] }),
    },
  });
  runtime.register(fanGraph);
  assert.equal(runtime.stats().registeredGraphs, 1);

  const fastRes = await runtime.run("route-and-join", { input: { mode: "fast", value: 5 } });
  assert.deepEqual(fastRes.output, { mode: "fast", value: 10 });

  // Unlisted route "standard" falls back to DEFAULT_ROUTE -> split -> left + right -> converge -> finish
  const joinRes = await runtime.run("route-and-join", { input: { mode: "standard", value: 5 } });
  assert.deepEqual(joinRes.output, { merged: [6, 15] });

  // Bounded cyclic refinement loop
  const loopGraph = {
    id: "bounded-loop",
    entryNodeId: "draft",
    maxSteps: 5,
    nodes: [
      { id: "draft", kind: "function", agent: null },
      { id: "critique", kind: "function", agent: null },
      { id: "done", kind: "function", agent: null },
    ],
    edges: [
      { from: "draft", to: "critique" },
      { from: "critique", to: "draft", route: "revise" },
      { from: "critique", to: "done", route: "accept" },
    ],
  };
  const converged = await runWorkflowGraph(loopGraph, {
    input: 0,
    functions: {
      draft: ({ input }) => input + 1,
      critique: ({ input }) => ({ output: input, route: input >= 2 ? "accept" : "revise" }),
      done: ({ input }) => ({ iterations: input }),
    },
  });
  assert.deepEqual(converged.output, { iterations: 2 });

  await assert.rejects(() => runWorkflowGraph(loopGraph, {
    input: 0,
    functions: {
      draft: ({ input }) => input + 1,
      critique: ({ input }) => ({ output: input, route: "revise" }),
      done: ({ input }) => input,
    },
  }), (e) => e.code === "workflow_max_steps_exceeded");
});

test("enforces per-node timeoutMs, AbortSignal, and bounded retry with reconcileEffect", async () => {
  await assert.rejects(() => runWorkflowGraph({
    id: "timeout-graph",
    entryNodeId: "slow",
    maxSteps: 2,
    nodes: [{ id: "slow", kind: "function", agent: null, timeoutMs: 25 }],
    edges: [],
  }, {
    functions: {
      slow: ({ signal }) => new Promise((resolve, reject) => {
        const t = setTimeout(() => resolve("late"), 500);
        signal.addEventListener("abort", () => { clearTimeout(t); reject(new Error("aborted")); }, { once: true });
      }),
    },
  }), (e) => e.code === "workflow_node_timeout" && e.nodeId === "slow");

  const abortCtl = new AbortController();
  abortCtl.abort();
  await assert.rejects(() => runWorkflowGraph({
    id: "abort-graph",
    entryNodeId: "n1",
    maxSteps: 2,
    nodes: [{ id: "n1", kind: "function", agent: null }],
    edges: [],
  }, { signal: abortCtl.signal, functions: { n1: () => "never" } }), (e) => e.code === "workflow_aborted");

  // Retry with reconcileEffect proving absent+quiescent vs applied replay vs unreconciled block
  let attempts = 0;
  const retryGraph = {
    id: "retry-reconcile",
    entryNodeId: "write-step",
    maxSteps: 3,
    nodes: [{ id: "write-step", kind: "tool", agent: null, toolName: "ledger.write", retry: { maxAttempts: 3, reconcile: true } }],
    edges: [],
  };
  const retried = await runWorkflowGraph(retryGraph, {
    callTool: async () => {
      attempts += 1;
      if (attempts < 2) throw new Error("transient transport drop");
      return { committed: true, attempt: attempts };
    },
    reconcileEffect: async ({ attempt }) => {
      assert.equal(attempt, 1);
      return { status: "absent", quiescent: true };
    },
  });
  assert.deepEqual(retried.output, { committed: true, attempt: 2 });
  assert.equal(retried.metrics.retries, 1);

  // Applied replay avoids duplicate tool call
  let appliedToolCalls = 0;
  const replayed = await runWorkflowGraph(retryGraph, {
    callTool: async () => { appliedToolCalls += 1; throw new Error("socket closed after commit"); },
    reconcileEffect: async () => ({ status: "applied", output: { committed: true, replayed: true } }),
  });
  assert.equal(appliedToolCalls, 1);
  assert.deepEqual(replayed.output, { committed: true, replayed: true });

  // Unreconciled side effect blocks retry fail-closed
  await assert.rejects(() => runWorkflowGraph(retryGraph, {
    callTool: async () => { throw new Error("ambiguous timeout"); },
    reconcileEffect: async () => ({ status: "unknown", quiescent: false }),
  }), (e) => e.code === "workflow_effect_unreconciled");
});

test("pauses at human-review RequestInput and resumes via claim/replace or KV store without re-running upstream nodes", async () => {
  const graph = {
    id: "approval-flow",
    entryNodeId: "propose",
    maxSteps: 8,
    nodes: [
      { id: "propose", kind: "agent", agent: { agentId: "planner", revision: "1" } },
      { id: "approve", kind: "human-review", agent: null, prompt: "Approve deployment plan?" },
      { id: "finalize", kind: "function", agent: null },
    ],
    edges: [
      { from: "propose", to: "approve" },
      { from: "approve", to: "finalize" },
    ],
  };

  for (const stateStore of [createMemoryRecordStore(), new Map()]) {
    let proposeCalls = 0;
    const handlers = {
      stateStore,
      runAgent: async ({ input }) => {
        proposeCalls += 1;
        return {
          output: { planId: `plan-${input.ticket}` },
          stateDelta: { temp: { draftSecret: "ephemeral" }, session: { ticket: input.ticket } },
        };
      },
      functions: {
        finalize: ({ input, state }) => {
          assert.equal("draftSecret" in state.temp, false);
          assert.equal(state.session.ticket, "T-42");
          return { approved: input.approved, reviewer: input.reviewer, ticket: state.session.ticket };
        },
      },
    };

    const paused = await runWorkflowGraph(graph, { ...handlers, input: { ticket: "T-42" } });
    assert.equal(paused.status, "input_required");
    assert.equal(paused.pausedNodeId, "approve");
    assert.deepEqual(paused.requestedInput, {
      nodeId: "approve",
      prompt: "Approve deployment plan?",
      input: { planId: "plan-T-42" },
    });
    assert.equal(proposeCalls, 1);

    // Wrong resumeToken fails closed and releases claim cleanly so valid resume still succeeds
    await assert.rejects(() => resumeWorkflowGraph(graph, {
      ...handlers,
      runId: paused.runId,
      resumeToken: "wrong-token",
      input: { approved: true, reviewer: "ops" },
    }), (e) => e.code === "workflow_resume_token_invalid");

    const completed = await resumeWorkflowGraph(graph, {
      ...handlers,
      runId: paused.runId,
      resumeToken: paused.resumeToken,
      input: { approved: true, reviewer: "ops" },
    });
    assert.equal(completed.status, "completed");
    assert.equal(proposeCalls, 1, "upstream agent node must not re-execute on resume");
    assert.deepEqual(completed.output, { approved: true, reviewer: "ops", ticket: "T-42" });

    // Replaying consumed resumeToken fails closed
    const savedRecord = await stateStore.get(paused.runId);
    assert.equal((savedRecord?.payload ?? savedRecord).schema, WORKFLOW_CHECKPOINT_SCHEMA);
    assert.equal((savedRecord?.payload ?? savedRecord).status, "completed");
    await assert.rejects(() => resumeWorkflowGraph(graph, {
      ...handlers,
      runId: paused.runId,
      resumeToken: paused.resumeToken,
      input: { approved: false, reviewer: "replay" },
    }), (e) => e.code === "workflow_resume_token_invalid");
  }
});
