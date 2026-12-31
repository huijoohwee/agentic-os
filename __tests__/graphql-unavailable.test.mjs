import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSourcePromotion } from '../bin/agentic-os-release-common-complete.mjs';
import { prepareReviewPreview } from '../lib/review-preview.mjs';
import { assertOpenReviewUpdate, listReviews, observeGitHubReview } from '../src/github-provider.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { put } from '../src/lane-records.mjs';

const REFUSED = 'HTTP 403: GitHub GraphQL is not available from this host; use the REST API';
const DENIED = 'HTTP 403: Resource not accessible by integration';
const ref = 'agent/test-device/rest-only', repo = { full_name: 'owner/repo', html_url: 'https://github.com/owner/repo' };

/** A repository with one published lane, and a `gh` whose GraphQL-backed commands all fail with `refusal`. */
async function fixture(t, { refusal = REFUSED, checkStatus = 'completed', autoMerge = null } = {}) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'aos-rest-only-')));
  const root = join(parent, 'repo'), bin = join(parent, 'bin'), lane = join(parent, 'lane');
  const state = join(parent, 'pull.json'), log = join(parent, 'calls.jsonl'), PATH = process.env.PATH;
  t.after(() => { process.env.PATH = PATH; rmSync(parent, { recursive: true, force: true }); });
  mkdirSync(root); mkdirSync(bin); writeFileSync(log, '');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const profile = createRepositoryProfile({ repository: 'github.com/owner/repo',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    requiredChecks: ['test'], cleanup: { localBranch: 'retain', remoteBranch: 'retain', remoteTrackingRef: 'retain',
      unreachableObjects: 'retain', worktreeProjection: 'quarantine', worktreeRegistration: 'quarantine' } });
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile));
  writeFileSync(join(root, 'README.md'), 'before\n');
  git('init', '--quiet', '--initial-branch=main'); git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid'); git('remote', 'add', 'origin', 'https://github.com/owner/repo.git');
  git('add', '.'); git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  git('switch', '-qc', ref); writeFileSync(join(root, 'README.md'), 'after\n'); git('commit', '-qam', 'docs update');
  const head = git('rev-parse', 'HEAD');
  git('switch', '-q', 'main'); git('worktree', 'add', '-q', lane, ref);
  await prepareReviewPreview({ repository: profile.repository, cwd: lane, base });
  put({ ref, device: 'test-device', scope: 'rest-only', state: 'published', pr: 41, baseSha: base, head,
    createdAt: new Date(0).toISOString() }, root);
  writeFileSync(state, JSON.stringify({ number: 41, state: 'open', merged: false, html_url: `${repo.html_url}/pull/41`,
    body: '', auto_merge: autoMerge, head: { sha: head, ref, repo }, base: { sha: base, ref: 'main', repo } }));
  const checks = { total_count: 1, check_runs: [{ name: 'test', id: 1, app: { slug: 'github-actions', id: 15368 },
    status: checkStatus, conclusion: checkStatus === 'completed' ? 'success' : null, started_at: '2026-12-31T00:00:00Z',
    completed_at: checkStatus === 'completed' ? '2026-12-31T00:01:00Z' : null }] };
  writeFileSync(join(bin, 'gh'), `#!${process.execPath}
const fs = require('node:fs'), args = process.argv.slice(2), path = args[1];
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
if (args[0] !== 'api' || path === 'graphql') { process.stderr.write(${JSON.stringify(refusal)}); process.exit(1); }
const pull = JSON.parse(fs.readFileSync(${JSON.stringify(state)}));
const answer = value => process.stdout.write(JSON.stringify(value));
if (path.endsWith('/pulls/41/merge')) {
  if (!args.includes('PUT') || !args.includes('sha=' + pull.head.sha)) { process.stderr.write('HTTP 409: head changed'); process.exit(1); }
  fs.writeFileSync(${JSON.stringify(state)}, JSON.stringify({ ...pull, state: 'closed', merged: true,
    merged_at: '2026-12-31T00:02:00Z', merge_commit_sha: 'c'.repeat(40) }));
  answer({ merged: true, sha: 'c'.repeat(40) });
} else if (path.includes('/check-runs')) answer(${JSON.stringify(checks)});
else answer(path.includes('/pulls?') ? [pull] : pull);
`);
  chmodSync(join(bin, 'gh'), 0o755); process.env.PATH = `${bin}:${PATH}`;
  const promote = async (options = {}) => {
    const out = [], planPath = join(parent, 'plan.json');
    const run = argv => runSourcePromotion({ root, argv, profile, out: line => out.push(JSON.parse(line)), ...options });
    assert.equal(await run(['plan', `--ref=${ref}`]), 0);
    writeFileSync(planPath, JSON.stringify(out[0]));
    const code = await run(['apply', `--plan=${planPath}`, `--authorize=${out[0].confirmation}`, `--authority-head=${head}`]);
    return { code, result: out.at(-1) };
  };
  return { root, profile, head, promote, calls: () => readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) };
}

test('a review is read over REST when GraphQL is refused', async t => {
  const { root, profile, head } = await fixture(t, { autoMerge: { merge_method: 'squash' } });
  const observed = observeGitHubReview({ ref, expectedHead: head, profile, cwd: root });
  assert.equal(observed.sourceHeadBound, true);
  assert.equal(observed.review.number, 41);
  assert.notEqual(observed.review.autoMergeRequest, null, 'an armed review must not look unarmed');
  assert.equal(observeGitHubReview({ ref, expectedHead: 'f'.repeat(40), profile, cwd: root }).sourceHeadBound, false);
});

test('a permission denial never falls back to REST', async t => {
  const { root, calls } = await fixture(t, { refusal: DENIED });
  assert.equal(listReviews(ref, { cwd: root, repository: 'owner/repo', limit: 1, fields: 'number' }), null);
  assert.deepEqual(calls().map(args => args[0]), ['pr']);
});

test('END squash-merges the exact head over REST when GraphQL is refused', async t => {
  const { head, promote, calls } = await fixture(t);
  const { code, result } = await promote();
  assert.equal(code, 0);
  assert.deepEqual([result.state, result.head, result.mergeCommit], ['merged', head, 'c'.repeat(40)]);
  const merges = calls().filter(args => args[1]?.endsWith('/merge'));
  assert.equal(merges.length, 1);
  assert(merges[0].includes('merge_method=squash') && merges[0].includes(`sha=${head}`));
});

test('END leaves the review open when its merge is denied', async t => {
  const { promote, calls } = await fixture(t, { refusal: DENIED });
  await assert.rejects(promote(), { reason: 'blocked-source-promotion-provider-rejected' });
  assert(!calls().some(args => args.includes('PUT')));
});

const ordering = profile => ({ available: true, identityBound: true, repo: profile.repository, observationErrors: [],
  blockingObservationErrors: [], autoMerge: true, strict: true, requiredChecks: ['test'], effectiveMergeMethods: ['squash'],
  handoffPolicySatisfied: true, pullRequestRequired: true, pullRequestPolicySatisfied: true,
  policy: { mergeQueueRequired: false }, queueEnabled: false, queuePolicySatisfied: false, mergeGroupSupported: null });

test('END waits for pending checks when auto-merge cannot be requested', async t => {
  const { promote, calls } = await fixture(t, { checkStatus: 'in_progress' });
  const { code, result } = await promote({ observeOrdering: ({ profile }) => ordering(profile) });
  assert.deepEqual([code, result.state], [2, 'waiting']);
  assert.match(result.reason, /rerun END/u);
  assert(!calls().some(args => args.includes('PUT')), 'a pending review is never merged');
});

test('LAND says why it cannot update a review whose queue state is unreadable', async t => {
  const { root, profile, head } = await fixture(t);
  assert.throws(() => assertOpenReviewUpdate({ ref, expectedHead: head, expectedPr: 41, profile, cwd: root }),
    { reason: 'blocked-publication-review-queue-unknown' });
});
