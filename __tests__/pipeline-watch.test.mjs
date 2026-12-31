import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { compareWaits, githubSnapshot, pipelineHistory, watchPipeline, validateTarget } from '../bin/agentic-os-pipeline.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';

const target = { repo: 'owner/repo', run: 123, head: 'a'.repeat(40), attempt: 2 };
const job = { id: 10, run_id: 123, run_attempt: 2, head_sha: target.head,
  name: 'linux build', status: 'completed', conclusion: 'success' };
const run = { id: 123, run_attempt: 2, head_sha: target.head,
  repository: { full_name: target.repo }, html_url: 'https://github.com/owner/repo/actions/runs/123',
  status: 'in_progress', conclusion: null };
const page = { total_count: 1, jobs: [job] };
async function observe(responses) {
  const endpoints = [];
  const result = await githubSnapshot(target, { remainingMs: () => 5000,
    request: async endpoint => { endpoints.push(endpoint); return responses.shift(); } });
  return { result, endpoints };
}
function clock() {
  let time = 0; const waits = []; const events = [];
  return { now: () => time, sleep: async ms => { waits.push(ms); time += ms; },
    emit: event => events.push(event), waits, events, advance: ms => { time += ms; } };
}

test('fresh attempt-specific job inventory is bracketed by exact run observations', async () => {
  const { result, endpoints } = await observe([run, page, run]);
  assert.deepEqual(endpoints, ['repos/owner/repo/actions/runs/123',
    'repos/owner/repo/actions/runs/123/attempts/2/jobs?per_page=100', 'repos/owner/repo/actions/runs/123']);
  assert.equal(result.jobs[0].conclusion, 'success');
  assert.equal(result.status, 'in_progress');
});

test('step timing preserves identity, elapsed duration and unavailable timestamps', async () => {
  const timed = { ...job, steps: [
    { number: 2, name: 'skipped step', status: 'completed', conclusion: 'skipped', started_at: null, completed_at: null },
    { number: 1, name: 'integration', status: 'completed', conclusion: 'success',
      started_at: '2026-09-10T11:00:00Z', completed_at: '2026-09-10T11:02:30Z' },
  ] };
  const { result } = await observe([run, { total_count: 1, jobs: [timed] }, run]);
  assert.deepEqual(result.jobs[0].steps.map(step => [step.number, step.durationMs]), [[1, 150000], [2, null]]);
  for (const steps of [[timed.steps[0], timed.steps[0]], Array(101).fill(timed.steps[0]),
    [{ ...timed.steps[1], completed_at: '2026-09-10T10:59:59Z' }],
    [{ ...timed.steps[1], started_at: 'not a timestamp' }], [null],
    [{ ...timed.steps[1], started_at: '2026-02-30T11:00:00Z' }]]) {
    await assert.rejects(observe([run, { total_count: 1, jobs: [{ ...job, steps }] }, run]), /pipeline_/);
  }
});

test('unchanged active steps yield to independent work without polling for elapsed time', async () => {
  const timer = clock(); let calls = 0;
  const step = { number: 1, name: 'integration', status: 'in_progress', conclusion: null,
    startedAt: '2026-09-10T11:00:00Z', completedAt: null, durationMs: null };
  const code = await watchPipeline(target, { ...timer,
    wallNow: () => Date.parse(step.startedAt) + timer.now(),
    snapshot: async () => {
      calls++;
      return { status: 'in_progress', conclusion: null, coherent: true,
        jobs: [{ id: 10, name: 'linux', status: 'in_progress', conclusion: null, steps: [step] }] };
    } });
  assert.equal(code, 2);
  assert.equal(calls, 2);
  assert.deepEqual(timer.waits, [5000]);
  assert.equal(timer.events.filter(event => event.event === 'job_changed').length, 1);
  const wait = timer.events.at(-1);
  assert.equal(wait.activeSteps[0].name, 'integration');
  assert.equal(wait.activeSteps[0].elapsedMs, 5000);
  assert.equal(wait.completionEstimate, null);
  assert.equal(wait.nextAction, 'continue_independent_work');
  assert.equal(wait.reason, 'unchanged_state');
  assert.equal(wait.recheckAfterMs, 60000);
  assert.ok(timer.events.every(event => event.authority === false));
});

test('rerun, head, repository and URL drift fail closed before success', async () => {
  for (const delta of [{ run_attempt: 3 }, { head_sha: 'b'.repeat(40) },
    { repository: { full_name: 'elsewhere/repo' } }, { html_url: 'https://example.com' }, { id: 124 }]) {
    await assert.rejects(observe([run, page, { ...run, ...delta }]), /run_binding_changed/);
  }
});

test('partial, duplicate, foreign and malformed job inventories are rejected', async () => {
  for (const bad of [{ total_count: 101, jobs: [job] }, { total_count: 2, jobs: [job] },
    { total_count: 2, jobs: [job, job] }, ...[{ run_attempt: 3 }, { run_id: 124 },
      { head_sha: 'b'.repeat(40) }, { status: 'invented' }, { conclusion: null }]
      .map(delta => ({ total_count: 1, jobs: [{ ...job, ...delta }] }))]) {
    await assert.rejects(observe([run, bad, run]), /pipeline_/);
  }
});

test('completion racing the job read requires another fresh observation', async () => {
  const complete = { ...run, status: 'completed', conclusion: 'success' };
  assert.equal((await observe([run, page, complete])).result.coherent, false);
  assert.equal((await observe([complete, page, complete])).result.coherent, true);
  const pending = { total_count: 1, jobs: [{ ...job, steps: [
    { number: 1, name: 'pending', status: 'pending', conclusion: null },
  ] }] };
  assert.equal((await observe([complete, pending, complete])).result.coherent, false);
  const failed = { ...complete, conclusion: 'failure' };
  assert.equal((await observe([failed, pending, failed])).result.coherent, true);
});

test('continuous progress still yields within the count and wall-time budgets', async () => {
  for (const initialMs of [1, 60000]) {
    const timer = clock(); let calls = 0;
    const code = await watchPipeline(target, { ...timer, initialMs,
      snapshot: async () => ({ status: 'in_progress', conclusion: null, coherent: true,
        jobs: [{ id: 10, name: `step ${++calls}`, status: 'in_progress', conclusion: null }] }) });
    assert.equal(code, 2);
    assert.ok(calls <= 12);
    assert.ok(timer.now() <= 60000);
    assert.equal(timer.events.at(-1).reason,
      initialMs === 1 ? 'observation_budget_elapsed' : 'observation_window_elapsed');
  }
});

test('Linux completion is emitted while macOS progresses until terminal success', async () => {
  const timer = clock(); let count = 0;
  const linux = { id: 1, name: 'linux', status: 'in_progress', conclusion: null };
  const mac = { ...linux, id: 2, name: 'mac' };
  const snapshot = async () => {
    count++;
    return { status: count < 5 ? 'in_progress' : 'completed', conclusion: count < 5 ? null : 'success', coherent: true,
      jobs: [{ ...linux, ...(count >= 3 ? { status: 'completed', conclusion: 'success' } : {}) },
        { ...mac, name: `mac step ${count}`, ...(count >= 5 ? { status: 'completed', conclusion: 'success' } : {}) }] };
  };
  assert.equal(await watchPipeline(target, { ...timer, snapshot }), 0);
  const linuxEvent = timer.events.find(e => e.event === 'job_completed' && e.job.name === 'linux');
  assert.ok(linuxEvent.elapsedMs < timer.events.at(-1).elapsedMs);
  assert.equal(timer.events.filter(e => e.event === 'job_completed').length, 2);
  assert.deepEqual(timer.waits, [5000, 5000, 5000, 5000]);
});

test('failure is terminal, provider errors are not success, and late reads do not extend a deadline', async () => {
  const timer = clock();
  assert.equal(await watchPipeline(target, { ...timer, snapshot: async () => ({
    status: 'completed', conclusion: 'failure', coherent: true, jobs: [] }) }), 1);
  await assert.rejects(watchPipeline(target, { snapshot: async () => { throw new Error('offline'); } }), /offline/);
  const late = clock();
  assert.equal(await watchPipeline(target, { ...late, timeoutMs: 1,
    snapshot: async () => { late.advance(2); return { status: 'completed', conclusion: 'success', coherent: true,
      jobs: [{ id: 10, name: 'late', steps: [{ number: 1, name: 'late step', status: 'in_progress', startedAt: null }] }] }; } }), 2);
  assert.deepEqual(late.events.map(e => e.event), ['verified_wait']);
  assert.deepEqual(late.events[0].activeSteps, []);
});

test('invalid inputs are rejected before provider access', async () => {
  for (const delta of [{ repo: '../bad' }, { head: 'short' }, { run: 0 }, { attempt: NaN }]) {
    assert.throws(() => validateTarget({ ...target, ...delta }), /pipeline_/);
  }
  for (const timeoutMs of [0, -1, NaN, 60001, 3_600_000]) {
    await assert.rejects(watchPipeline(target, { timeoutMs, snapshot: () => assert.fail('provider called') }), /invalid_bound/);
  }
  assert.match(validateCommandArguments('pipeline', ['--repo=owner/repo']), /missing/);
  assert.match(validateCommandArguments('pipeline', ['--execute']), /unknown/);
  const child = spawnSync(process.execPath, [new URL('../bin/agentic-os.mjs', import.meta.url).pathname,
    'pipeline', '--repo=owner/repo', '--run=1', '--head=bad', '--attempt=1'], { cwd: '/tmp', encoding: 'utf8' });
  assert.equal(child.status, 1);
  assert.match(child.stderr, /pipeline_invalid_head/);
  assert.doesNotMatch(child.stderr, /not inside a git repository/);
});

// One run of a workflow with a slow `test` job and a quick `lint` job. Times are seconds after the run was created.
const minute = n => new Date(Date.UTC(2026, 11, 1) + n * 60_000), later = (from, seconds) => new Date(from.getTime() + seconds * 1000).toISOString();
function historyRun(id, { event = 'pull_request', branch = `change-${id}`, test = 300, conclusion = 'success', attempts = [conclusion] } = {}) {
  const at = minute(id), jobs = attempts.flatMap((result, index) => {
    const start = 10 + index * 1000, step = (name, from, to) => ({ name, started_at: later(at, from), completed_at: later(at, to) });
    return [{ name: 'test', runner_id: 7, run_attempt: index + 1, conclusion: result, created_at: later(at, start - 10), started_at: later(at, start),
      completed_at: later(at, start + 20 + test), steps: [step('install', start, start + 15), step('suites', start + 20, start + 20 + test)] },
    ...(index ? [] : [{ name: 'lint', runner_id: 8, run_attempt: 1, conclusion: 'success', created_at: later(at, 0), started_at: later(at, 5),
      completed_at: later(at, 35), steps: [step('eslint', 10, 35)] }])];
  });
  return [{ id, event, head_branch: branch, created_at: at.toISOString(), run_attempt: attempts.length, conclusion: attempts.at(-1) }, jobs];
}
const history = (rows, split) => pipelineHistory(rows.map(row => row[0]).reverse(), new Map(rows.map(([run, jobs]) => [run.id, jobs])), split);

test('history splits the wait at the longest step of the job that ended last, per event', () => {
  const report = history([historyRun(1), historyRun(2, { test: 400 }), historyRun(3, { test: 500 }), historyRun(4, { event: 'push', test: 3 })]);
  assert.deepEqual(report.wait.pull_request, { runs: 3, medianMs: 430_000, slowest5PercentMs: 530_000 });
  assert.deepEqual(report.wait.push, { runs: 1, medianMs: 35_000, slowest5PercentMs: 35_000 });
  assert.deepEqual(report.slowestPath[0], { event: 'pull_request', job: 'test', longestStep: 'suites', runs: 3,
    queueMs: 10_000, beforeStepMs: 20_000, stepMs: 400_000, afterStepMs: 0 });
  assert.equal(report.slowestPath[1].job, 'lint', 'on main the short job sets the wait');
  assert.equal(report.runs, 4); assert.equal(Object.hasOwn(report, 'split'), false);
});

test('history looks past a short job that only waited for the slow one', () => {
  const [run, jobs] = historyRun(1), end = 10 + 20 + 300, at = minute(1);
  const gate = { name: 'gate', runner_id: 9, run_attempt: 1, conclusion: 'success', created_at: later(at, end + 1), started_at: later(at, end + 4), completed_at: later(at, end + 9),
    steps: [{ name: 'summary', started_at: later(at, end + 5), completed_at: later(at, end + 8) }] };
  const report = history([[run, [...jobs, gate]]]);
  assert.equal(report.wait.pull_request.medianMs, (end + 9) * 1000);
  assert.deepEqual([report.slowestPath[0].job, report.slowestPath[0].longestStep], ['test', 'suites']);
  const quick = [1, 2, 3].map(seconds => ({ ...gate, name: `quick-${seconds}`, created_at: later(at, 0), started_at: later(at, 0), completed_at: later(at, seconds) }));
  assert.equal(history([[run, quick]]).slowestPath[0].job, 'quick-3', 'short jobs that start together never loop');
  const late = { ...gate, name: 'late', created_at: later(at, end - 30), started_at: later(at, end - 20), completed_at: later(at, end + 2) };
  assert.equal(history([[run, [...jobs, gate, late]]]).slowestPath[0].job, 'test', 'a job that ended after the gate was created did not hold it back');
});

test('history counts rounds, spent minutes and a job that only passed when repeated', () => {
  const report = history([historyRun(1, { branch: 'a', conclusion: 'failure' }), historyRun(2, { branch: 'a', conclusion: 'cancelled' }),
    historyRun(3, { branch: 'a' }), historyRun(4, { branch: 'b', attempts: ['failure', 'success'] })]);
  assert.deepEqual(report.rounds, { changes: 2, perChange: 2, most: 3, withFailure: 2 });
  assert.deepEqual(report.passedOnRerun, [{ job: 'test', count: 1 }]);
  assert.deepEqual(report.jobMinutes, { total: 28.7, failed: 10.7, cancelled: 5.3, rerun: 5.3, unstarted: 0 });
  assert.equal(report.wait.pull_request.runs, 1, 'a failed, cancelled or repeated run shows no ordinary wait');
  assert.deepEqual(history([historyRun(1, { attempts: ['failure', 'success', 'success'] })]).passedOnRerun, [{ job: 'test', count: 1 }], 'one failure counts once');
  assert.deepEqual(history([historyRun(1, { attempts: ['cancelled', 'success'] })]).passedOnRerun, [], 'a run stopped on purpose is not a failure');
});

test('a job that no machine took counts as waiting, and is named instead of the job that reported it', () => {
  const [run, jobs] = historyRun(1, { attempts: ['cancelled', 'success'] }), at = minute(1), stuck = jobs[0];
  Object.assign(stuck, { runner_id: 0, steps: [], started_at: stuck.created_at, completed_at: later(new Date(stuck.created_at), 900) });
  const gate = (attempt, conclusion, from) => ({ name: 'gate', runner_id: 9, run_attempt: attempt, conclusion, created_at: later(at, from), started_at: later(at, from), completed_at: later(at, from + 6), steps: [] });
  const report = history([[run, [...jobs, gate(1, 'failure', 900), gate(2, 'success', 1400)]]]);
  assert.deepEqual(report.jobMinutes, { total: 6, failed: 0.1, cancelled: 0, rerun: 5.4, unstarted: 15 });
  assert.deepEqual(report.passedOnRerun, [{ job: 'test', count: 1 }]);
});

test('a job that may fail leaves an ordinary wait, and merge queue runs are not extra rounds', () => {
  const [run, jobs] = historyRun(1); jobs[1].conclusion = 'failure';
  const report = history([[run, jobs], historyRun(2, { event: 'merge_group', branch: 'gh-readonly-queue/main/pr-1' })]);
  assert.equal(report.wait.pull_request.runs, 1); assert.equal(report.wait.merge_group.runs, 1);
  assert.deepEqual(report.rounds, { changes: 1, perChange: 1, most: 1, withFailure: 0 });
});

test('history leaves out unavailable times and accepts a workflow with no runs', () => {
  const [run, jobs] = historyRun(1); jobs[0].started_at = null; jobs[0].steps = [];
  assert.equal(history([[run, jobs]]).wait.pull_request, undefined);
  assert.deepEqual(pipelineHistory([], new Map()).rounds, { changes: 0, perChange: null, most: 0, withFailure: 0 });
});

test('a change counts as faster only when enough comparable runs show it', () => {
  const side = (from, seconds) => Array.from({ length: 6 }, (_, i) => historyRun(from + i, { test: seconds + i }));
  const split = minute(10).getTime();
  assert.equal(history([...side(1, 300), ...side(10, 200)], split).split.verdict, 'faster');
  assert.equal(history([...side(1, 200), ...side(10, 300)], split).split.verdict, 'slower');
  assert.equal(history([...side(1, 300), ...side(10, 300)], split).split.verdict, 'no-clear-change');
  assert.equal(compareWaits([9, 9, 9, 9], [1, 1, 1, 1, 1]), 'too-few-runs');
  for (const event of ['push', 'merge_group']) assert.equal(history([...side(1, 300), ...side(10, 200).map(([run, jobs]) => [{ ...run, event }, jobs])], split).split.verdict,
    'too-few-runs', `${event} runs are not compared with pull requests`);
});

test('history arguments are explicit and refused before provider access', () => {
  assert.equal(validateCommandArguments('pipeline', ['history', '--repo=owner/repo', '--workflow=ci.yml', '--runs=80', '--split=2026-12-31T00:00:00Z', '--branch=agent/']), null);
  assert.match(validateCommandArguments('pipeline', ['history']), /missing --repo/);
  assert.match(validateCommandArguments('pipeline', ['history', '--repo=owner/repo', '--run=1']), /unknown/);
  for (const [flag, reason] of [['--repo=owner', 'invalid_repository'], ['--workflow=../ci.yml', 'invalid_workflow'],
    ['--runs=0', 'invalid_bound'], ['--runs=201', 'invalid_bound'], ['--split=yesterday', 'invalid_split']]) {
    const child = spawnSync(process.execPath, [new URL('../bin/agentic-os.mjs', import.meta.url).pathname, 'pipeline', 'history',
      ...(flag.startsWith('--repo') ? [] : ['--repo=owner/repo']), flag], { cwd: '/tmp', encoding: 'utf8', env: { ...process.env, PATH: '/nonexistent' } });
    assert.equal(child.status, 1); assert.match(child.stderr, new RegExp(`pipeline_${reason}`, 'u'));
  }
});

test('watching keeps its documented output cap; only the history may read larger pages', t => {
  const bin = mkdtempSync(join(tmpdir(), 'agentic-os-gh-')); t.after(() => rmSync(bin, { recursive: true, force: true }));
  writeFileSync(join(bin, 'gh'), "#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify({ workflow_runs: [], pad: 'x'.repeat(600_000) }));\n"); chmodSync(join(bin, 'gh'), 0o755);
  const run = (...args) => spawnSync(process.execPath, [new URL('../bin/agentic-os.mjs', import.meta.url).pathname, 'pipeline', ...args, '--repo=owner/repo'],
    { cwd: bin, encoding: 'utf8', env: { ...process.env, PATH: [bin, dirname(process.execPath), process.env.PATH].join(delimiter) } });
  const watched = run('--run=123', `--head=${'a'.repeat(40)}`, '--attempt=1'), read = run('history');
  assert.equal(watched.status, 1); assert.match(watched.stderr, /pipeline_provider_unavailable/u);
  assert.equal(read.status, 0, read.stderr); assert.equal(JSON.parse(read.stdout).runs, 0);
});
