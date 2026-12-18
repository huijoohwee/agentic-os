import test from 'node:test';
import assert from 'node:assert/strict';
import { protectedPushEvidence, verifyDevRelease } from '../lib/dev-release.mjs';
import { runAuthorizedCloseout } from '../bin/agentic-os-completion-close.mjs';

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
test('default closeout waits on post-merge CI before any cleanup', async () => {
  const ref = 'agent/device-0232231d4a19/dev-release-ci-proof';
  let result;
  const code = await runAuthorizedCloseout({ ref, expectedHead, effects: ['sync', 'cleanup'], stopped: true,
    observe: () => ({ ref, head: expectedHead, reviewHead: expectedHead, reviewState: 'MERGED',
      canonicalCurrent: true, sourceComplete: true, mounted: true }),
    integrate() {}, verifyDev: () => { throw Error('CI pending'); }, cleanup: () => assert.fail('unexpected cleanup'),
    out: line => { result = JSON.parse(line); } });
  assert.equal(code, 2);
  assert.equal(result.nextAction, 'verify-dev-release');
  assert.deepEqual(result.devRelease, { ready: false, reason: 'CI pending' });
});
