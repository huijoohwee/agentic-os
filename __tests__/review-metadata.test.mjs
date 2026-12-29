import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { git } from '../src/git.mjs';
import { validateReviewMetadata } from '../bin/agentic-os-review-body.mjs';
import { createPrAgentInvocation, publishPrAgentReview } from '../lib/local-review-publisher.mjs';
import { protectedPushEvidence, verifyCloseoutReviewBase, verifyDevRelease } from '../lib/dev-release.mjs';

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'review-metadata-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const run=(...args)=>git(args,{cwd:root}),ref='agent/device/metadata';
  run('init','-b',ref);run('config','user.name','Fixture');run('config','user.email','fixture@example.invalid');
  run('remote','add','origin','https://github.com/example/consumer.git');
  writeFileSync(join(root,'body-check.mjs'),`import {readFileSync,writeFileSync} from 'node:fs';
const input=JSON.parse(readFileSync(0,'utf8'));writeFileSync('.git/body-input.json',JSON.stringify(input));
if(input.body.includes('INVALID'))process.exitCode=1;`);
  writeFileSync(join(root,'.agentic-os-validation.json'),JSON.stringify({schema:'agentic-os/repository-validation-policy/v1',
    repository:'github.com/example/consumer',reviewBodyCheck:'body-check.mjs',broadInputs:[],always:[],fallback:['source'],
    checks:[{id:'source',command:['node','never-execute-source.mjs'],inputs:['*'],requires:[],reuse:'never',timeoutMs:1000}]}));
  run('add','.');run('commit','-m','fixture');const head=run('rev-parse','HEAD');
  const event={action:'edited',changes:{body:{from:'previous'}},repository:{full_name:'example/consumer'},pull_request:{number:1,
    head:{sha:head,ref},base:{sha:head},title:'Reviewed title',body:`Authored body\nLane: ${ref}\nSource-Head: ${head}`}};
  const eventPath=join(root,'.git/event.json'),environment={...process.env,GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'pull_request',
    GITHUB_EVENT_PATH:eventPath,GITHUB_SHA:head};
  const save=()=>writeFileSync(eventPath,JSON.stringify(event));
  const validate=()=>{save();return validateReviewMetadata(root,environment);};
  return {root,event,environment,save,validate};
}
test('ordinary description edits run only the existing body owner through the shared CLI',t=>{
  const f=fixture(t);f.save();
  const cli=fileURLToPath(new URL('../bin/agentic-os-review-body.mjs',import.meta.url));
  const result=spawnSync(process.execPath,[cli,'metadata'],{cwd:f.root,env:f.environment,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const receipt=JSON.parse(result.stdout);assert.equal(receipt.authority,false);
  assert.equal(receipt.sourceValidation,'not-executed');assert.deepEqual(receipt.changed,['body']);
  assert.equal(JSON.parse(readFileSync(join(f.root,'.git/body-input.json'),'utf8')).body,f.event.pull_request.body);
  f.event.changes={title:{from:'Old title'}};assert.equal(f.validate().outcome,'passed');
});
test('base changes, unknown changes and source events never take the metadata path',t=>{
  const f=fixture(t);
  for(const changes of [{base:{ref:{from:'main'}}},{body:{from:'old'},head:{from:'old'}},{},[]]){
    f.event.changes=changes;assert.throws(f.validate,/source-validation-required/);
  }
  f.event.changes={body:{from:'old'}};f.event.action='synchronize';assert.throws(f.validate,/source-validation-required/);
});
test('invalid body, duplicate identity, wrong checkout and repository fail closed',t=>{
  const f=fixture(t),original=f.event.pull_request.body;
  f.event.pull_request.body+='\nINVALID';assert.throws(f.validate,{reason:'blocked-review-body-invalid'});
  f.event.pull_request.body=original+'\nSource-Head: '+f.event.pull_request.head.sha;assert.throws(f.validate,/review-identity/);
  f.event.pull_request.body=original;f.environment.GITHUB_SHA='0'.repeat(40);assert.throws(f.validate,/ci-checkout/);
  f.environment.GITHUB_SHA=f.event.pull_request.head.sha;f.event.repository.full_name='other/repo';assert.throws(f.validate,/identity/);
});

const reviewBase = 'a'.repeat(40), reviewHead = 'b'.repeat(40), modelSha256 = 'c'.repeat(64), runtimeSha256 = 'd'.repeat(64);
const localModel = { id: 'openai/mlx-community/Qwen3.5-9B-4bit', endpoint: 'http://127.0.0.1:8080/v1', modelSha256,
  runtimeSha256, contextTokens: 12_000, license: 'Apache-2.0', verified: true };
const reviewDiff = 'diff --git a/src/a.mjs b/src/a.mjs\n--- a/src/a.mjs\n+++ b/src/a.mjs\n@@ -1 +1 @@\n-old\n+new unsafe path\n';
const reviewRequest = { repository: 'owner/repo', number: 7, base: reviewBase, head: reviewHead, model: localModel, diff: reviewDiff,
  plan: { path: 'docs/plan.md', revision: reviewBase, sha256: 'e'.repeat(64), criteria: ['LAR-10'] },
  artifactPaths: { diffPath: '/tmp/review/diff.patch', markdownPath: '/tmp/review/review.md', jsonPath: '/tmp/review/review.json' } };
const reviewFilesSha256 = createHash('sha256').update(JSON.stringify(['src/a.mjs'])).digest('hex');
const reviewPolicy = { schema: 'agentic-os/independent-review-policy/v1', status: 'accepted', repository: reviewRequest.repository,
  revision: 'f'.repeat(40), sha256: '1'.repeat(64), reviewerLogin: 'review-app[bot]', toolCommit: 'e34269a',
  procedureRevision: '5f41392ac6f64741e87b445ff78765ac6b794a40', modelId: localModel.id, modelSha256,
  runtimeSha256, modelLicense: localModel.license, endpoint: localModel.endpoint, exactHead: true, commentOnly: true, noApproval: true };
const reviewSnapshot = (overrides = {}) => ({ repository: reviewRequest.repository, number: reviewRequest.number, state: 'open',
  baseSha: reviewBase, headSha: reviewHead, changedFiles: 1, ...overrides });
const reviewDiffSource = (overrides = {}) => ({ repository: reviewRequest.repository, number: reviewRequest.number,
  baseSha: reviewBase, headSha: reviewHead, complete: true, truncated: false,
  fileCount: 1, files: ['src/a.mjs'], diff: reviewDiff, ...overrides });
const agentResult = (overrides = {}) => ({ schema: 'agentic-os/pr-agent-local-result/v1', toolVersion: 'v0.51.0',
  toolCommit: 'e34269a', repository: reviewRequest.repository, base: reviewBase, head: reviewHead, planSha256: reviewRequest.plan.sha256,
  procedureRevision: reviewPolicy.procedureRevision, modelId: localModel.id, modelSha256, runtimeSha256, filesSha256: reviewFilesSha256,
  modelLicense: localModel.license, endpoint: localModel.endpoint,
  coverage: { total_chunks: 1, failed_chunks: 0, files_reviewed: ['src/a.mjs'], files_not_reviewed: [], files_partially_reviewed: [] },
  usage: { prompt_tokens: 100, completion_tokens: 100 },
  review: { key_issues_to_review: [{ relevant_file: 'src/a.mjs', issue_header: '[major] Input escapes root',
    issue_content: 'criterion=LAR-10 | impact=Untrusted input reaches a file write | remedy=Reject traversal before resolving the path',
    start_line: 1, end_line: 1 }] }, ...overrides });
const reviewAdapters = ({ snapshots = [reviewSnapshot(), reviewSnapshot(), reviewSnapshot(), reviewSnapshot()],
  diffs = [reviewDiffSource()], policies = [reviewPolicy, reviewPolicy], report = agentResult() } = {}) => {
  let reads = 0, diffReads = 0, policyReads = 0, writes = []; const runs = { model: 0 };
  return { writes, runs, reader: { identity: 'readonly-review-reader',
    permissions: { actions: 'none', checks: 'none', contents: 'none', pullRequests: 'read' },
    getPullRequest: async () => snapshots[reads++], getPullRequestDiff: async () => diffs[diffReads++] },
    publisher: { identity: reviewPolicy.reviewerLogin,
      permissions: { actions: 'none', checks: 'none', contents: 'none', pullRequests: 'write' },
      submitReview: async value => { writes.push(value); return { id: 9, commit_id: reviewHead, state: 'COMMENTED', user: { login: reviewPolicy.reviewerLogin } }; } },
    loadPolicy: async () => policies[policyReads++], runPrAgent: async input => {
      runs.model++; assert.equal(input.diff, reviewDiff); assert.deepEqual(input.files, ['src/a.mjs']);
      assert.equal(input.filesSha256, reviewFilesSha256); return { ...report, diffSha256: input.diffSha256 };
    } };
};

test('PR-Agent invocation uses a bounded local model without a GitHub token', () => {
  const call = createPrAgentInvocation({ model: localModel, criteria: ['LAR-10'], ...reviewRequest.artifactPaths });
  assert.equal(call.env.CONFIG__FALLBACK_MODELS, '[]'); assert.equal(call.env.CONFIG__ENABLE_AUTO_APPROVAL, 'false');
  assert.equal(call.env.CONFIG__MAX_OUTPUT_TOKENS, '2000');
  assert.equal(call.env.OPENAI__API_BASE, localModel.endpoint); assert.equal(call.env.OPENAI__KEY, 'local-only');
  assert.equal(Object.keys(call.env).some(key => /GITHUB|GH_TOKEN|ACCESS_TOKEN|API_KEY|SECRET|PASSWORD/u.test(key)), false);
  assert.throws(() => createPrAgentInvocation({ model: { ...localModel, endpoint: 'https://remote.example' },
    criteria: ['LAR-10'], ...reviewRequest.artifactPaths }), { code: 'local-model-endpoint-not-loopback' });
  assert.throws(() => createPrAgentInvocation({ model: { ...localModel, endpoint: 'http://127.0.0.1:8080' },
    criteria: ['LAR-10'], ...reviewRequest.artifactPaths }), { code: 'local-model-endpoint-not-loopback' });
  assert.throws(() => createPrAgentInvocation({ model: { ...localModel, id: 'unsupported/qwen-local' },
    criteria: ['LAR-10'], ...reviewRequest.artifactPaths }), { code: 'local-model-unverified' });
});

test('publishes one exact-head COMMENT only after policy, coverage and changed-line checks', async () => {
  const a = reviewAdapters(), receipt = await publishPrAgentReview({ request: reviewRequest, ...a });
  assert.equal(receipt.status, 'published'); assert.equal(receipt.authorizesEffects, false);
  assert.equal(a.writes.length, 1); assert.equal(a.writes[0].event, 'COMMENT');
  assert.equal(a.writes[0].commit_id, reviewHead); assert.match(a.writes[0].body, /Evidence 1: `new unsafe path`/u);
  assert.match(a.writes[0].body, new RegExp(`Files SHA-256: \`${reviewFilesSha256}\``));
});

test('publisher requires the complete provider diff and exact changed-file inventory', async () => {
  const incompleteSources = [
    reviewDiffSource({ complete: false }), reviewDiffSource({ truncated: true }),
    reviewDiffSource({ fileCount: 2 }), reviewDiffSource({ files: ['src/other.mjs'] }),
    reviewDiffSource({ files: ['src/a.mjs', 'src/a.mjs'], fileCount: 2 }),
  ];
  for (const source of incompleteSources) {
    const a = reviewAdapters({ diffs: [source] });
    await assert.rejects(publishPrAgentReview({ request: reviewRequest, ...a }));
    assert.equal(a.runs.model, 0); assert.equal(a.writes.length, 0);
  }
  const countDrift = reviewAdapters({ snapshots: [reviewSnapshot(), reviewSnapshot({ changedFiles: 2 })] });
  await assert.rejects(publishPrAgentReview({ request: reviewRequest, ...countDrift }), { code: 'review-diff-file-set-mismatch' });
  assert.equal(countDrift.runs.model, 0); assert.equal(countDrift.writes.length, 0);
  const a = reviewAdapters(), truncated = { ...reviewRequest, diff: reviewDiff.slice(0, -8) };
  await assert.rejects(publishPrAgentReview({ request: truncated, ...a }), { code: 'review-diff-mismatch' });
  assert.equal(a.runs.model, 0); assert.equal(a.writes.length, 0);
});

test('stale candidate, incomplete coverage and changed policy produce no write', async () => {
  for (const a of [reviewAdapters({ snapshots: [reviewSnapshot({ headSha: '9'.repeat(40) })] }),
    reviewAdapters({ report: agentResult({ coverage: { total_chunks: 1, failed_chunks: 1, files_reviewed: ['src/a.mjs'], files_not_reviewed: [], files_partially_reviewed: [] } }) }),
    reviewAdapters({ report: agentResult({ coverage: { total_chunks: 1, failed_chunks: 0, files_reviewed: ['src/other.mjs'], files_not_reviewed: [], files_partially_reviewed: [] } }) }),
    reviewAdapters({ policies: [reviewPolicy, { ...reviewPolicy, sha256: '2'.repeat(64) }] })]) {
    await assert.rejects(publishPrAgentReview({ request: reviewRequest, ...a })); assert.equal(a.writes.length, 0);
  }
  for (const reader of [
    { identity: reviewPolicy.reviewerLogin, permissions: { actions: 'none', checks: 'none', contents: 'none', pullRequests: 'read' } },
    { identity: 'readonly-review-reader', permissions: { actions: 'none', checks: 'none', contents: 'none', pullRequests: 'write' } },
  ]) {
    const a = reviewAdapters(); Object.assign(a.reader, reader);
    await assert.rejects(publishPrAgentReview({ request: reviewRequest, ...a }),
      { code: 'reader-identity-or-permissions-invalid' }); assert.equal(a.writes.length, 0);
  }
});

test('head movement before write blocks; movement after write invalidates the receipt', async () => {
  const drift = reviewSnapshot({ headSha: '9'.repeat(40) }), before = reviewAdapters({ snapshots: [reviewSnapshot(), reviewSnapshot(), drift] });
  await assert.rejects(publishPrAgentReview({ request: reviewRequest, ...before })); assert.equal(before.writes.length, 0);
  const after = reviewAdapters({ snapshots: [reviewSnapshot(), reviewSnapshot(), reviewSnapshot(), drift] });
  const receipt = await publishPrAgentReview({ request: reviewRequest, ...after });
  assert.equal(receipt.status, 'invalidated'); assert.equal(receipt.writeOccurred, true);
  assert.equal(receipt.authorizesEffects, false); assert.equal(after.writes.length, 1);
});

test('END binds the exact PR, lane, and protected base', () => {
  const base = 'a'.repeat(40), head = 'b'.repeat(40), repository = 'owner/repo';
  const pull = { number: 7, state: 'open', head: { sha: head, repo: { full_name: repository } },
    base: { sha: base, ref: 'main', repo: { full_name: repository } } };
  assert.equal(verifyCloseoutReviewBase(pull, { repository, protectedBranch: 'main', expectedNumber: 7,
    expectedHead: head, laneBase: base, currentBase: base }), base);
  const merged = { ...pull, state: 'closed', merged: true, base: { ...pull.base, sha: 'c'.repeat(40) } };
  assert.equal(verifyCloseoutReviewBase(merged,
    { repository, protectedBranch: 'main', expectedNumber: 7, expectedHead: head, laneBase: base, currentBase: 'c'.repeat(40) }), base);
  assert.throws(() => verifyCloseoutReviewBase({ ...merged, base: { ...merged.base, sha: 'invalid' } },
    { repository, protectedBranch: 'main', expectedNumber: 7, expectedHead: head, laneBase: base, currentBase: 'c'.repeat(40) }),
  { reason: 'blocked-closeout-review-base' });
  assert.throws(() => verifyCloseoutReviewBase({ ...pull, state: 'closed', merged: false },
    { repository, protectedBranch: 'main', expectedNumber: 7, expectedHead: head, laneBase: base, currentBase: base }),
  { reason: 'blocked-closeout-review-base' });
  assert.throws(() => verifyCloseoutReviewBase(pull, { repository, protectedBranch: 'main', expectedNumber: 7,
    expectedHead: head, laneBase: 'c'.repeat(40), currentBase: base }),
  { reason: 'blocked-closeout-review-base' });
  assert.throws(() => verifyCloseoutReviewBase(null, { repository, protectedBranch: 'main', expectedNumber: 7,
    expectedHead: head, laneBase: base, currentBase: base }),
  { reason: 'blocked-closeout-review-base' });
});

const repository = 'huijoohwee/agentic-os';
const revision = 'c'.repeat(40), expectedHead = 'b'.repeat(40);
const args = { repository, revision, pr: 14, expectedHead, requiredChecks: ['test'], cwd: '.' };
const url = 'https://github.com/' + repository + '/actions/runs/71';
function provider(change = () => {}, merge = revision) {
  return path => {
    let result;
    if (path.includes('/pulls/')) result = { merged: true, number: 14, head: { sha: expectedHead },
      base: { ref: 'main', repo: { full_name: repository } }, merge_commit_sha: merge };
    else if (path.includes('/branches/')) result = { commit: { sha: revision } };
    else if (path.includes('/workflows/')) result = { workflow_runs: [{ event: 'push', head_branch: 'main',
      head_sha: new URLSearchParams(path.split('?')[1]).get('head_sha'), repository: { full_name: repository },
      path: '.github/workflows/ci.yml', id: 71, run_attempt: 2, html_url: url, status: 'completed', conclusion: 'success' }] };
    else if (path.includes('/attempts/2/jobs')) result = { total_count: 1, jobs: [
      { name: 'test', status: 'completed', conclusion: 'success', head_sha: revision, run_id: 71 }] };
    else assert.fail('Unexpected route ' + path);
    change(result, path);
    return result;
  };
}
const readGit = (_cwd, command) => ({ branch: 'main', 'rev-parse': revision, 'merge-base': '', status: '' })[command];

test('accepts a completed protected push with exact required jobs', async () => {
  const result = await verifyDevRelease(args, { read: provider(), readGit });
  assert.equal(result.port, null);
  assert.deepEqual(result.evidence, [{ revision, url, attempt: 2, jobs: ['test'] }]);
});
test('END observes pending pushes only, then brackets jobs with two exact successful reads', async () => {
  const calls = [];
  const read = provider(r => {
    if (r.jobs) calls.push('jobs');
    if (!r.workflow_runs) return;
    if (!calls.length) Object.assign(r.workflow_runs[0], { status: 'queued', conclusion: null });
    calls.push(r.workflow_runs[0].status);
  });
  let time = 0;
  const wait = { readGit, timeoutMs: 10000, now: () => time, sleep: ms => { time += ms; } };
  await verifyDevRelease(args, { read, ...wait });
  assert.deepEqual(calls, ['queued', 'completed', 'jobs', 'completed']);
  let count = 0;
  await assert.rejects(verifyDevRelease(args, { ...wait, read: provider(r => {
    if (r.workflow_runs && ++count === 2) r.workflow_runs[0].run_attempt++;
  }) }), /changed during verification/);
  await assert.rejects(verifyDevRelease(args, { ...wait, read: provider(r => {
    if (r.workflow_runs) r.workflow_runs[0].conclusion = 'failure';
  }) }), /CI failed/);
  assert.equal(time, 5000);
});
test('the additional owners require their own protected push workflows', () => {
  for (const [workflow, names] of [
    ['ci.yml', ['agentic-base', 'agentic-canvas-os', 'agentic-commerce-os', 'agentic-geo', 'joohwee']],
    ['integration.yml', ['agentic-trading-platform']], ['check.yml', ['agentic-sheets']],
    ['guideline-contract.yml', ['huijoohwee.github.io']],
  ]) {
    for (const name of names) {
      const repository = 'huijoohwee/' + name;
      const proof = protectedPushEvidence({ ...args, repository }, provider((response, path) => {
        const run = response.workflow_runs?.[0];
        if (!run) return;
        assert.ok(path.includes('/workflows/' + workflow + '/runs?'));
        Object.assign(run, { path: '.github/workflows/' + workflow, repository: { full_name: repository },
          html_url: 'https://github.com/' + repository + '/actions/runs/71' });
      }));
      assert.equal(proof.revision, revision);
    }
  }
});
test('rejects other workflows, PR runs, failing or missing jobs and superseded attempts', () => {
  for (const mutation of [{ event: 'pull_request' }, { head_sha: expectedHead }, { status: 'queued' },
    { path: '.github/workflows/other.yml' }, { conclusion: 'failure' }]) {
    assert.throws(() => protectedPushEvidence(args, provider(r => r.workflow_runs && Object.assign(r.workflow_runs[0], mutation))));
  }
  for (const mutation of [{ name: 'other' }, { head_sha: expectedHead }, { conclusion: 'skipped' }, { run_id: 72 }]) {
    assert.throws(() => protectedPushEvidence(args, provider(r => r.jobs && Object.assign(r.jobs[0], mutation))));
  }
  let reads = 0;
  assert.throws(() => protectedPushEvidence(args, provider(r => {
    if (r.workflow_runs && ++reads === 2) r.workflow_runs[0].run_attempt++;
  })), /changed/);
});
test('checks both the merge and advanced tip and rechecks canonical state after the preview', async () => {
  const merge = 'a'.repeat(40);
  let sha;
  const read = provider(r => {
    if (r.workflow_runs) sha = r.workflow_runs[0].head_sha;
    if (r.jobs) r.jobs[0].head_sha = sha;
  }, merge);
  const proof = await verifyDevRelease(args, { read, readGit });
  assert.deepEqual(proof.evidence.map(item => item.revision), [merge, revision]);
  let dirty = false;
  await assert.rejects(verifyDevRelease(args, { read,
    readGit: (cwd, command) => dirty && command === 'status' ? ' M file' : readGit(cwd, command),
    preview: async () => { dirty = true; } }), /canonical/);
});
test('an unavailable preview or an unexpected merged head blocks Dev readiness', async () => {
  await assert.rejects(verifyDevRelease(args, { read: provider(), readGit,
    preview: async () => { throw Error('stale preview'); } }), /stale preview/);
  await assert.rejects(verifyDevRelease(args, { read: provider(r => { if (r.merged) r.head.sha = revision; }), readGit }), /identity/);
});


test('MSME END verifies the canonical dev entry and rejects an occupied port or stale revision', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'msme-dev-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const consumer = 'huijoohwee/msme-launch';
  const read = provider(result => {
    if (result.merged) result.base.repo.full_name = consumer;
    if (result.workflow_runs) Object.assign(result.workflow_runs[0], {
      repository: { full_name: consumer }, path: '.github/workflows/checks.yml',
      html_url: url.replace(repository, consumer),
    });
  });
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ scripts: { dev: 'node dev.mjs' } }));
  const entry = `import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
if (realpathSync(process.env.AGENTIC_OS_DEV_ROOT) !== realpathSync(process.cwd())) process.exit(1);
const headers = { 'X-Agentic-Dev-Revision': REVISION, 'X-Agentic-Review-Instance': process.env.AGENTIC_OS_REVIEW_INSTANCE };
createServer((_request, response) => response.writeHead(200, headers).end()).listen(Number(process.env.PORT), '127.0.0.1');`;
  writeFileSync(join(cwd, 'dev.mjs'), entry.replace('REVISION,', 'process.env.AGENTIC_OS_DEV_REVISION,'));
  const occupied = createServer();
  await new Promise((resolve, reject) => occupied.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = String(occupied.address().port);
  const original = process.env.PORT;
  process.env.PORT = port;
  t.after(() => {
    if (original === undefined) delete process.env.PORT;
    else process.env.PORT = original;
    if (occupied.listening) occupied.close();
  });
  const verify = () => verifyDevRelease({ ...args, repository: consumer, cwd }, { read, readGit });
  await assert.rejects(verify, /is occupied/);
  await new Promise(resolve => occupied.close(resolve));
  // A product that checks its packages and builds before listening can need more than ten seconds.
  const realNow = Date.now;
  let skew = -12_000;
  const clock = t.mock.method(Date, 'now', () => realNow.call(Date) + (skew = Math.min(24_000, skew + 12_000)));
  assert.equal((await verify()).port, 'http://127.0.0.1:' + port + '/');
  clock.mock.restore();
  writeFileSync(join(cwd, 'dev.mjs'), entry.replace('REVISION,', JSON.stringify(expectedHead) + ','));
  // Use a different free port while the previous npm process group is shutting down.
  await new Promise((resolve, reject) => occupied.once('error', reject).listen(0, '127.0.0.1', resolve));
  process.env.PORT = String(occupied.address().port);
  await new Promise(resolve => occupied.close(resolve));
  await assert.rejects(verify, /did not serve the started instance/);
});
