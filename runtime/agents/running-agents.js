import {
  ADAPTER_EVENT_TYPES,
  CONTINUATION_STRATEGIES,
  RUNNING_AGENT_DEFAULTS,
  RunningAgentBlock,
  aggregateCosts,
  assertIdentifier,
  assertPositiveInteger,
  continuationMatches,
  createEventChannel,
  defaultResumeToken,
  normalizeAdapterResponse,
  normalizeBoundedJson,
  normalizeCostLog,
  normalizeContinuation,
  withDeadline,
} from "./running-agent-contract.js";

const LIMIT_DEFAULTS = Object.freeze({ ...RUNNING_AGENT_DEFAULTS, pausedTurnTtlMs: 86_400_000, maxPausedTurnChars: 450_000 });
const PAUSED_TURN_SETTLEMENT_MS = 10_000;
const PAUSED_TURN_SCHEMA = "running-agent-paused-turn/v1";

function assertOwner(value, methods, field) {
  if (value === undefined) return;
  if (!value || typeof value !== "object") throw new TypeError(`${field} must be an object when provided.`);
  for (const method of methods) {
    if (typeof value[method] !== "function") throw new TypeError(`${field}.${method} must be a function.`);
  }
}

function assertNonNegativeInteger(value, field) {
  if (!Number.isInteger(value) || value < 0) throw new TypeError(`${field} must be a non-negative integer.`);
  return value;
}

function exactKeys(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).sort().join("\0") === [...keys].sort().join("\0");
}

/** Keeps a typed block and gives any other failure one reason code. */
function asBlock(error, reasonCode, label) {
  return error instanceof RunningAgentBlock ? error
    : new RunningAgentBlock(reasonCode, `${label}: ${error instanceof Error ? error.message : String(error)}`);
}

export function createRunningAgentRuntime({
  advanceAgent,
  createResumeToken = defaultResumeToken,
  createClaimId = defaultResumeToken,
  pausedTurnStore,
  now = Date.now,
  ...configured
} = {}) {
  const limits = {};
  for (const [field, fallback] of Object.entries(LIMIT_DEFAULTS)) {
    limits[field] = assertPositiveInteger(configured[field] === undefined ? fallback : configured[field], field);
  }
  const {
    maxSteps, maxHistoryItems, maxInputChars, maxStateChars, maxOutputChars, maxEventChars, maxEvents,
    maxConversations, timeoutMs, pausedTurnTtlMs, maxPausedTurnChars,
  } = limits;
  const requiredClaimMs = maxSteps * timeoutMs + PAUSED_TURN_SETTLEMENT_MS;
  const { pausedTurnClaimTtlMs = requiredClaimMs } = configured;
  limits.pausedTurnClaimTtlMs = assertPositiveInteger(pausedTurnClaimTtlMs, "pausedTurnClaimTtlMs");
  // A claim that lapses while its owner still works lets a second resume repeat the approved action.
  if (pausedTurnClaimTtlMs < requiredClaimMs) {
    throw new TypeError(`pausedTurnClaimTtlMs must cover maxSteps * timeoutMs + ${PAUSED_TURN_SETTLEMENT_MS}.`);
  }
  if (typeof createResumeToken !== "function") throw new TypeError("createResumeToken must be a function.");
  if (typeof createClaimId !== "function") throw new TypeError("createClaimId must be a function.");
  if (typeof now !== "function") throw new TypeError("now must be a function.");
  assertOwner(pausedTurnStore, ["put", "get", "claim", "commit", "release", "replace", "delete"], "pausedTurnStore");

  const adapterConfigured = typeof advanceAgent === "function";
  const conversations = new Map();
  const activeRunIds = new Set();
  const recentRunIds = new Map();
  let completedTurns = 0;
  let pausedTurns = 0;
  let blockedTurns = 0;
  let resumedTurns = 0;
  let adapterSteps = 0;
  let loopEvents = 0;

  function pausedTurnSnapshot(context, paused) {
    const createdAt = now();
    if (!Number.isFinite(createdAt)) throw new RunningAgentBlock("paused_state_invalid", "Paused-turn clock is invalid.");
    return normalizeBoundedJson({
      schema: PAUSED_TURN_SCHEMA,
      runId: context.runId,
      conversationId: context.conversationId,
      resumeToken: paused.resumeToken,
      resumeState: paused.resumeState,
      interruptions: paused.interruptions,
      expiresAt: createdAt + pausedTurnTtlMs,
      context: {
        agent: context.agent,
        input: context.input,
        continuation: context.continuation,
        turn: context.turn,
        step: context.step,
        attemptedSteps: context.attemptedSteps,
        emittedEvents: context.emittedEvents,
        transitions: context.transitions,
        agents: [...context.agents],
        costLogs: context.costLogs,
      },
    }, "pausedTurn", maxPausedTurnChars);
  }

  function restorePausedTurn(value) {
    const paused = normalizeBoundedJson(value, "pausedTurn", maxPausedTurnChars);
    if (!exactKeys(paused, ["schema", "runId", "conversationId", "resumeToken", "resumeState", "interruptions", "expiresAt", "context"])
      || paused.schema !== PAUSED_TURN_SCHEMA) {
      throw new RunningAgentBlock("paused_state_invalid", "Paused-turn state schema is invalid.");
    }
    const currentTime = now();
    if (!Number.isFinite(currentTime) || !Number.isFinite(paused.expiresAt) || paused.expiresAt <= currentTime) {
      throw new RunningAgentBlock("paused_state_expired", "Paused-turn state has expired.");
    }
    const context = paused.context;
    if (!exactKeys(context, ["agent", "input", "continuation", "turn", "step", "attemptedSteps", "emittedEvents", "transitions", "agents", "costLogs"])) {
      throw new RunningAgentBlock("paused_state_invalid", "Paused-turn execution context is invalid.");
    }
    if (!exactKeys(context.transitions, ["model", "tool", "handoff"])) {
      throw new RunningAgentBlock("paused_state_invalid", "Paused-turn transition evidence is invalid.");
    }
    const agents = Array.isArray(context.agents)
      ? context.agents.map((agent, index) => assertIdentifier(agent, `pausedTurn.context.agents[${index}]`))
      : null;
    if (!agents || agents.length === 0 || !Array.isArray(context.costLogs)) {
      throw new RunningAgentBlock("paused_state_invalid", "Paused-turn evidence is invalid.");
    }
    return {
      runId: assertIdentifier(paused.runId, "pausedTurn.runId"),
      conversationId: assertIdentifier(paused.conversationId, "pausedTurn.conversationId"),
      resumeToken: assertIdentifier(paused.resumeToken, "pausedTurn.resumeToken"),
      resumeState: paused.resumeState,
      interruptions: paused.interruptions,
      expiresAt: paused.expiresAt,
      context: {
        runId: paused.runId,
        conversationId: paused.conversationId,
        agent: assertIdentifier(context.agent, "pausedTurn.context.agent"),
        input: normalizeBoundedJson(context.input, "pausedTurn.context.input", maxInputChars),
        continuation: normalizeContinuation(context.continuation, maxHistoryItems, maxStateChars),
        turn: assertPositiveInteger(context.turn, "pausedTurn.context.turn"),
        step: assertPositiveInteger(context.step, "pausedTurn.context.step"),
        attemptedSteps: assertPositiveInteger(context.attemptedSteps, "pausedTurn.context.attemptedSteps"),
        emittedEvents: assertNonNegativeInteger(context.emittedEvents, "pausedTurn.context.emittedEvents"),
        transitions: Object.fromEntries(Object.entries(context.transitions).map(([kind, count]) =>
          [kind, assertNonNegativeInteger(count, `pausedTurn.context.transitions.${kind}`)])),
        agents: new Set(agents),
        costLogs: context.costLogs.map((costLog) => normalizeCostLog(costLog)),
        isResume: true,
        resume: undefined,
        acceptingEvents: false,
      },
    };
  }

  function touchConversation(conversationId, record) {
    conversations.delete(conversationId);
    conversations.set(conversationId, record);
  }

  function reserveConversationSlot() {
    while (conversations.size >= maxConversations) {
      const evictable = [...conversations.entries()].find(([, record]) => record.status === "idle");
      if (!evictable) throw new RunningAgentBlock("conversation_capacity", "No inactive conversation slot is available.");
      conversations.delete(evictable[0]);
    }
  }

  function rememberRunId(runId) {
    recentRunIds.delete(runId);
    recentRunIds.set(runId, true);
    while (recentRunIds.size > maxConversations * 4) recentRunIds.delete(recentRunIds.keys().next().value);
  }

  function createEmitter(context, channel) {
    const emit = (type, payload, adapterOwned = false) => {
      // An adapter may ignore abort; settlement seals evidence against late callbacks.
      if (!context.acceptingEvents) return;
      if (adapterOwned && !ADAPTER_EVENT_TYPES.includes(type)) {
        throw new RunningAgentBlock("stream_event_invalid", `Adapter event type ${String(type)} is unsupported.`);
      }
      if (context.emittedEvents >= maxEvents) {
        throw new RunningAgentBlock("stream_event_limit", `Agent turn exceeds ${maxEvents} events.`);
      }
      context.emittedEvents += 1;
      let safePayload;
      try {
        safePayload = normalizeBoundedJson(payload, `event.${type}`, maxEventChars);
      } catch (error) {
        throw asBlock(error, error instanceof RangeError ? "stream_event_limit" : "stream_event_invalid", "Adapter event payload is invalid");
      }
      const event = Object.freeze({
        type,
        sequence: context.emittedEvents,
        runId: context.runId,
        conversationId: context.conversationId,
        turn: context.turn,
        step: context.step,
        payload: safePayload,
      });
      loopEvents += 1;
      channel?.publish(event);
    };
    return Object.freeze({
      runtime: (type, payload) => emit(type, payload, false),
      adapter: (event) => {
        if (!event || typeof event !== "object" || Array.isArray(event)) {
          throw new RunningAgentBlock("stream_event_invalid", "Adapter events must be objects.");
        }
        emit(event.type, event.payload ?? {}, true);
      },
    });
  }

  function evidence(context) {
    return Object.freeze({
      steps: context.attemptedSteps,
      modelTransitions: context.transitions.model,
      toolTransitions: context.transitions.tool,
      handoffs: context.transitions.handoff,
      agents: Object.freeze([...context.agents]),
      events: context.emittedEvents,
    });
  }

  /** What the run has used and has left, for the step about to run. A frozen copy: changing it moves no limit. */
  function allowance(context) {
    return Object.freeze({
      stepsUsed: context.step - 1,
      stepsLeft: maxSteps - context.step,
      eventsLeft: maxEvents - context.emittedEvents,
      stepTimeoutMs: timeoutMs,
      maxOutputChars,
      cost: aggregateCosts(context.costLogs, context.costLogs.length),
    });
  }

  function resultBase(context) {
    return {
      runId: context.runId,
      conversationId: context.conversationId,
      turn: context.turn,
      agent: context.agent,
      continuation: context.continuation,
      costLog: aggregateCosts(context.costLogs, context.attemptedSteps),
      evidence: evidence(context),
    };
  }

  function blockedResult(context, stage, reasonCode, message) {
    return Object.freeze({
      ...resultBase(context),
      status: "blocked",
      stage,
      reasonCode,
      message,
    });
  }

  async function drive(context, record, signal, channel, durableClaim) {
    const controller = new AbortController();
    const emitter = createEmitter(context, channel);
    activeRunIds.add(context.runId);
    record.status = "active";
    context.acceptingEvents = true;
    let durableClaimSettled = false;
    touchConversation(context.conversationId, record);
    emitter.runtime(context.isResume ? "turn_resumed" : "turn_started", {
      agent: context.agent,
      continuationStrategy: context.continuation.strategy,
    });

    try {
      while (context.step <= maxSteps) {
        context.attemptedSteps += 1;
        adapterSteps += 1;
        let rawResponse;
        try {
          rawResponse = await withDeadline(
            () => advanceAgent({
              runId: context.runId,
              conversationId: context.conversationId,
              turn: context.turn,
              step: context.step,
              agent: context.agent,
              input: context.input,
              continuation: context.continuation,
              allowance: allowance(context),
              ...(context.resume === undefined ? {} : { resume: context.resume }),
              signal: controller.signal,
              emit: emitter.adapter,
            }),
            signal,
            timeoutMs,
            controller,
          );
        } catch (error) {
          throw asBlock(error, "adapter_failed", "Agent adapter failed");
        }
        context.resume = undefined;
        let response;
        try {
          response = normalizeAdapterResponse(rawResponse, context, limits);
        } catch (error) {
          throw asBlock(error, "adapter_response_invalid", "Agent adapter returned an invalid response");
        }
        context.costLogs.push(response.costLog);
        context.continuation = response.continuation;
        record.continuation = response.continuation;

        if (response.status === "completed") {
          if (durableClaim && await pausedTurnStore.commit(context.conversationId, durableClaim.claimId) !== true) {
            throw new RunningAgentBlock("paused_state_commit_failed", "Paused-turn recovery could not be committed.");
          }
          durableClaimSettled = Boolean(durableClaim);
          record.status = "idle";
          record.turn = context.turn;
          record.paused = null;
          completedTurns += 1;
          emitter.runtime("turn_completed", { agent: context.agent, status: "completed" });
          return Object.freeze({ ...resultBase(context), status: "completed", output: response.output });
        }
        if (response.status === "paused") {
          let resumeToken;
          try {
            resumeToken = assertIdentifier(createResumeToken(), "resumeToken");
          } catch (error) {
            throw asBlock(error, "resume_token_invalid", "Resume-token generation failed");
          }
          const paused = {
            runId: context.runId,
            resumeToken,
            resumeState: response.resumeState,
            interruptions: response.interruptions,
            context,
          };
          if (context.emittedEvents >= maxEvents) {
            throw new RunningAgentBlock("stream_event_limit", `Agent turn exceeds ${maxEvents} events.`);
          }
          if (pausedTurnStore) {
            const snapshot = pausedTurnSnapshot(context, paused);
            const stored = durableClaim
              ? await pausedTurnStore.replace(context.conversationId, durableClaim.claimId, snapshot)
              : await pausedTurnStore.put(snapshot);
            if (stored !== true) {
              throw new RunningAgentBlock("paused_state_conflict", "Paused-turn state could not be stored atomically.");
            }
            durableClaimSettled = Boolean(durableClaim);
          }
          record.status = "paused";
          record.turn = context.turn;
          record.paused = paused;
          pausedTurns += 1;
          emitter.runtime("turn_paused", { interruptionCount: response.interruptions.length });
          return Object.freeze({
            ...resultBase(context),
            status: "paused",
            resumeToken,
            interruptions: response.interruptions,
          });
        }

        context.transitions[response.transition] += 1;
        context.input = response.nextInput;
        context.agent = response.agent;
        context.agents.add(response.agent);
        emitter.runtime("step_completed", { transition: response.transition, agent: response.agent });
        context.step += 1;
      }
      throw new RunningAgentBlock("step_limit", `Agent turn exceeds ${maxSteps} steps.`);
    } catch (error) {
      if (durableClaim && !durableClaimSettled) {
        try {
          // Once the resumed step has returned, its approval is used: retire the pause instead of offering a retry.
          await pausedTurnStore[context.resume ? "release" : "commit"](context.conversationId, durableClaim.claimId);
        } catch {
          // Preserve the original bounded failure; the claim expires independently.
        }
      }
      const reasonCode = error instanceof RunningAgentBlock ? error.reasonCode : "runtime_failed";
      const message = error instanceof Error ? error.message : String(error);
      record.status = "blocked";
      record.turn = context.turn;
      record.paused = null;
      blockedTurns += 1;
      try {
        emitter.runtime("turn_blocked", { reasonCode });
      } catch {
        // Preserve the first bounded failure when the event channel itself caused it.
      }
      return blockedResult(context, "agent-loop", reasonCode, message);
    } finally {
      activeRunIds.delete(context.runId);
      context.acceptingEvents = false;
      controller.abort();
      touchConversation(context.conversationId, record);
    }
  }

  function normalizeRunRequest(request = {}) {
    const runId = assertIdentifier(request.runId, "runId");
    const conversationId = assertIdentifier(request.conversationId, "conversationId");
    return Object.freeze({
      runId,
      conversationId,
      agent: assertIdentifier(request.agent, "agent"),
      input: normalizeBoundedJson(request.input, "input", maxInputChars),
      continuation: normalizeContinuation(request.continuation, maxHistoryItems, maxStateChars),
      signal: request.signal,
    });
  }

  async function start(request, channel) {
    const safe = normalizeRunRequest(request);
    const emptyContext = {
      ...safe,
      turn: 0,
      step: 1,
      attemptedSteps: 0,
      emittedEvents: 0,
      transitions: { model: 0, tool: 0, handoff: 0 },
      agents: new Set([safe.agent]),
      costLogs: [],
      isResume: false,
      resume: undefined,
      acceptingEvents: false,
    };
    const refuse = (stage, reasonCode, message) => {
      blockedTurns += 1;
      return blockedResult(emptyContext, stage, reasonCode, message);
    };
    if (!adapterConfigured) {
      return refuse("configure", "runtime_unconfigured", "An agent-step adapter is required.");
    }
    // Every check below must run after the last await, or two first turns could both pass them.
    if (pausedTurnStore && !conversations.has(safe.conversationId)) {
      try {
        if (await pausedTurnStore.get(safe.conversationId)) {
          return refuse("resume", "conversation_paused", "Resume or clear the paused turn before starting another.");
        }
      } catch {
        return refuse("resume", "paused_state_unavailable", "Paused-turn state could not be checked.");
      }
    }
    if (activeRunIds.has(safe.runId)) {
      return refuse("serialize", "run_active", "A run with this id is already active.");
    }
    if (recentRunIds.has(safe.runId)) {
      return refuse("identity", "run_reused", "A recent run already used this id.");
    }

    let record = conversations.get(safe.conversationId);
    if (record?.status === "active") {
      return refuse("serialize", "conversation_active", "This conversation already has an active turn.");
    }
    if (record?.status === "paused") {
      return refuse("resume", "conversation_paused", "Resume or clear the paused turn before starting another.");
    }
    if (record?.status === "blocked") {
      return refuse("recover", "conversation_blocked", "Clear the blocked conversation before starting another turn.");
    }
    if (record && !continuationMatches(record.continuation, safe.continuation)) {
      return refuse("continuation", "continuation_mismatch", "Continuation strategy or state changed for this conversation.");
    }
    if (!record) {
      try {
        reserveConversationSlot();
      } catch (error) {
        if (!(error instanceof RunningAgentBlock)) throw error;
        return refuse("capacity", error.reasonCode, error.message);
      }
      record = { status: "idle", turn: 0, continuation: safe.continuation, paused: null };
      conversations.set(safe.conversationId, record);
    }
    rememberRunId(safe.runId);
    emptyContext.turn = record.turn + 1;
    return drive(emptyContext, record, safe.signal, channel);
  }

  async function resume(request = {}, channel) {
    const runId = assertIdentifier(request.runId, "runId");
    const conversationId = assertIdentifier(request.conversationId, "conversationId");
    const resumeToken = assertIdentifier(request.resumeToken, "resumeToken");
    const resolution = normalizeBoundedJson(request.resolution, "resolution", maxStateChars);
    let record = conversations.get(conversationId);
    let paused = record?.status === "paused" ? record.paused : null;
    let durableClaim;
    if (pausedTurnStore) {
      if (record?.status === "active") throw new TypeError("The paused turn is already being resumed.");
      const claimId = assertIdentifier(createClaimId(), "claimId");
      const claimedAt = now();
      if (!Number.isFinite(claimedAt)) throw new TypeError("now must return a finite timestamp.");
      const stored = await pausedTurnStore.claim(conversationId, claimId, claimedAt + pausedTurnClaimTtlMs);
      if (!stored) throw new TypeError("The conversation has no resumable paused turn.");
      try {
        paused = restorePausedTurn(stored);
        if (paused.runId !== runId || paused.resumeToken !== resumeToken || paused.conversationId !== conversationId) {
          throw new TypeError("Resume identity or token does not match the paused turn.");
        }
      } catch (error) {
        await pausedTurnStore.release(conversationId, claimId);
        throw error;
      }
      durableClaim = { claimId };
      record = {
        status: "paused",
        turn: paused.context.turn,
        continuation: paused.context.continuation,
        paused,
      };
      conversations.set(conversationId, record);
    }
    if (!paused || !record || record.status !== "paused") {
      throw new TypeError("The conversation has no paused turn to resume.");
    }
    if (paused.runId !== runId || paused.resumeToken !== resumeToken) {
      throw new TypeError("Resume identity or token does not match the paused turn.");
    }
    const context = paused.context;
    context.isResume = true;
    context.resume = Object.freeze({ state: paused.resumeState, resolution });
    context.step += 1;
    record.paused = null;
    resumedTurns += 1;
    return drive(context, record, request.signal, channel, durableClaim);
  }

  function streamOperation(operation, request) {
    const channel = createEventChannel();
    const streamController = new AbortController();
    const onAbort = () => streamController.abort();
    if (request?.signal?.aborted) streamController.abort();
    else request?.signal?.addEventListener("abort", onAbort, { once: true });
    const completed = operation({ ...request, signal: streamController.signal }, channel).finally(() => {
      request?.signal?.removeEventListener("abort", onAbort);
      channel.close();
    });
    return Object.freeze({
      events: channel.events,
      completed,
      cancel: () => streamController.abort(),
    });
  }

  return Object.freeze({
    run: (request) => start(request),
    resume: (request) => resume(request),
    stream: (request) => streamOperation(start, request),
    resumeStream: (request) => streamOperation(resume, request),
    async clearConversation(conversationId) {
      const safeConversationId = assertIdentifier(conversationId, "conversationId");
      const record = conversations.get(safeConversationId);
      if (record?.status === "active") throw new TypeError("An active conversation cannot be cleared.");
      const deletedLocal = conversations.delete(safeConversationId);
      const deletedDurable = pausedTurnStore ? await pausedTurnStore.delete(safeConversationId) : false;
      return deletedLocal || deletedDurable;
    },
    stats: () => Object.freeze({
      adapterConfigured,
      pausedTurnStoreConfigured: Boolean(pausedTurnStore),
      continuationStrategies: Object.freeze([...CONTINUATION_STRATEGIES]),
      activeRuns: activeRunIds.size,
      conversations: conversations.size,
      pausedConversations: [...conversations.values()].filter((record) => record.status === "paused").length,
      blockedConversations: [...conversations.values()].filter((record) => record.status === "blocked").length,
      completedTurns,
      pausedTurns,
      resumedTurns,
      blockedTurns,
      adapterSteps,
      loopEvents,
      ...limits,
      ...(typeof pausedTurnStore?.stats === "function" ? pausedTurnStore.stats() : { persistence: "isolate-memory" }),
    }),
  });
}
