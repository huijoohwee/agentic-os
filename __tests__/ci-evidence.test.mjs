import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureCiInputs, sealCiEvidence, lookupCiEvidence, verifyCiEvidence,
  validateCiEvidencePolicy, ciEvidenceArguments, evidenceArtifactName, captureTestedTree, lookupTestedTree } from '../bin/agentic-os-ci-evidence.mjs';

import { recordCiStageReuse } from '../bin/agentic-os-validation-stages.mjs';
import { validationObservation } from '../bin/agentic-os-validation-observation.mjs';
import { governanceDigest } from '../src/governance.mjs';
const policy = () => ({ schema: 'agentic-os/ci-evidence-policy/v1', repository: 'github.com/owner/app',
  workflow: '.github/workflows/integration.yml', branch: 'main', job: 'Integration Gate',
  step: 'Check source', command: ['npm', 'run', 'check'], maxAgeSeconds: 3600,
  dependencies: [{ id: 'docs', repository: 'github.com/owner/docs', path: '../docs' }], environment: ['NODE_OPTIONS'] });
const now = Date.parse('2026-09-14T14:00:00Z');
function fixture(t, policyValue = policy()) {
  const folder = mkdtempSync(join(tmpdir(), 'ci-evidence-')); t.after(() => rmSync(folder, { recursive: true, force: true }));
  const root = join(folder, 'app'), docs = join(folder, 'docs');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  for (const [cwd, repo] of [[root, 'app'], [docs, 'docs']]) {
    mkdirSync(cwd); git(cwd, 'init', '-b', 'main'); git(cwd, 'config', 'user.name', 'Test');
    git(cwd, 'config', 'user.email', 'test@example.invalid'); git(cwd, 'config', 'core.hooksPath', '/dev/null');
    git(cwd, 'remote', 'add', 'origin', `https://github.com/owner/${repo}.git`);
    writeFileSync(join(cwd, 'source.txt'), 'source\n');
    if (repo === 'app') writeFileSync(join(cwd, 'policy.json'), JSON.stringify(policyValue));
    git(cwd, 'add', '.'); git(cwd, 'commit', '-m', 'fixture');
  }
  const env = { GITHUB_ACTIONS: 'true', GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'owner/app',
    GITHUB_SHA: git(root, 'rev-parse', 'HEAD'), GITHUB_REF: 'refs/heads/main', RUNNER_ENVIRONMENT: 'github-hosted',
    ImageOS: 'ubuntu24', ImageVersion: '20260913.1.0', RUNNER_OS: 'Linux', RUNNER_ARCH: 'X64', NODE_OPTIONS: '--max-old-space-size=4096',
    GITHUB_EVENT_NAME: 'push', GITHUB_WORKFLOW_REF: 'owner/app/.github/workflows/integration.yml@refs/heads/main',
    GITHUB_RUN_ID: '100', GITHUB_RUN_ATTEMPT: '1' };
  const current = captureCiInputs(root, 'policy.json', env);
  const run = { id: 100, run_attempt: 1, workflow_id: 5, repository: { id: 7, full_name: 'owner/app' },
    head_repository: { id: 7, full_name: 'owner/app' }, head_sha: env.GITHUB_SHA, head_branch: 'main', event: 'push',
    path: policy().workflow, status: 'completed', conclusion: 'success', run_started_at: new Date(now - 100000).toISOString(),
    updated_at: new Date(now - 1000).toISOString(), html_url: 'https://github.com/owner/app/actions/runs/100' };
  const job = { id: 200, run_id: 100, run_attempt: 1, head_sha: env.GITHUB_SHA, name: 'Integration Gate',
    status: 'completed', conclusion: 'success', steps: [{ name: 'Check source', status: 'completed', conclusion: 'success' }] };
  const artifact = { id: 300, name: 'agentic-os-ci-evidence-100-1', expired: false, size_in_bytes: 2000,
    digest: 'sha256:' + 'd'.repeat(64), workflow_run: { id: 100, head_sha: env.GITHUB_SHA, repository_id: 7, head_repository_id: 7 } };
  const data = { branch: { protected: true, commit: { sha: env.GITHUB_SHA } },
    runs: { total_count: 1, workflow_runs: [run] }, jobs: { total_count: 1, jobs: [job] },
    artifacts: { total_count: 1, artifacts: [artifact] } };
  const api = endpoint => structuredClone(endpoint.includes('/branches/') ? data.branch : endpoint.includes('/workflows/')
    ? data.runs : endpoint.includes('/jobs?') ? data.jobs : endpoint.includes('/artifacts?') ? data.artifacts : assert.fail(endpoint));
  const evidence = sealCiEvidence(current, current, env, now - 2000);
  return { root, docs, git, env, current, data, api, evidence, run, job, artifact };
}

test('protected exact-input proof reuses a passed command without executing it or granting authority', t => {
  const f = fixture(t), lookup = lookupCiEvidence(f.current, f.api, now);
  const result = verifyCiEvidence(f.evidence, f.current, lookup, f.api, now);
  assert.equal(result.reused, true); assert.equal(result.authority, false);
  assert.equal(result.runUrl, 'https://github.com/owner/app/actions/runs/100');
  assert.deepEqual(result.command, ['npm', 'run', 'check']);
});
test('real tracked edits, dependency changes, runner changes and environment drift invalidate evidence', t => {
  const f = fixture(t);
  writeFileSync(join(f.root, 'source.txt'), 'dirty');
  assert.throws(() => captureCiInputs(f.root, 'policy.json', f.env), /dirty-source/);
  writeFileSync(join(f.root, 'source.txt'), 'source\n');
  writeFileSync(join(f.docs, 'source.txt'), 'new docs\n');
  assert.throws(() => captureCiInputs(f.root, 'policy.json', f.env), /dirty-source/);
  f.git(f.docs, 'add', '.'); f.git(f.docs, 'commit', '-m', 'docs changed');
  const changed = captureCiInputs(f.root, 'policy.json', f.env);
  assert.notEqual(changed.inputDigest, f.current.inputDigest);
  assert.throws(() => sealCiEvidence(f.current, changed, f.env, now), /seal-context/);
  for (const update of [{ NODE_OPTIONS: 'different' }, { ImageVersion: 'new' }]) {
    assert.notEqual(captureCiInputs(f.root, 'policy.json', { ...f.env, ...update }).inputDigest, changed.inputDigest);
  }
  assert.throws(() => captureCiInputs(f.root, 'policy.json', { ...f.env, RUNNER_ENVIRONMENT: 'self-hosted' }), /runner-context/);
  assert.throws(() => sealCiEvidence(f.current, f.current, { ...f.env, GITHUB_EVENT_NAME: 'pull_request' }), /seal-context/);
  writeFileSync(join(f.root, 'policy.json'), JSON.stringify({ ...policy(), maxAgeSeconds: 10 }));
  assert.throws(() => captureCiInputs(f.root, 'policy.json', f.env), /uncommitted-policy|dirty-source/);
});
test('newer failed or pending runs cannot be hidden behind an older successful run', t => {
  const f = fixture(t);
  f.data.runs = { total_count: 2, workflow_runs: [f.run, { ...f.run, id: 101, conclusion: 'failure' }] };
  assert.throws(() => lookupCiEvidence(f.current, f.api, now), /run-not-reusable/);
  f.data.runs.workflow_runs[1] = { ...f.run, id: 101, status: 'in_progress', conclusion: null };
  assert.throws(() => lookupCiEvidence(f.current, f.api, now), /run-not-reusable/);
});
test('fork, wrong workflow, stale run, changed protected tip, skipped step and oversized evidence fail closed', t => {
  const f = fixture(t), baseline = structuredClone(f.data);
  const cases = [
    d => { d.branch.protected = false; }, d => { d.branch.commit.sha = 'a'.repeat(40); },
    d => { d.runs.workflow_runs[0].head_repository.id = 999; },
    d => { d.runs.workflow_runs[0].event = 'pull_request'; },
    d => { d.runs.workflow_runs[0].path = '.github/workflows/other.yml'; },
    d => { d.runs.workflow_runs[0].run_started_at = new Date(now - 3600001).toISOString(); },
    d => { d.jobs.jobs[0].steps[0].conclusion = 'skipped'; },
    d => { d.jobs.jobs.push(d.jobs.jobs[0]); d.jobs.total_count++; },
    d => { d.artifacts.artifacts[0].expired = true; },
    d => { d.artifacts.artifacts[0].size_in_bytes = 65537; },
    d => { d.artifacts.artifacts[0].workflow_run.head_repository_id = 999; },
    d => { d.artifacts.artifacts[0].digest = ''; },
    d => { d.runs.total_count = 11; },
  ];
  for (const mutate of cases) {
    Object.assign(f.data, structuredClone(baseline)); mutate(f.data);
    assert.throws(() => lookupCiEvidence(f.current, f.api, now), /blocked-ci-evidence/);
  }
});
test('fresh provider reobservation rejects attempt/artifact drift and tampered or partial receipts', t => {
  const f = fixture(t), lookup = lookupCiEvidence(f.current, f.api, now);
  f.data.artifacts.artifacts[0].id++;
  assert.throws(() => verifyCiEvidence(f.evidence, f.current, lookup, f.api, now), /provider-drift/);
  f.data.artifacts.artifacts[0].id--;
  for (const update of [{ authority: true }, { runAttempt: 2 }, { inputDigest: 'e'.repeat(64) },
    { command: ['true'] }, { input: { ...f.current.input, node: 'different' } }, { extra: true }]) {
    assert.throws(() => verifyCiEvidence({ ...f.evidence, ...update }, f.current, lookup, f.api, now), /evidence-binding/);
  }
  f.data.runs.workflow_runs[0].run_attempt = 2;
  assert.throws(() => verifyCiEvidence(f.evidence, f.current, lookup, f.api, now), /job-not-passed/);
});
test('policy and CLI accept only bounded explicit inputs', () => {
  assert.deepEqual(validateCiEvidencePolicy(policy()), policy());
  for (const update of [{ maxAgeSeconds: 86401 }, { environment: ['X', 'X'] }, { workflow: '../other.yml' },
    { dependencies: [{ id: 'source', repository: 'github.com/o/r', path: '../d' }] }]) {
    assert.throws(() => validateCiEvidencePolicy({ ...policy(), ...update }), /policy/);
  }
  assert.deepEqual(ciEvidenceArguments(['lookup', '--policy=p', '--output=o']), { mode: 'lookup', policy: 'p', output: 'o' });
  for (const args of [['lookup'], ['lookup', '--policy=p', '--output=o', '--output=x'], ['verify', '--execute=true']])
    assert.throws(() => ciEvidenceArguments(args), /arguments/);
});
test('input misses identify bounded fields without values or provider reads', t => {
  for (const make of [fixture, treeFixture]) {
    const f = make(t), lookup = lookupCiEvidence(f.current, f.api, now);
    const evidence = structuredClone(f.evidence);
    evidence.input.node = 'private-tool-value';
    evidence.input.runner.ImageVersion = 'private-runner-value';
    evidence.input.environmentDigest = 'private-environment-value';
    evidence.input.sources[1].revision = 'e'.repeat(40);
    evidence.inputDigest = governanceDigest(evidence.input);
    let calls = 0;
    assert.throws(() => verifyCiEvidence(evidence, f.current, lookup, () => { calls++; assert.fail('unexpected provider read'); }, now), error => {
      assert.equal(error.message, 'blocked-ci-evidence:evidence-binding:input.sources,input.node,input.runner,input.environmentDigest');
      assert.equal(error.message.includes('private-'), false);
      return true;
    });
    assert.equal(calls, 0);
    const malformed = structuredClone(f.evidence);
    malformed.input['private-key'] = 'private-value';
    assert.throws(() => verifyCiEvidence(malformed, f.current, lookup, f.api, now), /^Error: blocked-ci-evidence:evidence-binding:input.shape$/);
  }
});
test('local receipt failures spend no provider calls; eligible receipts still reobserve', t => {
  const f = fixture(t), lookup = lookupCiEvidence(f.current, f.api, now);
  for (const update of [{ authority: true }, { input: null }, { inputDigest: 'e'.repeat(64) },
    { command: ['private-command'] }, { sealedAt: new Date(now + 1).toISOString() }]) {
    let calls = 0;
    assert.throws(() => verifyCiEvidence({ ...f.evidence, ...update }, f.current, lookup,
      () => { calls++; assert.fail('unexpected provider read'); }, now), /evidence-binding/);
    assert.equal(calls, 0);
  }
  let calls = 0;
  assert.equal(verifyCiEvidence(f.evidence, f.current, lookup, endpoint => { calls++; return f.api(endpoint); }, now).reused, true);
  assert.equal(calls, 4);
  f.data.branch.protected = false;
  assert.throws(() => verifyCiEvidence(f.evidence, f.current, lookup, f.api, now), /blocked-ci-evidence/);
});
test('the real CLI falls back without leaking input or contacting a provider outside CI', t => {
  const f = fixture(t), output = join(f.root, 'fallback.json');
  const stdout = execFileSync(process.execPath, [fileURLToPath(new URL('../bin/agentic-os-ci-evidence.mjs', import.meta.url)),
    'lookup', '--policy=policy.json', `--output=${output}`], { cwd: f.root, encoding: 'utf8',
    env: { ...process.env, GITHUB_ACTIONS: 'false', NODE_OPTIONS: '', GH_TOKEN: 'do-not-print' } });
  const result = JSON.parse(readFileSync(output, 'utf8'));
  assert.equal(result.reused, false); assert.equal(result.authority, false);
  assert.equal(result.reason, 'blocked-ci-evidence:runner-context');
  assert.equal(stdout.includes('do-not-print'), false);
});

test('repository workflows avoid billable artifact storage, caches and nonstandard runners', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const workflows = readdirSync(join(root, '.github/workflows')).filter(path => path.endsWith('.yml'));
  assert.ok(workflows.length > 0);
  for (const path of workflows) {
    const source = readFileSync(join(root, '.github/workflows', path), 'utf8');
    assert.doesNotMatch(source, /\buses:\s*actions\/(?:upload|download)-artifact@/u, path);
    assert.doesNotMatch(source, /\buses:\s*actions\/cache@|\bcache:\s*(?:npm|yarn|pnpm)\b/u, path);
    for (const [, runner] of source.matchAll(/^\s*runs-on:\s*(.+)$/gmu))
      assert.equal(runner.trim(), 'ubuntu-latest', path);
  }
});

function treeFixture(t) {
  const f = fixture(t, { ...policy(), schema: 'agentic-os/ci-evidence-policy/v2', reuse: 'merged-pr-tree' });
  const base = 'a'.repeat(40), head = 'b'.repeat(40), tested = 'c'.repeat(40);
  f.pull = { number: 10, merged: true, state: 'closed', merged_at: new Date(now - 500).toISOString(),
    merge_commit_sha: f.env.GITHUB_SHA, base: { ref: 'main', sha: base, repo: { id: 7, full_name: 'owner/app' } },
    head: { ref: 'agent/test', sha: head, repo: { id: 7, full_name: 'owner/app' } } };
  Object.assign(f.run, { event: 'pull_request', head_sha: head, head_branch: 'agent/test' });
  f.job.head_sha = head; f.artifact.name = evidenceArtifactName(100, 1, f.current.policy); f.artifact.workflow_run.head_sha = head;
  const producer = structuredClone(f.current); producer.input.sources[0].revision = tested;
  producer.inputDigest = governanceDigest(producer.input);
  f.evidence = sealCiEvidence(producer, producer, { ...f.env, GITHUB_EVENT_NAME: 'pull_request',
    GITHUB_REF: 'refs/pull/10/merge', GITHUB_WORKFLOW_REF: 'owner/app/.github/workflows/integration.yml@refs/pull/10/merge' }, now - 2000);
  f.commit = { sha: tested, tree: { sha: producer.input.sources[0].tree }, parents: [{ sha: base }, { sha: head }] };
  const original = f.api;
  f.api = endpoint => endpoint.includes('/git/commits/') ? structuredClone(f.commit)
    : endpoint.endsWith('/pulls?per_page=10') ? [structuredClone(f.pull)]
    : endpoint.endsWith('/pulls/10') ? structuredClone(f.pull) : original(endpoint);
  return f;
}
test('explicit tree policy joins the merged PR and tested merge tree across distinct revisions', t => {
  const f = treeFixture(t), lookup = lookupCiEvidence(f.current, f.api, now);
  const result = verifyCiEvidence(f.evidence, f.current, lookup, f.api, now);
  assert.equal(result.reused, true); assert.equal(result.basis, 'merged-pr-tree');
  assert.notEqual(result.source.revision, result.target.revision);
  assert.equal(result.source.tree, result.target.tree); assert.equal(result.authority, false);
  const observation = validationObservation(recordCiStageReuse(f.root, [{ id: 'native-source-check' }], result));
  assert.equal(observation.stages[0].status, 'reused'); assert.equal(observation.resources.cpuMs, null);
  assert.equal(observation.resources.coverage.expectedStages, 0); assert.equal(observation.reuseEvidence.runId, 100);
  assert.throws(() => recordCiStageReuse(f.root, [{ id: 'native-source-check' }], { ...result, reused: false }), /blocked-ci-stage/);
  assert.equal(captureCiInputs(f.root, 'policy.json', { ...f.env, GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/10/merge' }).inputDigest, f.current.inputDigest);
  assert.throws(() => captureCiInputs(f.root, 'policy.json', { ...f.env, GITHUB_EVENT_NAME: 'pull_request_target', GITHUB_REF: 'refs/pull/10/merge' }), /runner-context/);
});
test('tree reuse rejects foreign or ambiguous merges, altered parentage, inputs and newer failed runs', t => {
  const f = treeFixture(t), baseline = { pull: structuredClone(f.pull), commit: structuredClone(f.commit), data: structuredClone(f.data) };
  for (const mutate of [
    () => { f.pull.merged = false; }, () => { f.pull.merge_commit_sha = 'f'.repeat(40); },
    () => { f.pull.head.repo.id = 999; }, () => { f.pull.base.ref = 'other'; },
    () => { f.commit.tree.sha = 'e'.repeat(40); }, () => { f.commit.parents.reverse(); },
    () => { f.data.runs.workflow_runs[0].conclusion = 'failure'; },
  ]) {
    f.pull = structuredClone(baseline.pull); f.commit = structuredClone(baseline.commit); Object.assign(f.data, structuredClone(baseline.data));
    mutate(); assert.throws(() => { const l = lookupCiEvidence(f.current, f.api, now); verifyCiEvidence(f.evidence, f.current, l, f.api, now); }, /blocked-ci-evidence/);
  }
  f.pull = baseline.pull; f.commit = baseline.commit; Object.assign(f.data, baseline.data);
  const lookup = lookupCiEvidence(f.current, f.api, now);
  for (const mutate of [i => { i.sources[0].tree = 'd'.repeat(40); }, i => { i.sources[1].revision = 'e'.repeat(40); },
    i => { i.environmentDigest = 'e'.repeat(64); }, i => { i.runner.ImageVersion = 'other'; }, i => { i.sources[0].revision = '../wrong'; }]) {
    const e = structuredClone(f.evidence); mutate(e.input); e.inputDigest = governanceDigest(e.input);
    assert.throws(() => verifyCiEvidence(e, f.current, lookup, f.api, now), /blocked-ci-evidence/);
  }
});

function testedTreeFixture(t) {
  const f = treeFixture(t), before = 'a'.repeat(40), event = join(f.root, '..', 'event.json');
  const env = { ...f.env, GITHUB_EVENT_PATH: event }, target = { workflow: policy().workflow, job: 'Integration Gate', step: 'Check source' };
  const push = { before, after: env.GITHUB_SHA, forced: false }, write = value => writeFileSync(event, JSON.stringify(value));
  write(push);
  const current = captureTestedTree(f.root, target, env), { tree } = current.input.sources[0];
  const records = { head: { sha: f.pull.head.sha, tree: { sha: tree } }, history: { status: 'behind', merge_base_commit: { sha: before } } };
  const calls = [], api = endpoint => { calls.push(endpoint);
    return endpoint.includes('/git/commits/') ? structuredClone(records.head)
      : endpoint.includes('/compare/') ? structuredClone(records.history) : f.api(endpoint); };
  return { ...f, f, env, target, push, write, current, tree, before, records, calls, api };
}
test('main relies on its merged pull request when Git shows the same content', t => {
  const f = testedTreeFixture(t), result = lookupTestedTree(f.current, f.api, now);
  assert.equal(result.reused, true); assert.equal(result.authority, false);
  assert.equal(result.tree, f.tree); assert.equal(result.pull, 10); assert.equal(result.runId, 100);
  assert.equal(result.runUrl, 'https://github.com/owner/app/actions/runs/100');
  assert.ok(f.calls.length <= 7, `${f.calls.length} provider reads`);
  assert.equal(f.calls.some(endpoint => endpoint.includes('/artifacts')), false, 'no uploaded file is involved');
});
test('main runs its own tests whenever the content, history or passed check is in doubt', t => {
  const f = testedTreeFixture(t), saved = structuredClone({ records: f.records, pull: f.pull, data: f.data }), step = () => f.data.jobs.jobs[0].steps[0];
  const cases = { 'different content': [() => { f.records.head.tree.sha = 'e'.repeat(40); }, /tree-differs/],
    'main moved past the tested base': [() => { f.records.history = { status: 'diverged', merge_base_commit: { sha: 'f'.repeat(40) } }; }, /previous-main-not-tested/],
    'previous main is only claimed': [() => { f.records.history.merge_base_commit.sha = 'f'.repeat(40); }, /previous-main-not-tested/],
    'a direct push': [() => { f.pull.merged = false; }, /merged-pull/],
    'a fork': [() => { f.pull.head.repo.id = 999; }, /merged-pull/],
    'a failed run': [() => { f.data.runs.workflow_runs[0].conclusion = 'failure'; }, /run-not-reusable/],
    'an unfinished run': [() => { Object.assign(f.data.runs.workflow_runs[0], { status: 'in_progress', conclusion: null }); }, /run-not-reusable/],
    'a day-old run': [() => { f.data.runs.workflow_runs[0].run_started_at = new Date(now - 86_400_001).toISOString(); }, /run-not-reusable/],
    'a failed job': [() => { f.data.jobs.jobs[0].conclusion = 'failure'; }, /job-not-passed/],
    'tests the pull request itself skipped': [() => { step().conclusion = 'skipped'; }, /job-not-passed/],
    'a renamed test step': [() => { step().name = 'Another step'; }, /job-not-passed/],
    'unprotected main': [() => { f.data.branch.protected = false; }, /protected-tip/] };
  for (const [name, [mutate, reason]] of Object.entries(cases)) {
    Object.assign(f.records, structuredClone(saved.records)); Object.assign(f.pull, structuredClone(saved.pull)); Object.assign(f.data, structuredClone(saved.data));
    mutate(); assert.throws(() => lookupTestedTree(f.current, f.api, now), reason, name);
  }
});
test('only an ordinary push to main can rely on a pull request test', t => {
  const f = testedTreeFixture(t), capture = env => captureTestedTree(f.root, f.target, { ...f.env, ...env });
  for (const env of [{ GITHUB_EVENT_NAME: 'pull_request' }, { GITHUB_EVENT_NAME: 'workflow_dispatch' }, { GITHUB_REF: 'refs/heads/other' },
    { GITHUB_SHA: 'f'.repeat(40) }, { GITHUB_ACTIONS: 'false' }]) assert.throws(() => capture(env), /push-context/);
  for (const change of [{ forced: true }, { forced: undefined }, { before: '0'.repeat(40) }, { before: 'main' }, { after: 'f'.repeat(40) }]) {
    f.write({ ...f.push, ...change }); assert.throws(() => capture({}), /push-context/);
  }
  f.write(f.push); writeFileSync(join(f.root, 'source.txt'), 'changed after checkout'); assert.throws(() => capture({}), /dirty-source/);
});
test('the CI job skips only its test run, and only on a proven match', t => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const job = workflow.slice(workflow.indexOf('\n  test:\n'), workflow.indexOf('\n  budgets:\n'));
  const steps = job.split(/\n      - /u).slice(1), gated = steps.filter(step => step.includes("if: ${{ !cancelled() && steps.tested.outputs.reused != 'true' }}"));
  assert.deepEqual(gated.map(step => /run: (.+)/u.exec(step)[1]), ['npm ci --ignore-scripts --no-audit --no-fund', 'npm run check:ci']);
  const lookup = steps.find(step => step.includes('id: tested'));
  assert.match(lookup, /if: github\.event_name == 'push'/u);
  const named = /--step=([^"]+)"/u.exec(lookup)[1];
  assert.equal(gated.at(-1).split('\n')[0], `name: ${named}`, 'the looked-up step must be the step that runs the tests');
  assert.equal(job.includes('continue-on-error'), false); assert.doesNotMatch(job, /: write/u);
  const f = fixture(t), output = join(f.root, '..', 'tree.json'), outputs = join(f.root, '..', 'outputs');
  execFileSync(process.execPath, [fileURLToPath(new URL('../bin/agentic-os-ci-evidence.mjs', import.meta.url)), 'tree',
    '--workflow=.github/workflows/ci.yml', '--job=test', `--step=${named}`, `--output=${output}`], { cwd: f.root,
    env: { ...process.env, ...f.env, GITHUB_ACTIONS: 'false', GITHUB_EVENT_PATH: join(f.root, 'missing.json'), GITHUB_OUTPUT: outputs, NODE_OPTIONS: '' } });
  assert.equal(JSON.parse(readFileSync(output, 'utf8')).reused, false);
  assert.match(readFileSync(outputs, 'utf8'), /^reused=false$/mu, 'an unusable lookup falls back to the tests without failing the job');
});
