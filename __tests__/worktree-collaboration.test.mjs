import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, consolidate, policy } from './helpers/workspace.mjs';
import { syncWorkspace } from '../bin/agentic-os-workspace-sync.mjs';
import { collaborationContext, inspectTaskLane, observeBoard, runCollaboration, updateBoard } from '../bin/agentic-os-collaboration-store.mjs';
import { laneRef } from '../src/lane-id.mjs';
import { newRecord, put } from '../src/lane-records.mjs';
import { provision } from '../src/worktree.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { toolArguments } from '../src/mcp-server.mjs';

function setup(t) {
  const s = consolidate(fixture(t));
  const profile = JSON.parse(readFileSync(join(s.root, '.agentic-os.json')));
  s.run(s.root, ['config', '--local', 'agentic-os.collaborationEnabled', 'true']);
  const contextRevision = syncWorkspace(s.root, policy).sourceRevision;
  const context = collaborationContext(s.root, policy, profile);
  const base = s.run(s.root, ['rev-parse', policy.protectedRef]);
  const ref = laneRef('task', 'fixture');
  const { path } = provision({ ref, scope: 'task', device: 'fixture', baseSha: base, cwd: s.root });
  put({ ...newRecord({ ref, scope: 'task', device: 'fixture', base: policy.protectedRef,
    baseSha: base, worktree: path, writePaths: ['src'] }), state: 'active' }, s.root);
  const submitted = updateBoard(context, 'submit', { expectedRevision: 'absent', id: 'task',
    sourceRevision: base, contextRevision, objective: 'Work on the source directory.',
    writePaths: ['src'], maxSeconds: 1200, maxTokens: 4000 });
  const claimed = updateBoard(context, 'claim', { expectedRevision: submitted.revision, id: 'task',
    actor: { device: 'fixture', agent: 'worker', provider: 'local', model: 'none' } });
  return { ...s, profile, context, base, ref, path, task: claimed.task,
    request: { id: 'task', ref, head: base, epoch: claimed.task.epoch } };
}

test('shared task and registered lane agree through the CLI and tool surface', t => {
  const s = setup(t);
  mkdirSync(join(s.path, 'src'));
  writeFileSync(join(s.path, 'src', 'draft.txt'), 'owned draft\n');
  const observed = inspectTaskLane(s.root, s.task, s.request);
  assert.equal(observed.schema, 'agentic-os/worktree-task-lane/v1');
  assert.equal(observed.base, s.base);
  assert.equal(observed.observedPaths, 1);
  assert.equal(observed.grantsAuthority, false);
  assert.equal(observed.ignoredPathsChecked, false);
  const input = join(s.parent, 'lane-input.json');
  writeFileSync(input, JSON.stringify(s.request));
  const argv = ['check-lane', `--input=${input}`];
  assert.equal(validateCommandArguments('collaborate', argv), null);
  assert.deepEqual(toolArguments('collaborate', { operation: 'check-lane', input }),
    ['collaborate', ...argv]);
  let output;
  assert.equal(runCollaboration(s.root, policy, s.profile, ['check-lane', `--input=${input}`],
    line => { output = JSON.parse(line.slice('collaboration '.length)); }), 0);
  assert.equal(output.status, 'lane-observed');
  assert.equal(output.revision, observeBoard(s.context).revision);
  assert.equal(output.lane.head, s.base);
  assert.equal(readFileSync(join(s.path, 'src', 'draft.txt'), 'utf8'), 'owned draft\n');
  assert.equal(s.run(s.root, ['status', '--porcelain']), '');
  s.run(s.path, ['add', 'src/draft.txt']);
  s.run(s.path, ['commit', '--quiet', '-m', 'fixture draft']);
  const head = s.run(s.path, ['rev-parse', 'HEAD']);
  assert.throws(() => inspectTaskLane(s.root, s.task, s.request), /lane-binding/);
  assert.equal(inspectTaskLane(s.root, s.task, { ...s.request, head }).observedPaths, 1);
});

test('resume rejects changed identity, scope, expiry and outside working bytes', t => {
  const s = setup(t);
  assert.throws(() => inspectTaskLane(s.root, s.task, { ...s.request, head: 'a'.repeat(40) }), /lane-binding/);
  assert.throws(() => inspectTaskLane(s.root, { ...s.task, sourceRevision: 'b'.repeat(40) }, s.request), /lane-binding/);
  assert.throws(() => inspectTaskLane(s.root, { ...s.task, writePaths: ['src/one'] }, s.request), /lane-scope/);
  assert.throws(() => inspectTaskLane(s.root, s.task, { ...s.request, epoch: s.task.epoch + 1 }), /lane-epoch/);
  assert.throws(() => inspectTaskLane(s.root, { ...s.task, actor: { ...s.task.actor, device: 'other' } }, s.request), /lane-binding/);
  assert.throws(() => inspectTaskLane(s.root, s.task, s.request, s.task.expiresAt), /lane-task-inactive/);
  assert.throws(() => inspectTaskLane(s.root, { ...s.task, state: 'released' }, s.request), /lane-task-inactive/);
  writeFileSync(join(s.path, 'other.txt'), 'preserve me\n');
  assert.throws(() => inspectTaskLane(s.root, s.task, s.request), /lane-outside-scope/);
  assert.equal(readFileSync(join(s.path, 'other.txt'), 'utf8'), 'preserve me\n');
  s.run(s.path, ['add', 'other.txt']);
  assert.throws(() => inspectTaskLane(s.root, s.task, s.request), /lane-outside-scope/);
  s.run(s.path, ['commit', '--quiet', '-m', 'outside scope fixture']);
  const head = s.run(s.path, ['rev-parse', 'HEAD']);
  assert.throws(() => inspectTaskLane(s.root, s.task, { ...s.request, head }), /lane-outside-scope/);
});
