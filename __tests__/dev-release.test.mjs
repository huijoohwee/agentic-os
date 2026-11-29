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
