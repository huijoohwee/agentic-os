import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { acquireOperationLock, finishOperationLock } from '../src/git.mjs';
import { readWorkspaceKanban, syncWorkspace, watchWorkspace, watchLoop, watchSettings } from '../bin/agentic-os-workspace-sync.mjs';
import { cycleHeader } from '../bin/agentic-os-workspace-kanban.mjs';
import { fixture, consolidate, policy, CLI } from './helpers/workspace.mjs';
const TASK_COLUMNS = ['id','type','status','priority','owner_profile','worker_process','target_profile','context_refs','acceptance','evidence','next_action','custom'];
function taskBoard() {
  const row = ['EXISTING-1','task','ready','1','operator','none','none','@file:todo/task.md','Keep the task visible','source evidence','Review it','preserve this unknown column'];
  return ['## Task Rows', `| ${TASK_COLUMNS.join(' | ')} |`, `|${TASK_COLUMNS.map(() => '---').join('|')}|`, `| ${row.join(' | ')} |`, '',
    '## Ledger Projection', '<!-- projection sentinel -->', ''].join('\n');
}
function kanbanFixture(t) {
  const s = consolidate(fixture(t)), path = join(s.sources.todo, 'docs/kanban.md');
  writeFileSync(path, taskBoard()); s.commit(s.container);
  s.run(s.container, ['push', '--quiet', 'origin', 'main']); s.run(s.container, ['fetch', '--quiet', 'origin', 'main']);
  return { ...s, boardPath: path };
}
function revision(line) { return createHash('sha256').update(line).digest('hex'); }
function rowRevision(snapshot, id) {
  const line = snapshot.content.split('\n').find(value => value.startsWith(`| ${id} |`));
  assert.ok(line, `missing row ${id}`); return revision(line);
}
function taskInput(s, request, suffix) {
  const path = join(s.root, `.kanban-${suffix}.json`); writeFileSync(path, JSON.stringify(request)); return path;
}
function taskResult(result) {
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.slice('workspace '.length));
}
function writer(s) {
  const path = join(s.parent, 'device-b');
  s.run(s.parent, ['clone', '--quiet', s.config.remote, path]);
  s.run(path, ['switch', '--quiet', 'main']);
  s.run(path, ['config', 'user.name', 'Other Device']);
  s.run(path, ['config', 'user.email', 'other@example.invalid']);
  return path;
}
function publish(s, path) {
  s.commit(path); s.run(path, ['push', '--quiet', 'origin', 'main']);
  return s.run(path, ['rev-parse', 'HEAD']);
}
test('remote publication refreshes all roles at one SHA while preserving dirty files and tracking refs', t => {
  const s = consolidate(fixture(t)), before = syncWorkspace(s.root, policy), other = writer(s);
  writeFileSync(join(s.sources.artifacts, 'README.md'), 'local unfinished bytes\n');
  writeFileSync(join(other, '.todo/docs/TODO.md'), '# Next planning contract\n');
  writeFileSync(join(other, '.artifacts/README.md'), 'published elsewhere\n');
  const next = publish(s, other), receipt = syncWorkspace(s.root, policy);
  const consumer = join(s.parent, 'consumer-b');
  s.run(s.parent, ['clone', '--quiet', s.root, consumer]);
  s.run(consumer, ['config', '--local', 'agentic-os.workspaceRoot', '../device-b']);
  const second = syncWorkspace(consumer, policy);
  assert.equal(second.sourceRevision, next);
  assert.ok(Object.values(second.sources).every(source => source.sourceRevision === next));
  assert.notEqual(second.sources.memory.index, receipt.sources.memory.index);
  assert.equal(receipt.sourceRevision, next);
  assert.ok(Object.values(receipt.sources).every(source => source.sourceRevision === next));
  assert.equal(s.run(s.container, ['rev-parse', 'origin/main']), before.sourceRevision);
  assert.equal(readFileSync(join(s.sources.artifacts, 'README.md'), 'utf8'), 'local unfinished bytes\n');
  const bytes = readFileSync(receipt.sources.memory.index);
  const unchanged = syncWorkspace(s.root, policy);
  assert.equal(unchanged.sources.memory.reused, true);
  assert.deepEqual(readFileSync(receipt.sources.memory.index), bytes);
  const offline = syncWorkspace(s.root, policy, { offline: true });
  assert.equal(offline.sources.memory.status, 'offline-cache');
  assert.ok(Object.values(offline.sources).every(source => source.sourceRevision === next));
});
test('invalid remote TODO preserves the complete accepted snapshot and can recover after repair', t => {
  const s = consolidate(fixture(t)), before = syncWorkspace(s.root, policy), other = writer(s);
  const bytes = readFileSync(before.sources.memory.index);
  rmSync(join(other, '.todo/docs/TODO.md')); publish(s, other);
  assert.throws(() => syncWorkspace(s.root, policy), /todo-contract/u);
  assert.deepEqual(readFileSync(before.sources.memory.index), bytes);
  const offline = syncWorkspace(s.root, policy, { offline: true });
  assert.ok(Object.values(offline.sources).every(source => source.sourceRevision === before.sourceRevision));
  writeFileSync(join(other, '.todo/docs/TODO.md'), '# Repaired\n');
  assert.equal(syncAfterPublish().sourceRevision, s.run(other, ['rev-parse', 'HEAD']));
  function syncAfterPublish() { publish(s, other); return syncWorkspace(s.root, policy); }
});
test('a source clone admits only one session watcher and SIGTERM releases its lock', async t => {
  const s = consolidate(fixture(t)), lock = acquireOperationLock('agentic-os-workspace-watch', s.container);
  try { await assert.rejects(watchWorkspace(s.root, policy), /watch-busy/u); }
  finally { finishOperationLock(lock, { label: 'test', result: null }); }
  const child = spawn(process.execPath, [CLI, 'workspace', 'watch'], { cwd: s.root, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill('SIGKILL'));
  let stderr = ''; child.stderr.on('data', chunk => { stderr += chunk; });
  const closed = once(child, 'close');
  const ready = await Promise.race([once(child.stdout, 'data'), closed.then(() => { throw new Error(stderr); })]);
  assert.match(String(ready[0]), /^workspace /u);
  child.kill('SIGTERM');
  const [code] = await closed; assert.equal(code, 0, stderr);
  const recovered = acquireOperationLock('agentic-os-workspace-watch', s.container);
  assert.ok(recovered); finishOperationLock(recovered, { label: 'test', result: null });
});
test('watch coalesces output, backs off offline, recovers promptly, and respects the session deadline', async () => {
  let elapsed = 0, calls = 0; const emitted = [], waits = [];
  const receipt = (sha, error = null) => ({ sourceRevision: sha, configRevision: 'config',
    sources: { memory: { status: error ? 'offline-cache' : 'ready', refreshError: error } } });
  const values = [receipt('a'), receipt('a'), receipt('a', 'fetch-failed'), receipt('b'), receipt('b')];
  const result = await watchLoop({ intervalMs: 1000, durationMs: 6000, now: () => elapsed,
    observe: () => values[Math.min(calls++, values.length - 1)], emit: value => emitted.push(value),
    sleep: async ms => { waits.push(ms); elapsed += ms; } });
  assert.deepEqual(emitted.map(value => value.sourceRevision), ['a', 'a', 'b']);
  assert.deepEqual(waits, [1000, 1000, 2000, 1000, 1000]);
  assert.equal(result.attempts, 5);
  const controller = new AbortController(); controller.abort();
  const stopped = await watchLoop({ signal: controller.signal, observe: () => assert.fail(), emit: () => assert.fail() });
  assert.equal(stopped.attempts, 0);
});
test('invalid watch budgets and command arguments fail before transport or locks', t => {
  for (const options of [{ intervalMs: 0 }, { intervalMs: NaN }, { durationMs: Infinity }, { durationMs: 43200001 }])
    assert.throws(() => watchSettings(options), /watch-budget/u);
  const s = fixture(t, false);
  for (const args of [['workspace', 'watch', '--offline'], ['workspace', 'sync', '--source=todo'],
    ['workspace', 'kanban', 'task'], ['workspace', 'kanban', 'other'],
    ['workspace', 'kanban', 'task', '--input=one', '--input=two'], ['workspace', 'check', '--repository=/tmp']]) {
    const result = s.invoke(...args); assert.equal(result.status, 1); assert.match(result.stderr, /invalid-arguments/u);
  }
});

test('Kanban command returns the exact local owner snapshot without refreshing a newer remote', t => {
  const s = consolidate(fixture(t)), boardPath = join(s.sources.todo, 'docs/kanban.md');
  writeFileSync(boardPath, '# Local board\n'); s.commit(s.container);
  s.run(s.container, ['push', '--quiet', 'origin', 'main']); s.run(s.container, ['fetch', '--quiet', 'origin', 'main']);
  const sourceRevision = s.run(s.container, ['rev-parse', 'refs/remotes/origin/main']);
  const sourceBlob = s.run(s.container, ['rev-parse', `${sourceRevision}:.todo/docs/kanban.md`]);
  const writer = join(s.parent, 'board-writer'), remote = join(s.parent, 'workspace.git');
  s.run(s.parent, ['clone', '--quiet', remote, writer]); s.run(writer, ['config', 'user.name', 'Other Device']);
  s.run(writer, ['config', 'user.email', 'other@example.invalid']);
  writeFileSync(join(writer, '.todo/docs/kanban.md'), '# Newer remote board\n');
  s.commit(writer); s.run(writer, ['push', '--quiet', 'origin', 'main']);
  const remoteRevision = s.run(remote, ['rev-parse', 'refs/heads/main']);
  assert.notEqual(remoteRevision, sourceRevision);

  const result = s.invoke('workspace', 'kanban');
  assert.equal(result.status, 0, result.stderr);
  const snapshot = JSON.parse(result.stdout.slice('workspace '.length));
  assert.equal(snapshot.schema, 'agentic-os/workspace-kanban-snapshot/v2');
  assert.equal(snapshot.configRevision, s.run(s.root, ['rev-parse', 'refs/remotes/origin/main']));
  assert.equal(snapshot.sourceRevision, sourceRevision);
  assert.equal(snapshot.sourcePath, '.todo/docs/kanban.md');
  assert.equal(snapshot.sourceBlob, sourceBlob);
  assert.equal(snapshot.contentSha256, createHash('sha256').update('# Local board\n').digest('hex'));
  assert.equal(snapshot.byteLength, Buffer.byteLength('# Local board\n'));
  assert.equal(snapshot.content, '# Local board\n');
  assert.deepEqual(snapshot.freshness, { status: 'offline-local', remoteRevision: null });
  assert.equal(snapshot.grantsAuthority, false);
  assert.equal(s.run(s.container, ['rev-parse', 'refs/remotes/origin/main']), sourceRevision);
});

test('Kanban snapshot rejects an owner blob above its byte bound', t => {
  const s = consolidate(fixture(t)), boardPath = join(s.sources.todo, 'docs/kanban.md');
  writeFileSync(boardPath, 'x'.repeat(64 * 1024 + 1)); s.commit(s.container);
  s.run(s.container, ['push', '--quiet', 'origin', 'main']); s.run(s.container, ['fetch', '--quiet', 'origin', 'main']);
  assert.throws(() => readWorkspaceKanban(s.root, policy), /blocked-workspace-kanban-byte-budget/u);
});

test('Kanban task writes are local, revision-bound, replayable and preserve unknown columns', t => {
  const s = kanbanFixture(t), initial = readWorkspaceKanban(s.root, policy), baseBytes = readFileSync(s.boardPath);
  const sourceHead = s.run(s.container, ['rev-parse', 'refs/remotes/origin/main']);
  const request = { operation: 'create', expectedSourceRevision: initial.sourceRevision, expectedRowRevision: null,
    idempotencyKey: 'create-project-task-0001', row: { id: 'PROJECT-TASK-1', type: 'task', status: 'ready', priority: 1,
      owner_profile: 'operator', worker_process: 'none', target_profile: 'none', context_refs: '@file:todo/project.md',
      acceptance: 'Create task rows locally', evidence: 'fixture only', next_action: 'Review the change', custom: 'new row' } };
  const first = taskResult(s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, request, 'create')}`));
  assert.equal(first.status, 'committed'); assert.equal(first.operation, 'create');
  const local = readWorkspaceKanban(s.root, policy);
  assert.equal(local.sourceRevision, first.sourceRevision); assert.equal(local.freshness.status, 'local-unpublished');
  assert.match(local.content, /PROJECT-TASK-1/u); assert.match(local.content, /preserve this unknown column/u);
  assert.match(local.content, /projection sentinel/u);
  const replay = taskResult(s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, request, 'replay')}`));
  assert.deepEqual(replay, first);
  assert.equal(s.run(s.container, ['rev-parse', 'refs/remotes/origin/main']), sourceHead);
  assert.deepEqual(readFileSync(s.boardPath), baseBytes);
  assert.equal(s.run(s.container, ['status', '--porcelain']), '');

  const beforeUpdate = readWorkspaceKanban(s.root, policy), oldRow = rowRevision(beforeUpdate, 'EXISTING-1');
  const update = { operation: 'update', id: 'EXISTING-1', expectedSourceRevision: beforeUpdate.sourceRevision,
    expectedRowRevision: oldRow, idempotencyKey: 'update-project-task-0002', patch: { status: 'doing' } };
  const updated = taskResult(s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, update, 'update')}`));
  const afterUpdate = readWorkspaceKanban(s.root, policy);
  assert.equal(updated.previousRowRevision, oldRow); assert.match(afterUpdate.content, /\| EXISTING-1 \| task \| doing \|/u);
  assert.match(afterUpdate.content, /preserve this unknown column/u);
  const staleRow = { ...update, expectedSourceRevision: afterUpdate.sourceRevision,
    idempotencyKey: 'update-project-task-stale-row', patch: { status: 'blocked' } };
  const rejectedRow = s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, staleRow, 'stale-row')}`);
  assert.notEqual(rejectedRow.status, 0); assert.match(rejectedRow.stderr, /stale-row/u);
  const staleSource = { ...request, idempotencyKey: 'create-project-task-stale-source', row: { ...request.row, id: 'PROJECT-TASK-2' } };
  const rejectedSource = s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, staleSource, 'stale-source')}`);
  assert.notEqual(rejectedSource.status, 0); assert.match(rejectedSource.stderr, /stale-source/u);
  assert.equal(readWorkspaceKanban(s.root, policy).sourceRevision, afterUpdate.sourceRevision);
});

test('Kanban rejects spoofed actors and conflicting idempotency keys without advancing the local ref', t => {
  const s = kanbanFixture(t), initial = readWorkspaceKanban(s.root, policy), row = {
    id: 'PROJECT-TASK-1', type: 'task', status: 'ready', priority: 1, owner_profile: 'operator', worker_process: 'none',
    target_profile: 'none', context_refs: '@file:todo/project.md', acceptance: 'Create task rows locally',
    evidence: 'fixture only', next_action: 'Review the change', custom: 'new row' };
  const request = { operation: 'create', expectedSourceRevision: initial.sourceRevision, expectedRowRevision: null,
    idempotencyKey: 'create-project-task-actor', row };
  taskResult(s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, request, 'actor')}`));
  const head = readWorkspaceKanban(s.root, policy).sourceRevision;
  const conflict = { ...request, row: { ...row, evidence: 'different input' } };
  const rejected = s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, conflict, 'key-conflict')}`);
  assert.notEqual(rejected.status, 0); assert.match(rejected.stderr, /idempotency-conflict/u);
  const spoofed = { ...request, idempotencyKey: 'create-project-task-spoofed', actor: 'operator' };
  const unauthorized = s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, spoofed, 'spoofed')}`);
  assert.notEqual(unauthorized.status, 0); assert.match(unauthorized.stderr, /blocked-workspace-kanban-request/u);
  assert.equal(readWorkspaceKanban(s.root, policy).sourceRevision, head);
});

test('concurrent Kanban writes serialize on the local owner ref and reject stale work', async t => {
  const s = kanbanFixture(t), initial = readWorkspaceKanban(s.root, policy);
  const launch = async id => {
    const request = { operation: 'create', expectedSourceRevision: initial.sourceRevision, expectedRowRevision: null,
      idempotencyKey: `create-race-task-${id}-0001`, row: { id, type: 'task', status: 'ready', priority: 1,
        owner_profile: 'operator', worker_process: 'none', target_profile: 'none', context_refs: '@file:todo/race.md',
        acceptance: 'Only one stale candidate commits', evidence: 'parallel fixture', next_action: 'Inspect result', custom: 'race' } };
    const input = taskInput(s, request, id);
    return new Promise(resolve => {
      const child = spawn(process.execPath, [CLI, 'workspace', 'kanban', 'task', `--input=${input}`],
        { cwd: s.root, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '', stderr = ''; child.stdout.on('data', data => { stdout += data; });
      child.stderr.on('data', data => { stderr += data; }); child.on('close', status => resolve({ status, stdout, stderr }));
    });
  };
  const outcomes = await Promise.all([launch('RACE-A'), launch('RACE-B')]);
  assert.deepEqual(outcomes.map(value => value.status).sort(), [0, 1]);
  // The loser meets the workspace read lock, the Kanban write lock, or the ref the winner advanced.
  assert.match(outcomes.find(value => value.status !== 0).stderr, /blocked-workspace-(?:busy|kanban-busy|kanban-stale-source)$/mu);
  const snapshot = readWorkspaceKanban(s.root, policy);
  assert.equal(['RACE-A','RACE-B'].filter(id => snapshot.content.includes(`| ${id} |`)).length, 1);
});

test('a Kanban write is refused while another writer holds the lock and succeeds after release', t => {
  const s = kanbanFixture(t), head = readWorkspaceKanban(s.root, policy).sourceRevision;
  const request = { operation: 'create', expectedSourceRevision: head, expectedRowRevision: null,
    idempotencyKey: 'create-locked-task-0001', row: { id: 'LOCKED-1', type: 'task', status: 'ready', priority: 1,
      owner_profile: 'operator', worker_process: 'none', target_profile: 'none', context_refs: '@file:todo/race.md',
      acceptance: 'Written once', evidence: 'held lock fixture', next_action: 'Inspect result', custom: 'race' } };
  const write = () => s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, request, 'locked')}`);
  const lock = acquireOperationLock('agentic-os-workspace-kanban', s.sources.todo);
  assert.ok(lock);
  let refused;
  try { refused = write(); } finally { finishOperationLock(lock, { label: 'held-kanban-lock' }); }
  assert.notEqual(refused.status, 0); assert.match(refused.stderr, /blocked-workspace-kanban-busy/u);
  assert.equal(readWorkspaceKanban(s.root, policy).sourceRevision, head);
  taskResult(write());
});

const V3_COLUMNS = ['id','title','type','status','priority','owner_profile','worker_process','target_profile','context_refs','acceptance','evidence','next_action','cycle'];
function v3Fixture(t, headerLines) {
  const s = consolidate(fixture(t)), row = ['EXISTING-1','First','task','triage','1','operator','none','none','@file:todo/task.md','Keep it','evidence','Review it',''];
  writeFileSync(join(s.sources.todo, 'docs/kanban.md'), [...headerLines, '## Task Rows', `| ${V3_COLUMNS.join(' | ')} |`,
    `|${V3_COLUMNS.map(() => '---').join('|')}|`, `| ${row.join(' | ')} |`, '', '## Ledger Projection', ''].join('\n'));
  s.commit(s.container); s.run(s.container, ['push', '--quiet', 'origin', 'main']); s.run(s.container, ['fetch', '--quiet', 'origin', 'main']);
  return s;
}
const CYCLE = ['cycle: S1', 'cycle_start: 2026-12-01', 'cycle_end: 2026-12-14', ''];
const v3Row = (id, over = {}) => ({ id, title: 'A title', type: 'task', status: 'triage', priority: 1, owner_profile: 'operator',
  worker_process: 'none', target_profile: 'none', context_refs: '@file:todo/x.md', acceptance: 'Done', evidence: 'none', next_action: 'Look', cycle: '', ...over });
function attempt(s, build, label) {
  const snapshot = readWorkspaceKanban(s.root, policy), request = build(snapshot);
  return s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, { expectedSourceRevision: snapshot.sourceRevision,
    idempotencyKey: `v3-${label}-0123456789`, ...request }, label)}`);
}
const create = row => () => ({ operation: 'create', expectedRowRevision: null, row });
const patch = (body, id = 'EXISTING-1') => snapshot => ({ operation: 'update', id, expectedRowRevision: rowRevision(snapshot, id), patch: body });

test('Kanban writer accepts triage, requires a title, and checks the declared cycle when the header has those columns', t => {
  const s = v3Fixture(t, CYCLE), ok = (label, build) => assert.equal(attempt(s, build, label).status, 0, label);
  const bad = (label, build, pattern) => { const r = attempt(s, build, label); assert.notEqual(r.status, 0, label); assert.match(r.stderr, pattern, label); };
  const first = readWorkspaceKanban(s.root, policy), replayInput = { operation: 'create', expectedSourceRevision: first.sourceRevision,
    expectedRowRevision: null, idempotencyKey: 'v3-replay-0123456789', row: v3Row('NEW-1') };
  const committed = taskResult(s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, replayInput, 'c-triage')}`));
  ok('c-cycle', create(v3Row('NEW-2', { cycle: 'S1' })));
  bad('c-no-title', create(v3Row('NEW-3', { title: '' })), /task-fields/u);
  bad('c-blank-title', create(v3Row('NEW-4', { title: '   ' })), /task-fields/u);
  bad('c-num-title', create(v3Row('NEW-5', { title: 7 })), /cell-value|task-fields/u);
  bad('c-bad-status', create(v3Row('NEW-6', { status: 'later' })), /task-fields/u);
  bad('c-other-cycle', create(v3Row('NEW-7', { cycle: 'S2' })), /task-cycle/u);
  ok('u-title', patch({ title: 'Renamed' }));
  bad('u-empty-title', patch({ title: '' }), /task-fields/u);
  ok('u-status', patch({ status: 'backlog' }));
  bad('u-bad-status', patch({ status: 'later' }), /task-status/u);
  ok('u-cycle', patch({ cycle: 'S1' }));
  ok('u-clear-cycle', patch({ cycle: '' }));
  bad('u-other-cycle', patch({ cycle: 'S9' }), /task-cycle/u);
  bad('u-unknown-key', patch({ nope: 'x' }), /task-update/u);
  assert.match(readWorkspaceKanban(s.root, policy).content, /\| EXISTING-1 \| Renamed \| task \| backlog \|/u);
  assert.deepEqual(taskResult(s.invoke('workspace', 'kanban', 'task', `--input=${taskInput(s, replayInput, 'c-replay')}`)), committed);
});

test('Kanban cycle writes fail closed without a valid declared cycle', t => {
  for (const [name, lines] of [['none', []], ['range', ['cycle: S1', 'cycle_start: 2026-12-14', 'cycle_end: 2026-12-01', '']],
    ['date', ['cycle: S1', 'cycle_start: 2026-13-01', 'cycle_end: 2026-12-14', '']], ['partial', ['cycle: S1', '']]]) {
    const s = v3Fixture(t, lines);
    const set = attempt(s, patch({ cycle: 'S1' }), `f-set-${name}`), clear = attempt(s, patch({ cycle: '' }), `f-clear-${name}`);
    for (const r of [set, clear]) { assert.notEqual(r.status, 0, name); assert.match(r.stderr, /task-cycle/u, name); }
    assert.equal(attempt(s, create(v3Row(`NEW-${name}`, { cycle: 'S1' })), `f-create-${name}`).status === 0, false, name);
    assert.equal(attempt(s, create(v3Row(`EMPTY-${name}`)), `f-empty-${name}`).status, 0, name);
  }
});

test('Kanban snapshot carries the declared cycle, null without a header, and the reader rejects a malformed header', t => {
  const dated = ['cycle: sprint-1', 'cycle_start: 2026-12-19', 'cycle_end: 2027-01-01', ''];
  assert.deepEqual(readWorkspaceKanban(v3Fixture(t, dated).root, policy).cycle, { id: 'sprint-1', start: '2026-12-19', end: '2027-01-01' });
  assert.equal(readWorkspaceKanban(v3Fixture(t, []).root, policy).cycle, null);
  const prose = ['# Board', '', ...Array.from({ length: 40 }, (_, i) => `Planning note ${i}.`), ''];
  const real = readWorkspaceKanban(v3Fixture(t, [...prose, ...dated]).root, policy);
  assert.deepEqual(real.cycle, { id: 'sprint-1', start: '2026-12-19', end: '2027-01-01' });
  for (const snap of [real, readWorkspaceKanban(v3Fixture(t, []).root, policy)]) assert.equal('cycleError' in snap, false);
  for (const head of [['cycle: S1', ''], ['cycle_start: 2026-12-19', '']]) {
    const bad = readWorkspaceKanban(v3Fixture(t, head).root, policy);
    assert.equal(bad.cycle, null); assert.equal(bad.cycleError, 'blocked-workspace-kanban-task-cycle');
  }
  assert.equal(cycleHeader('# Board\n\n## Task Rows\n'), null);
  for (const bad of [['cycle: S1', ''], ['cycle: S1', 'cycle_start: 2026-12-14', 'cycle_end: 2026-12-01', '']])
    assert.throws(() => cycleHeader([...bad, '## Task Rows'].join('\n')), /task-cycle/u);
});

test('Kanban legacy board without title or cycle columns still writes as before and rejects those keys', t => {
  const s = kanbanFixture(t), snapshot = readWorkspaceKanban(s.root, policy);
  const row = { id: 'LEGACY-1', type: 'task', status: 'ready', priority: 1, owner_profile: 'operator', worker_process: 'none',
    target_profile: 'none', context_refs: '@file:todo/x.md', acceptance: 'Done', evidence: 'none', next_action: 'Look', custom: 'c' };
  assert.equal(attempt(s, create(row), 'l-create').status, 0);
  assert.equal(attempt(s, create({ ...row, id: 'LEGACY-2', status: 'triage' }), 'l-triage').status, 0);
  for (const key of ['title', 'cycle']) assert.match(attempt(s, patch({ [key]: 'x' }), `l-${key}`).stderr, /task-update/u);
  assert.notEqual(snapshot.sourceRevision, readWorkspaceKanban(s.root, policy).sourceRevision);
});
