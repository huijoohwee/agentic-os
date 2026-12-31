/** Repository-owned affected validation; explicit all and compatibility fast/git entrypoints. */
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import { observeGit, worktrees } from '../src/git.mjs';
import { loadRepositoryProfile } from '../src/git-repository.mjs';
import { checkoutId } from '../src/canonical-resources.mjs';
import { createWorkflowEffectGuard } from './agentic-os-workflow.mjs';
import { checkInputResolver, IMPACT_VERSION, selectTests, slowSuites } from './agentic-os-test-impact.mjs';
import { hash, LIMITS, manifestDigest, snapshotReader } from './agentic-os-test-inputs.mjs';
import { executeCommand, lockReceipts, receiptDirectory, previousCheck, writeCheck, writeReceipt } from './agentic-os-test-receipt.mjs';
import { ciBudgetsJobIsExact } from './agentic-os-doc-budget.mjs';
import { outsideReservation } from '../src/worktree.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CI_CONCURRENCY = 4, MAX_CONCURRENCY = 8, DETAILED_FAILURES = 8;
/** CI keeps one fixed width. A larger local machine uses its cores, less four left for other work. */
export const localConcurrency = (cores = availableParallelism()) =>
  Math.min(MAX_CONCURRENCY, Math.max(CI_CONCURRENCY, cores - 4));
const FAST = ['lane-state.test.mjs', 'governance-contract.test.mjs', 'completion.test.mjs', 'authority-evidence.test.mjs'];
const WORKFLOW_INPUTS = new Set(['.agentic-os.json', 'bin/agentic-os-workflow.mjs',
  'bin/agentic-os-workflow-archive.mjs', 'bin/agentic-os-workflow-observation.mjs']);

function workflowGuard(root, mode) {
  return createWorkflowEffectGuard(() => {
    if (mode === 'plan') return null; // Dependency blockers must not hide read-only inspection.
    const selected = observeGit(['config', '--local', '--name-only', '--get-regexp',
      '^agentic-os\\.(workflowmanifest|workflow-(owner|member|ref)-[a-f0-9]{64})$'], { cwd: root, allowFail: true });
    if (!selected) return null; // Legacy repositories need no fabricated profile or workflow enrollment.
    const registration = worktrees(root).find(row => resolve(row.path) === root);
    if (!registration) throw Error('blocked-test-worktree-binding');
    return { root, repository: loadRepositoryProfile({ repository: root }).repository,
      phase: 'checks', ref: registration.branch, worktreeId: checkoutId(registration.path),
      revision: observeGit(['rev-parse', 'HEAD'], { cwd: root }),
      dirty: Boolean(observeGit(['status', '--porcelain=v1', '--untracked-files=normal'], { cwd: root })) };
  });
}
export function parseArguments(argv) {
  const [mode = 'affected', ...flags] = argv;
  if (!['affected', 'all', 'plan', 'fast', 'git'].includes(mode)) throw new Error('expected affected, all, plan, fast or git');
  const options = { mode, base: 'origin/main', head: 'HEAD', committed: false, fresh: false, 'ci-run': null, concurrency: null };
  const seen = new Set();
  for (const flag of flags) {
    const match = flag.match(/^--(base|head|ci-run|concurrency)=(.+)$/u), key = match?.[1] ?? flag.slice(2);
    if (seen.has(key)) throw new Error('duplicate test option'); seen.add(key);
    if (match && key === 'ci-run') {
      if (!/^[1-9][0-9]{0,15}$/u.test(match[2])) throw new Error('invalid ci-run');
      options['ci-run'] = match[2];
    } else if (match && key === 'concurrency') { if (!/^[1-8]$/u.test(match[2])) throw new Error('invalid test concurrency'); options.concurrency = Number(match[2]); }
    else if (match) options[key] = match[2];
    else if (['--committed', '--fresh'].includes(flag)) options[key] = true;
    else throw new Error(`unknown test option:${flag}`);
  }
  if (['fast', 'git'].includes(mode) && flags.length) throw new Error('fast/git accepts no options');
  return options;
}
/** Skip a second local suite only when bound CI already covers this exact HEAD. */
export function boundCiCoverage(identity, observation, requiredSuites = []) {
  if (observation == null) return null;
  const source = observation.source ?? {};
  if (source.revision !== identity.headRevision || source.tree !== identity.headTree)
    throw new Error('blocked-ci-coverage-identity');
  const runId = Number(observation.ci?.runId), proof = observation.coverage;
  if (!Number.isSafeInteger(runId) || runId < 1) throw new Error('blocked-ci-coverage-run');
  const status = observation.status ?? observation.outcome;
  if (status === 'failed' || status === 'blocked') return null;
  if (identity.sourceDigest !== identity.committedSourceDigest || !identity.committedSourceDigest
    || proof?.scope !== 'required-ci-checks' || proof.workflowPath !== '.github/workflows/ci.yml'
    || !Number.isSafeInteger(proof.workflowId) || proof.workflowId < 1
    || !Number.isSafeInteger(proof.attempt) || proof.attempt < 1
    || !Array.isArray(proof.checks) || proof.checks.length !== 2
    || proof.checks.map(check => check.name).sort().join(',') !== 'budgets,test') return null;
  if (status === 'passed' && proof.validation?.source?.sourceDigest === identity.sourceDigest
    && proof.validation.source.committedSourceDigest === identity.sourceDigest && proof.validation.source.headTree === identity.headTree
    && requiredSuites.length > 0 && requiredSuites.every(name => proof.validation.suites?.includes(name))
    && proof.checks.every(check => check.status === 'completed' && check.conclusion === 'success'))
    return { runId, status: 'passed', workflowId: proof.workflowId, attempt: proof.attempt };
  if (status === 'running' && proof.checks.every(check => check.status === 'completed'
    ? check.conclusion === 'success' : ['queued', 'in_progress', 'waiting', 'pending'].includes(check.status)))
    return { runId, status: 'running', workflowId: proof.workflowId, attempt: proof.attempt };
  return null;
}

/** Local reuse excludes unrelated revision changes only when the check has bounded inputs. */
export function validationChecks(observed, plan) {
  const { after, identity } = observed, inputsFor = checkInputResolver(after);
  const shared = [...after].filter(([path]) => path === 'package.json' || path === 'package-lock.json'
    || path === '.npmrc' || path === 'test/impact-contracts.json' || path.startsWith('bin/agentic-os-test')
    || WORKFLOW_INPUTS.has(path));
  const definitions = [{ name: 'evaluators', stage: 'evaluators', command: 'npm', args: ['run', 'evals'],
    inputs: { scope: 'repository', paths: [], reasons: ['repository-evaluators'] } },
  ...plan.suites.map(suite => ({ name: suite.path, stage: suite.stage, command: process.execPath,
    args: ['--test', '--test-reporter=tap', '--test-concurrency=1', suite.path],
    inputs: inputsFor(suite.path) }))];
  return definitions.map(check => {
    const inputs = check.inputs.scope === 'repository' ? identity : {
      sourceDigest: manifestDigest(new Map([...shared, ...check.inputs.paths.map(path => [path, after.get(path)])
        .filter(([, file]) => file)])), root: identity.root,
      configurationDigest: identity.configurationDigest, environmentDigest: identity.environmentDigest,
      node: identity.node, executable: identity.executable, platform: identity.platform, arch: identity.arch, git: identity.git };
    return { ...check, id: `check-${hash(check.name).slice(0, 24)}`,
      fingerprint: hash(JSON.stringify({ version: IMPACT_VERSION, command: [check.command, ...check.args], inputs })) };
  });
}

/** Fill idle slots without crossing stage barriers. A thrown error or a false result stops new work. */
export async function runCheckPool(checks, run, concurrency = CI_CONCURRENCY) {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > MAX_CONCURRENCY) throw Error('invalid-check-concurrency');
  const pending = [...checks].sort((a,b) => (b.estimatedMs ?? 0) - (a.estimatedMs ?? 0) || a.name.localeCompare(b.name));
  let next = 0, stopped = false, failure;
  await Promise.all(Array.from({length: Math.min(concurrency, pending.length)}, async () => {
    while (!stopped && next < pending.length) {
      const check = pending[next++];
      try { if (await run(check) === false) stopped = true; }
      catch (error) { stopped = true; failure ??= error; }
    }
  }));
  if (failure) throw failure;
}

/** The failing tests of a TAP report, then what the file printed itself, or the end of the output when it names no failure. */
export function failureReport(output, limit = 16_000) {
  const tests = [], printed = []; let end = null;
  for (const line of output.split('\n')) {
    const failed = /^( *)not ok \d/u.exec(line);
    if (failed) end = `${failed[1]}  ...`;
    if (end !== null) tests.push(line);
    // A file that cannot load, or breaks outside a test, only gets "test failed". Its cause is a comment line.
    else if (/^# (?!Subtest: |(?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) [\d.]+$)/u.test(line)) printed.push(line);
    if (line === end) end = null;
  }
  return tests.length ? [tests.join('\n').slice(0, limit), printed.join('\n').slice(-limit / 4)].filter(Boolean).join('\n') : output.slice(-limit);
}

/** Allocate evaluator coverage to the unchanged required CI job; this is not passed evidence. */
export function ciEvaluatorAllocation(workflow, environment, revision) {
  const e = environment;
  if (e.GITHUB_ACTIONS !== 'true' || e.GITHUB_JOB !== 'test' || e.GITHUB_SHA !== revision
    || !/^[a-f0-9]{40}$/u.test(revision) || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(e.GITHUB_REPOSITORY ?? '')
    || !e.GITHUB_WORKFLOW_REF?.startsWith(`${e.GITHUB_REPOSITORY}/.github/workflows/ci.yml@`)
    || !/^[1-9][0-9]*$/u.test(e.GITHUB_RUN_ID ?? '') || !/^[1-9][0-9]*$/u.test(e.GITHUB_RUN_ATTEMPT ?? '')
    || !ciBudgetsJobIsExact(workflow)) throw Error('blocked-test-ci-evaluator-owner');
  return { name: 'budgets', workflow: '.github/workflows/ci.yml', workflowDigest: hash(workflow),
    revision, runId: e.GITHUB_RUN_ID, runAttempt: e.GITHUB_RUN_ATTEMPT, status: 'not-observed' };
}

/** Previous run identity, read before this run overwrites the receipt. Malformed means unknown. */
export function readPreviousIdentity(directory) {
  try {
    const receipt = JSON.parse(readFileSync(join(directory, 'last.json'), 'utf8'));
    return receipt?.schema === 'agentic-os/test-receipt/v2' && receipt.identity
      && typeof receipt.identity === 'object' ? receipt.identity : null;
  } catch { return null; }
}

/** Diagnostic only: names the bound input that moved. It grants no reuse and changes no fingerprint. */
export function reuseRefusal({ canReuse, options, ci, coverage, previous, identity }) {
  if (!canReuse) return ['reuse-disabled', ...[options.mode !== 'affected' ? `mode=${options.mode}` : null,
    options.fresh ? '--fresh' : null, options.committed ? '--committed' : null,
    ci ? 'ci-environment' : null, coverage ? 'bound-ci-coverage' : null].filter(Boolean)];
  if (previous === null) return ['no-prior-receipt'];
  const drifted = Object.keys(identity)
    .filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(identity[key]));
  return drifted.length > 0 ? drifted : ['check-inputs'];
}

export async function runTests(argv, { root = ROOT, out = console.log, ci = false, ciObservation } = {}) {
  const options = parseArguments(argv), inCi = Boolean(ci || process.env.CI || process.env.GITHUB_ACTIONS);
  options.concurrency ??= inCi ? CI_CONCURRENCY : localConcurrency();
  if (inCi && options.concurrency !== CI_CONCURRENCY) throw Error('blocked-test-ci-concurrency');
  if (ci && (!options.committed || !options.fresh || options.mode !== 'affected')) throw Error('blocked-test-ci-options');
  root = realpathSync(root);
  const assertWorkflowCurrent = workflowGuard(root, options.mode);
  assertWorkflowCurrent(); if (!ci) for (const path of outsideReservation(root)) process.stderr.write(`warning: ${path} is outside this lane's --write reservation; commit and land will refuse. Fix: widen --write at lane start.\n`);
  if (['fast', 'git'].includes(options.mode)) {
    const release = lockReceipts(receiptDirectory(root));
    try {
      assertWorkflowCurrent();
      const files = readdirSync(join(root, '__tests__')).filter(name => name.endsWith('.test.mjs'))
        .filter(name => options.mode === 'fast' ? FAST.includes(name) : !FAST.includes(name)).sort();
      assertWorkflowCurrent();
      const result = await executeCommand(root, process.execPath,
        ['--test', '--test-reporter=tap', '--test-concurrency=4', ...files.map(name => `__tests__/${name}`)]);
      assertWorkflowCurrent();
      out(result.output); return result.reason ? 1 : result.exitCode ?? 1;
    } finally { release(); }
  }
  const observe = snapshotReader({ root, base: options.base, head: options.head, committed: options.committed, directBase: ci });
  const observed = observe(), plan = selectTests({ ...observed, forceAll: options.mode === 'all' });
  const externalRequiredChecks = ci ? [ciEvaluatorAllocation(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8'),
    process.env, observed.identity.headRevision)] : [];
  const directory = receiptDirectory(root), checks = validationChecks(observed, plan)
    .filter(check => !ci || check.stage !== 'evaluators');
  const previousIdentity = readPreviousIdentity(directory), slow = slowSuites(observed.after);
  const ciRun = options['ci-run'] ?? (/^[1-9][0-9]{0,15}$/u.test(process.env.AGENTIC_OS_CI_RUN ?? '')
    ? process.env.AGENTIC_OS_CI_RUN : null);
  let coverage = null;
  if (ciRun && !ci && !options.fresh && options.mode !== 'all' && !options.committed) {
    const observation = ciObservation ?? (await import('./agentic-os-ci-observation.mjs'))
      .readCiObservation(root, ciRun, { coverage: true });
    coverage = boundCiCoverage(observed.identity, observation, plan.suites.map(suite => suite.path));
  }
  const canReuse = !options.fresh && options.mode !== 'all' && !options.committed
    && !process.env.CI && !process.env.GITHUB_ACTIONS && coverage === null;
  const decorate = check => {
    const prior = previousCheck(directory, check, Date.now(), { allowFailure: true });
    return { ...check, prior, reuse: Boolean(canReuse && prior?.outcome === 'passed' && prior.fingerprint === check.fingerprint),
      estimatedMs: prior?.result.elapsedMs ?? slow[check.name] ?? (check.stage === 'evaluators' ? 10_000 : check.stage === 'packaging' ? 30_000 : 3_000),
      estimateSource: prior ? 'previous-check' : slow[check.name] ? 'recorded-slow-suite' : 'default-budget-estimate' };
  };
  const preview = checks.map(decorate), summary = {
    selected: plan.suites.length, skipped: plan.available - plan.suites.length,
    reused: coverage ? coverage.status === 'passed' ? checks.length : 0 : preview.filter(check => check.reuse).length,
    estimatedCommandMs: coverage ? 0 : Math.ceil(preview.reduce((total, check) => total + (check.reuse ? 0 : check.estimatedMs), 0)),
    concurrency: options.concurrency, timeBudgetMs: plan.reasons.some(reason => reason.startsWith('shared-contract:')) ? LIMITS.sharedContractMs : LIMITS.testMs, outputBytesPerCheck: LIMITS.outputBytes,
    ...(coverage ? { boundCi: coverage } : {}) };
  if (options.mode === 'plan') {
    out(JSON.stringify({ identity: observed.identity, ...plan, cost: summary,
      checks: preview.map(({ prior, ...check }) => check) }, null, 2)); return 0;
  }
  const release = lockReceipts(directory), started = performance.now(), failed = [];
  let cancelled = false;
  const receipt = { schema: 'agentic-os/test-receipt/v2', authority: false,
    identity: observed.identity, plan, cost: summary, externalRequiredChecks, outcome: 'running', exitCode: null,
    startedAt: Date.now(), results: [] };
  const stable = () => {
    assertWorkflowCurrent();
    if (JSON.stringify(observe().identity) !== JSON.stringify(observed.identity))
      throw new Error('blocked-test-input-drift');
  };
  try {
    stable();
    if (ci) out('evaluators: allocated to required budgets job; result not observed by test job');
    writeReceipt(directory, 'last.json', receipt);
    out(`${plan.mode}: ${plan.suites.length}/${plan.available} suites; ${plan.changed.length} changed paths; ${summary.skipped} skipped`);
    out(`cost: ~${(summary.estimatedCommandMs / 1000).toFixed(1)} command-seconds, ${summary.reused} reusable checks; concurrency ${summary.concurrency}; budget ${summary.timeBudgetMs / 1000}s`);
    if (summary.reused < preview.length) out(`reuse-ineligible: ${reuseRefusal({ canReuse, options,
      ci: Boolean(process.env.CI || process.env.GITHUB_ACTIONS), coverage,
      previous: previousIdentity, identity: observed.identity }).join(', ')}`);
    if (plan.reasons.length) out(`coverage reasons: ${plan.reasons.join(', ')}`);
    for (const suite of plan.suites) out(`selected ${suite.path}: ${suite.reasons.join(', ')}`);
    if (coverage) {
      stable();
      out(`deferred local suite: bound CI ${coverage.runId} covers HEAD (${coverage.status})`);
      assertWorkflowCurrent();
      if (coverage.status === 'running') { receipt.outcome = 'waiting'; receipt.exitCode = 2; out('waiting-required-ci: no checks are recorded as passed'); }
      else for (const check of checks) {
        receipt.results.push({ name: check.name, stage: check.stage, reused: true, reusedFrom: 'bound-ci',
          runId: coverage.runId, exitCode: 0, elapsedMs: 0, reason: null, counts: { tests: 0, pass: 0, fail: 0, cancelled: 0 },
          validatedAt: receipt.startedAt });
      }
    } else for (const stage of ['evaluators', 'behavior', 'packaging']) {
      const staged = checks.filter(check => check.stage === stage).map(decorate);
      // No time passes between this proof and the first checks, or between the one after a check and the next in its slot.
      if (staged.length) stable();
      for (const check of staged.filter(check => check.reuse)) {
        receipt.results.push({ name: check.name, stage, ...check.prior.result,
          reused: true, validatedAt: check.prior.finishedAt });
        out(`reused local check: ${check.name}`);
      }
      await runCheckPool(staged.filter(check => !check.reuse), async check => {
        const remaining = summary.timeBudgetMs - (performance.now() - started);
        if (remaining <= 0) throw new Error('blocked-test-time-budget');
        out(`running ${check.name}`);
        const result = await executeCommand(root, check.command, check.args,
          { timeoutMs: Math.min(remaining, stage === 'evaluators' ? 60_000 : LIMITS.testMs) });
        if (stage !== 'evaluators' && result.exitCode === 0 && (!result.counts.tests
          || result.counts.fail !== 0 || result.counts.cancelled !== 0)) result.reason ||= 'incomplete-test-report';
        stable();
        const saved = writeCheck(directory, check, result);
        receipt.results.push({ name: check.name, stage, ...saved.result, reused: false, validatedAt: saved.finishedAt });
        out(`${check.name}: exit ${result.exitCode}, ${(result.elapsedMs / 1000).toFixed(2)}s, ${JSON.stringify(result.counts)}`);
        if (result.exitCode === 0 && !result.reason) return true;
        if (receipt.outcome === 'running') receipt.outcome = result.reason ? 'interrupted' : 'failed';
        receipt.exitCode = 1;
        // A cancelled run starts nothing more, and what it interrupted is not a broken suite.
        if (result.reason === 'cancelled') { cancelled = true; return false; }
        // Finish the other suites, so one round names every broken one.
        failed.push(check.name);
        if (failed.length <= DETAILED_FAILURES) out(failureReport(result.output));
        return true;
      }, options.concurrency);
      if (cancelled || stage === 'evaluators' && receipt.outcome !== 'running') break;
    }
    stable();
    if (receipt.outcome === 'running') { receipt.outcome = 'passed'; receipt.exitCode = 0; }
  } catch (error) {
    receipt.outcome = 'blocked'; receipt.exitCode = 1; receipt.error = error.message;
    out(error.message);
  } finally {
    receipt.finishedAt = Date.now();
    receipt.elapsedMs = performance.now() - started;
    try { writeReceipt(directory, 'last.json', receipt); } finally { release(); }
  }
  if (ci && receipt.outcome === 'passed') {
    const { headRevision, headTree, sourceDigest, committedSourceDigest } = observed.identity;
    const proof = { schema: 'agentic-os/ci-check-proof/v1', runId: Number(process.env.GITHUB_RUN_ID),
      attempt: Number(process.env.GITHUB_RUN_ATTEMPT), source: { headRevision, headTree, sourceDigest, committedSourceDigest },
      suites: receipt.results.map(result => result.name) };
    out(`agentic-os-ci-proof:${Buffer.from(JSON.stringify(proof)).toString('base64')}`);
  }
  out(`validation receipt: ${join(directory, 'last.json')}`);
  if (failed.length) out(`${process.env.GITHUB_ACTIONS ? '::error::' : ''}failed checks (${failed.length}): ${failed.sort().join(' ')}`);
  return receipt.exitCode;
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  try { process.exitCode = await runTests(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
