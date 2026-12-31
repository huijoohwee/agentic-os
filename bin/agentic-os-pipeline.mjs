/** Read-only GitHub Actions observations; never integration or runtime authority. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { option } from './agentic-os-argv.mjs';

const execute = promisify(execFile);
const states = new Set(['queued', 'requested', 'waiting', 'pending', 'in_progress', 'completed']);
const conclusions = new Set(['success', 'failure', 'neutral', 'cancelled', 'skipped', 'timed_out', 'action_required', 'stale', 'startup_failure']);
function requireFact(ok, reason) { if (!ok) throw new Error(`pipeline_${reason}`); }
function integer(value, min, max) {
  requireFact(Number.isSafeInteger(value) && value >= min && value <= max, 'invalid_bound');
  return value;
}
export function validateTarget(target) {
  requireFact(typeof target.repo === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(target.repo)
    && !['.', '..'].includes(target.repo.split('/')[1]), 'invalid_repository');
  requireFact(/^[0-9a-f]{40}$/.test(target.head), 'invalid_head');
  integer(target.run, 1, Number.MAX_SAFE_INTEGER); integer(target.attempt, 1, 1000);
  return target;
}
function validateState(value) {
  requireFact(states.has(value.status), 'invalid_status');
  requireFact(value.status === 'completed' ? conclusions.has(value.conclusion) : value.conclusion === null, 'invalid_conclusion');
}
function validateRun(value, target) {
  requireFact(value?.id === target.run && value.run_attempt === target.attempt
    && value.head_sha === target.head && value.repository?.full_name?.toLowerCase() === target.repo.toLowerCase()
    && value.html_url?.toLowerCase() === `https://github.com/${target.repo}/actions/runs/${target.run}`.toLowerCase(), 'run_binding_changed');
  validateState(value);
}
function timestamp(value) {
  if (value === null || value === undefined) return null;
  requireFact(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)
    && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19), 'invalid_step_timestamp');
  return value;
}
function stepInventory(job) {
  if (job.steps === undefined) return null; // Missing timing is unavailable, never zero duration.
  requireFact(Array.isArray(job.steps) && job.steps.length <= 100, 'step_inventory_incomplete');
  const numbers = new Set();
  return job.steps.map(step => {
    requireFact(step && Number.isSafeInteger(step.number) && step.number > 0 && !numbers.has(step.number)
      && typeof step.name === 'string' && step.name.length > 0 && step.name.length <= 512, 'step_binding_invalid');
    validateState(step); numbers.add(step.number);
    const startedAt = timestamp(step.started_at), completedAt = timestamp(step.completed_at);
    requireFact(completedAt === null || step.status === 'completed'
      && (startedAt === null || Date.parse(completedAt) >= Date.parse(startedAt)), 'invalid_step_timing');
    return { number: step.number, name: step.name, status: step.status, conclusion: step.conclusion,
      startedAt, completedAt, durationMs: startedAt && completedAt ? Date.parse(completedAt) - Date.parse(startedAt) : null };
  }).sort((a, b) => a.number - b.number);
}
function activeSteps(jobs, wallNow) {
  const observed = wallNow();
  requireFact(Number.isSafeInteger(observed) && observed >= 0, 'invalid_observation_clock');
  return jobs.flatMap(job => (job.steps ?? []).filter(step => step.status === 'in_progress').map(step => ({
    jobId: job.id, jobName: job.name, number: step.number, name: step.name, startedAt: step.startedAt,
    elapsedMs: step.startedAt ? Math.max(0, observed - Date.parse(step.startedAt)) : null,
  })));
}

// A fresh run observation on both sides prevents a rerun from relabeling old jobs.
// One page is an explicit bound, never a truncated claim of all jobs succeeding.
export async function githubSnapshot(target, { request, remainingMs }) {
  validateTarget(target);
  const base = `repos/${target.repo}/actions/runs/${target.run}`;
  const before = await request(base, remainingMs()); validateRun(before, target);
  const page = await request(`${base}/attempts/${target.attempt}/jobs?per_page=100`, remainingMs());
  requireFact(Number.isSafeInteger(page?.total_count) && page.total_count >= 0 && page.total_count <= 100
    && Array.isArray(page.jobs) && page.jobs.length === page.total_count, 'job_inventory_incomplete');
  const ids = new Set();
  const jobs = page.jobs.map(job => {
    requireFact(Number.isSafeInteger(job.id) && job.id > 0 && !ids.has(job.id)
      && job.run_id === target.run && job.run_attempt === target.attempt && job.head_sha === target.head
      && typeof job.name === 'string' && job.name.length > 0 && job.name.length <= 512, 'job_binding_invalid');
    validateState(job); ids.add(job.id);
    return { id: job.id, name: job.name, status: job.status, conclusion: job.conclusion, steps: stepInventory(job) };
  }).sort((a, b) => a.id - b.id);
  const after = await request(base, remainingMs()); validateRun(after, target);
  // Completion may land between requests. Observe again before reporting it.
  const coherent = after.status !== 'completed' || (before.status === 'completed'
    && jobs.every(job => job.status === 'completed' && (after.conclusion !== 'success'
      || (job.steps ?? []).every(step => step.status === 'completed'))));
  return { status: after.status, conclusion: after.conclusion, jobs, coherent };
}

export async function watchPipeline(target, {
  timeoutMs = 60_000, initialMs = 5_000,
  now = () => performance.now(), wallNow = Date.now, sleep = delay, snapshot, emit = () => {},
} = {}) {
  validateTarget(target);
  integer(timeoutMs, 1, 60_000); integer(initialMs, 1, 60_000);
  const started = now(); const deadline = started + timeoutMs;
  const remainingMs = () => Math.max(0, Math.ceil(deadline - now()));
  let polls = 0, previous = null, latestJobs = [], reason = 'observation_window_elapsed';
  const jobs = new Map();
  const send = (event, detail = {}) => emit({ schema: 'agentic-os/pipeline-observation/v1',
    event, ...target, elapsedMs: Math.round(now() - started), polls, authority: false, ...detail });
  while (remainingMs() > 0 && polls < 12) {
    const current = await snapshot(target, { remainingMs }); polls++;
    if (remainingMs() === 0) break; // A late response cannot extend the observation window.
    latestJobs = current.jobs;
    let changed = false;
    for (const job of current.jobs) {
      const key = JSON.stringify(job);
      if (jobs.get(job.id) !== key) {
        jobs.set(job.id, key); changed = true;
        send(job.status === 'completed' ? 'job_completed' : 'job_changed', { job,
          activeSteps: activeSteps([job], wallNow) });
      }
    }
    const run = JSON.stringify([current.status, current.conclusion, current.coherent]);
    if (run !== previous) { changed = true; previous = run;
      send('run_changed', { status: current.status, conclusion: current.conclusion }); }
    if (current.status === 'completed' && current.coherent) {
      send('completed', { conclusion: current.conclusion,
        nextAction: current.conclusion === 'success' ? 'verify_next_owner_boundary' : 'inspect_failure_before_retry' });
      return current.conclusion === 'success' ? 0 : 1;
    }
    if (!changed) { reason = 'unchanged_state'; break; }
    if (polls === 12) { reason = 'observation_budget_elapsed'; break; }
    await sleep(Math.min(initialMs, remainingMs()));
  }
  send('verified_wait', { reason, recheckAfterMs: 60_000,
    activeSteps: activeSteps(latestJobs, wallNow), nextAction: 'continue_independent_work',
    completionEstimate: null, estimateReason: 'comparable_duration_evidence_not_supplied' });
  return 2;
}

const HISTORY = Object.freeze({ schema: 'agentic-os/pipeline-history/v1', maxRuns: 200, perSide: 5, deadlineMs: 120_000 });
const FAILED = new Set(['failure', 'timed_out', 'startup_failure']), PASSED = new Set(['success', 'skipped', 'neutral']);
const sorted = values => [...values].sort((a, b) => a - b);
const median = values => { const v = sorted(values), i = v.length >> 1;
  return v.length === 0 ? null : v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2; };
const slowest = values => sorted(values)[Math.min(values.length - 1, Math.floor(values.length * 0.95))] ?? null;
const between = (from, to) => { const ms = Date.parse(to) - Date.parse(from); return ms >= 0 ? ms : null; };
const length = row => between(row.started_at, row.completed_at), longest = rows => [...rows].sort((a, b) => length(b) - length(a))[0];
const spread = values => ({ runs: values.length, medianMs: median(values), slowest5PercentMs: slowest(values) });

/** Rank test on two sets of waits. A difference that chance explains, or too few runs, is never called faster. */
export function compareWaits(before, after) {
  if (Math.min(before.length, after.length) < HISTORY.perSide) return 'too-few-runs';
  let wins = 0;
  for (const b of before) for (const a of after) wins += a < b ? 1 : a === b ? 0.5 : 0;
  const pairs = before.length * after.length, z = (wins - pairs / 2) / Math.sqrt(pairs * (before.length + after.length + 1) / 12);
  return Math.abs(z) < 1.96 ? 'no-clear-change' : z > 0 ? 'faster' : 'slower';
}

/** The longest job on the path that set the wait, split at its longest step: queue, before it, the step, after it. */
function slowestJob(jobs) {
  const ended = jobs.filter(row => row.runner_id).sort((a, b) => Date.parse(b.completed_at) - Date.parse(a.completed_at));
  if (ended.some(row => length(row) === null)) return null; // The job without times could be the slow one.
  let job = ended[0];
  // GitHub creates a job that needs another one within a second or so of that one's end, so follow the path back from the last job.
  for (let at = job; at;) {
    if (length(at) > length(job)) job = at;
    const made = Date.parse(at.created_at);
    at = longest(ended.slice(ended.indexOf(at) + 1).filter(row => { const gap = made - Date.parse(row.completed_at); return gap >= -1_000 && gap <= 5_000; }));
  }
  const step = longest((job?.steps ?? []).filter(row => length(row) !== null));
  return !step ? null : { name: job.name, step: step.name, waitEndedAt: ended[0].completed_at, queueMs: between(job.created_at, job.started_at),
    beforeStepMs: between(job.started_at, step.started_at), stepMs: length(step), afterStepMs: between(step.completed_at, job.completed_at) };
}

/** Where a workflow's wait and job time went, from GitHub's own records. Missing times are left out, never zero. */
export function pipelineHistory(runs, jobsByRun, split = null) {
  const waits = [], paths = new Map(), branches = new Map(), rerunPasses = new Map(), minutes = { total: 0, failed: 0, cancelled: 0, rerun: 0, unstarted: 0 };
  for (const run of runs) {
    const jobs = jobsByRun.get(run.id) ?? [], first = jobs.filter(job => job.run_attempt === 1), repeated = run.run_attempt > 1;
    for (const job of jobs) {
      const spent = (length(job) ?? 0) / 60_000;
      if (!job.runner_id) { minutes.unstarted += spent; continue; } // No machine took it, so this was waiting.
      minutes.total += spent;
      if (FAILED.has(job.conclusion)) minutes.failed += spent;
      if (job.conclusion === 'cancelled') minutes.cancelled += spent;
      if (job.run_attempt > 1) minutes.rerun += spent;
    }
    // The longest job of the first failed attempt that passed later, not a short one that only reports the others.
    const failure = jobs.filter(job => FAILED.has(job.conclusion)).sort((a, b) => a.run_attempt - b.run_attempt)[0];
    const unreliable = failure && longest(jobs.filter(job => job.run_attempt === failure.run_attempt && !PASSED.has(job.conclusion)
      && jobs.some(next => next.name === job.name && next.run_attempt > job.run_attempt && next.conclusion === 'success')));
    if (unreliable) rerunPasses.set(unreliable.name, (rerunPasses.get(unreliable.name) ?? 0) + 1);
    // A workflow can allow a job to fail, which only the run's own result shows. A repeated run keeps just its last result.
    if (run.event === 'pull_request') {
      const row = branches.get(run.head_branch) ?? { rounds: 0, failed: 0 };
      row.rounds++; if (repeated ? first.some(job => FAILED.has(job.conclusion)) : FAILED.has(run.conclusion)) row.failed++;
      branches.set(run.head_branch, row);
    }
    // Only a first attempt that passed shows an ordinary wait. A failure can stop early, and a rerun starts late.
    const slow = (repeated ? first.every(job => PASSED.has(job.conclusion)) : run.conclusion === 'success') ? slowestJob(first) : null;
    if (!slow) continue;
    waits.push({ event: run.event, at: Date.parse(run.created_at), ms: between(run.created_at, slow.waitEndedAt) });
    const key = JSON.stringify([run.event, slow.name, slow.step]);
    paths.set(key, [...(paths.get(key) ?? []), slow]);
  }
  const rounds = [...branches.values()], waitsOf = event => waits.filter(row => row.event === event);
  const side = after => waitsOf('pull_request').filter(row => (row.at >= split) === after).map(row => row.ms);
  const part = (rows, key) => median(rows.map(row => row[key]).filter(value => value !== null));
  return { runs: runs.length, from: runs.at(-1)?.created_at ?? null, to: runs[0]?.created_at ?? null,
    wait: Object.fromEntries([...new Set(waits.map(row => row.event))].map(event => [event, spread(waitsOf(event).map(row => row.ms))])),
    slowestPath: [...paths].map(([key, rows]) => ({ ...Object.fromEntries(JSON.parse(key).map((name, i) => [['event', 'job', 'longestStep'][i], name])), runs: rows.length,
      queueMs: part(rows, 'queueMs'), beforeStepMs: part(rows, 'beforeStepMs'), stepMs: part(rows, 'stepMs'), afterStepMs: part(rows, 'afterStepMs') }))
      .sort((a, b) => b.runs * b.stepMs - a.runs * a.stepMs).slice(0, 5),
    jobMinutes: Object.fromEntries(Object.entries(minutes).map(([key, value]) => [key, Math.round(value * 10) / 10])),
    rounds: { changes: rounds.length, perChange: rounds.length ? Math.round(rounds.reduce((n, row) => n + row.rounds, 0) / rounds.length * 100) / 100 : null,
      most: Math.max(0, ...rounds.map(row => row.rounds)), withFailure: rounds.filter(row => row.failed).length },
    passedOnRerun: [...rerunPasses].map(([job, count]) => ({ job, count })),
    ...(split === null ? {} : { split: { at: new Date(split).toISOString(), before: spread(side(false)), after: spread(side(true)),
      verdict: compareWaits(side(false), side(true)) } }) };
}

async function runHistory(argv, request) {
  const repo = option(argv, 'repo'), workflow = option(argv, 'workflow', 'ci.yml'), prefix = option(argv, 'branch', '');
  validateTarget({ repo, run: 1, head: '0'.repeat(40), attempt: 1 });
  requireFact(/^[A-Za-z0-9_.-]{1,100}\.ya?ml$/u.test(workflow), 'invalid_workflow');
  const limit = integer(Number(option(argv, 'runs', '60')), 1, HISTORY.maxRuns), at = option(argv, 'split');
  const split = at === null ? null : Date.parse(at); requireFact(split === null || Number.isFinite(split), 'invalid_split');
  const started = performance.now(), read = endpoint => request(endpoint, HISTORY.deadlineMs - (performance.now() - started));
  const runs = [], jobs = new Map();
  for (let page = 1; runs.length < limit && page <= 10; page++) {
    const found = (await read(`repos/${repo}/actions/workflows/${workflow}/runs?status=completed&per_page=50&page=${page}`)).workflow_runs;
    requireFact(Array.isArray(found), 'run_inventory_incomplete');
    runs.push(...found.filter(run => run.head_branch?.startsWith(prefix)));
    if (found.length < 50) break;
  }
  runs.length = Math.min(runs.length, limit);
  const pending = [...runs];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let run = pending.shift(); run; run = pending.shift()) {
      const page = await read(`repos/${repo}/actions/runs/${run.id}/jobs?filter=all&per_page=100`);
      requireFact(Array.isArray(page?.jobs) && page.jobs.length === page.total_count, 'job_inventory_incomplete');
      jobs.set(run.id, page.jobs);
    }
  }));
  process.stdout.write(`${JSON.stringify({ schema: HISTORY.schema, authority: false, repo, workflow, ...pipelineHistory(runs, jobs, split) }, null, 2)}\n`);
  return 0;
}

export async function runPipeline(argv) {
  const requester = maxBuffer => async (endpoint, remaining) => {
    requireFact(remaining > 0, 'observation_deadline');
    let result;
    try {
      result = await execute('gh', ['api', '--hostname', 'github.com', '--method', 'GET', endpoint], {
        timeout: Math.min(15_000, remaining), maxBuffer,
        env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_PAGER: 'cat' },
      });
    } catch { throw new Error('pipeline_provider_unavailable'); }
    try { return JSON.parse(result.stdout); } catch { throw new Error('pipeline_provider_invalid_json'); }
  };
  if (argv[0] === 'history') return runHistory(argv, requester(4_000_000)); // A page of 50 runs is over 600 kB.
  const target = validateTarget({ repo: option(argv, 'repo'), run: Number(option(argv, 'run')),
    head: option(argv, 'head'), attempt: Number(option(argv, 'attempt')) });
  const timeoutMs = Number(option(argv, 'timeout-ms', '60000'));
  return watchPipeline(target, { timeoutMs,
    snapshot: (binding, bounds) => githubSnapshot(binding, { ...bounds, request: requester(499_000) }),
    emit: event => process.stdout.write(`${JSON.stringify(event)}\n`),
  });
}
