/** Opt-in, protected GitHub check evidence. Never authorizes a release or caches live probes. */
import { appendFileSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { canonicalJson } from '../src/governance.mjs';
import { gh, remoteRepositoryIdentity } from '../src/github-provider.mjs';
import { hash, readGit, readRegular, safePath } from './agentic-os-test-inputs.mjs';
export const CI_EVIDENCE = 'agentic-os/protected-ci-evidence/v1';
const POLICY = 'agentic-os/ci-evidence-policy/v1', TREE_POLICY = 'agentic-os/ci-evidence-policy/v2', INPUT = 'agentic-os/ci-evidence-input/v1';
const HEX = /^[a-f0-9]{40}$/u, DIGEST = /^[a-f0-9]{64}$/u, MAX_BYTES = 65_536;
const fail = reason => { throw new Error(`blocked-ci-evidence:${reason}`); };
const treePolicy = p => p?.schema === TREE_POLICY;
const comparisonInput = (input, policy) => {
  if (!treePolicy(policy)) return input;
  if (!Array.isArray(input?.sources) || input.sources[0]?.id !== 'source' || !HEX.test(input.sources[0].revision)) fail('evidence-binding');
  return { ...input, sources: input.sources.map(s => s.id === 'source' ? { ...s, revision: null } : s) };
};
const same = (a, b) => canonicalJson(a) === canonicalJson(b);
const integer = n => Number.isSafeInteger(n) && n > 0;
const text = s => typeof s === 'string' && s.length > 0 && s.length <= 256 && !/[\x00-\x1f]/u.test(s);
const exact = (o, keys) => o && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).sort().join(',') === [...keys].sort().join(',');
const digest = o => hash(canonicalJson(o));
const json = file => JSON.parse(readRegular(dirname(resolve(file)), relative(dirname(resolve(file)), resolve(file)), MAX_BYTES).text);
function save(file, value) {
  const bytes = canonicalJson(value) + '\n';
  if (Buffer.byteLength(bytes) > MAX_BYTES) fail('record-budget');
  writeFileSync(resolve(file), bytes, { flag: 'wx', mode: 0o600 });
}
export function validateCiEvidencePolicy(p) {
  if (!exact(p, ['schema', 'repository', 'workflow', 'branch', 'job', 'step', 'command', 'dependencies', 'environment', 'maxAgeSeconds', ...(p?.schema === TREE_POLICY ? ['reuse'] : [])])
    || ![POLICY, TREE_POLICY].includes(p.schema) || treePolicy(p) && p.reuse !== 'merged-pr-tree' || !/^github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(p.repository)
    || !/^\.github\/workflows\/[A-Za-z0-9_-]+\.ya?ml$/u.test(p.workflow)
    || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/u.test(p.branch) || p.branch.includes('..')
    || !text(p.job) || !text(p.step) || !Array.isArray(p.command) || !p.command.length || p.command.length > 16
    || !p.command.every(text) || !integer(p.maxAgeSeconds) || p.maxAgeSeconds > 86_400
    || !Array.isArray(p.dependencies) || p.dependencies.length > 8
    || !Array.isArray(p.environment) || p.environment.length > 32
    || new Set(p.environment).size !== p.environment.length
    || !p.environment.every(v => /^[A-Za-z_][A-Za-z0-9_]{0,95}$/u.test(v))) fail('policy');
  const ids = new Set(['source']);
  for (const dep of p.dependencies) {
    if (!exact(dep, ['id', 'repository', 'path']) || !/^[a-z][a-z0-9-]{0,31}$/u.test(dep.id) || ids.has(dep.id)
      || !/^github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(dep.repository)
      || !/^\.\.\/[A-Za-z0-9_.-]+$/u.test(dep.path) || dep.path.endsWith('/..')) fail('dependency-policy');
    ids.add(dep.id);
  }
  return p;
}
function sourceIdentity(root, repository) {
  const origin = remoteRepositoryIdentity(readGit(root, ['config', '--get', 'remote.origin.url']).trim());
  if (origin?.repository.toLowerCase() !== repository.toLowerCase()) fail('repository');
  const revision = readGit(root, ['rev-parse', 'HEAD']).trim(), tree = readGit(root, ['rev-parse', 'HEAD^{tree}']).trim();
  if (!HEX.test(revision) || !HEX.test(tree) || readGit(root, ['diff', '--name-only', '-z', 'HEAD', '--'])) fail('dirty-source');
  return { repository, revision, tree };
}
export function captureCiInputs(root, policyFile, environment = process.env) {
  root = realpathSync(root); const rel = safePath(relative(root, resolve(root, policyFile)));
  const file = readRegular(root, rel, MAX_BYTES), policy = validateCiEvidencePolicy(JSON.parse(file.text));
  if (readGit(root, ['show', `HEAD:${rel}`]) !== file.text) fail('uncommitted-policy');
  const sources = [{ id: 'source', ...sourceIdentity(root, policy.repository) },
    ...policy.dependencies.map(d => ({ id: d.id, ...sourceIdentity(resolve(root, d.path), d.repository) }))];
  if (environment.GITHUB_ACTIONS !== 'true' || environment.GITHUB_SERVER_URL !== 'https://github.com'
    || environment.GITHUB_REPOSITORY !== policy.repository.slice(11)
    || environment.GITHUB_SHA !== sources[0].revision
    || !(environment.GITHUB_REF === `refs/heads/${policy.branch}`
      || treePolicy(policy) && environment.GITHUB_EVENT_NAME === 'pull_request' && /^refs\/pull\/[1-9][0-9]*\/merge$/u.test(environment.GITHUB_REF))
    || environment.RUNNER_ENVIRONMENT !== 'github-hosted'
    || !['ImageOS', 'ImageVersion', 'RUNNER_OS', 'RUNNER_ARCH'].every(k => text(environment[k]))) fail('runner-context');
  const facts = Object.fromEntries(['ImageOS', 'ImageVersion', 'RUNNER_OS', 'RUNNER_ARCH'].map(k => [k, environment[k]]));
  const input = { schema: INPUT, policyDigest: file.digest, sources, node: process.version,
    platform: process.platform, arch: process.arch, runner: facts,
    ownerDigest: hash(readFileSync(fileURLToPath(import.meta.url))),
    environmentDigest: digest(policy.environment.map(k => [k, environment[k] ?? null])) };
  return { policy, input, inputDigest: digest(input) };
}
export function sealCiEvidence(before, current, environment = process.env, now = Date.now()) {
  const eventAllowed = environment.GITHUB_EVENT_NAME === 'push' && environment.GITHUB_REF === `refs/heads/${current.policy.branch}`
    || treePolicy(current.policy) && environment.GITHUB_EVENT_NAME === 'pull_request' && /^refs\/pull\/[1-9][0-9]*\/merge$/u.test(environment.GITHUB_REF);
  if (!same(before, current) || !eventAllowed
    || environment.GITHUB_WORKFLOW_REF !== `${current.policy.repository.slice(11)}/${current.policy.workflow}@${environment.GITHUB_REF}`
    || !integer(Number(environment.GITHUB_RUN_ID)) || !integer(Number(environment.GITHUB_RUN_ATTEMPT))) fail('seal-context');
  return { schema: CI_EVIDENCE, authority: false, input: current.input, inputDigest: current.inputDigest,
    runId: Number(environment.GITHUB_RUN_ID), runAttempt: Number(environment.GITHUB_RUN_ATTEMPT),
    workflow: current.policy.workflow, job: current.policy.job, step: current.policy.step,
    command: current.policy.command, sealedAt: new Date(now).toISOString() };
}
function runBinding(run, policy, current, now, pull = null) {
  const repo = policy.repository.slice(11);
  if (!integer(run?.id) || !integer(run.run_attempt) || !integer(run.workflow_id)
    || run.repository?.full_name !== repo || run.head_repository?.full_name !== repo
    || run.repository?.id !== run.head_repository?.id || !integer(run.repository.id)
    || run.head_sha !== (pull?.head ?? current.input.sources[0].revision) || run.head_branch !== (pull?.branch ?? policy.branch)
    || run.event !== (pull ? 'pull_request' : 'push') || run.path !== policy.workflow || run.status !== 'completed' || run.conclusion !== 'success'
    || !Number.isFinite(Date.parse(run.run_started_at)) || !Number.isFinite(Date.parse(run.updated_at))
    || Date.parse(run.updated_at) > now || now - Date.parse(run.run_started_at) > policy.maxAgeSeconds * 1000
    || run.html_url !== `https://github.com/${repo}/actions/runs/${run.id}`) fail('run-not-reusable');
  return run;
}
function items(payload, key, limit) {
  if (!integer(payload?.total_count) || payload.total_count > limit || !Array.isArray(payload[key])
    || payload[key].length !== payload.total_count) fail(`${key}-inventory`);
  return payload[key];
}
function artifactBinding(artifact, run, name) {
  if (!integer(artifact?.id) || artifact.name !== name || artifact.expired !== false
    || !integer(artifact.size_in_bytes) || artifact.size_in_bytes > MAX_BYTES
    || !/^sha256:[a-f0-9]{64}$/u.test(artifact.digest ?? '')
    || artifact.workflow_run?.id !== run.id || artifact.workflow_run?.head_sha !== run.head_sha
    || artifact.workflow_run?.repository_id !== run.repository.id
    || artifact.workflow_run?.head_repository_id !== run.repository.id) fail('artifact-binding');
  return artifact;
}
export function evidenceArtifactName(runId, attempt, policy) { return `agentic-os-ci-${treePolicy(policy ?? {}) ? 'source-' : ''}evidence-${runId}-${attempt}`; }
function mergedPull(current, api) {
  const { policy, input } = current, repo = policy.repository.slice(11), revision = input.sources[0].revision;
  const values = api(`repos/${repo}/commits/${revision}/pulls?per_page=10`);
  if (!Array.isArray(values) || !values.length || values.length >= 10) fail('pull-inventory');
  const matches = values.filter(p => p.merge_commit_sha === revision && p.merged_at);
  if (matches.length !== 1 || !integer(matches[0].number)) fail('merged-pull');
  const p = api(`repos/${repo}/pulls/${matches[0].number}`);
  if (p.number !== matches[0].number || p.merged !== true || p.state !== 'closed' || p.merge_commit_sha !== revision
    || p.base?.ref !== policy.branch || p.base.repo?.full_name !== repo || p.head?.repo?.full_name !== repo
    || !integer(p.base.repo.id) || p.base.repo.id !== p.head.repo.id
    || !HEX.test(p.base.sha) || !HEX.test(p.head.sha) || !text(p.head.ref)) fail('merged-pull');
  return { number: p.number, base: p.base.sha, head: p.head.sha, branch: p.head.ref, merge: revision, repositoryId: p.base.repo.id };
}
function passedCheck(current, api, now) {
  const { policy } = current, repo = policy.repository.slice(11), base = `repos/${repo}`;
  const branch = api(`${base}/branches/${encodeURIComponent(policy.branch)}`);
  if (branch?.protected !== true || branch.commit?.sha !== current.input.sources[0].revision) fail('protected-tip');
  const pull = treePolicy(policy) ? mergedPull(current, api) : null;
  const payload = api(`${base}/actions/workflows/${encodeURIComponent(policy.workflow.split('/').at(-1))}/runs?head_sha=${pull?.head ?? current.input.sources[0].revision}&event=${pull ? 'pull_request' : 'push'}&per_page=10`);
  const runs = items(payload, 'workflow_runs', 10).sort((a, b) => b.id - a.id);
  // Never select an older pass behind a newer pending, failed or cancelled run.
  const run = runBinding(runs[0], policy, current, now, pull);
  if (pull && run.repository.id !== pull.repositoryId) fail('pull-repository');
  const jobs = items(api(`${base}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`), 'jobs', 100);
  const selected = jobs.filter(j => j.name === policy.job);
  if (selected.length !== 1) fail('job-identity');
  const job = selected[0], steps = job.steps?.filter(s => s.name === policy.step);
  if (!integer(job.id) || job.run_id !== run.id || job.head_sha !== run.head_sha || job.run_attempt !== run.run_attempt
    || job.status !== 'completed' || job.conclusion !== 'success' || steps?.length !== 1
    || steps[0].status !== 'completed' || steps[0].conclusion !== 'success') fail('job-not-passed');
  return { pull, run, job };
}
/** Provider must be a current authenticated GitHub API reader; local receipts alone never qualify. */
export function lookupCiEvidence(current, api, now = Date.now()) {
  const { policy } = current, base = `repos/${policy.repository.slice(11)}`;
  const { pull, run, job } = passedCheck(current, api, now);
  const name = evidenceArtifactName(run.id, run.run_attempt, policy);
  const artifacts = items(api(`${base}/actions/runs/${run.id}/artifacts?per_page=100`), 'artifacts', 100)
    .filter(a => a.name === name);
  if (artifacts.length !== 1) fail('artifact-identity');
  const artifact = artifactBinding(artifacts[0], run, name);
  return { schema: 'agentic-os/ci-evidence-lookup/v1', authority: false,
    inputDigest: current.inputDigest, ...(pull ? { pull } : {}), runId: run.id, runAttempt: run.run_attempt,
    runUrl: run.html_url, workflowId: run.workflow_id, jobId: job.id, artifactId: artifact.id,
    artifactName: name, artifactDigest: artifact.digest, observedAt: new Date(now).toISOString() };
}
/** The pushed main commit, its content and the main revision it replaced. */
export function captureTestedTree(root, { workflow, job, step }, environment = process.env) {
  const repository = `github.com/${environment.GITHUB_REPOSITORY}`, bytes = readFileSync(environment.GITHUB_EVENT_PATH ?? '');
  const event = bytes.length <= 512_000 ? JSON.parse(bytes) : null;
  const source = { id: 'source', ...sourceIdentity(root, repository) };
  if (environment.GITHUB_ACTIONS !== 'true' || environment.GITHUB_SERVER_URL !== 'https://github.com'
    || environment.GITHUB_EVENT_NAME !== 'push' || environment.GITHUB_REF !== 'refs/heads/main'
    || environment.GITHUB_SHA !== source.revision || event?.after !== source.revision || event.forced !== false
    || !HEX.test(event.before) || /^0+$/u.test(event.before)) fail('push-context');
  return { before: event.before, input: { sources: [source] },
    policy: { schema: TREE_POLICY, repository, workflow, branch: 'main', job, step, maxAgeSeconds: 86_400 } };
}
/**
 * Main can rely on its merged pull request's check when both hold the same Git tree. The previous main must already
 * be in that pull request, so the merge GitHub tested had this tree too. No artifact is needed: Git identifies the
 * content, and GitHub's own run, job and step records show that it passed.
 */
export function lookupTestedTree(current, api, now = Date.now()) {
  const { pull, run, job } = passedCheck(current, api, now), base = `repos/${current.policy.repository.slice(11)}`;
  const { revision, tree } = current.input.sources[0], head = api(`${base}/git/commits/${pull.head}`);
  if (head?.sha !== pull.head || head.tree?.sha !== tree) fail('tree-differs');
  const history = api(`${base}/compare/${pull.head}...${current.before}`);
  if (history?.status !== 'behind' || history.merge_base_commit?.sha !== current.before) fail('previous-main-not-tested');
  return { schema: 'agentic-os/ci-tested-tree/v1', authority: false, reused: true, revision, tree, pull: pull.number,
    head: pull.head, runUrl: run.html_url, runId: run.id, runAttempt: run.run_attempt, jobId: job.id,
    observedAt: new Date(now).toISOString() };
}
export function verifyCiEvidence(evidence, current, previousLookup, api, now = Date.now()) {
  if (!exact(evidence, ['schema', 'authority', 'input', 'inputDigest', 'runId', 'runAttempt', 'workflow', 'job', 'step', 'command', 'sealedAt'])
    || evidence.schema !== CI_EVIDENCE || evidence.authority !== false) fail('evidence-binding:shape');
  const actual = comparisonInput(evidence.input, current.policy), expected = comparisonInput(current.input, current.policy);
  const mismatches = Object.keys(expected).filter(key => !same(actual?.[key] ?? null, expected[key])).map(key => `input.${key}`);
  if (!same(actual, expected)) fail(`evidence-binding:${mismatches.join(',') || 'input.shape'}`);
  if (digest(evidence.input) !== evidence.inputDigest || !DIGEST.test(evidence.inputDigest)
    || !treePolicy(current.policy) && evidence.inputDigest !== current.inputDigest
    || evidence.runId !== previousLookup?.runId || evidence.runAttempt !== previousLookup?.runAttempt
    || evidence.workflow !== current.policy.workflow || evidence.job !== current.policy.job
    || evidence.step !== current.policy.step || !same(evidence.command, current.policy.command)
    || !Number.isFinite(Date.parse(evidence.sealedAt)) || Date.parse(evidence.sealedAt) > now
    || now - Date.parse(evidence.sealedAt) > current.policy.maxAgeSeconds * 1000) fail('evidence-binding');
  const observed = lookupCiEvidence(current, api, now);
  const binding = value => ({ ...value, observedAt: null });
  if (!same(binding(observed), binding(previousLookup))) fail('provider-drift');
  if (treePolicy(current.policy)) {
    const source = evidence.input.sources[0], commit = api(`repos/${current.policy.repository.slice(11)}/git/commits/${source.revision}`);
    if (commit?.sha !== source.revision || commit.tree?.sha !== source.tree
      || !same(commit.parents?.map(p => p.sha), [observed.pull.base, observed.pull.head])) fail('tested-merge-binding');
  }
  return { schema: 'agentic-os/ci-evidence-reuse/v1', authority: false, reused: true,
    ...(treePolicy(current.policy) ? { source: evidence.input.sources[0], target: current.input.sources[0],
      basis: 'merged-pr-tree', evidenceInputDigest: evidence.inputDigest } : {}),
    inputDigest: current.inputDigest, runUrl: observed.runUrl, runId: observed.runId,
    runAttempt: observed.runAttempt, artifactId: observed.artifactId, artifactDigest: observed.artifactDigest,
    command: current.policy.command, observedAt: observed.observedAt };
}
function provider(root) {
  const deadline = Date.now() + 30_000; let calls = 0;
  return endpoint => {
    const remaining = deadline - Date.now();
    if (++calls > 12 || remaining <= 0) fail('provider-budget');
    const value = gh(['api', endpoint, '--hostname', 'github.com'], { cwd: root, timeoutMs: Math.min(10_000, remaining) });
    if (value === null || Buffer.byteLength(JSON.stringify(value)) > 512_000) fail('provider-unavailable');
    return value;
  };
}
export function ciEvidenceArguments(argv) {
  const [mode, ...flags] = argv, options = {}, required = { capture: ['policy', 'output'], seal: ['policy', 'before', 'output'],
    lookup: ['policy', 'output'], verify: ['policy', 'lookup', 'evidence', 'output'],
    tree: ['workflow', 'job', 'step', 'output'] }[mode];
  if (!required) fail('arguments');
  for (const flag of flags) {
    const m = /^--([a-z]+)=(.+)$/u.exec(flag);
    if (!m || !required.includes(m[1]) || Object.hasOwn(options, m[1])) fail('arguments');
    options[m[1]] = m[2];
  }
  if (required.some(k => !options[k])) fail('arguments');
  return { mode, ...options };
}
export function runCiEvidence(argv, environment = process.env) {
  const options = ciEvidenceArguments(argv), root = realpathSync(process.cwd());
  let result;
  try {
    const current = options.mode === 'tree' ? captureTestedTree(root, options, environment)
      : captureCiInputs(root, options.policy, environment);
    if (options.mode === 'tree') result = lookupTestedTree(current, provider(root));
    if (options.mode === 'capture') result = current;
    if (options.mode === 'seal') result = sealCiEvidence(json(options.before), current, environment);
    if (options.mode === 'lookup') result = lookupCiEvidence(current, provider(root));
    if (options.mode === 'verify') result = verifyCiEvidence(json(options.evidence), current, json(options.lookup), provider(root));
  } catch (error) {
    if (!['lookup', 'verify', 'tree'].includes(options.mode)) throw error;
    result = { schema: 'agentic-os/ci-evidence-reuse/v1', authority: false, reused: false,
      reason: String(error.message).startsWith('blocked-ci-evidence:') ? error.message : 'blocked-ci-evidence:unavailable' };
  }
  save(options.output, result);
  if (environment.GITHUB_OUTPUT) appendFileSync(environment.GITHUB_OUTPUT,
    `reused=${result.reused === true}\navailable=${Boolean(result.artifactName)}\n`
    + (result.artifactName ? `run-id=${result.runId}\nartifact-name=${result.artifactName}\n` : ''));
  console.log(canonicalJson(result));
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { runCiEvidence(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
