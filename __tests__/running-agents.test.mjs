import test from "node:test";
import assert from "node:assert/strict";

import { createAgentRuntimeComposition } from "../runtime/agents/agent-runtime-composition.js";
import { createRunningAgentRuntime } from "../runtime/agents/running-agents.js";

const COST = Object.freeze({
  model: "offline-fixture",
  prompt_tokens: 10,
  completion_tokens: 5,
  cache_hits: 0,
  estimated_cost_usd: 0.001,
});

const PREVIOUS_RESPONSE_REQUEST = Object.freeze({
  runId: "run-1",
  conversationId: "conversation-1",
  agent: "triage",
  input: { prompt: "investigate" },
  continuation: { strategy: "previous-response" },
});

test("runs a bounded tool and handoff loop while advancing previous-response state", async () => {
  const requests = [];
  const runtime = createRunningAgentRuntime({
    advanceAgent: async (request) => {
      requests.push(request);
      if (request.step === 1) {
        request.emit({ type: "tool_started", payload: { name: "lookup" } });
        return {
          status: "continue",
          transition: "tool",
          nextInput: { toolResult: "bounded" },
          responseId: "response-1",
          costLog: COST,
        };
      }
      if (request.step === 2) {
        return {
          status: "continue",
          transition: "handoff",
          agent: "specialist",
          nextInput: { brief: "continue" },
          responseId: "response-2",
          costLog: COST,
        };
      }
      return {
        status: "completed",
        output: { answer: "done" },
        responseId: "response-3",
        costLog: COST,
      };
    },
  });

  const result = await runtime.run(PREVIOUS_RESPONSE_REQUEST);

  assert.equal(result.status, "completed");
  assert.deepEqual(result.output, { answer: "done" });
  assert.deepEqual(result.continuation, {
    strategy: "previous-response",
    previousResponseId: "response-3",
  });
  assert.equal(requests[1].continuation.previousResponseId, "response-1");
  assert.equal(requests[2].agent, "specialist");
  assert.deepEqual(result.evidence.agents, ["triage", "specialist"]);
  assert.equal(result.evidence.toolTransitions, 1);
  assert.equal(result.evidence.handoffs, 1);
  assert.equal(result.costLog.status, "reported");
  assert.equal(result.costLog.prompt_tokens, 30);
  assert.equal(JSON.stringify(result).includes("toolResult"), false);
});

test("requires one exclusive continuation strategy and locks it per conversation", async () => {
  const runtime = createRunningAgentRuntime({
    advanceAgent: async () => ({ status: "completed", output: "ok", costLog: COST }),
  });
  await assert.rejects(
    runtime.run({
      ...PREVIOUS_RESPONSE_REQUEST,
      continuation: { strategy: "session", sessionId: "session-1", previousResponseId: "conflict" },
    }),
    /conflicts with continuation.strategy/,
  );

  const first = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "session-run-1",
    conversationId: "session-conversation",
    continuation: { strategy: "session", sessionId: "session-1" },
  });
  assert.equal(first.status, "completed");

  const mismatch = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "session-run-2",
    conversationId: "session-conversation",
    continuation: { strategy: "conversation", providerConversationId: "provider-conversation-1" },
  });
  assert.equal(mismatch.status, "blocked");
  assert.equal(mismatch.reasonCode, "continuation_mismatch");

  const providerConversation = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "provider-conversation-run",
    conversationId: "provider-conversation-owner",
    continuation: { strategy: "conversation", providerConversationId: "provider-conversation-1" },
  });
  assert.equal(providerConversation.status, "completed");
  assert.equal(providerConversation.continuation.providerConversationId, "provider-conversation-1");
});

test("returns bounded application history for exact replay on the next turn", async () => {
  const runtime = createRunningAgentRuntime({
    maxHistoryItems: 3,
    advanceAgent: async (request) => ({
      status: "completed",
      output: { turn: request.turn },
      history: [...request.continuation.history, { role: "assistant", turn: request.turn }],
    }),
  });
  const first = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "history-run-1",
    conversationId: "history-conversation",
    continuation: { strategy: "application-history", history: [] },
  });
  assert.equal(first.costLog.status, "unreported");
  assert.equal(first.continuation.history.length, 1);

  const second = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "history-run-2",
    conversationId: "history-conversation",
    continuation: first.continuation,
  });
  assert.equal(second.status, "completed");
  assert.equal(second.turn, 2);
  assert.equal(second.continuation.history.length, 2);

  const stale = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "history-run-3",
    conversationId: "history-conversation",
    continuation: { strategy: "application-history", history: [] },
  });
  assert.equal(stale.reasonCode, "continuation_mismatch");
  await assert.rejects(
    runtime.run({
      ...PREVIOUS_RESPONSE_REQUEST,
      runId: "history-overflow-run",
      conversationId: "history-overflow-conversation",
      continuation: { strategy: "application-history", history: [{}, {}, {}, {}] },
    }),
    /exceeds 3 items/,
  );
});

test("streams adapter events incrementally and settles only after terminal loop completion", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const runtime = createRunningAgentRuntime({
    advanceAgent: async (request) => {
      request.emit({ type: "model_delta", payload: { text: "partial" } });
      await gate;
      return { status: "completed", output: "final", responseId: "stream-response", costLog: COST };
    },
  });
  const handle = runtime.stream({ ...PREVIOUS_RESPONSE_REQUEST, runId: "stream-run" });
  const iterator = handle.events[Symbol.asyncIterator]();
  assert.equal((await iterator.next()).value.type, "turn_started");
  assert.equal((await iterator.next()).value.type, "model_delta");

  let settled = false;
  handle.completed.finally(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false);
  release();

  const terminal = await iterator.next();
  assert.equal(terminal.value.type, "turn_completed");
  assert.equal((await iterator.next()).done, true);
  assert.equal((await handle.completed).status, "completed");
  assert.equal(settled, true);
});

test("pauses and resumes opaque state within the same application turn", async () => {
  const requests = [];
  const runtime = createRunningAgentRuntime({
    createResumeToken: () => "resume-token-1",
    advanceAgent: async (request) => {
      requests.push(request);
      if (!request.resume) {
        return {
          status: "paused",
          interruptions: [{ id: "approval-1", kind: "approval", message: "Approve the read." }],
          resumeState: { internalCursor: "never-public" },
          responseId: "paused-response",
          costLog: COST,
        };
      }
      return {
        status: "completed",
        output: { approved: request.resume.resolution.approved },
        responseId: "resumed-response",
        costLog: COST,
      };
    },
  });
  const paused = await runtime.run({ ...PREVIOUS_RESPONSE_REQUEST, runId: "pause-run" });
  assert.equal(paused.status, "paused");
  assert.equal(paused.resumeToken, "resume-token-1");
  assert.equal(JSON.stringify(paused).includes("never-public"), false);

  const competing = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "competing-run",
    continuation: paused.continuation,
  });
  assert.equal(competing.reasonCode, "conversation_paused");

  const completed = await runtime.resume({
    runId: "pause-run",
    conversationId: "conversation-1",
    resumeToken: paused.resumeToken,
    resolution: { approved: true },
  });
  assert.equal(completed.status, "completed");
  assert.equal(completed.turn, 1);
  assert.equal(completed.evidence.steps, 2);
  assert.equal(requests[1].resume.state.internalCursor, "never-public");
  assert.deepEqual(completed.output, { approved: true });
  assert.equal(runtime.stats().resumedTurns, 1);
});

test("serializes active conversations and rejects recent run-id reuse", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const runtime = createRunningAgentRuntime({
    advanceAgent: async () => {
      await gate;
      return { status: "completed", output: "ok", responseId: "serialized-response" };
    },
  });
  const firstPromise = runtime.run({ ...PREVIOUS_RESPONSE_REQUEST, runId: "active-run" });
  const competing = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "other-run",
  });
  assert.equal(competing.reasonCode, "conversation_active");
  release();
  assert.equal((await firstPromise).status, "completed");

  const reused = await runtime.run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "active-run",
    continuation: { strategy: "previous-response", previousResponseId: "serialized-response" },
  });
  assert.equal(reused.reasonCode, "run_reused");
});

test("fails closed on step, stream-event, timeout, and configuration bounds", async () => {
  const stepBounded = createRunningAgentRuntime({
    maxSteps: 1,
    advanceAgent: async () => ({
      status: "continue",
      transition: "model",
      nextInput: {},
      responseId: "repeat-response",
    }),
  });
  assert.equal((await stepBounded.run(PREVIOUS_RESPONSE_REQUEST)).reasonCode, "step_limit");

  const eventBounded = createRunningAgentRuntime({
    maxEvents: 2,
    advanceAgent: async (request) => {
      request.emit({ type: "model_delta", payload: { text: "one" } });
      request.emit({ type: "model_delta", payload: { text: "two" } });
      return { status: "completed", output: "unreachable", responseId: "event-response" };
    },
  });
  assert.equal((await eventBounded.run({ ...PREVIOUS_RESPONSE_REQUEST, runId: "event-run" })).reasonCode, "stream_event_limit");

  const invalidEvent = createRunningAgentRuntime({
    advanceAgent: async (request) => {
      request.emit({ type: "reasoning", payload: { hidden: true } });
      return { status: "completed", output: "unreachable", responseId: "invalid-event-response" };
    },
  });
  assert.equal((await invalidEvent.run({ ...PREVIOUS_RESPONSE_REQUEST, runId: "invalid-event-run" })).reasonCode, "stream_event_invalid");

  const partialCost = createRunningAgentRuntime({
    advanceAgent: async (request) => {
      if (request.step === 1) {
        return {
          status: "continue",
          transition: "model",
          nextInput: {},
          responseId: "partial-cost-response",
          costLog: COST,
        };
      }
      throw new Error("offline adapter failure");
    },
  });
  const partial = await partialCost.run({ ...PREVIOUS_RESPONSE_REQUEST, runId: "partial-cost-run" });
  assert.equal(partial.reasonCode, "adapter_failed");
  assert.equal(partial.costLog.status, "partial");
  assert.equal(partial.costLog.reportedSteps, 1);
  assert.equal(partial.costLog.unreportedSteps, 1);

  let emitAfterTimeout;
  const timedOut = createRunningAgentRuntime({
    timeoutMs: 5,
    advanceAgent: async (request) => {
      emitAfterTimeout = request.emit;
      return new Promise(() => {});
    },
  });
  assert.equal((await timedOut.run({ ...PREVIOUS_RESPONSE_REQUEST, runId: "timeout-run" })).reasonCode, "timeout");
  const settledEventCount = timedOut.stats().loopEvents;
  emitAfterTimeout({ type: "model_delta", payload: { text: "too late" } });
  assert.equal(timedOut.stats().loopEvents, settledEventCount);

  const unconfigured = await createRunningAgentRuntime().run({
    ...PREVIOUS_RESPONSE_REQUEST,
    runId: "unconfigured-run",
  });
  assert.equal(unconfigured.reasonCode, "runtime_unconfigured");
  assert.equal(unconfigured.costLog.status, "not-run");
});

const RESUME = Object.freeze({
  runId: "durable-run",
  conversationId: PREVIOUS_RESPONSE_REQUEST.conversationId,
  resumeToken: "resume-token",
  resolution: { approved: true },
});

/** One shared paused-turn store that honours claim expiry against the supplied clock. */
function claimStore(clock) {
  let record = null;
  let claim = null;
  const owns = (claimId) => claim?.claimId === claimId;
  const settle = (value) => (_, claimId, next) => {
    if (!owns(claimId)) return false;
    record = value(next);
    claim = null;
    return true;
  };
  return {
    get: async () => record,
    put: async (value) => { record = value; return true; },
    claim: async (_, claimId, expiresAt) => {
      if (!record || claim?.expiresAt > clock.now) return null;
      claim = { claimId, expiresAt };
      return record;
    },
    commit: async (...args) => settle(() => null)(...args),
    replace: async (...args) => settle((next) => next)(...args),
    release: async (...args) => settle(() => record)(...args),
    delete: async () => { record = null; claim = null; return true; },
  };
}

function approvedAction({ clock, store, claimId, onStep, ...options }) {
  return createRunningAgentRuntime({
    pausedTurnStore: store,
    now: () => clock.now,
    createResumeToken: () => RESUME.resumeToken,
    createClaimId: () => claimId,
    advanceAgent: async (request) => {
      if (request.step === 1) {
        return { status: "paused", interruptions: [{ id: "gate", kind: "approval", message: "Approve?" }],
          resumeState: {}, responseId: "paused", costLog: COST };
      }
      return { costLog: COST, ...await onStep(request) };
    },
    ...options,
  });
}

test("a resumed turn keeps its claim for every step it may still take", async () => {
  const clock = { now: 1_000_000 };
  const store = claimStore(clock);
  const actions = [];
  let rival;
  const owner = approvedAction({ clock, store, claimId: "owner", onStep: async ({ step, resume }) => {
    if (resume) actions.push("owner");
    clock.now += 59_000;
    if (step === 11) rival = await competitor.resume(RESUME).catch((error) => error);
    return step < 12
      ? { status: "continue", transition: "tool", nextInput: {}, responseId: `step-${step}` }
      : { status: "completed", output: "sent once", responseId: "done" };
  } });
  const competitor = approvedAction({ clock, store, claimId: "rival", onStep: async () => {
    actions.push("rival");
    return { status: "completed", output: "sent twice", responseId: "rival" };
  } });

  await owner.run({ ...PREVIOUS_RESPONSE_REQUEST, runId: RESUME.runId });
  const completed = await owner.resume(RESUME);
  assert.match(rival?.message ?? "", /no resumable paused turn/);
  assert.deepEqual(actions, ["owner"]);
  assert.equal(completed.output, "sent once");
  assert.equal(await store.get(), null);
});

test("refuses a resume claim shorter than the work it protects", () => {
  const bounds = { maxSteps: 3, timeoutMs: 1_000 };
  assert.equal(createRunningAgentRuntime(bounds).stats().pausedTurnClaimTtlMs, 13_000);
  assert.equal(createRunningAgentRuntime({ ...bounds, pausedTurnClaimTtlMs: 13_000 }).stats().pausedTurnClaimTtlMs, 13_000);
  assert.throws(() => createRunningAgentRuntime({ ...bounds, pausedTurnClaimTtlMs: 12_999 }), /pausedTurnClaimTtlMs must cover/);
});

test("a later failure never hands a used approval back, while an unused one stays retryable", async () => {
  const clock = { now: 1_000_000 };
  for (const [failingStep, expectedActions, expectedRetry] of [[3, 1, /no resumable paused turn/], [2, 2, undefined]]) {
    const store = claimStore(clock);
    let actions = 0;
    let failed = false;
    const runtime = approvedAction({ clock, store, claimId: `claim-${failingStep}`, onStep: async ({ step, resume }) => {
      if (resume) actions += 1;
      if (step === failingStep && !failed) { failed = true; throw new Error("offline"); }
      return step < 3
        ? { status: "continue", transition: "tool", nextInput: {}, responseId: `step-${step}` }
        : { status: "completed", output: "done", responseId: "done" };
    } });
    await runtime.run({ ...PREVIOUS_RESPONSE_REQUEST, runId: RESUME.runId });
    assert.equal((await runtime.resume(RESUME)).reasonCode, "adapter_failed");
    const retry = await runtime.resume(RESUME).catch((error) => error);
    if (expectedRetry) assert.match(retry.message, expectedRetry);
    else assert.equal(retry.status, "completed");
    assert.equal(actions, expectedActions);
  }
});

test("two first turns that arrive together never share a stored conversation", async () => {
  const clock = { now: 1_000_000 };
  let steps = 0;
  const runtime = createRunningAgentRuntime({
    pausedTurnStore: claimStore(clock),
    now: () => clock.now,
    advanceAgent: async () => { steps += 1; return { status: "completed", output: "ok", responseId: "only" }; },
  });
  const results = await Promise.all(["left", "right"].map((runId) => runtime.run({ ...PREVIOUS_RESPONSE_REQUEST, runId })));
  assert.deepEqual(results.map((result) => result.reasonCode ?? result.status), ["completed", "conversation_active"]);
  assert.equal(steps, 1);
});

test("each step sees what the run has used and has left, and cannot change it", async () => {
  const seen = [];
  const runtime = createRunningAgentRuntime({
    maxSteps: 3,
    maxEvents: 20,
    timeoutMs: 1_000,
    maxOutputChars: 500,
    createResumeToken: () => RESUME.resumeToken,
    advanceAgent: async ({ step, allowance }) => {
      seen.push(allowance);
      assert.throws(() => { allowance.stepsLeft = 99; }, TypeError);
      assert.throws(() => { allowance.cost.prompt_tokens = 0; }, TypeError);
      if (step === 1) return { status: "continue", transition: "model", nextInput: {}, responseId: "one", costLog: COST };
      return { status: "paused", interruptions: [{ id: `gate-${step}`, kind: "approval", message: "Approve?" }],
        resumeState: {}, responseId: `step-${step}` };
    },
  });
  const identity = { runId: RESUME.runId, conversationId: RESUME.conversationId };
  await runtime.run({ ...PREVIOUS_RESPONSE_REQUEST, ...identity });
  await runtime.resume(RESUME);
  const spent = await runtime.resume(RESUME);

  assert.equal(spent.reasonCode, "step_limit");
  assert.deepEqual(seen.map(({ stepsUsed, stepsLeft }) => [stepsUsed, stepsLeft]), [[0, 2], [1, 1], [2, 0]]);
  assert.deepEqual(seen.map(({ cost }) => [cost.status, cost.prompt_tokens]), [["not-run", 0], ["reported", 10], ["partial", 10]]);
  assert.equal(seen[2].cost.unreportedSteps, 1);
  assert.ok(seen[2].eventsLeft < seen[0].eventsLeft && seen[0].eventsLeft < 20);
  assert.equal(seen[0].stepTimeoutMs, 1_000);
  assert.equal(seen[0].maxOutputChars, 500);
});

test("a composed agent receives the same allowance, with an unknown cost left unknown", async () => {
  const seen = [];
  const composition = createAgentRuntimeComposition({
    maxSteps: 2,
    agentDefinitions: {
      prepare: async (agent) => ({ status: "ready", evidence: {}, agent: { id: agent.agentId, model: {},
        behavior: { tools: [], mcpServers: [], handoffs: [], guardrails: [], output: { mode: "text" } } } }),
      validateOutput: async ({ output }) => ({ status: "valid", output }),
      stats: () => ({}),
    },
    modelProviders: { resolve: () => ({ status: "ready" }), stats: () => ({}) },
    executeAgentStep: async ({ step, allowance }) => {
      seen.push(allowance);
      return step === 1
        ? { status: "continue", transition: "model", nextInput: "again", responseId: "one", costLog: { ...COST, estimated_cost_usd: null } }
        : { status: "completed", output: "done", responseId: "two", costLog: COST };
    },
  });
  const result = await composition.runAgent({ runId: "composed", conversationId: "composed",
    agent: { agentId: "agent", revision: "r1" }, input: "task" });
  assert.equal(result.status, "completed");
  assert.deepEqual(seen.map(({ stepsUsed, stepsLeft, cost }) => [stepsUsed, stepsLeft, cost.prompt_tokens, cost.estimated_cost_usd]),
    [[0, 1, 0, 0], [1, 0, 10, null]]);
});
