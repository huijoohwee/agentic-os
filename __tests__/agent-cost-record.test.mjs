import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateCosts, normalizeCostLog } from 'agentic-os/agents/running-contract';
import { createAgentRuntimeComposition } from 'agentic-os/agents/composition';
import { createRunningAgentRuntime } from 'agentic-os/agents/running';
import { createSwarmInstrumentation } from '../runtime/agents/agent-swarm-coordinator.js';
import { aggregateCostLogs, emptyCostLog, normalizeCostLog as normalizeCallCost } from 'agentic-os/agents/function-calling-runtime-support';

const LOG = { model: 'local', prompt_tokens: 12, completion_tokens: 4, cache_hits: 0, estimated_cost_usd: 0 };
const CALL = { ...LOG, cached_tokens: 3, cache_write_tokens: 2, provider_cache_status: 'hit' };

async function observe(outcome) {
  const context = { projectId: 'p', taskId: 't', plan: { path: 'plan.md', revision: 'r1', digest: 'a'.repeat(64) } };
  const finished = [], settled = [];
  const instrumentation = createSwarmInstrumentation({
    store: { get: async () => ({ context, agent: { agentId: 'agent', revision: 'r1' }, policyDigest: 'policy', tasks: [], status: 'running' }) },
    toolkit: { status: async () => ({ status: 'running', context, spans: [] }), startSpan: async () => ({ status: 'running' }),
      finishSpan: async (value) => { finished.push(value); return { status: 'completed' }; } },
    resources: { reserve: async () => ({ bounds: { elapsedMs: 1_000 } }),
      settle: async (_reservation, _principal, usage) => { settled.push(usage); return { state: usage ? 'settled' : 'unknown' }; } },
    profile: {}, requireContext: true, now: () => 1,
  });
  const run = instrumentation.observe('run', 'principal', 'operation', 'work', async () => outcome);
  return { run, finished, settled };
}

test('an unknown local cost keeps its tokens and is never recorded as zero', async () => {
  const usage = { promptTokens: 12, completionTokens: 4 };
  for (const output of [{ usage, costUsd: null }, { usage }]) {
    const { run, finished, settled } = await observe({ status: 'completed', output });
    await run;
    assert.deepEqual(finished.at(-1).costLog, { ...LOG, model: 'agent', estimated_cost_usd: null });
    assert.deepEqual(settled, [{ inputTokens: 12, outputTokens: 4, attempts: 1, elapsedMs: 0 }]);
  }
});

test('a paid amount is refused wherever the executor reports it', async () => {
  const usage = { promptTokens: 1, completionTokens: 1 };
  for (const outcome of [{ status: 'completed', output: { usage, costUsd: 0.5 } },
    { status: 'completed', output: {}, costLog: { ...LOG, estimated_cost_usd: 0.5 } }]) {
    const { run, finished } = await observe(outcome);
    await assert.rejects(run, { reasonCode: 'paid_execution_forbidden' });
    assert.equal(finished.at(-1).status, 'failed');
  }
});

test('one unknown cost makes the total unknown and the record partial', () => {
  const unknown = normalizeCostLog({ ...LOG, estimated_cost_usd: null });
  assert.equal(unknown.estimated_cost_usd, null);
  const mixed = aggregateCosts([normalizeCostLog(LOG), unknown], 2);
  assert.equal(mixed.status, 'partial');
  assert.equal(mixed.estimated_cost_usd, null);
  assert.equal(mixed.prompt_tokens, 24);
  assert.equal(mixed.unreportedSteps, 0);
  assert.equal(aggregateCosts([normalizeCostLog(LOG)], 1).status, 'reported');
  assert.equal(aggregateCosts([null], 1).estimated_cost_usd, null);
  assert.equal(aggregateCosts([], 0).status, 'not-run');
});

test('adapters share the reader, keep their own error codes and still refuse an unknown cost', () => {
  assert.deepEqual(normalizeCallCost(CALL, 'model'), CALL);
  const total = aggregateCostLogs([CALL, CALL]);
  assert.equal(total.cached_tokens, 6);
  assert.equal(total.provider_cache_status, 'hit');
  assert.equal(emptyCostLog('not-run').cache_write_tokens, 0);
  assert.equal(emptyCostLog('unreported').estimated_cost_usd, null);
  assert.throws(() => normalizeCallCost(undefined, 'gateway'), { reasonCode: 'gateway_cost_log_missing' });
  for (const change of [{ estimated_cost_usd: null }, { cached_tokens: undefined }, { provider_cache_status: 'other' }])
    assert.throws(() => normalizeCallCost({ ...CALL, ...change }, 'model'), { reasonCode: 'model_cost_log_invalid' });
  assert.equal(normalizeCostLog(null), null);
  assert.throws(() => normalizeCostLog([]), { reasonCode: 'cost_log_invalid' });
});

test('a stored pause resumes when a step reported no cost', async () => {
  let saved = null;
  const pausedTurnStore = { put: async (value) => { saved = structuredClone(value); return true; }, get: async () => saved,
    claim: async () => structuredClone(saved), commit: async () => { saved = null; return true; },
    release: async () => true, replace: async () => true, delete: async () => true };
  const runtime = createRunningAgentRuntime({ pausedTurnStore, advanceAgent: async ({ resume }) => resume
    ? { status: 'completed', output: { done: true } }
    : { status: 'paused', interruptions: [{ id: 'gate', kind: 'approval', message: 'Approve?' }], resumeState: {} } });
  const identity = { runId: 'run', conversationId: 'conversation' };
  const paused = await runtime.run({ ...identity, agent: 'agent', input: {}, continuation: { strategy: 'session', sessionId: 'session' } });
  const resumed = await runtime.resume({ ...identity, resumeToken: paused.resumeToken, resolution: { approved: true } });
  assert.equal(resumed.status, 'completed');
  assert.equal(resumed.costLog.status, 'unreported');
});

function composedAgent(executeAgentStep, options = {}) {
  return createAgentRuntimeComposition({
    agentDefinitions: { prepare: async (agent) => ({ status: 'ready', evidence: {}, agent: { id: agent.agentId, model: {},
      behavior: { tools: [], mcpServers: [], handoffs: [], guardrails: [], output: { mode: 'text' } } } }),
    validateOutput: async ({ output }) => ({ status: 'valid', output }), stats: () => ({}) },
    modelProviders: { resolve: () => ({ status: 'ready' }), stats: () => ({}) }, executeAgentStep, ...options });
}
const compose = (runId, conversationId = 'shared') => ({ runId, conversationId, agent: { agentId: 'agent', revision: 'r1' }, input: 'task' });

test('a refused second call neither ends the first call nor frees its conversation', async () => {
  let open, started;
  const gate = new Promise((resolve) => { open = resolve; }), entered = new Promise((resolve) => { started = resolve; });
  const runs = [];
  const composition = composedAgent(async ({ runId, step }) => {
    runs.push(runId);
    if (step > 1) return { status: 'completed', output: 'done', responseId: 'two' };
    started(); await gate;
    return { status: 'continue', transition: 'model', nextInput: 'again', responseId: 'one' };
  });
  const first = composition.runAgent(compose('first'));
  await entered;
  for (const runId of ['second', 'third']) assert.equal((await composition.runAgent(compose(runId))).status, 'blocked');
  assert.equal(composition.stats().activeRuns, 1);
  open();
  assert.deepEqual(await first, { status: 'completed', output: 'done' });
  assert.deepEqual(runs, ['first', 'first']);
});

test('first calls that arrive together run once', async () => {
  let runs = 0;
  const composition = composedAgent(async () => { runs += 1; return { status: 'completed', output: 'done', responseId: 'one' }; });
  const results = await Promise.all(['left', 'right'].map((runId) => composition.runAgent(compose(runId))));
  assert.deepEqual(results.map(({ status }) => status).sort(), ['blocked', 'completed']);
  assert.equal(runs, 1);
});

test('evicting an idle conversation cannot drop the lock of a call that reuses it meanwhile', async () => {
  const gates = {}, reached = {};
  const pause = (name) => new Promise((resolve) => { gates[name] = resolve; reached[name]?.(); });
  const until = (name) => gates[name] ? undefined : new Promise((resolve) => { reached[name] = resolve; });
  const pausedTurnStore = Object.fromEntries(['put', 'get', 'claim', 'commit', 'release', 'replace'].map((name) => [name, async () => null]));
  pausedTurnStore.delete = async () => gates.evict ? true : pause('evict');
  const composition = composedAgent(async ({ runId }) => {
    if (runId === 'held') await pause('held');
    return { status: 'completed', output: 'done', responseId: runId };
  }, { maxConversations: 2, pausedTurnStore });
  await composition.runAgent(compose('earlier'));
  await composition.runAgent(compose('idle', 'idle'));
  const other = composition.runAgent(compose('other', 'other'));
  await until('evict');
  const held = composition.runAgent(compose('held'));
  await until('held');
  gates.evict(true);
  await other;
  assert.equal((await composition.runAgent(compose('rival'))).status, 'blocked');
  gates.held();
  assert.equal((await held).status, 'completed');
});
