import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { put } from '../src/lane-records.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { runSourcePromotion, sourcePromotionChecks, validateSourcePromotionPlan,
  sourcePromotionCheckProgress, sourcePromotionOrdering, SOURCE_PROMOTION_SCHEMA }
from '../bin/agentic-os-release-common-complete.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { loopbackReviewUrl, prepareReviewPreview, verifyReviewPreview } from '../lib/review-preview.mjs';


const sha = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const required = ['test', 'budgets'];
const run = (name, id, conclusion, started) => ({ name, id, app: { slug: 'github-actions', id: 15368 },
  status: conclusion === null ? 'in_progress' : 'completed', conclusion, started_at: started,
  completed_at: conclusion === null ? null : started });

test('source promotion accepts only newest complete successful required runs', () => {
  const checks = [run('test', 1, 'success', '2026-10-05T10:00:00Z'),
    run('test', 2, null, '2026-10-05T11:00:00Z'), run('budgets', 3, 'success', '2026-10-05T10:30:00Z')];
  assert.throws(() => sourcePromotionChecks(checks, required), /test is pending/u);
  checks[1] = run('test', 2, 'failure', '2026-10-05T11:00:00Z');
  assert.throws(() => sourcePromotionChecks(checks, required), /test is failed/u);
  checks[1] = run('test', 2, 'success', '2026-10-05T11:00:00Z');
  assert.deepEqual(sourcePromotionChecks(checks, required).map(({ name }) => name), ['budgets', 'test']);
});

test('source promotion plan digest binds repo, source, base and required policy', () => {
  const core = { schema: SOURCE_PROMOTION_SCHEMA, repository: 'owner/repo', ref: 'agent/device/task',
    pr: 7, head: 'a'.repeat(40), base: 'b'.repeat(40), profileDigest: 'c'.repeat(64), authorityClass: 'docs-only',
    requiredChecks: ['budgets', 'test'], checks: [], mode: 'direct', ordering: null,
    method: 'squash', createdAt: 1, expiresAt: 300001 };
  const plan = { ...core, digest: sha(core) };
  assert.equal(validateSourcePromotionPlan(plan, { repository: core.repository, ref: core.ref,
    head: core.head, base: core.base, profileDigest: core.profileDigest, requiredChecks: ['test', 'budgets'] }), plan);
  assert.throws(() => validateSourcePromotionPlan({ ...plan, base: 'd'.repeat(40) }, {
    repository: core.repository, ref: core.ref, head: core.head, base: core.base,
    profileDigest: core.profileDigest, requiredChecks: required,
  }), /plan does not match/u);
});

test('source promotion admits only monotonic exact check progress under observed auto-merge protection', () => {
  const planned = [{ name: 'test', id: 4, status: 'in_progress', conclusion: null,
    startedAt: '2026-10-05T10:00:00Z', completedAt: null }];
  const completed = [{ ...planned[0], status: 'completed', conclusion: 'success',
    completedAt: '2026-10-05T10:01:00Z' }];
  assert.deepEqual(sourcePromotionCheckProgress(planned, completed), completed);
  const queued = [{ ...planned[0], status: 'queued', startedAt: null }];
  assert.equal(sourcePromotionCheckProgress(queued, [completed[0]]).length, 1);
  assert.throws(() => sourcePromotionCheckProgress(planned, [{ ...completed[0], id: 5 }]), /identity or progress changed/u);
  const profile = { repository: 'github.com/owner/repo', requiredChecks: ['test'] };
  const observation = { available: true, identityBound: true, repo: profile.repository,
    observationErrors: [], autoMerge: true, strict: true, requiredChecks: ['test'],
    blockingObservationErrors: [], effectiveMergeMethods: ['squash'], handoffPolicySatisfied: true,
    pullRequestRequired: true, pullRequestPolicySatisfied: true, policy: { mergeQueueRequired: false },
    queueEnabled: false, queuePolicySatisfied: false, mergeGroupSupported: null };
  assert.equal(sourcePromotionOrdering(observation, profile).mode, 'fresh-base');
  assert.throws(() => sourcePromotionOrdering({ ...observation, strict: false }, profile), /fresh-base or tested queue/u);
  const queueProfile = { ...profile, capabilities: ['tested-protected-ordering:merge-queue'] };
  const queueOrdering = sourcePromotionOrdering({ ...observation, strict: false, policy: { mergeQueueRequired: true },
    effectiveMergeMethods: ['squash'], queueEnabled: true, queuePolicySatisfied: true, mergeGroupSupported: true,
    queueRuleset: { rules: [{ type: 'merge_queue', parameters: { merge_method: 'REBASE' } }] } }, queueProfile);
  assert.equal(queueOrdering.mode, 'merge-queue'); assert.equal(queueOrdering.mergeMethod, 'rebase');
});

test('release-common exposes only explicit plan and confirmed apply grammars', () => {
  assert.equal(validateCommandArguments('release-common', ['promote', 'plan', '--ref=agent/device/task']), null);
  assert.equal(validateCommandArguments('release-common', ['promote', 'apply', '--plan=p', '--authorize=sha256:x']), null);
  assert.match(validateCommandArguments('release-common', ['promote', 'apply', '--plan=p']), /missing --authorize/u);
  assert.match(validateCommandArguments('release-common', ['promote', 'apply', '--plan=p', '--authorize=x', '--admin']), /unknown/u);
});

test('source promotion applies one exact, protected merge only after current required checks pass', async (t) => {
  const parent = mkdtempSync(join(tmpdir(), 'aos-source-promotion-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = join(parent, 'repo'), ref = 'agent/test-device/source-promotion';
  mkdirSync(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const profile = createRepositoryProfile({ repository: 'github.com/owner/repo',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    requiredChecks: ['budgets', 'test'], cleanup: { localBranch: 'retain', remoteBranch: 'retain',
      remoteTrackingRef: 'retain', unreachableObjects: 'retain', worktreeProjection: 'quarantine',
      worktreeRegistration: 'quarantine' } });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile));
  writeFileSync(join(root, 'README.md'), 'before\n');
  git('init', '--quiet', '--initial-branch=main'); git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid'); git('add', '.'); git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  git('switch', '-qc', ref); writeFileSync(join(root, 'README.md'), 'after\n');
  git('add', 'README.md'); git('commit', '-qm', 'docs update');
  const head = git('rev-parse', 'HEAD');
  git('switch', '-q', 'main');
  const lane = join(parent, 'lane');
  git('worktree', 'add', lane, ref);
  const preview = await prepareReviewPreview({ repository: profile.repository, cwd: realpathSync(lane), base });
  assert.equal(preview.kind, 'source');
  assert.deepEqual(preview.diff.slice(-2), [base, head]);
  put({ ref, device: 'test-device', scope: 'source-promotion', state: 'published', pr: 41,
    baseSha: base, head, createdAt: new Date(0).toISOString() }, root);
  let merged = false, calls = [];
  const pull = () => ({ number: 41, state: merged ? 'closed' : 'open', merged,
    head: { sha: head, repo: { full_name: 'owner/repo' } },
    base: { sha: base, ref: 'main', repo: { full_name: 'owner/repo' } },
    merge_commit_sha: merged ? head : null });
  const checks = { total_count: 2, check_runs: [run('test', 1, 'success', '2026-10-05T10:00:00Z'),
    run('budgets', 2, 'success', '2026-10-05T10:01:00Z')] };
  const provider = (args, json = true) => {
    calls.push(args);
    if (args[0] === 'api' && args[1].includes('/pulls/')) return pull();
    if (args[0] === 'api' && args[1].includes('/check-runs')) return checks;
    if (args[0] === 'pr' && args[1] === 'merge') { merged = true; return json ? null : ''; }
    assert.fail(`unexpected provider call: ${args.join(' ')}`);
  };
  const output = [];
  assert.equal(await runSourcePromotion({ root, argv: ['plan', `--ref=${ref}`], profile, provider,
    out: (line) => output.push(JSON.parse(line)), now: () => 1000 }), 0);
  const saved = output[0];
  const planPath = join(parent, 'plan.json');
  writeFileSync(planPath, JSON.stringify(saved));
  await assert.rejects(runSourcePromotion({ root, profile, provider, now: () => 1001,
    argv: ['apply', `--plan=${planPath}`, `--authorize=${saved.confirmation}`] }), /explicit merge authorization/u);
  assert.equal(await runSourcePromotion({ root, argv: ['apply', `--plan=${planPath}`,
    `--authorize=${saved.confirmation}`, `--authority-head=${head}`], profile, provider, out: (line) => output.push(JSON.parse(line)),
  now: () => 1001 }), 0);
  assert.equal(output.at(-1).state, 'merged');
  assert.equal(calls.filter((args) => args[0] === 'pr' && args[1] === 'merge').length, 1);
  assert.deepEqual(calls.find((args) => args[0] === 'pr' && args[1] === 'merge'),
    ['pr', 'merge', '41', '--repo', 'owner/repo', '--squash', '--match-head-commit', head]);
  assert.equal(readFileSync(planPath, 'utf8').includes(head), true);
});

test('source promotion arms an exact protected auto-merge while required checks are pending', async (t) => {
  const parent = mkdtempSync(join(tmpdir(), 'aos-source-auto-merge-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = join(parent, 'repo'), ref = 'agent/test-device/authorized-auto-merge';
  mkdirSync(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const profile = createRepositoryProfile({ repository: 'github.com/owner/repo',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    requiredChecks: ['budgets', 'test'], cleanup: { localBranch: 'retain', remoteBranch: 'retain',
      remoteTrackingRef: 'retain', unreachableObjects: 'retain', worktreeProjection: 'quarantine',
      worktreeRegistration: 'quarantine' } });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile));
  writeFileSync(join(root, 'README.md'), 'before\n');
  git('init', '--quiet', '--initial-branch=main'); git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid'); git('add', '.'); git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  git('switch', '-qc', ref); writeFileSync(join(root, 'README.md'), 'after\n');
  git('add', 'README.md'); git('commit', '-qm', 'docs update');
  const head = git('rev-parse', 'HEAD'); git('switch', '-q', 'main');
  const lane = join(parent, 'lane'); git('worktree', 'add', lane, ref);
  await prepareReviewPreview({ repository: profile.repository, cwd: realpathSync(lane), base });
  put({ ref, device: 'test-device', scope: 'authorized-auto-merge', state: 'published', pr: 42,
    baseSha: base, head, createdAt: new Date(0).toISOString() }, root);
  let armed = false;
  const checks = { total_count: 2, check_runs: [run('test', 4, null, '2026-10-05T10:00:00Z'),
    run('budgets', 5, 'success', '2026-10-05T10:01:00Z')] };
  const pull = () => ({ number: 42, state: 'open', merged: false,
    head: { sha: head, repo: { full_name: 'owner/repo' } },
    base: { sha: base, ref: 'main', repo: { full_name: 'owner/repo' } },
    auto_merge: armed ? { enabled_by: { login: 'fixture' } } : null });
  const calls = [];
  const provider = (args) => {
    calls.push(args);
    if (args[0] === 'api' && args[1].includes('/pulls/')) return pull();
    if (args[0] === 'api' && args[1].includes('/check-runs')) return checks;
    if (args[0] === 'pr' && args[1] === 'merge') { armed = true; return ''; }
    assert.fail(`unexpected provider call: ${args.join(' ')}`);
  };
  const ordering = { available: true, identityBound: true, repo: profile.repository, observationErrors: [],
    blockingObservationErrors: [], autoMerge: true, strict: true, effectiveMergeMethods: ['squash'],
    handoffPolicySatisfied: true, pullRequestRequired: true, pullRequestPolicySatisfied: true,
    requiredChecks: ['budgets', 'test'], queueEnabled: false, queuePolicySatisfied: false,
    mergeGroupSupported: null, policy: { mergeQueueRequired: false } };
  const reviewObserver = ({ ref: observedRef, expectedHead }) => ({ sourceHeadBound: observedRef === ref && expectedHead === head,
    review: { number: 42, state: 'OPEN', headRefOid: head,
      autoMergeRequest: armed ? { enabledAt: '2026-10-05T10:02:00Z' } : null, mergeQueueEntry: null } });
  const output = [];
  assert.equal(await runSourcePromotion({ root, argv: ['plan', `--ref=${ref}`], profile, provider,
    observeOrdering: () => ordering, out: (line) => output.push(JSON.parse(line)), now: () => 1000 }), 0);
  const planned = output[0].plan;
  assert.equal(planned.mode, 'auto'); assert.equal(planned.ordering.mode, 'fresh-base');
  assert.equal(planned.checks.find(check => check.name === 'test').id, 4);
  const planPath = join(parent, 'plan.json'); writeFileSync(planPath, JSON.stringify(output[0]));
  assert.equal(await runSourcePromotion({ root, argv: ['apply', `--plan=${planPath}`,
    `--authorize=${output[0].confirmation}`, `--authority-head=${head}`], profile, provider,
    observeOrdering: () => ordering, reviewObserver, out: (line) => output.push(JSON.parse(line)), now: () => 1001 }), 0);
  assert.equal(output.at(-1).state, 'auto-merge-armed'); assert.equal(armed, true);
  assert.deepEqual(calls.find(args => args[0] === 'pr' && args[1] === 'merge'),
    ['pr', 'merge', '42', '--repo', 'owner/repo', '--auto', '--squash', '--match-head-commit', head]);
});

test('source promotion surfaces a provider rejection after one exact reobservation', async (t) => {
  const parent = mkdtempSync(join(tmpdir(), 'aos-source-promotion-rejection-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = join(parent, 'repo'), ref = 'agent/test-device/provider-rejection';
  mkdirSync(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const profile = createRepositoryProfile({ repository: 'github.com/owner/repo',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    requiredChecks: ['budgets', 'test'], cleanup: { localBranch: 'retain', remoteBranch: 'retain',
      remoteTrackingRef: 'retain', unreachableObjects: 'retain', worktreeProjection: 'quarantine',
      worktreeRegistration: 'quarantine' } });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile));
  writeFileSync(join(root, 'README.md'), 'before\n');
  git('init', '--quiet', '--initial-branch=main'); git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid'); git('add', '.'); git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  git('switch', '-qc', ref); writeFileSync(join(root, 'README.md'), 'after\n');
  git('add', 'README.md'); git('commit', '-qm', 'docs update');
  const head = git('rev-parse', 'HEAD'); git('switch', '-q', 'main');
  const lane = join(parent, 'lane');
  git('worktree', 'add', lane, ref);
  const preview = await prepareReviewPreview({ repository: profile.repository, cwd: realpathSync(lane), base });
  assert.equal(preview.kind, 'source');
  assert.deepEqual(preview.diff.slice(-2), [base, head]);
  put({ ref, device: 'test-device', scope: 'provider-rejection', state: 'published', pr: 43,
    baseSha: base, head, createdAt: new Date(0).toISOString() }, root);
  const pull = { number: 43, state: 'open', merged: false, head: { sha: head, repo: { full_name: 'owner/repo' } },
    base: { sha: base, ref: 'main', repo: { full_name: 'owner/repo' } } };
  const checks = { total_count: 2, check_runs: [run('test', 6, 'success', '2026-10-05T10:00:00Z'),
    run('budgets', 7, 'success', '2026-10-05T10:01:00Z')] };
  let mergeCalls = 0;
  const provider = (args) => {
    if (args[0] === 'api' && args[1].includes('/pulls/')) return pull;
    if (args[0] === 'api' && args[1].includes('/check-runs')) return checks;
    if (args[0] === 'pr' && args[1] === 'merge') { mergeCalls += 1; return null; }
    assert.fail(`unexpected provider call: ${args.join(' ')}`);
  };
  const output = [];
  assert.equal(await runSourcePromotion({ root, argv: ['plan', `--ref=${ref}`], profile, provider,
    out: (line) => output.push(JSON.parse(line)), now: () => 1000 }), 0);
  const planPath = join(parent, 'plan.json');
  writeFileSync(planPath, JSON.stringify(output[0]));
  await assert.rejects(() => runSourcePromotion({ root, argv: ['apply', `--plan=${planPath}`,
    `--authorize=${output[0].confirmation}`, `--authority-head=${head}`], profile, provider, now: () => 1001 }), /provider rejected the protected merge/u);
  assert.equal(mergeCalls, 1);
});

test('review requires a bounded local origin', () => {
  assert.equal(loopbackReviewUrl('http://127.0.0.1:4181/#map').port, '4181');
  for (const url of ['https://127.0.0.1:4181', 'http://127.0.0.1', 'http://localhost:4181',
    'http://127.0.0.1:4181@remote.invalid/', 'http://token@127.0.0.1:4181/']) {
    assert.throws(() => loopbackReviewUrl(url), /local HTTP URL/u);
  }
});

test('UI review binds the exact clean lane and live browser document', async t => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'review-preview-')));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const cwd = join(directory, 'canonical');
  const lane = join(directory, 'lane');
  const ref = 'agent/test/review-preview';
  const repository = 'github.com/example/site';
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  mkdirSync(cwd);
  git(cwd, 'init', '--initial-branch=main');
  git(cwd, 'config', 'user.email', 'review@example.invalid');
  git(cwd, 'config', 'user.name', 'Review test');
  writeFileSync(join(cwd, '.agentic-os-review-preview.json'), JSON.stringify({
    portMode: 'env', selector: '#heading', paths: ['web'],
  }));
  writeFileSync(join(cwd, 'README.md'), 'base');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-m', 'base');
  const base = git(cwd, 'rev-parse', 'HEAD');
  git(cwd, 'worktree', 'add', '-b', ref, lane);
  writeFileSync(join(lane, 'README.md'), 'docs only');
  git(lane, 'commit', '-am', 'docs');
  const source = await prepareReviewPreview({ repository, cwd: lane, base });
  assert.equal(source.kind, 'source');
  mkdirSync(join(lane, 'web'));
  writeFileSync(join(lane, 'web/index.html'), '<h1 id="heading">Review</h1>');
  git(lane, 'add', '.');
  git(lane, 'commit', '-m', 'UI candidate');
  const head = git(lane, 'rev-parse', 'HEAD');
  const candidate = { repository, cwd, ref, head, base };
  await assert.rejects(verifyReviewPreview(candidate), /review-preview for this exact candidate/u);
  const profile = createRepositoryProfile({ repository,
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    requiredChecks: ['budgets', 'test'], cleanup: { localBranch: 'retain', remoteBranch: 'retain',
      remoteTrackingRef: 'retain', unreachableObjects: 'retain', worktreeProjection: 'quarantine',
      worktreeRegistration: 'quarantine' } });
  put({ ref, device: 'test', scope: 'review-preview', state: 'published', pr: 50, baseSha: base,
    head, createdAt: new Date(0).toISOString() }, cwd);
  let merges = 0;
  const slug = repository.replace('github.com/', '');
  const provider = args => {
    if (args[0] === 'pr' && args[1] === 'merge') { merges++; return ''; }
    if (args[1].includes('/pulls/')) return { number: 50, state: merges ? 'closed' : 'open',
      merged: Boolean(merges), merge_commit_sha: merges ? head : null, head: { sha: head, repo: { full_name: slug } },
      base: { sha: base, ref: 'main', repo: { full_name: slug } } };
    if (args[1].includes('/check-runs')) return { total_count: 2, check_runs: [
      run('budgets', 1, 'success', '2026-10-05T10:00:00Z'), run('test', 2, 'success', '2026-10-05T10:01:00Z')] };
    assert.fail('Unexpected provider call');
  };
  let plan;
  const promotion = { root: cwd, profile, provider, now: () => 1000, out: line => { plan = JSON.parse(line); } };
  await runSourcePromotion({ ...promotion, argv: ['plan', '--ref=' + ref] });
  const planPath = join(directory, 'plan.json');
  writeFileSync(planPath, JSON.stringify(plan));
  const apply = ['apply', '--plan=' + planPath, '--authorize=' + plan.confirmation];
  await assert.rejects(runSourcePromotion({ ...promotion, argv: apply }), /explicit merge authorization|authority-controlling/u);
  await assert.rejects(runSourcePromotion({ ...promotion, argv: [...apply, '--authority-head=' + head] }), /review-preview for this exact candidate/u);
  assert.equal(merges, 0);

  let document = '<h1 id="heading">Review</h1>';
  let revision = base;
  const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html', 'X-Agentic-Dev-Revision': revision }).end(document);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const url = 'http://127.0.0.1:' + server.address().port + '/#board';
  const input = { repository, cwd: lane, base, url };
  await assert.rejects(prepareReviewPreview(input), /different revision/u);
  revision = head;
  const proof = await prepareReviewPreview({ ...input, async browser(worktree, served, sha, bytes, selector) {
    assert.deepEqual([worktree, served, sha, selector], [lane, url, head, '#heading']);
    assert.match(bytes, /^[a-f0-9]{64}$/u);
  } });
  assert.equal(proof.authority, false);
  assert.deepEqual(await verifyReviewPreview(candidate), proof);
  const reused = await prepareReviewPreview({ repository, cwd: lane, base, route: '/#board',
    async browser(_worktree, served) { assert.equal(served, url); } });
  assert.deepEqual(reused, proof);
  assert.equal(await runSourcePromotion({ ...promotion, argv: [...apply, '--authority-head=' + head] }), 0);
  assert.equal(merges, 1);
  document = '<h1 id="heading">Unexpected content</h1>';
  await assert.rejects(verifyReviewPreview(candidate), /page changed/u);
  writeFileSync(join(lane, 'work-in-progress.txt'), 'pending');
  await assert.rejects(prepareReviewPreview(input), /clean registered lane/u);
});
