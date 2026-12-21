import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { trackProjectLifecycle } from '../bin/agentic-os-project-tracking.mjs';

test('START and END retain project identity and distinct retry outcomes in the Git common directory', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agentic-project-tracking-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '--quiet', root]);
  const output = [], ref = 'agent/device-name/example';
  const args = { root, repository: 'example.com/team/repo', ref, out: text => output.push(JSON.parse(text)) };
  const start = out => {
    out(JSON.stringify({ schema: 'agentic-os/start-admission/v1', status: 'created', ref, head: 'a'.repeat(40) }));
    return 0;
  };
  assert.equal(await trackProjectLifecycle({ ...args, phase: 'start', projectId: 'PRODUCT-001' }, start), 0);
  assert.equal(output.at(-1).projectTracking.project.id, 'PRODUCT-001');
  assert.equal(await trackProjectLifecycle({ ...args, phase: 'start' }, start), 0);
  assert.equal(output.at(-1).projectTracking.project.id, 'PRODUCT-001');
  await assert.rejects(trackProjectLifecycle({ ...args, phase: 'start', projectId: 'OTHER' }, () => assert.fail()), /original project ID/u);
  assert.equal(await trackProjectLifecycle({ ...args, phase: 'end' }, () => 2), 2);
  assert.equal(output.at(-1).state, 'pending');
  assert.equal(await trackProjectLifecycle({ ...args, phase: 'end' }, out => {
    out(JSON.stringify({ schema: 'agentic-os/progressive-completion/v2', event: 'summary', ref,
      sourceComplete: true, workspaceClosed: true, deliveryState: 'pending' }));
    return 0;
  }), 0);
  assert.equal(output.at(-1).projectTracking.workspaceClosed, true);
  assert.equal(output.at(-1).projectTracking.deliveryState, 'pending');

  const journal = join(root, '.git', 'agentic-os-project-events');
  const [lane] = readdirSync(journal), directory = join(journal, lane);
  const events = readdirSync(directory).filter(name => name !== 'binding.json')
    .map(name => JSON.parse(readFileSync(join(directory, name))));
  assert.equal(events.length, 10);
  assert(events.every(event => event.project.id === 'PRODUCT-001' && event.authority === false));
  assert.equal(new Set(events.map(event => event.attemptId)).size, 5);

  await trackProjectLifecycle({ ...args, ref: 'agent/device-name/older', phase: 'end' }, () => 0);
  assert.deepEqual(output.at(-1).project, { kind: 'repository', id: args.repository });
});
