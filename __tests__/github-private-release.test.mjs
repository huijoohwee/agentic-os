import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { privateBlockers, verifyBudget, verifyFreeHost, verifyPin, verifyPrivateReview,
  verifyRun } from '../lib/github-private-release.mjs';

const account = 'a', repository = 'github.com/a/b', base = 'a'.repeat(40), head = 'b'.repeat(40);
const scope = {account, repository, repositoryId: 1, head, base};
const entry = {id: 1, workflow: '.github/workflows/check.yml', check: 'check'};
const plan = {repository: 'a/b', ref: 'lane', base, head, mode: 'direct', method: 'squash', pr: 2};
const now = Date.now();
const receipt = {...scope, verifiedAt: new Date(now).toISOString(), plan: 'free', hardCapUsd: 0,
  computeIncludedUsd: 12, computeUsedUsd: 0, storageIncludedGB: 0.5, storageUsedGB: 0, usageBlocked: true};

test('fresh operator evidence requires exact identity, cap and spare capacity', () => {
  verifyBudget(receipt, scope, now);
  for (const change of [{head: base}, {repositoryId: 5}, {storageUsedGB: 0.4}, {computeUsedUsd: 11},
    {plan: 'pro'}, {usageBlocked: false}, {hardCapUsd: 1}, {storageUsedGB: null}, {computeUsedUsd: -1}])
    assert.throws(() => verifyBudget({...receipt, ...change}, scope, now));
  for (const key of Object.keys(receipt))
    assert.throws(() => verifyBudget({...receipt, [key]: undefined}, scope, now));
  for (const time of [now - 1, now + 1800001]) assert.throws(() => verifyBudget(receipt, scope, time));
});

test('ordinary repositories retain blockers and enrollment never absorbs extra errors', () => {
  const blockers = ['pull-request', 'required-checks'];
  assert.equal(privateBlockers({}, blockers, {profile: {repository}}), blockers);
  const profile = {repository: 'github.com/huijoohwee/agentic-data'};
  const state = {identityBound: true, available: true, repo: profile.repository,
    observationErrors: ['rulesets', 'classic-protection']};
  for (const reasons of [[], [...blockers, 'queue'], ['required-checks']])
    assert.throws(() => privateBlockers(state, reasons, {profile}), /observations/);
  assert.throws(() => privateBlockers({...state, identityBound: false}, blockers, {profile}), /observations/);
  assert.throws(() => privateBlockers(state, blockers, {profile}), /profile/);
});

test('Free feature denial must be explicit on every endpoint and main unprotected', () => {
  const repo = {id: 1, full_name: 'a/b', private: true, visibility: 'private', owner: {type: 'User', login: account},
    permissions: {admin: true}, fork: false, archived: false, disabled: false, default_branch: 'main',
    allow_squash_merge: true, delete_branch_on_merge: false};
  const branch = {name: 'main', protected: false, protection: {enabled: false}, commit: {sha: base}};
  const denied = {value: null, status: 403,
    message: 'Upgrade to GitHub Pro or make this repository public to enable this feature.'};
  const read = path => path === '' ? repo : path === '/branches/main' ? branch : denied;
  verifyFreeHost(read, scope);
  for (const path of ['/branches/main/protection', '/rulesets', '/rules/branches/main'])
    for (const change of [{status: 404}, {value: []}, {message: 'Forbidden'}])
      assert.throws(() => verifyFreeHost(p => p === path ? {...denied, ...change} : read(p), scope));
  for (const change of [{fork: true}, {private: false}, {permissions: {}}, {id: 3}, {delete_branch_on_merge: true}])
    assert.throws(() => verifyFreeHost(p => p ? read(p) : {...repo, ...change}, scope));
  branch.protected = true;
  assert.throws(() => verifyFreeHost(read, scope));
});

test('only a matching lock, manifest and audited workflow pin can change', () => {
  const workflow = 'uses: owner-reuse@PIN';
  const spec = {...entry, workflowDigest: createHash('sha256').update(workflow).digest('hex')};
  const integrity = 'sha512-' + 'A'.repeat(86) + '==';
  const pin = {base, head, revision: head, integrity};
  const git = (cmd, ...args) => {
    if (cmd === 'merge-base') return '';
    if (cmd === 'diff') return [entry.workflow, 'package-lock.json', 'package.json'].join('\n');
    if (cmd === 'ls-tree') return args.includes('-r') ? entry.workflow : '100644 blob x';
    const [revision, path] = args[0].split(':');
    const resolved = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + revision;
    const manifest = {devDependencies: {'agentic-os': resolved}};
    if (path === entry.workflow) return workflow.replace('PIN', revision);
    return JSON.stringify(path === 'package.json' ? manifest :
      {packages: {'': manifest, 'node_modules/agentic-os': {resolved, integrity}}});
  };
  verifyPin(git, spec, pin);
  assert.throws(() => verifyPin(git, spec, {...pin, revision: base}));
  for (const file of [entry.workflow, 'package-lock.json', 'package.json'])
    assert.throws(() => verifyPin((cmd,...a) => git(cmd,...a) + (a[0] === head + ':' + file ? ' ' : ''), spec, pin));
});

test('no queue, draft, requested review, drift or conflicting pull', () => {
  const pull = {number: 2, state: 'open', draft: false, mergeable: true, mergeable_state: 'clean',
    auto_merge: null, requested_reviewers: [], requested_teams: [],
    base: {repo: entry, ref: 'main', sha: base}, head: {repo: entry, ref: 'lane', sha: head}};
  verifyPrivateReview(pull, plan, 1);
  for (const change of [{draft: true}, {auto_merge: {}}, {requested_reviewers: [{}]}, {mergeable: null},
    {mergeable_state: 'blocked'}, {head: pull.base}, {base: pull.head}])
    assert.throws(() => verifyPrivateReview({...pull, ...change}, plan, 1));
  assert.throws(() => verifyPrivateReview(pull, {...plan, mode: 'auto'}, 1));
});

test('bind successful GitHub Actions job to run, workflow, repository and review', () => {
  const check = {name: 'check', id: 4, head_sha: head, status: 'completed', conclusion: 'success',
    app: {id: 15368}, details_url: 'https://github.com/a/b/actions/runs/3/job/4'};
  const job = {...check, run_id: 3, run_attempt: 1, check_run_url: 'https://api.github.com/repos/a/b/check-runs/4'};
  const run = {...check, id: 3, run_attempt: 1, path: entry.workflow, event: 'pull_request',
    head_branch: plan.ref, repository: entry, head_repository: entry};
  const read = p => p.includes('/jobs/') ? job : p.includes('/runs/') ? run : [];
  verifyRun(read, plan, entry, [check]);
  for (const list of [[], [check, check], [{...check, app: {id: 1}}], [{...check, head_sha: base}]])
    assert.throws(() => verifyRun(read, plan, entry, list));
  for (const change of [{path: 'other'}, {event: 'push'}, {run_attempt: 2}, {head_repository: null}])
    assert.throws(() => verifyRun(p => read(p) === run ? {...run, ...change} : read(p), plan, entry, [check]));
  assert.throws(() => verifyRun(() => [{state: 'CHANGES_REQUESTED'}], plan, entry, [check]));
});
