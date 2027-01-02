import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { acquireCloseoutLock } from '../bin/agentic-os-completion-close.mjs';
import { finishOperationLock } from '../src/git.mjs';

test('END waits for a concurrent closeout and still refuses once its budget is spent', async t => {
  const root = mkdtempSync(join(tmpdir(), 'closeout-wait-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', root]);
  const release = lock => finishOperationLock(lock, { label: 'closeout', result: 0 });
  const owner = await acquireCloseoutLock(root, 0);
  let clock = 0;
  await assert.rejects(acquireCloseoutLock(root, 10_000, { now: () => clock, sleep: async ms => { clock += ms; } }),
    { reason: 'blocked-closeout-concurrent' });
  assert.equal(clock, 10_000);
  let waits = 0;
  const next = await acquireCloseoutLock(root, 10_000, { sleep: async () => { waits += 1; release(owner); } });
  assert.equal(waits, 1);
  release(next);
});
