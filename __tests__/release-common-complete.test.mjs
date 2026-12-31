import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { startWorkflow } from '../bin/agentic-os-workflow.mjs';
import { fileURLToPath } from 'node:url';
import { applyUserCleanup, createRetirementOpenReaderProbe, launcherProcesses } from '../bin/agentic-os-cleanup-user.mjs';
import { releaseInstalledPackages } from '../src/cleanup-manifest.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { git } from '../src/git.mjs';
import { ensureRepositoryTrust } from '../src/git-repository.mjs';
import { get, put } from '../src/lane-records.mjs';
import { createRepositoryProfile, governanceDigest } from '../src/governance.mjs';
import { removeInactiveProgressiveCompletionTarget } from '../src/cleanup.mjs';
import {
  resolveProgressiveCleanupRequest,
  resolveCloseoutCleanupPolicy,
  resolveReleaseCommonCleanupRequest,
  runProgressiveCompletion,
  runReleaseCommonCleanup,
  runReleaseCommonCompleteWait,
  runReleaseCommonLocalCleanup,
  watchReleaseCommonReview,
} from '../bin/agentic-os-release-common-complete.mjs';

const CLI = fileURLToPath(new URL('../bin/agentic-os.mjs', import.meta.url));

function clock() {
  let time = 0;
  const waits = [];
  return {
    now: () => time,
    sleep: async (ms) => { waits.push(ms); time += ms; },
    waits,
  };
}

function profile(cleanup = {
  localBranch: 'retain',
  remoteBranch: 'retain',
  remoteTrackingRef: 'retain',
  unreachableObjects: 'retain',
  worktreeProjection: 'quarantine',
  worktreeRegistration: 'quarantine',
}) {
  return createRepositoryProfile({
    repository: 'github.com/owner/repo',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: {
      repository: { id: 'git', version: '1' },
      provider: { id: 'github', version: '1' },
    },
    requiredChecks: ['budgets', 'test'],
    cleanup,
  });
}

function completeFixture(t, reviewState = 'MERGED', cleanup = profile().cleanup) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-release-common-complete-')));
  const root = join(parent, 'repo');
  const bare = join(parent, 'remote.git');
  const lane = join(parent, 'lane');
  const support = join(parent, 'bin');
  const ref = 'agent/test-device/complete';
  const run = (args, cwd = root) => git(args, { cwd });
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  mkdirSync(root);
  mkdirSync(support);
  git(['init', '--quiet', '--bare', bare], { cwd: parent });
  run(['init', '--quiet', '--initial-branch=main']);
  run(['config', 'user.name', 'Fixture']);
  run(['config', 'user.email', 'fixture@example.invalid']);
  writeFileSync(join(root, 'base.txt'), 'base\n');
  writeFileSync(join(root, 'native-prd-tad-adr-mvp-gtm.md'), '# Native plan\n');
  const repositoryProfile = profile(cleanup);
  writeFileSync(join(root, '.agentic-os.json'), `${JSON.stringify(repositoryProfile, null, 2)}\n`);
  run(['add', 'base.txt', '.agentic-os.json', 'native-prd-tad-adr-mvp-gtm.md']);
  run(['commit', '--quiet', '--message', 'base']);
  ensureRepositoryTrust(root, repositoryProfile, { allowCreate: true });
  const base = run(['rev-parse', 'HEAD']);
  run(['remote', 'add', 'origin', bare]);
  run(['push', '--quiet', '--set-upstream', 'origin', 'main']);
  run(['remote', 'set-url', 'origin', 'https://github.com/owner/repo.git']);
  run(['worktree', 'add', '--quiet', '-b', ref, lane, 'main']);
  writeFileSync(join(lane, 'candidate.txt'), 'candidate\n');
  run(['add', 'candidate.txt'], lane);
  run(['commit', '--quiet', '--message', 'candidate'], lane);
  const head = run(['rev-parse', 'HEAD'], lane);
  run(['push', '--quiet', bare, `${ref}:${ref}`], lane);
  if (reviewState === 'MERGED') {
    run(['merge', '--quiet', '--ff-only', ref]);
    run(['push', '--quiet', bare, 'main']);
  }
  put({
    ref,
    device: 'test-device',
    scope: 'complete',
    state: 'published',
    base: 'refs/remotes/origin/main',
    baseSha: base,
    worktree: lane,
    pr: 41,
    createdAt: new Date(0).toISOString(),
    head,
  }, root);
  const review = {
    number: 41,
    state: reviewState,
    url: 'https://github.com/owner/repo/pull/41',
    mergeStateStatus: reviewState === 'MERGED' ? 'CLEAN' : 'BLOCKED',
    headRefOid: head,
    headRefName: ref,
    baseRefName: 'main',
    headRepository: { nameWithOwner: 'owner/repo' },
    isCrossRepository: false,
    body: `Source-Head: ${head}`,
  };
  const pull = {
    number: 41,
    merged: reviewState === 'MERGED',
    state: reviewState === 'MERGED' ? 'closed' : 'open',
    base: { ref: 'main', repo: { full_name: 'owner/repo' } },
    head: { ref, sha: head, repo: { full_name: 'owner/repo' } },
    merge_commit_sha: reviewState === 'MERGED' ? run(['rev-parse', 'HEAD']) : null,
    merged_at: reviewState === 'MERGED' ? '2026-09-20T00:00:20Z' : null,
    html_url: review.url,
  };
  const checkRuns = {
    total_count: 2,
    check_runs: [
      {
        name: 'budgets',
        status: 'completed',
        conclusion: 'success',
        head_sha: head,
        app: { slug: 'github-actions', id: 15368 },
        id: 601,
        details_url: 'https://github.com/owner/repo/actions/runs/501/job/601',
        completed_at: '2026-09-20T00:00:10Z',
      },
      {
        name: 'test',
        status: 'completed',
        conclusion: 'success',
        head_sha: head,
        app: { slug: 'github-actions', id: 15368 },
        id: 602,
        details_url: 'https://github.com/owner/repo/actions/runs/501/job/602',
        completed_at: '2026-09-20T00:00:11Z',
      },
    ],
  };
  const workflowRun = {
    id: 501,
    head_sha: head,
    head_branch: ref,
    repository: { full_name: 'owner/repo' },
    head_repository: { full_name: 'owner/repo' },
    event: 'pull_request',
    path: '.github/workflows/ci.yml',
    status: 'completed',
    conclusion: 'success',
    run_attempt: 1,
  };
  const gh = join(support, 'gh');
  writeFileSync(gh, [
    '#!/bin/sh',
    'if [ "$1" = "pr" ] && [ "$2" = "list" ]; then',
    `  printf '%s\\n' '${JSON.stringify([review])}'`,
    '  exit 0',
    'fi',
    'if [ "$1" = "api" ]; then',
    '  for last; do :; done',
    `  if [ "$last" = 'repos/owner/repo/pulls/41' ]; then printf '%s\\n' '${JSON.stringify(pull)}'; exit 0; fi`,
    `  if [ "$last" = 'repos/owner/repo/commits/${head}/check-runs?filter=latest&per_page=100' ]; then printf '%s\\n' '${JSON.stringify(checkRuns)}'; exit 0; fi`,
    `  if [ "$last" = 'repos/owner/repo/actions/runs/501' ]; then printf '%s\\n' '${JSON.stringify(workflowRun)}'; exit 0; fi`,
    'fi',
    'exit 1',
    '',
  ].join('\n'));
  chmodSync(gh, 0o755);
  const gitWrapper = join(support, 'git');
  writeFileSync(gitWrapper, [
    '#!/bin/sh',
    'if [ "$1" = "-c" ] && [ "$3" = "fetch" ]; then',
    '  exec "$AGENTIC_OS_TEST_REAL_GIT" -c "$2" fetch --no-tags --atomic --no-write-fetch-head --no-auto-maintenance -- "$AGENTIC_OS_TEST_BARE" "+refs/heads/*:refs/remotes/origin/*"',
    'fi',
    'exec "$AGENTIC_OS_TEST_REAL_GIT" "$@"',
    '',
  ].join('\n'));
  chmodSync(gitWrapper, 0o755);
  return { root, ref, bare, support, lane };
}

function complete(subject, timeoutMs) {
  return spawnSync(process.execPath, [CLI, 'release-common', 'complete', `--ref=${subject.ref}`,
    `--timeout-ms=${timeoutMs}`], {
    cwd: subject.root,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${subject.support}:${process.env.PATH}`,
      AGENTIC_OS_TEST_REAL_GIT: execFileSync('which', ['git'], { encoding: 'utf8' }).trim(),
      AGENTIC_OS_TEST_BARE: subject.bare,
    },
  });
}

function emptyActiveFixture(t) {
  const subject = completeFixture(t, 'OPEN');
  const ref = 'agent/test-device/empty-active', lane = join(dirname(subject.lane), 'empty-active');
  const base = git(['rev-parse', 'HEAD'], { cwd: subject.root });
  git(['worktree', 'add', '--quiet', '-b', ref, lane, 'main'], { cwd: subject.root });
  put({ ref, device: 'test-device', scope: 'empty-active', state: 'active',
    base: 'refs/remotes/origin/main', baseSha: base, worktree: lane, pr: null,
    createdAt: new Date(0).toISOString(), writePaths: ['docs/example.md'] }, subject.root);
  return { ...subject, ref, lane, base };
}

function retireEmptyActive(subject) {
  return spawnSync(process.execPath, [CLI, 'release-common', 'retire-empty-active', `--ref=${subject.ref}`], {
    cwd: subject.root,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${subject.support}:${process.env.PATH}`,
      AGENTIC_OS_TEST_REAL_GIT: execFileSync('which', ['git'], { encoding: 'utf8' }).trim(),
      AGENTIC_OS_TEST_BARE: subject.bare,
    },
  });
}

function exactReservationRelease(subject, overrides = {}) {
  const [mode, type, oid] = git(['ls-tree', '--format=%(objectmode) %(objecttype) %(objectname)', subject.base, '--', 'base.txt'], { cwd: subject.root }).split(' ');
  const entry = { mode, type, oid }, body = { schema: 'agentic-os/reservation-path-release/v1', path: 'base.txt',
    laneHead: subject.base, protectedHead: subject.base, lanePathEntry: entry, protectedPathEntry: { ...entry }, bytesDiffer: false, ...overrides };
  const { digest: _ignored, ...unsigned } = body;
  return { ...body, digest: governanceDigest(unsigned) };
}

test('watch reports changed review progress and succeeds on merge', async () => {
  const timer = clock();
  const states = ['OPEN', 'OPEN', 'MERGED'];
  const events = [];
  const result = await watchReleaseCommonReview({ ref: 'agent/test/complete', head: 'a'.repeat(40), pr: 41 }, {
    timeoutMs: 20_000,
    now: timer.now,
    sleep: timer.sleep,
    emit: (event) => events.push(event),
    observeReview: async () => ({
      sourceHeadBound: true,
      reason: null,
      review: {
        number: 41,
        state: states.shift(),
        url: 'https://github.com/owner/repo/pull/41',
        mergeStateStatus: states.length === 2 ? 'BLOCKED' : 'CLEAN',
      },
    }),
  });
  assert.equal(result.code, 0);
  assert.deepEqual(timer.waits, [5000, 5000]);
  assert.deepEqual(events.filter((event) => event.event === 'review_changed').map((event) => event.state),
    ['OPEN', 'OPEN', 'MERGED']);
});

test('unchanged review yields after two reads without authorizing closeout', async () => {
  const timer = clock(), events = [];
  const result = await watchReleaseCommonReview({ ref: 'agent/test/complete', head: 'a'.repeat(40) }, {
    ...timer, emit: event => events.push(event),
    observeReview: async () => ({ sourceHeadBound: true, review: { state: 'OPEN' } }),
  });
  assert.equal(result.code, 2);
  assert.equal(result.reason, 'unchanged-state');
  assert.equal(result.polls, 2);
  assert.deepEqual(timer.waits, [5000]);
  assert.equal(events.at(-1).event, 'verified_wait');
  assert.equal(events.at(-1).recheckAfterMs, 60000);
  assert.equal(events.at(-1).nextAction, 'continue_independent_work');
  assert.ok(events.every(event => event.authority === false && event.event !== 'merged'));
});

test('review count/deadline limits reject long waits and late merge evidence', async () => {
  const binding = { ref: 'agent/test/complete', head: 'a'.repeat(40) };
  await assert.rejects(watchReleaseCommonReview(binding, { timeoutMs: 60001,
    observeReview: () => assert.fail('provider called') }), /timeout-ms/);
  const timer = clock(); let calls = 0;
  const result = await watchReleaseCommonReview(binding, { ...timer, initialMs: 1,
    observeReview: async () => ({ sourceHeadBound: true,
      review: { state: 'OPEN', mergeStateStatus: `progress-${++calls}` } }),
  });
  assert.equal(result.code, 2);
  assert.equal(result.polls, 12);
  assert.equal(result.reason, 'observation-budget-elapsed');
  const late = clock();
  const expired = await watchReleaseCommonReview(binding, { ...late, timeoutMs: 1,
    observeReview: async (_, { remainingMs }) => {
      assert.equal(remainingMs(), 1); await late.sleep(2);
      return { sourceHeadBound: true, review: { state: 'MERGED' } };
    },
  });
  assert.equal(expired.code, 2);
  assert.equal(expired.reason, 'observation-window-elapsed');
});

for (const cachedReview of [41, null]) test(`complete reports an exact merged review and retains the mounted lane with cached PR ${cachedReview}`, (t) => {
  const subject = completeFixture(t, 'MERGED');
  put({ ref: subject.ref, pr: cachedReview }, subject.root);
  const result = complete(subject, 1000);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"event":"merged"/u);
  assert.match(result.stdout, /"schema":"agentic-os\/sprint-finish\/v1"/u);
  assert.match(result.stdout, /"schema":"agentic-os\/completion-status\/v1"/u);
  assert.doesNotMatch(result.stderr, /blocked-release-common-complete-cleanup-required/u);
  assert.equal(existsSync(subject.lane), true);
  const statuses = result.stdout.split('\n')
    .filter((line) => line.includes('"schema":"agentic-os/completion-status/v1"'))
    .map((line) => JSON.parse(line));
  const settled = statuses.at(-1);
  assert.equal(settled.closeout.missionState, 'continuable');
  assert.equal(settled.lane.mounted, true);
  assert.equal(settled.closeout.laneDisposition, 'awaiting-cleanup');
  assert.equal(settled.cleanupVerified, false);
});

test('retire-empty-active quarantines one clean zero-candidate lane with a native receipt', (t) => {
  const subject = emptyActiveFixture(t);
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 0, result.stderr);
  const receipt = result.stdout.split('\n').filter(line => line.startsWith('{'))
    .map(line => JSON.parse(line)).find(value => value.schema === 'agentic-os/empty-active-lane-retirement-receipt/v1');
  assert.ok(receipt, result.stdout);
  assert.equal(receipt.result, 'quarantined');
  assert.equal(receipt.noCandidateCommitted, true);
  assert.equal(receipt.bytesDeleted, false);
  assert.equal(receipt.branchesMutated, false);
  assert.equal(receipt.objectsMutated, false);
  assert.equal(existsSync(subject.lane), false);
  assert.equal(git(['rev-parse', `refs/heads/${subject.ref}`], { cwd: subject.root }), subject.base);
  const status = spawnSync(process.execPath, [CLI, 'completion', 'status', `--ref=${subject.ref}`], {
    cwd: subject.root,
    encoding: 'utf8',
  });
  assert.equal(status.status, 0, status.stderr);
  const observed = JSON.parse(status.stdout);
  assert.equal(observed.cleanupVerified, true);
  assert.equal(observed.closeout.laneDisposition, 'quarantined');
  assert.equal(observed.closeout.missionState, 'source_complete');
});

test('retire-empty-active preserves unrelated canonical drafts and rejects tracked edits', (t) => {
  const subject = emptyActiveFixture(t);
  const drafts = join(subject.root, '.local-plans');
  mkdirSync(drafts);
  const draft = join(drafts, 'draft.md');
  writeFileSync(draft, 'keep this draft\n');
  const tracked = join(subject.root, 'base.txt');
  writeFileSync(tracked, 'changed canonical source\n');
  const blocked = retireEmptyActive(subject);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /blocked-empty-active-lane-retirement-canonical/u);
  assert.equal(existsSync(subject.lane), true);
  writeFileSync(tracked, 'base\n');
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(subject.lane), false);
  assert.equal(readFileSync(draft, 'utf8'), 'keep this draft\n');
});

test('retire-empty-active accepts a recorded head that exactly equals its admitted base', (t) => {
  const subject = emptyActiveFixture(t);
  put({ ref: subject.ref, device: 'test-device', scope: 'empty-active', state: 'active',
    base: 'refs/remotes/origin/main', baseSha: subject.base, worktree: subject.lane, pr: null,
    createdAt: new Date(0).toISOString(), writePaths: ['docs/example.md'], head: subject.base }, subject.root);
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(subject.lane), false);
});

test('retire-empty-active accepts only unchanged, exact handoff releases and records their digest', t => {
  const subject = emptyActiveFixture(t), evidence = exactReservationRelease(subject);
  put({ ref: subject.ref, device: 'test-device', scope: 'empty-active', state: 'active', base: 'refs/remotes/origin/main',
    baseSha: subject.base, worktree: subject.lane, pr: null, createdAt: new Date(0).toISOString(),
    writePaths: ['docs/example.md'], handoff: { reservationPathReleases: [evidence] } }, subject.root);
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 0, result.stderr);
  const receipt = result.stdout.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line))
    .find(value => value.schema === 'agentic-os/empty-active-lane-retirement-receipt/v1');
  assert.equal(receipt.reservationReleaseDigest, governanceDigest([evidence]));
});

test('retire-empty-active accepts a protected change after an exact release', t => {
  const subject = emptyActiveFixture(t), evidence = exactReservationRelease(subject);
  writeFileSync(join(subject.root, 'base.txt'), 'successor change\n');
  git(['add', 'base.txt'], { cwd: subject.root });
  git(['commit', '--quiet', '-m', 'Advance protected source'], { cwd: subject.root });
  git(['update-ref', 'refs/remotes/origin/main', git(['rev-parse', 'HEAD'], { cwd: subject.root })], { cwd: subject.root });
  put({ ref: subject.ref, device: 'test-device', scope: 'empty-active', state: 'active',
    base: 'refs/remotes/origin/main', baseSha: subject.base, worktree: subject.lane, pr: null,
    createdAt: new Date(0).toISOString(), writePaths: [], handoff: { reservationPathReleases: [evidence] } }, subject.root);
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(subject.lane), false);
  assert.equal(readFileSync(join(subject.root, 'base.txt'), 'utf8'), 'successor change\n');
});

for (const changed of [false, true]) test(`retire-empty-active checks released bytes after a protected advance (changed=${changed})`, t => {
  const subject = emptyActiveFixture(t);
  const file = changed ? 'base.txt' : 'different.txt';
  writeFileSync(join(subject.root, file), 'advance\n');
  git(['add', file], { cwd: subject.root });
  git(['commit', '--quiet', '-m', 'Advance protected source'], { cwd: subject.root });
  const protectedHead = git(['rev-parse', 'HEAD'], { cwd: subject.root });
  git(['update-ref', 'refs/remotes/origin/main', protectedHead], { cwd: subject.root });
  const evidence = exactReservationRelease(subject, { protectedHead });
  put({ ref: subject.ref, device: 'test-device', scope: 'empty-active', state: 'active',
    base: 'refs/remotes/origin/main', baseSha: subject.base, worktree: subject.lane, pr: null,
    createdAt: new Date(0).toISOString(), writePaths: [], handoff: { reservationPathReleases: [evidence] } }, subject.root);
  const result = retireEmptyActive(subject);
  assert.equal(result.status, changed ? 1 : 0, result.stderr);
  if (changed) assert.match(result.stderr, /blocked-empty-active-lane-retirement-handoff/u);
  assert.equal(existsSync(subject.lane), changed);
});

for (const invalid of [{ bytesDiffer: true }, { path: '../base.txt' }]) test(`retire-empty-active rejects invalid release evidence ${JSON.stringify(invalid)}`, t => {
  const subject = emptyActiveFixture(t), evidence = exactReservationRelease(subject, invalid);
  put({ ref: subject.ref, device: 'test-device', scope: 'empty-active', state: 'active', base: 'refs/remotes/origin/main',
    baseSha: subject.base, worktree: subject.lane, pr: null, createdAt: new Date(0).toISOString(),
    writePaths: ['docs/example.md'], handoff: { reservationPathReleases: [evidence] } }, subject.root);
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 1); assert.match(result.stderr, /blocked-empty-active-lane-retirement-handoff/u);
  assert.equal(existsSync(subject.lane), true);
});

test('retire-empty-active ignores an unmounted stale reservation when releasing unchanged paths', t => {
  const subject = emptyActiveFixture(t), evidence = exactReservationRelease(subject);
  put({ ref: 'agent/test-device/other', device: 'test-device', scope: 'other', state: 'active', base: 'refs/remotes/origin/main',
    baseSha: subject.base, worktree: join(dirname(subject.lane), 'other'), pr: null, createdAt: new Date(0).toISOString(), writePaths: ['base.txt'] }, subject.root);
  put({ ref: subject.ref, device: 'test-device', scope: 'empty-active', state: 'active', base: 'refs/remotes/origin/main',
    baseSha: subject.base, worktree: subject.lane, pr: null, createdAt: new Date(0).toISOString(),
    writePaths: ['docs/example.md'], handoff: { reservationPathReleases: [evidence] } }, subject.root);
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(subject.lane), false);
});

test('retire-empty-active refuses a handoff path still reserved by another mounted lane', t => {
  const subject = emptyActiveFixture(t), evidence = exactReservationRelease(subject), otherRef = 'agent/test-device/other', otherLane = join(dirname(subject.lane), 'other');
  git(['worktree', 'add', '--quiet', '-b', otherRef, otherLane, 'main'], { cwd: subject.root });
  put({ ref: otherRef, device: 'test-device', scope: 'other', state: 'active', base: 'refs/remotes/origin/main',
    baseSha: subject.base, worktree: otherLane, pr: null, createdAt: new Date(0).toISOString(), writePaths: ['base.txt'] }, subject.root);
  put({ ref: subject.ref, device: 'test-device', scope: 'empty-active', state: 'active', base: 'refs/remotes/origin/main',
    baseSha: subject.base, worktree: subject.lane, pr: null, createdAt: new Date(0).toISOString(),
    writePaths: ['docs/example.md'], handoff: { reservationPathReleases: [evidence] } }, subject.root);
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 1); assert.match(result.stderr, /blocked-empty-active-lane-retirement-handoff/u);
  assert.equal(existsSync(subject.lane), true);
});

for (const mutation of ['candidate', 'dirty']) test(`retire-empty-active refuses a ${mutation} lane without cleanup`, (t) => {
  const subject = emptyActiveFixture(t);
  if (mutation === 'candidate') {
    writeFileSync(join(subject.lane, 'candidate.txt'), 'candidate\n');
    git(['add', 'candidate.txt'], { cwd: subject.lane });
    git(['commit', '--quiet', '--message', 'candidate'], { cwd: subject.lane });
  } else writeFileSync(join(subject.lane, 'dirty.txt'), 'dirty\n');
  const result = retireEmptyActive(subject);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /blocked-empty-active-lane-retirement-(target|dirty)/u);
  assert.equal(existsSync(subject.lane), true);
});

test('release-common complete returns success when the profile retains worktree cleanup', (t) => {
  const subject = completeFixture(t, 'MERGED', {
    localBranch: 'retain',
    remoteBranch: 'retain',
    remoteTrackingRef: 'retain',
    unreachableObjects: 'retain',
    worktreeProjection: 'retain',
    worktreeRegistration: 'retain',
  });
  const result = complete(subject, 1000);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"event":"merged"/u);
  assert.match(result.stdout, /"schema":"agentic-os\/completion-status\/v1"/u);
  const status = JSON.parse(result.stdout.split('\n')
    .filter((line) => line.includes('"schema":"agentic-os/completion-status/v1"')).at(-1));
  assert.equal(status.closeout.missionState, 'source_complete');
  assert.equal(status.closeout.laneDisposition, 'retained');
  assert.equal(status.lane.mounted, true);
});

test('release-common local cleanup preserves inherited review evidence for a same-head successor', async t => {
  const subject = completeFixture(t, 'MERGED'), head = git(['rev-parse', 'HEAD'], { cwd: subject.lane }),
    baseSha = git(['rev-parse', `${subject.ref}^`], { cwd: subject.lane }),
    successorRef = 'agent/test-device/complete-successor';
  git(['checkout', '-b', successorRef, head], { cwd: subject.lane });
  git(['update-ref', 'refs/remotes/origin/main', head], { cwd: subject.root });
  put({ ref: successorRef, device: 'test-device', scope: 'complete-successor', state: 'active',
    base: 'refs/remotes/origin/main', baseSha, worktree: subject.lane, pr: null,
    createdAt: new Date(0).toISOString(), head,
    handoff: { schema: 'agentic-os-lane-successor/v1', predecessorRef: subject.ref, predecessorHead: head } }, subject.root);
  const pull = { number: 41, state: 'closed', merged: true, merged_at: '2026-09-20T00:00:20Z', merge_commit_sha: head,
    html_url: 'https://github.com/owner/repo/pull/41', base: { ref: 'main', repo: { full_name: 'owner/repo' } },
    head: { ref: subject.ref, sha: head, repo: { full_name: 'owner/repo' } } };
  const checkRuns = { total_count: 2, check_runs: ['budgets', 'test'].map((name, index) => ({ name,
    status: 'completed', conclusion: 'success', head_sha: head, app: { slug: 'github-actions', id: 15368 },
    id: 601 + index, details_url: `https://github.com/owner/repo/actions/runs/501/job/${601 + index}`,
    completed_at: `2026-09-20T00:00:${10 + index}Z` })) };
  const workflowRun = { id: 501, head_sha: head, head_branch: subject.ref, repository: { full_name: 'owner/repo' },
    head_repository: { full_name: 'owner/repo' }, event: 'pull_request', path: '.github/workflows/ci.yml',
    status: 'completed', run_attempt: 1 };
  const api = path => path.endsWith('/pulls/41') ? pull : path.includes('/check-runs?') ? checkRuns
    : path.endsWith('/actions/runs/501') ? workflowRun : assert.fail(`unexpected review API path: ${path}`);
  const output = [], errors = [];
  const code = await runReleaseCommonLocalCleanup({ root: subject.root, ref: successorRef, profile: profile(), api,
    observeReview: () => ({ sourceHeadBound: true, review: { number: 41, state: 'MERGED',
      headRefName: subject.ref, headRefOid: head } }), out: line => output.push(JSON.parse(line)), err: line => errors.push(line) });
  assert.equal(code, 0, errors.join('\n'));
  assert.ok(output.some(value => value.currentIntegration && value.workflow === null));
  assert.ok(output.some(value => value.schema === 'agentic-os/user-cleanup-receipt/v1' && value.result === 'quarantined'));
  assert.equal(existsSync(subject.lane), false);
});

/** A merged lane with installed packages, closed through END's own local cleanup. */
function installedLane(t, { projection = 'remove-clean', laterEdit = false, installed = true } = {}) {
  const subject = completeFixture(t, 'MERGED', { ...profile().cleanup, worktreeProjection: projection, worktreeRegistration: projection });
  const { root, lane, ref } = subject, outside = join(dirname(root), 'outside.txt');
  writeFileSync(join(lane, '.gitignore'), 'node_modules/\nruntime/\n');
  writeFileSync(join(lane, 'package-lock.json'), '{}\n');
  git(['add', '.'], { cwd: lane }); git(['commit', '--quiet', '-m', 'packages'], { cwd: lane });
  const head = git(['rev-parse', 'HEAD'], { cwd: lane });
  if (laterEdit) {
    git(['reset', '--quiet', '--hard', `${ref}~2`], { cwd: root }); git(['merge', '--quiet', '--squash', ref], { cwd: root });
    git(['commit', '--quiet', '-m', 'squashed lane'], { cwd: root });
  } else git(['merge', '--quiet', '--ff-only', ref], { cwd: root });
  const merged = git(['rev-parse', 'HEAD'], { cwd: root });
  if (laterEdit) { writeFileSync(join(root, 'candidate.txt'), 'changed later\n'); git(['commit', '--quiet', '-am', 'later work'], { cwd: root }); }
  git(['update-ref', 'refs/remotes/origin/main', 'HEAD'], { cwd: root });
  put({ ...get(ref, root), head }, root);
  writeFileSync(outside, 'not part of the lane\n');
  if (installed) for (const folder of ['node_modules/tool', 'packages/part/node_modules/tool']) {
    mkdirSync(join(lane, folder), { recursive: true }); writeFileSync(join(lane, folder, 'index.js'), 'installed\n');
  }
  if (installed) symlinkSync(outside, join(lane, 'node_modules/linked.txt'));
  const pull = { number: 41, state: 'closed', merged: true, merged_at: '2026-09-20T00:00:20Z', merge_commit_sha: merged,
    html_url: 'https://github.com/owner/repo/pull/41', base: { ref: 'main', repo: { full_name: 'owner/repo' } },
    head: { ref, sha: head, repo: { full_name: 'owner/repo' } } };
  const check_runs = ['budgets', 'test'].map((name, index) => ({ name, status: 'completed', conclusion: 'success',
    head_sha: head, app: { slug: 'github-actions', id: 15368 }, id: 601 + index,
    details_url: `https://github.com/owner/repo/actions/runs/501/job/${601 + index}`,
    completed_at: `2026-09-20T00:00:${10 + index}Z` }));
  const run = { id: 501, head_sha: head, head_branch: ref, repository: { full_name: 'owner/repo' },
    head_repository: { full_name: 'owner/repo' }, event: 'pull_request', path: '.github/workflows/ci.yml', status: 'completed', run_attempt: 1 };
  const api = path => path.endsWith('/pulls/41') ? pull : path.includes('/check-runs?') ? { total_count: 2, check_runs }
    : path.endsWith('/actions/runs/501') ? run : assert.fail(`unexpected review API path: ${path}`);
  const selected = profile({ ...profile().cleanup, worktreeProjection: projection, worktreeRegistration: projection });
  /** Runs the same cleanup as a command started by a shell that stays in the lane, as agents do. */
  const fromInside = () => {
    const script = join(dirname(root), 'end.mjs'), url = name => JSON.stringify(new URL(`../bin/${name}`, import.meta.url).href);
    writeFileSync(script, `import { runReleaseCommonLocalCleanup } from ${url('agentic-os-release-common-complete.mjs')};
      const answers = ${JSON.stringify([['/pulls/41', pull], ['/check-runs?', { total_count: 2, check_runs }], ['/actions/runs/501', run]])};
      process.exitCode = await runReleaseCommonLocalCleanup({ root: ${JSON.stringify(root)}, ref: ${JSON.stringify(ref)},
        profile: ${JSON.stringify(selected)}, api: path => answers.find(([part]) => path.includes(part))[1] });`);
    const result = spawnSync('bash', ['-c', 'cd "$1" && (cd "$2" && "$3" "$4"); exit $?', '_', lane, root, process.execPath, script], { encoding: 'utf8' });
    return [result.status, result.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line)), result.stderr.trim().split('\n').filter(Boolean)];
  };
  const close = async (cleanupDisposition, inside = false, { onPlan = () => {}, expected = 0 } = {}) => {
    let output = [], errors = [], code;
    if (inside) [code, output, errors] = fromInside();
    else code = await runReleaseCommonLocalCleanup({ root, ref, api, cleanupDisposition, profile: selected,
      out: line => { const value = JSON.parse(line); output.push(value); if (value.schema === 'agentic-os/user-cleanup-plan/v1') onPlan(); }, err: line => errors.push(line) });
    assert.equal(code, expected, errors.join('\n')); const plans = output.filter(value => value.schema === 'agentic-os/user-cleanup-plan/v1').length;
    if (expected) return { errors, plans };
    assert.equal(existsSync(lane), false); assert.equal(git(['rev-parse', ref], { cwd: root }), head, 'the branch keeps the work');
    assert.equal(readFileSync(outside, 'utf8'), 'not part of the lane\n', 'a linked file outside the lane is never followed');
    const receipt = output.at(-1); assert.equal(receipt.schema, 'agentic-os/user-cleanup-receipt/v1');
    const kept = receipt.projectionQuarantinePath;
    return { errors, plans, plan: output.at(-2), receipt, kept, packages: folder => existsSync(join(kept, folder, 'tool/index.js')) };
  };
  const retry = plan => applyUserCleanup(plan, { cwd: root, authorization: `agentic-os:user-cleanup:${plan.planDigest}`, stopped: true, api,
    resolvePolicy: () => resolveCloseoutCleanupPolicy(root, profile({ ...profile().cleanup, worktreeProjection: projection, worktreeRegistration: projection })),
    observeRemote: () => `${git(['rev-parse', 'refs/remotes/origin/main'], { cwd: root })}\trefs/heads/main` });
  return { ...subject, head, close, retry };
}
test('END removes a merged lane whose only leftovers are installed packages', async t => {
  const { receipt, kept } = await installedLane(t).close();
  assert.deepEqual([receipt.result, receipt.worktreeRemoved, receipt.branchRetained, kept], ['removed-clean', true, true, null]);
});
test('an END interrupted after removing the lane can finish, but only while the branch holds the work', async t => {
  const lane = installedLane(t), { plan, receipt } = await lane.close(), again = lane.retry(plan);
  assert.deepEqual([again.result, again.worktreeRemoved, again.targetPath], ['removed-clean', true, receipt.targetPath]);
  git(['update-ref', `refs/heads/${lane.ref}`, `${lane.head}^`], { cwd: lane.root });
  assert.throws(() => lane.retry(plan), { reason: 'remove-clean-not-eligible' });
});
test('END launched by a shell that stays in the lane still removes it', async t => {
  const { receipt, errors } = await installedLane(t).close(undefined, true);
  assert.equal(receipt.result, 'removed-clean'); assert.deepEqual(errors, []);
});
test('END removes a lane that another program only watches, and names a program that uses it', async t => {
  const start = async (code, folder) => {
    const child = spawn(process.execPath, ['-e', `${code}; console.log(1); setInterval(() => {}, 1000)`, folder], { cwd: tmpdir(), stdio: ['ignore', 'pipe', 'ignore'] });
    t.after(() => child.kill()); await once(child.stdout, 'data'); return child;
  };
  const watched = installedLane(t); await start("require('fs').openSync(process.argv[1], 'r')", watched.lane);
  assert.equal((await watched.close()).receipt.result, 'removed-clean');
  const used = installedLane(t), user = await start("require('fs').openSync(process.argv[1] + '/node_modules/tool/index.js', 'r')", used.lane);
  const { receipt, errors, packages } = await used.close();
  assert.equal(receipt.result, 'quarantined'); assert.equal(packages('node_modules'), true);
  assert.match(errors.join(), new RegExp(`because \\S+ ${user.pid} still uses the lane`, 'u'));
});
test('END finishes while another lane works, and looks again when shared Git state changes', async t => {
  const busy = projection => {
    const lane = installedLane(t, { projection }), peer = join(dirname(lane.root), 'peer'); git(['worktree', 'add', '--quiet', '-b', 'agent/test-device/peer', peer, 'main'], { cwd: lane.root });
    const admin = git(['rev-parse', '--absolute-git-dir'], { cwd: peer }); let count = 0;
    return { ...lane, peer, admin, commit: () => { writeFileSync(join(peer, 'work.txt'), `${count += 1}\n`); git(['add', '.'], { cwd: peer }); git(['commit', '--quiet', '-m', 'peer work'], { cwd: peer }); } };
  };
  for (const projection of ['remove-clean', 'quarantine']) {
    const lane = busy(projection), { plans } = await lane.close(undefined, false, { onPlan: () => {
      mkdirSync(join(lane.admin, 'agentic-os-tests'), { recursive: true }); writeFileSync(join(lane.admin, 'agentic-os-tests/run.log'), `${Date.now()}`);
      writeFileSync(join(lane.peer, 'staged.txt'), 'x'); git(['update-index', '--add', '--cacheinfo', `100644,${git(['rev-parse', 'HEAD:base.txt'], { cwd: lane.peer })},staged.txt`], { cwd: lane.peer });
    } });
    assert.equal(plans, 1, `${projection}: test logs and a staged file in another lane change nothing`);
  }
  const once = busy('remove-clean'); let first = true;
  assert.equal((await once.close(undefined, false, { onPlan: () => { if (first) once.commit(); first = false; } })).plans, 2, 'a commit elsewhere needs one fresh look');
  const locked = busy('remove-clean'); let lock = true;
  assert.equal((await locked.close(undefined, false, { onPlan: () => { if (lock) writeFileSync(join(locked.admin, 'locked'), 'held\n'); lock = false; } })).plans, 2, 'a lock on another lane still counts');
  const never = busy('remove-clean'), stopped = await never.close(undefined, false, { onPlan: never.commit, expected: 1 });
  assert.equal(stopped.plans, 3); assert.match(stopped.errors.join(), /drift/u); assert.equal(readFileSync(join(never.lane, 'candidate.txt'), 'utf8'), 'candidate\n', 'nothing was removed');
});
test('END keeps a copy, instead of stopping, when another program uses a clean lane', async t => {
  const lane = installedLane(t, { installed: false }), user = spawn(process.execPath, ['-e', 'console.log(1); setInterval(() => {}, 1000)'],
    { cwd: lane.lane, stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => user.kill()); await once(user.stdout, 'data');
  const { receipt, kept } = await lane.close();
  assert.equal(receipt.result, 'quarantined'); assert.equal(readFileSync(join(kept, 'candidate.txt'), 'utf8'), 'candidate\n');
});
test('END quarantines other ignored files without the installed packages', async t => {
  const lane = installedLane(t); mkdirSync(join(lane.lane, 'runtime')); writeFileSync(join(lane.lane, 'runtime/state.db'), 'local data\n');
  const { receipt, kept, packages } = await lane.close();
  assert.equal(receipt.result, 'quarantined'); assert.equal(readFileSync(join(kept, 'runtime/state.db'), 'utf8'), 'local data\n');
  assert.deepEqual(['node_modules', 'packages/part/node_modules'].map(packages), [false, false]);
});
test('END keeps the packages when a full copy is requested', async t => {
  const { receipt, packages } = await installedLane(t).close('quarantine');
  assert.equal(receipt.result, 'quarantined'); assert.equal(packages('packages/part/node_modules'), true);
});
test('installed packages stay without a committed lockfile, while a program uses them, or beside tracked files', async t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-packages-'))); t.after(() => rmSync(root, { recursive: true, force: true }));
  const has = folder => existsSync(join(root, folder, 'index.js')), g = (...args) => git(args, { cwd: root });
  const release = () => releaseInstalledPackages(root, { createReaderProbe: () => createRetirementOpenReaderProbe({ launchers: launcherProcesses() }) });
  g('init', '--quiet'); g('config', 'user.name', 'Fixture'); g('config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
  for (const folder of ['node_modules/tool', 'part/node_modules/own']) {
    mkdirSync(join(root, folder), { recursive: true }); writeFileSync(join(root, folder, 'index.js'), 'installed\n');
  }
  g('add', '.gitignore'); g('add', '--force', 'part/node_modules/own/index.js'); writeFileSync(join(root, 'package-lock.json'), '{}\n');
  assert.deepEqual(release(), { released: [], inUse: false }, 'an uncommitted lockfile proves nothing');
  g('add', '.'); g('commit', '--quiet', '-m', 'lockfile');
  const user = spawn(process.execPath, ['-e', 'console.log(1); setInterval(() => {}, 1000)'],
    { cwd: join(root, 'node_modules/tool'), stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => user.kill()); await once(user.stdout, 'data');
  const { users: [found], ...refused } = release(); assert.deepEqual(refused, { released: [], inUse: true }); assert.match(found, new RegExp(` ${user.pid}$`, 'u')); assert.equal(has('node_modules/tool'), true);
  user.kill(); await once(user, 'exit');
  assert.deepEqual(release(), { released: ['node_modules'], inUse: false });
  assert.deepEqual([has('node_modules/tool'), has('part/node_modules/own')], [false, true], 'tracked files are never removed');
});
test('a repository that selects quarantine keeps its lane, still without installed packages', async t => {
  const { receipt, kept, packages } = await installedLane(t, { projection: 'quarantine' }).close();
  assert.equal(receipt.result, 'quarantined'); assert.equal(packages('node_modules'), false);
  assert.equal(readFileSync(join(kept, 'candidate.txt'), 'utf8'), 'candidate\n');
});
test('END falls back to quarantine when main no longer holds the exact lane content', async t => {
  const { receipt, kept } = await installedLane(t, { laterEdit: true }).close();
  assert.equal(receipt.result, 'quarantined'); assert.equal(readFileSync(join(kept, 'candidate.txt'), 'utf8'), 'candidate\n');
});

test('default completion leaves ignored lane content available for explicit cleanup review', t => {
  const subject = completeFixture(t);
  const ignored = join(subject.lane, 'runtime'); mkdirSync(ignored);
  // Local excludes are independent of the already-integrated authored tree.
  const exclude = git(['rev-parse', '--git-path', 'info/exclude'], { cwd: subject.root });
  writeFileSync(join(subject.root, exclude), 'runtime/\n');
  writeFileSync(join(ignored, 'evidence.txt'), 'retained for explicit review');
  const result = complete(subject, 1000);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(ignored, 'evidence.txt'), 'utf8'), 'retained for explicit review');
  assert.equal(existsSync(subject.lane), true);
  assert.doesNotMatch(result.stdout, /worktree-cleanup-receipt/u);
});

test('release-common complete returns the verified wait code while the exact review stays open', (t) => {
  const subject = completeFixture(t, 'OPEN');
  const result = complete(subject, 1);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /verified-wait-release-common-complete/u);
  assert.doesNotMatch(result.stdout, /agentic-os\/sprint-finish\/v1/u);
});

test('cleanup request requires --stopped when a bundle is supplied', () => {
  assert.throws(() => resolveReleaseCommonCleanupRequest(['--ref=agent/test', '--bundle=/tmp/bundle.json']),
    /authenticated cleanup requires --stopped/u);
  assert.deepEqual(resolveReleaseCommonCleanupRequest(['--ref=agent/test']).bundlePath, null);
});

test('progressive cleanup request requires explicit stopped authorization', () => {
  assert.throws(() => resolveProgressiveCleanupRequest(['--worktrees=/tmp/lanes', '--cleanup']),
    /--cleanup requires --stopped/u);
  assert.throws(() => resolveProgressiveCleanupRequest(['--worktrees=/tmp/lanes', '--stopped']),
    /--stopped is only valid together with --cleanup/u);
  assert.deepEqual(resolveProgressiveCleanupRequest(['--worktrees=/tmp/lanes']),
    { cleanup: false, stopped: false });
  assert.deepEqual(resolveProgressiveCleanupRequest(['--worktrees=/tmp/lanes', '--cleanup', '--stopped']),
    { cleanup: true, stopped: true });
});

test('release-common cleanup plans and applies the exact bundle in one run', async (t) => {
  const fixture = completeFixture(t);
  const parent = mkdtempSync(join(tmpdir(), 'agentic-os-release-common-bundle-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const bundlePath = join(parent, 'bundle.json');
  writeFileSync(bundlePath, JSON.stringify({ cleanup: {}, integrationVerifier: {}, retirementVerifier: {} }));
  const output = [];
  const calls = [];
  const plan = { repository: 'github.com/owner/repo', authorizationDigest: 'a'.repeat(64), schema: 'agentic-os/completion-close-plan/v1' };
  const receipt = { schema: 'agentic-os/worktree-cleanup-receipt/v1', result: 'quarantined' };
  const code = await runReleaseCommonCleanup({
    root: fixture.root,
    ref: 'agent/test-device/complete',
    bundlePath,
    stopped: true,
    out: (line) => output.push(JSON.parse(line)),
    planCompletionClose: async (root, ref, bundle) => {
      calls.push({ step: 'plan', root, ref, bundle });
      return plan;
    },
    applyCompletionClose: async (root, ref, bundle, planned, authorization, options) => {
      calls.push({ step: 'apply', root, ref, bundle, planned, authorization, options });
      return receipt;
    },
  });
  assert.equal(code, 0);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], {
    step: 'plan',
    root: fixture.root,
    ref: 'agent/test-device/complete',
    bundle: { cleanup: {}, integrationVerifier: {}, retirementVerifier: {} },
  });
  assert.deepEqual(calls[1], {
    step: 'apply',
    root: fixture.root,
    ref: 'agent/test-device/complete',
    bundle: { cleanup: {}, integrationVerifier: {}, retirementVerifier: {} },
    planned: plan,
    authorization: plan.authorizationDigest,
    options: { stopped: true },
  });
  assert.deepEqual(output, [plan, receipt]);
});


test('cleanup prerequisites preserve merge observation and block only the cleanup effect', async t => {
  const s = completeFixture(t, 'OPEN'), repository = 'github.com/owner/repo';
  const revision = git(['rev-parse', 'HEAD'], { cwd: s.lane }), worktreeId = basename(s.lane);
  startWorkflow(s.root, repository, { revision, planningPath: 'native-prd-tad-adr-mvp-gtm.md', worktreeId,
    execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [
      { before: { memberId: worktreeId, phase: 'integration' }, after: { memberId: worktreeId, phase: 'cleanup' } },
    ] } } });
  let reads = 0; const errors = [];
  const result = await runReleaseCommonCompleteWait({ root: s.root, argv: [`--ref=${s.ref}`], profile: profile(),
    out: () => {}, err: text => errors.push(text), observeReview: () => { reads += 1; return { sourceHeadBound: true, review: { state: 'MERGED' } }; } });
  assert.equal(result, 0);
  assert.equal(reads, 1);
  assert.deepEqual(errors, []);
  const bundlePath = join(s.support, 'guarded-bundle.json');
  writeFileSync(bundlePath, '{}');
  let applies = 0;
  await assert.rejects(runReleaseCommonCleanup({ root: s.root, ref: s.ref, bundlePath, stopped: true, out: () => {},
    planCompletionClose: async () => ({ repository, authorizationDigest: 'a'.repeat(64) }),
    applyCompletionClose: async () => { applies += 1; },
  }), /blocked-workflow-dependencies/);
  assert.equal(applies, 0);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: s.lane }), revision);
});

for (const replaceTarget of [false, true]) test(`cleanup keeps its target workflow across asynchronous planning: replaceTarget=${replaceTarget}`, async t => {
  const s = completeFixture(t), repository = 'github.com/owner/repo';
  const revision = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const common = { revision, planningPath: 'native-prd-tad-adr-mvp-gtm.md',
    execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } } };
  startWorkflow(s.root, repository, { ...common, worktreeId: basename(s.lane) });
  const bundlePath = join(s.support, 'switch-bundle.json'); writeFileSync(bundlePath, '{}');
  let applies = 0;
  const complete = () => runReleaseCommonCleanup({ root: s.root, ref: s.ref, bundlePath, stopped: true, out: () => {},
    planCompletionClose: async () => {
      git(['config', '--local', '--unset', 'agentic-os.workflowManifest'], { cwd: s.root });
      const nextRevision = replaceTarget ? git(['commit-tree', `${revision}^{tree}`, '-p', revision,
        '-m', 'replacement workflow source'], { cwd: s.root }) : revision;
      startWorkflow(s.root, repository, { ...common, revision: nextRevision,
        worktreeId: replaceTarget ? basename(s.lane) : 'unrelated-member' });
      return { repository, authorizationDigest: 'a'.repeat(64) };
    },
    applyCompletionClose: async () => { applies += 1; },
  });
  if (replaceTarget) await assert.rejects(complete(), /blocked-workflow-effect-identity-drift/);
  else assert.equal(await complete(), 0);
  assert.equal(applies, replaceTarget ? 0 : 1);
});

test('progressive completion closes serially, retains pending and detached work, and resumes without repeated cleanup', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..')), head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  let rows = ['a', 'b', 'c'].map(name => ({ path: join(directory, name), branch: `agent/test-device/${name}`, head }));
  rows.push({ path: join(directory, 'recovery'), branch: null, head, detached: true });
  const calls = [], events = []; let active = false;
  const options = { root: s.root, directory, policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => [...rows], record: ref => ({ state: 'published', head, worktree: rows.find(row => row.branch === ref).path }),
    status: () => ({ closeout: { missionState: 'source_complete' } }), out: line => events.push(JSON.parse(line)),
    complete: async ref => {
      assert.equal(active, false); active = true; calls.push(ref); await Promise.resolve(); active = false;
      if (ref.endsWith('/b')) return 2;
      rows = rows.filter(row => row.branch !== ref); return 0;
    } };
  assert.equal(await runProgressiveCompletion(options), 1);
  assert.deepEqual(events.filter(e => e.event === 'worktree').map(e => e.status), ['complete', 'waiting', 'complete', 'blocked']);
  assert.equal(events.at(-1).completed, 2);
  assert.equal(await runProgressiveCompletion(options), 1);
  assert.deepEqual(calls, ['agent/test-device/a', 'agent/test-device/b', 'agent/test-device/c', 'agent/test-device/b']);
  assert.equal(rows.length, 2);
});

test('progressive completion prioritizes integrated lanes and shares wait budget across eligible targets', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..'));
  const head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const rows = [
    { path: join(directory, 'a-published'), branch: 'agent/test-device/published', head },
    { path: join(directory, 'z-integrated'), branch: 'agent/test-device/integrated', head },
    { path: join(directory, 'b-queued'), branch: 'agent/test-device/queued', head },
    { path: join(directory, 'c-active'), branch: 'agent/test-device/active', head },
  ];
  const states = new Map([
    ['agent/test-device/published', 'published'],
    ['agent/test-device/integrated', 'integrated'],
    ['agent/test-device/queued', 'queued'],
    ['agent/test-device/active', 'active'],
  ]);
  let elapsed = 0;
  const calls = [], events = [];
  const code = await runProgressiveCompletion({ root: s.root, directory, timeoutMs: 900,
    now: () => elapsed, policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => rows,
    record: ref => ({ state: states.get(ref), head, worktree: rows.find(row => row.branch === ref).path }),
    complete: async (ref, timeoutMs) => { calls.push({ ref, timeoutMs }); elapsed += timeoutMs; return 2; },
    out: line => events.push(JSON.parse(line)) });
  assert.equal(code, 1);
  assert.deepEqual(calls, [
    { ref: 'agent/test-device/integrated', timeoutMs: 300 },
    { ref: 'agent/test-device/queued', timeoutMs: 300 },
    { ref: 'agent/test-device/published', timeoutMs: 300 },
  ]);
  assert.deepEqual(events.filter(event => event.event === 'worktree').map(event => event.status),
    ['waiting', 'waiting', 'waiting', 'blocked']);
});

test('progressive completion does not count deploy-bound source closeout as end-to-end completion', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..'));
  const head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const ref = 'agent/test-device/delivery';
  const events = [];
  const code = await runProgressiveCompletion({ root: s.root, directory,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => [{ path: join(directory, 'delivery'), branch: ref, head }],
    record: () => ({ state: 'published', head, worktree: join(directory, 'delivery') }),
    complete: async () => 0,
    status: () => ({ closeout: { missionState: 'source_complete', adlcState: 'delivery_pending',
      completionScope: 'delivery-bound', nextAction: { id: 'deploy-workflow', owner: 'product-owner', command: 'Follow guides/DEPLOY-WORKFLOW.md.' } } }),
    out: line => events.push(JSON.parse(line)) });
  assert.equal(code, 2);
  assert.equal(events[0].status, 'delivery_pending');
  assert.equal(events[0].nextAction.owner, 'product-owner');
  assert.equal(events.at(-1).completed, 0);
  assert.equal(events.at(-1).deliveryPending, 1);
  assert.equal(events.at(-1).schema, 'agentic-os/progressive-completion/v2');
  assert.deepEqual(events.at(-1).nextActions, [{ path: join(directory, 'delivery'), ref,
    adlcState: 'delivery_pending', completionScope: 'delivery-bound', residueDisposition: null, id: 'deploy-workflow',
    owner: 'product-owner', command: 'Follow guides/DEPLOY-WORKFLOW.md.' }]);
});

test('progressive completion summary separates stale cleanup debt from deliberate retention', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..'));
  const events = [];
  const rows = [
    { path: join(directory, 'stale'), branch: 'agent/test-device/stale', head: 'a'.repeat(40) },
    { path: join(directory, 'retained'), branch: 'agent/test-device/retained', head: 'b'.repeat(40) },
  ];
  for (const row of rows) mkdirSync(row.path);
  const closeouts = {
    'agent/test-device/stale': {
      missionState: 'source_complete',
      sourceState: 'source_complete',
      adlcState: 'cleanup_pending',
      retentionState: 'cleanup-pending',
      residueDisposition: 'stale-mounted',
      cleanupSatisfied: false,
      completionScope: 'source-only',
      nextAction: { id: 'workspace-cleanup', owner: 'cleanup-operator', command: 'agentic-os cleanup auto --ref=agent/test-device/stale' },
    },
    'agent/test-device/retained': {
      missionState: 'source_complete',
      sourceState: 'source_complete',
      adlcState: 'cleanup_pending',
      retentionState: 'retained',
      residueDisposition: 'deliberate-retained',
      cleanupSatisfied: false,
      completionScope: 'source-only',
      nextAction: { id: 'workspace-cleanup', owner: 'cleanup-operator', command: 'Stop writers and apply the retained policy.' },
    },
  };
  const code = await runProgressiveCompletion({ root: s.root, directory,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => [{ path: s.root, branch: 'main', head: 'c'.repeat(40) }, ...rows],
    record: ref => ({ state: 'published', head: rows.find(row => row.branch === ref).head, worktree: rows.find(row => row.branch === ref).path }),
    complete: async () => 0,
    status: (_root, ref) => ({ closeout: closeouts[ref] }),
    out: line => events.push(JSON.parse(line)) });
  assert.equal(code, 2);
  assert.deepEqual(events.slice(0, 2).map(event => event.residueDisposition).sort(), ['deliberate-retained', 'stale-mounted']);
  assert.equal(events.at(-1).cleanupPending, 1);
  assert.equal(events.at(-1).deliberateRetained, 1);
  assert.deepEqual(events.at(-1).nextActions.map(event => event.residueDisposition).sort(), ['deliberate-retained', 'stale-mounted']);
});

test('progressive cleanup removes one inactive exact directory after a selected-zero pass', async t => {
  const s = completeFixture(t);
  const parent = mkdtempSync(join(tmpdir(), 'agentic-os-progressive-cleanup-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const target = realpathSync(parent);
  const inactive = join(target, 'inactive');
  mkdirSync(inactive);
  const events = [];
  const code = await runProgressiveCompletion({ root: s.root, directory: inactive,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: (cwd) => cwd === s.root ? [{ path: s.root, branch: 'main', head: git(['rev-parse', 'HEAD'], { cwd: s.root }) }] : assert.fail('unexpected nested inventory'),
    out: line => events.push(JSON.parse(line)),
    cleanup: { cleanup: true, stopped: true },
    complete: async () => assert.fail('no worktrees should be selected') });
  assert.equal(code, 0);
  assert.equal(existsSync(inactive), false);
  assert.equal(events.at(-1).event, 'cleanup');
  assert.equal(events.at(-1).status, 'removed');
  assert.equal(events.at(-1).mode, 'empty-directory');
});

test('progressive cleanup preserves non-empty directories and nested clones', async t => {
  const s = completeFixture(t);
  const nested = join(dirname(s.root), 'cleanup-clone');
  git(['clone', '--quiet', s.root, nested], { cwd: dirname(s.root) });
  t.after(() => rmSync(nested, { recursive: true, force: true }));
  const cloneRoot = realpathSync(nested);
  const events = [];
  const code = await runProgressiveCompletion({ root: s.root, directory: cloneRoot,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: cwd => cwd === s.root
      ? [{ path: s.root, branch: 'main', head: git(['rev-parse', 'HEAD'], { cwd: s.root }) }]
      : assert.fail(`unexpected inventory ${cwd}`),
    out: line => events.push(JSON.parse(line)), cleanup: { cleanup: true, stopped: true },
    complete: async () => assert.fail('no worktrees should be selected') });
  assert.equal(code, 2);
  assert.equal(events.at(-1).event, 'cleanup');
  assert.equal(events.at(-1).status, 'deferred');
  assert.equal(events.at(-1).reason, 'directory-not-empty');
  assert.equal(existsSync(cloneRoot), true);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: cloneRoot }), git(['rev-parse', 'HEAD'], { cwd: s.root }));
});

test('progressive cleanup refuses canonical roots and their descendants', t => {
  const s = completeFixture(t);
  assert.throws(() => removeInactiveProgressiveCompletionTarget({
    root: s.root, directory: s.root,
  }), /canonical repository and every ancestor or descendant/u);
  const child = join(s.root, 'empty-child');
  mkdirSync(child);
  t.after(() => rmSync(child, { recursive: true, force: true }));
  assert.throws(() => removeInactiveProgressiveCompletionTarget({
    root: s.root, directory: realpathSync(child),
  }), /canonical repository and every ancestor or descendant/u);
  assert.equal(existsSync(child), true);
});

test('progressive cleanup defers while selected worktrees remain', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..'));
  const head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const ref = 'agent/test-device/published';
  const events = [];
  const code = await runProgressiveCompletion({ root: s.root, directory,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => [{ path: join(directory, 'published'), branch: ref, head }],
    record: () => ({ state: 'published', head, worktree: join(directory, 'published') }),
    complete: async () => 0,
    status: () => ({ closeout: { missionState: 'source_complete', adlcState: 'complete', completionScope: 'repository-only' } }),
    out: line => events.push(JSON.parse(line)),
    cleanup: { cleanup: true, stopped: true } });
  assert.equal(code, 2);
  assert.equal(events.at(-1).event, 'cleanup');
  assert.equal(events.at(-1).status, 'deferred');
  assert.equal(events.at(-1).reason, 'selected-worktrees-remain');
});

test('progressive completion infers the parent directory when selecting one exact lane', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..'));
  const head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const selectedRef = 'agent/test-device/selected', otherRef = 'agent/test-device/other';
  const rows = [selectedRef, otherRef].map((branch, index) => ({
    path: join(directory, `lane-${index}`), branch, head,
  }));
  const calls = [], events = [];
  const code = await runProgressiveCompletion({ root: s.root, ref: selectedRef,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => rows,
    record: branch => ({ state: 'published', head, pr: 41, worktree: rows.find(row => row.branch === branch)?.path }),
    complete: async branch => { calls.push(branch); return 0; },
    status: () => ({ closeout: { missionState: 'source_complete', adlcState: 'complete',
      completionScope: 'repository-only' } }),
    out: line => events.push(JSON.parse(line)),
  });
  assert.equal(code, 0);
  assert.deepEqual(calls, [selectedRef]);
  assert.equal(events.at(-1).selected, 1);
  assert.equal(events.at(-1).completed, 1);
});

test('progressive completion rejects a ref outside the exact worktree inventory', async t => {
  const s = completeFixture(t);
  await assert.rejects(runProgressiveCompletion({ root: s.root, ref: 'agent/test-device/missing',
    policy: { protectedBranch: 'main' }, profile: profile(), inventory: () => [],
    complete: async () => assert.fail('no lane should be selected') }),
  /ref must identify one registered worktree directly under --worktrees/u);
});

test('progressive completion retains docs delivery-scope assessment as pending', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..'));
  const head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const ref = 'agent/test-device/docs-delivery';
  const events = [];
  const code = await runProgressiveCompletion({ root: s.root, directory,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => [{ path: join(directory, 'docs-delivery'), branch: ref, head }],
    record: () => ({ state: 'published', head, worktree: join(directory, 'docs-delivery') }),
    complete: async () => 0,
    status: () => ({ closeout: { missionState: 'source_complete', adlcState: 'delivery_scope_pending' } }),
    out: line => events.push(JSON.parse(line)) });
  assert.equal(code, 2);
  assert.equal(events[0].status, 'delivery_scope_pending');
  assert.equal(events.at(-1).completed, 0);
  assert.equal(events.at(-1).deliveryPending, 1);
});

test('progressive completion marks a delivery-bound disposition as ADLC complete', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..'));
  const head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const ref = 'agent/test-device/delivery-complete';
  const events = [];
  const code = await runProgressiveCompletion({ root: s.root, directory,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => [{ path: join(directory, 'delivery-complete'), branch: ref, head }],
    record: () => ({ state: 'published', head, worktree: join(directory, 'delivery-complete') }),
    complete: async () => 0,
    status: () => ({ closeout: { missionState: 'source_complete', adlcState: 'complete',
      completionScope: 'delivery-bound', nextAction: null } }),
    out: line => events.push(JSON.parse(line)) });
  assert.equal(code, 0);
  assert.equal(events[0].status, 'complete');
  assert.equal(events[0].adlcState, 'complete');
  assert.equal(events.at(-1).completed, 1);
  assert.equal(events.at(-1).deliveryComplete, 1);
  assert.equal(events.at(-1).deliveryPending, 0);
  assert.equal(events.at(-1).remaining, 0);
});

test('progressive completion keeps preservation retirement pending with its owner action', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..'));
  const head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const ref = 'agent/test-device/retirement-pending';
  const events = [];
  const code = await runProgressiveCompletion({ root: s.root, directory,
    policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => [{ path: join(directory, 'retirement-pending'), branch: ref, head }],
    record: () => ({ state: 'published', head, worktree: join(directory, 'retirement-pending') }),
    complete: async () => 0,
    status: () => ({ closeout: { missionState: 'source_complete', adlcState: 'retirement_pending',
      completionScope: 'retirement-bound', nextAction: { id: 'verify-preservation-retirement', owner: 'authority-operator', command: 'Bind the current receipts.' } } }),
    out: line => events.push(JSON.parse(line)) });
  assert.equal(code, 2);
  assert.equal(events[0].status, 'retirement_pending');
  assert.equal(events.at(-1).retirementPending, 1);
  assert.equal(events.at(-1).nextActions[0].owner, 'authority-operator');
});

test('progressive completion refuses changed identity and false completion; budget prevents later effects', async t => {
  const s = completeFixture(t), directory = realpathSync(join(s.root, '..')), head = git(['rev-parse', 'HEAD'], { cwd: s.lane });
  const rows = ['a', 'b'].map(name => ({ path: join(directory, name), branch: `agent/test-device/${name}`, head }));
  let reads = 0, calls = 0, time = 0; const events = [];
  const options = { root: s.root, directory, policy: { protectedBranch: 'main' }, profile: profile(),
    inventory: () => { reads += 1; return reads === 1 ? rows : rows.map(row => ({ ...row, head: '0'.repeat(40) })); },
    record: ref => ({ state: 'published', head, worktree: rows.find(row => row.branch === ref).path }),
    status: () => ({ closeout: { missionState: 'continuable' } }), out: line => events.push(JSON.parse(line)),
    complete: async () => { calls += 1; return 0; } };
  assert.equal(await runProgressiveCompletion(options), 1);
  assert.equal(calls, 0);
  assert.equal(events[0].reason, 'worktree-binding-drift');
  options.inventory = () => rows;
  assert.equal(await runProgressiveCompletion(options), 1);
  assert.equal(calls, 2);
  assert.equal(events.at(-1).completed, 0);
  let effects = 0;
  options.complete = async (_ref, _remaining, guard) => {
    rows.splice(0, rows.length, ...rows.map(row => ({ ...row, head: '0'.repeat(40) })));
    guard(); effects += 1; return 0;
  };
  assert.equal(await runProgressiveCompletion(options), 1);
  assert.equal(effects, 0);
  rows.splice(0, rows.length, ...rows.map(row => ({ ...row, head })));
  options.inventory = () => rows;
  options.now = () => time; options.timeoutMs = 10;
  options.complete = async () => { time = 11; return 2; };
  await runProgressiveCompletion(options);
  assert.equal(events.at(-2).reason, 'pass-budget');
  options.inventory = () => Array(33).fill(rows[0]);
  await assert.rejects(runProgressiveCompletion(options), /Select at most 32/);
});

test('progressive argument selection is exclusive and a pending review needs only one observation', async () => {
  for (const args of [['complete', '--worktrees=/tmp/lanes'], ['complete-adlc', '--ref=agent/test/lane']]) assert.equal(validateCommandArguments('release-common', args), null);
  assert.equal(validateCommandArguments('release-common', ['complete-adlc', '--apply', '--ref=agent/test/lane', '--stopped', '--timings']), null);
  assert.equal(validateCommandArguments('release-common', ['complete-adlc', '--apply', '--ref=agent/test/lane', '--stopped', '--cleanup-disposition=quarantine']), null);
  assert.equal(validateCommandArguments('release-common', ['complete-adlc', '--apply', '--ref=agent/test/lane', '--stopped', '--cleanup-disposition=remove-clean']), null);
  assert.match(validateCommandArguments('release-common', ['complete-adlc', '--apply', '--ref=agent/test/lane', '--stopped', '--cleanup-disposition=delete']) ?? '', /must be quarantine or remove-clean/u);
  assert.match(validateCommandArguments('release-common', ['complete-adlc', '--apply', '--ref=agent/test/lane', '--stopped', '--effects=merge,sync', '--cleanup-disposition=quarantine']) ?? '', /requires the cleanup effect/u);
  assert.match(validateCommandArguments('release-common', ['complete-adlc', '--ref=agent/test/lane', '--timings']) ?? '', /requires --apply/u);
  assert.equal(validateCommandArguments('release-common', ['complete', '--worktrees=/tmp/lanes', '--ref=agent/test/lane']), null);
  assert.equal(validateCommandArguments('release-common', ['complete', '--worktrees=/tmp/lanes', '--cleanup', '--stopped']), null);
  assert.match(validateCommandArguments('release-common', ['complete', '--worktrees=/tmp/lanes', '--cleanup']) ?? '', /requires --stopped/u);
  for (const extra of ['--bundle=/tmp/bundle', '--stopped'])
    assert.notEqual(validateCommandArguments('release-common', ['complete', '--worktrees=/tmp/lanes', extra]), null);
  const c = clock(); let reads = 0;
  const result = await watchReleaseCommonReview({ ref: 'agent/test/lane', head: 'a'.repeat(40) }, {
    once: true, now: c.now, sleep: c.sleep,
    observeReview: () => { reads += 1; return { sourceHeadBound: true, review: { state: 'OPEN' } }; },
  });
  assert.equal(result.code, 2); assert.equal(reads, 1); assert.deepEqual(c.waits, []);
});
