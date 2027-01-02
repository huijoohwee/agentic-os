import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { createRunningAgentRuntime } from 'agentic-os/agents/running';

const root = resolve(import.meta.dirname, '..');
const LOG = { model: 'local', prompt_tokens: 900, completion_tokens: 5, cache_hits: 0, estimated_cost_usd: 0 };
const turn = (runId, history = []) => ({ runId, conversationId: 'conversation', agent: 'agent', input: {},
  continuation: { strategy: 'application-history', history } });

for (const [limit, options] of [['items', { maxHistoryItems: 2 }], ['characters', { maxStateChars: 20 }]]) {
  test(`a finished answer survives a history over its ${limit} limit`, async () => {
    const runtime = createRunningAgentRuntime({ ...options, advanceAgent: async () => ({
      status: 'completed', output: { answer: 42 }, history: ['first item', 'second item', 'third item'], costLog: LOG }) });
    const result = await runtime.run(turn('one'));
    assert.equal(result.status, 'completed');
    assert.deepEqual(result.output, { answer: 42 });
    assert.equal(result.historyDropped, true);
    assert.deepEqual(result.continuation.history, []);
    assert.equal(result.costLog.prompt_tokens, 900);
    assert.equal((await runtime.run(turn('two'))).status, 'completed');
  });
}

test('an unfinished step over the history limit says so, keeps its cost and does not lock', async () => {
  let shorten = false;
  const runtime = createRunningAgentRuntime({ maxHistoryItems: 2, advanceAgent: async ({ step }) => shorten
    ? { status: 'completed', output: { done: true }, history: ['summary'], costLog: LOG }
    : { status: 'continue', transition: 'tool', nextInput: {}, history: Array(step + 1).fill('item'), costLog: LOG } });
  const blocked = await runtime.run(turn('one'));
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.reasonCode, 'history_limit');
  assert.equal(blocked.costLog.status, 'reported');
  assert.equal(blocked.costLog.prompt_tokens, 1800);
  assert.deepEqual(blocked.continuation.history, ['item', 'item']);
  shorten = true;
  const retried = await runtime.run(turn('two', blocked.continuation.history));
  assert.equal(retried.status, 'completed');
  assert.deepEqual(retried.continuation.history, ['summary']);
});

test('the CLI accepts every run operation the catalog names', () => {
  for (const operation of ['start', 'status', 'cancel', 'retry', 'query', 'trace', 'evaluate', 'compare']) {
    let text = '';
    try {
      text = execFileSync(process.execPath, [join(root, 'bin/agentic-os.mjs'), 'run', operation],
        { cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 10_000 });
    } catch (error) { text = `${error.stdout}${error.stderr}`; }
    assert.match(text, /missing --input/u, operation);
  }
});
