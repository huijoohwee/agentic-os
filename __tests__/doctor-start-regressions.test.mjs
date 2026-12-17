import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from '../src/git.mjs';
import {
  assertStartCheckout, ensureRepositoryTrust, repositoryCheckoutLocation,
} from '../src/git-repository.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { cmdStart } from '../bin/agentic-os-admission.mjs';
import {
  inspect as inspectWorktree, LANE_BRANCH_LIMIT, lanePath, provision, registeredLaneBranches,
} from '../src/worktree.mjs';

const CLI = fileURLToPath(new URL('../bin/agentic-os.mjs', import.meta.url));

function fixture(t, { profile = true, directory = 'repo', repository = 'github.com/example/repo' } = {}) {
  const parent = mkdtempSync(join(tmpdir(), 'agentic-os-doctor-start-'));
  const root = join(parent, directory);
  mkdirSync(root);
  const run = (args, options = {}) => git(args, { cwd: root, ...options });
  run(['init', '--quiet', '--initial-branch=main']);
  run(['config', 'user.email', 'test@example.invalid']);
  run(['config', 'user.name', 'ADLC Test']);
  writeFileSync(join(root, 'base.txt'), 'base\n');
  run(['add', 'base.txt']);
  run(['commit', '--quiet', '--message', 'base']);
  if (profile) commitProfile(run, root, repository);

  const support = join(parent, 'bin');
  mkdirSync(support);
  const gh = join(support, 'gh');
  writeFileSync(gh, '#!/bin/sh\nexit 1\n');
  chmodSync(gh, 0o755);
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  return { parent, root, run, support };
}

function commit(run, root, path, contents, message) {
  writeFileSync(join(root, path), contents);
  run(['add', path]);
  run(['commit', '--quiet', '--message', message]);
  return run(['rev-parse', 'HEAD']);
}

function commitProfile(run, root, repository = 'github.com/example/repo') {
  const profile = fixtureProfile(repository);
  commit(run, root, '.agentic-os.json', `${JSON.stringify(profile, null, 2)}\n`, 'profile');
  ensureRepositoryTrust(root, profile, { allowCreate: true });
}

function fixtureProfile(repository = 'github.com/example/repo') {
  return createRepositoryProfile({
    repository,
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: null },
  });
}

function enableGlobalMacIgnoreFixture(root, run) {
  writeFileSync(join(root, '.gitignore'), '.DS_Store\n');
  run(['add', '.gitignore']);
  run(['commit', '--quiet', '--message', 'global macOS ignore fixture']);
}

function doctor(root, support) {
  return spawnSync(process.execPath, [CLI, 'doctor'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${support}:${process.env.PATH}` },
  });
}

test('unknown commands fail argument grammar before repository and trust access', (t) => {
  const outside = mkdtempSync(join(tmpdir(), 'agentic-os-unknown-command-'));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  const outsideResult = spawnSync(process.execPath, [CLI, 'typo'], {
    cwd: outside, encoding: 'utf8', env: { ...process.env },
  });
  assert.equal(outsideResult.status, 1);
  assert.match(outsideResult.stderr, /blocked-invalid-arguments: typo: unknown command "typo"/u);
  assert.doesNotMatch(outsideResult.stderr, /not inside a git repository/u);
  for (const [args, missing] of [
    [['canonical-sync', 'apply'], '--plan=<value>'],
    [['request', 'claim'], '--input=<value>'],
    [['queue', 'apply'], '--yes'],
  ]) {
    const result = spawnSync(process.execPath, [CLI, ...args], {
      cwd: outside, encoding: 'utf8', env: { ...process.env },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /blocked-invalid-arguments/u);
    assert.ok(result.stderr.includes(`missing ${missing}`), result.stderr);
    assert.doesNotMatch(result.stderr, /not inside a git repository|repository trust/u);
  }
  for (const command of ['help', '--help']) {
    const result = spawnSync(process.execPath, [CLI, command, 'unexpected'], {
      cwd: outside, encoding: 'utf8', env: { ...process.env },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /blocked-invalid-arguments/u);
    assert.doesNotMatch(result.stderr, /not inside a git repository|repository trust/u);
  }
  const releaseCommonHelp = spawnSync(process.execPath, [CLI, 'release-common'], {
    cwd: outside, encoding: 'utf8', env: { ...process.env },
  });
  assert.equal(releaseCommonHelp.status, 0, releaseCommonHelp.stderr);
  assert.match(releaseCommonHelp.stdout, /agentic-os release-common/u);
  assert.match(releaseCommonHelp.stdout, /complete-adlc --apply --ref=<lane> --stopped[\s\S]*Default binds the published head and selects merge, sync, cleanup[\s\S]*explicit --expected-head\/--effects overrides/u);
  assert.match(releaseCommonHelp.stdout, /--timings to emit per-stage closeout metrics to stderr/u);
  assert.equal(releaseCommonHelp.stderr, '');
  const releaseCommonInvalid = spawnSync(process.execPath, [CLI, 'release-common', 'typo'], {
    cwd: outside, encoding: 'utf8', env: { ...process.env },
  });
  assert.equal(releaseCommonInvalid.status, 1);
  assert.match(releaseCommonInvalid.stderr,
    /blocked-invalid-arguments: release-common: release-common requires start, publish, finish, close, complete, or successor/u);
  assert.doesNotMatch(releaseCommonInvalid.stderr, /not inside a git repository|repository trust/u);
  const releaseCommonMissingScope = spawnSync(process.execPath, [CLI, 'release-common', 'start'], {
    cwd: outside, encoding: 'utf8', env: { ...process.env },
  });
  assert.equal(releaseCommonMissingScope.status, 1);
  assert.match(releaseCommonMissingScope.stderr, /blocked-invalid-arguments/u);
  assert.doesNotMatch(releaseCommonMissingScope.stderr, /not inside a git repository|repository trust/u);

  const { root } = fixture(t, { profile: false });
  const unanchored = spawnSync(process.execPath, [CLI, 'typo'], {
    cwd: root, encoding: 'utf8', env: { ...process.env },
  });
  assert.equal(unanchored.status, 1);
  assert.match(unanchored.stderr, /blocked-invalid-arguments: typo: unknown command "typo"/u);
  assert.doesNotMatch(unanchored.stderr, /repository trust|repository profile/u);
});

test('doctor fails closed for missing, ahead, and diverged cached origin/main', async (t) => {
  await t.test('missing origin/main is unknown', (child) => {
    const { root, support } = fixture(child);
    const result = doctor(root, support);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /FAIL canonical-current\s+canonical main relation to cached origin\/main is unknown/u);
  });

  await t.test('local main ahead of cached origin/main is not current', (child) => {
    const { root, run, support } = fixture(child);
    const base = run(['rev-parse', 'HEAD']);
    run(['update-ref', 'refs/remotes/origin/main', base]);
    commit(run, root, 'local.txt', 'local\n', 'local advance');

    const result = doctor(root, support);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /FAIL canonical-current\s+canonical main is 1 ahead of cached origin\/main/u);
  });

  await t.test('diverged cached origin/main is not flattened into behind', (child) => {
    const { root, run, support } = fixture(child);
    run(['switch', '--quiet', '--create', 'remote-side']);
    const remote = commit(run, root, 'remote.txt', 'remote\n', 'remote advance');
    run(['switch', '--quiet', 'main']);
    commit(run, root, 'local.txt', 'local\n', 'local advance');
    run(['update-ref', 'refs/remotes/origin/main', remote]);

    const result = doctor(root, support);
    assert.equal(result.status, 1, result.stderr);
    assert.match(
      result.stdout,
      /FAIL canonical-current\s+canonical main diverged from cached origin\/main \(1 ahead, 1 behind\)/u,
    );
  });
});

test('doctor exposes hidden tracked risk without deep ignored-path enumeration', (t) => {
  const { root, run, support } = fixture(t);
  writeFileSync(join(root, '.gitignore'), '*.secret\n');
  run(['add', '.gitignore']);
  run(['commit', '--quiet', '--message', 'ignore owned files']);
  run(['update-ref', 'refs/remotes/origin/main', run(['rev-parse', 'HEAD'])]);
  run(['update-index', '--assume-unchanged', 'base.txt']);
  writeFileSync(join(root, 'base.txt'), 'hidden authored bytes\n');
  writeFileSync(join(root, 'owner.secret'), 'owner bytes stay here\n');

  const result = doctor(root, support);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /FAIL canonical-clean\s+canonical main has shallow tracked\/index structural or hidden-flag risk \(1 tracked, 1 hidden\)/u);
  assert.match(result.stdout, /warn owned-paths\s+0 visible untracked path\(s\); deep audit includes ignored paths/u);
  assert.equal(existsSync(join(root, 'owner.secret')), true);
});

test('doctor reports structural deferral without claiming exact-byte cleanliness', (t) => {
  const { root, run, support } = fixture(t);
  run(['update-ref', 'refs/remotes/origin/main', run(['rev-parse', 'HEAD'])]);
  const result = doctor(root, support);
  assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout,
    /warn canonical-clean\s+canonical main has no shallow risk; tracked content identity is deferred/u);
  assert.doesNotMatch(result.stdout, /harness invariants hold/u);
});

test('provision binds the lane to one supplied captured base when origin/main moves', (t) => {
  const { root, run } = fixture(t);
  assert.throws(() => inspectWorktree('agent/test-device/missing', root),
    /explicit canonical base ref/u);
  const captured = run(['rev-parse', 'HEAD']);
  run(['update-ref', 'refs/remotes/origin/main', captured]);
  const moved = commit(run, root, 'later.txt', 'later\n', 'move protected tracking ref');
  run(['update-ref', 'refs/remotes/origin/main', moved, captured]);

  const created = provision({
    ref: 'agent/test-device/captured-base',
    scope: 'captured-base',
    device: 'test-device',
    baseSha: captured,
    cwd: root,
  });

  assert.equal(created.schema, 'agentic-os/git-provision/v1');
  assert.equal(created.provisionCompleted, true);
  assert.equal(created.effectsRetained, true);
  assert.equal(created.branchSha, captured);
  assert.equal(created.registeredWorktree.branch, 'agent/test-device/captured-base');
  assert.equal(created.pathIdentity.kind, 'directory');
  assert.equal(created.branchObservationExact, true);
  assert.equal(created.registrationObservationExact, true);
  assert.equal(created.pathObservationExact, true);
  assert.equal(run(['rev-parse', 'refs/remotes/origin/main']), moved);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: created.path }), captured);
  assert.equal(run(['rev-parse', 'refs/heads/agent/test-device/captured-base']), captured);
  assert.equal(created.baseSha, captured);
});

test('lane inspection preserves deep compatibility while status can omit ignored runtime', (t) => {
  const { root, run } = fixture(t);
  const base = run(['rev-parse', 'HEAD']);
  run(['update-ref', 'refs/remotes/origin/main', base]);
  writeFileSync(join(root, '.git', 'info', 'exclude'), 'ignored.runtime\n');
  const ref = 'agent/test-device/shallow-owned';
  const created = provision({
    ref, scope: 'shallow-owned', device: 'test-device', baseSha: base, cwd: root,
  });
  writeFileSync(join(created.path, 'ignored.runtime'), 'reproducible runtime\n');
  writeFileSync(join(created.path, 'visible.txt'), 'owned source\n');

  const deep = inspectWorktree(ref, root, 'refs/remotes/origin/main');
  assert.deepEqual(deep.untracked, ['ignored.runtime', 'visible.txt']);
  const shallow = inspectWorktree(ref, root, 'refs/remotes/origin/main', {
    includeIgnored: false,
  });
  assert.deepEqual(shallow.untracked, ['visible.txt']);
  assert.equal(existsSync(join(created.path, 'ignored.runtime')), true);
});

test('doctor reports a bounded lower count instead of failing on retained legacy refs', (t) => {
  const { root, run, support } = fixture(t);
  const head = run(['rev-parse', 'HEAD']);
  run(['update-ref', 'refs/remotes/origin/main', head]);
  for (let index = 0; index <= LANE_BRANCH_LIMIT; index += 1)
    run(['update-ref', `refs/heads/agent/device/legacy-${index}`, head]);
  const result = doctor(root, support);
  assert.doesNotMatch(result.stderr, /blocked-lane-inventory-over-budget/u);
  assert.match(result.stdout, /257\+ local lane ref\(s\)/u);
  assert.equal(run(['rev-parse', 'refs/heads/agent/device/legacy-256']), head);
});

test('retained lane refs do not become registered authoring projections', (t) => {
  const { root, run } = fixture(t);
  const head = run(['rev-parse', 'HEAD']);
  for (let index = 0; index < 30; index += 1) {
    run(['update-ref', `refs/heads/agent/test-device/retained-${index}`, head]);
  }
  assert.deepEqual(registeredLaneBranches(root), []);

  const created = provision({
    ref: 'agent/test-device/active',
    scope: 'active',
    device: 'test-device',
    baseSha: head,
    cwd: root,
  });
  assert.deepEqual(registeredLaneBranches(root), ['agent/test-device/active']);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: created.path }), head);
  assert.throws(() => provision({
    ref: 'agent/test-device/active',
    scope: 'active',
    device: 'test-device',
    baseSha: head,
    cwd: root,
  }), /already exists/u);
});

test('failed one-command provisioning reports and retains exact recovery artifacts', (t) => {
  const { root, run } = fixture(t);
  writeFileSync(join(root, '.gitattributes'), 'filtered.txt filter=required\n');
  writeFileSync(join(root, 'filtered.txt'), 'tracked\n');
  run(['config', 'filter.required.clean', 'cat']);
  run(['config', 'filter.required.smudge', 'cat']);
  run(['config', 'filter.required.required', 'true']);
  run(['add', '.gitattributes', 'filtered.txt']);
  run(['commit', '--quiet', '--message', 'required filter']);
  const baseSha = run(['rev-parse', 'HEAD']);
  run(['config', 'filter.required.smudge', 'false']);
  const ref = 'agent/test-device/failed-checkout';
  const path = lanePath('failed-checkout', 'test-device', root);

  assert.throws(() => provision({
    ref, scope: 'failed-checkout', device: 'test-device', baseSha, cwd: root,
  }), (error) => {
    assert.equal(error.reason, 'blocked-provision-recovery-required');
    assert.equal(error.artifacts.ref, ref);
    assert.equal(error.artifacts.path, path);
    assert.equal(error.artifacts.baseSha, baseSha);
    assert.equal(error.artifacts.branchSha, baseSha);
    assert.match(error.message, /recovery required.*failed-checkout/u);
    return true;
  });
  assert.equal(run(['rev-parse', `refs/heads/${ref}`]), baseSha);
  assert.deepEqual(registeredLaneBranches(root), []);
});

test('post-allocation inspection failure reports branch, registration, path, and created parents', (t) => {
  const { parent, root, run } = fixture(t);
  const baseSha = run(['rev-parse', 'HEAD']);
  const ref = 'agent/test-device/postcondition-failure';
  const path = lanePath('postcondition-failure', 'test-device', root);
  const support = join(parent, 'postcondition-bin');
  mkdirSync(support);
  const wrapper = join(support, 'git');
  const realGit = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
  writeFileSync(wrapper, [
    '#!/bin/sh',
    'if [ "$PWD" = "$TARGET_WORKTREE" ] && [ "$1" = branch ] && [ "$2" = --show-current ]; then',
    '  exit 29',
    'fi',
    'exec "$REAL_GIT" "$@"',
    '',
  ].join('\n'));
  chmodSync(wrapper, 0o755);
  const prior = { PATH: process.env.PATH, REAL_GIT: process.env.REAL_GIT,
    TARGET_WORKTREE: process.env.TARGET_WORKTREE };
  Object.assign(process.env, { PATH: `${support}:${process.env.PATH}`,
    REAL_GIT: realGit, TARGET_WORKTREE: path });
  t.after(() => Object.entries(prior).forEach(([key, value]) => {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }));

  assert.throws(() => provision({
    ref, scope: 'postcondition-failure', device: 'test-device', baseSha, cwd: root,
  }), (error) => {
    assert.equal(error.reason, 'blocked-provision-recovery-required');
    assert.equal(error.retainedOperation, true);
    assert.equal(error.artifacts.effectsRetained, true);
    assert.equal(error.artifacts.worktreeAddReturned, true);
    assert.equal(error.artifacts.branchSha, baseSha);
    assert.equal(error.artifacts.branchObservationExact, true);
    assert.equal(error.artifacts.registrationObservationExact, true);
    assert.equal(error.artifacts.registeredWorktree.branch, ref);
    assert.equal(error.artifacts.registeredWorktree.path, path);
    assert.equal(error.artifacts.pathExists, true);
    assert.equal(error.artifacts.pathIdentity.kind, 'directory');
    assert.equal(error.artifacts.postconditionHead, baseSha);
    assert.equal(error.artifacts.postconditionBranch, null);
    assert.ok(error.artifacts.createdParentPaths.length >= 1);
    assert.ok(error.artifacts.createdParentPaths.every((entry) => path.startsWith(`${entry}/`)));
    return true;
  });
  assert.equal(run(['rev-parse', `refs/heads/${ref}`]), baseSha);
  assert.equal(registeredLaneBranches(root).includes(ref), true);
  assert.equal(existsSync(path), true);
});

test('a held clone-wide start lock refuses before branch or worktree mutation', (t) => {
  const { parent, root, run } = fixture(t);
  enableGlobalMacIgnoreFixture(root, run);
  const head = run(['rev-parse', 'HEAD']);
  const lock = join(root, '.git', 'agentic-os-start.lock');
  mkdirSync(lock);
  const beforeWorktrees = run(['worktree', 'list', '--porcelain']);

  const result = spawnSync(
    process.execPath,
    [CLI, 'start', 'locked-scope', '--device=test-device'],
    { cwd: root, encoding: 'utf8' },
  );

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /blocked-concurrent-start/u);
  assert.equal(run(['rev-parse', 'HEAD']), head);
  assert.equal(run(['rev-parse', '--verify', '--quiet',
    'refs/heads/agent/test-device/locked-scope'], { allowFail: true }), null);
  assert.equal(run(['worktree', 'list', '--porcelain']), beforeWorktrees);
  assert.equal(existsSync(join(parent, '.worktrees')), false);
  assert.equal(existsSync(lock), true, 'a refused contender must not remove another holder lock');
});

test('unbound duplicate lane refuses after START refreshes the protected tracking ref', (t) => {
  const { parent, root, run } = fixture(t);
  enableGlobalMacIgnoreFixture(root, run);
  const bare = join(parent, 'remote.git');
  git(['init', '--quiet', '--bare', bare], { cwd: parent });
  run(['remote', 'add', 'origin', bare]);
  run(['push', '--quiet', '--set-upstream', 'origin', 'main']);
  const before = run(['rev-parse', 'refs/remotes/origin/main']);
  const created = provision({
    ref: 'agent/test-device/duplicate', scope: 'duplicate', device: 'test-device',
    baseSha: before, cwd: root,
  });
  const tree = run(['rev-parse', 'HEAD^{tree}']);
  const advanced = run(['commit-tree', tree, '-p', before, '-m', 'remote advance']);
  run(['push', '--quiet', bare, `${advanced}:refs/heads/main`]);

  const result = spawnSync(process.execPath, [CLI, 'start', 'duplicate',
    '--device=test-device'], { cwd: root, encoding: 'utf8' });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /blocked-admission-existing-identity/u);
  assert.equal(run(['rev-parse', 'refs/remotes/origin/main']), advanced,
    'START must refresh the protected ref before refusing duplicate lane identity');
  assert.equal(run(['--git-dir', bare, 'rev-parse', 'refs/heads/main']), advanced);
  assert.equal(run(['rev-parse', 'refs/heads/agent/test-device/duplicate']), before);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: created.path }), before);
});

test('canonical sync apply requires setup trust before reading a plan', (t) => {
  const { root, run } = fixture(t, { profile: false });
  const before = run(['for-each-ref', '--format=%(refname) %(objectname)']);
  const result = spawnSync(process.execPath, [CLI, 'canonical-sync', 'apply',
    '--plan=/does/not/exist', '--authorize=x', '--exclusive=y'], {
    cwd: root, encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /blocked-repository-trust-missing/u);
  assert.equal(run(['for-each-ref', '--format=%(refname) %(objectname)']), before);
});

test('canonical sync apply rejects an anchored canonical profile disappearance', (t) => {
  const { root, run } = fixture(t);
  run(['rm', '--quiet', '.agentic-os.json']);
  run(['commit', '--quiet', '--message', 'remove profile']);
  const before = run(['for-each-ref', '--format=%(refname) %(objectname)']);
  const result = spawnSync(process.execPath, [CLI, 'canonical-sync', 'apply',
    '--plan=/does/not/exist', '--authorize=x', '--exclusive=y'], {
    cwd: root, encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /blocked-repository-trust-conflict/u);
  assert.equal(run(['for-each-ref', '--format=%(refname) %(objectname)']), before);
});

test('checkout names follow repository identity and START admits canonical checkouts only', async (t) => {
  const slug = 'agentic-design-system';
  const profile = fixtureProfile(`github.com/example/${slug}`);
  for (const [directory, mode, role] of [
    [slug, 'canonical', undefined],
    [`${slug}-geostack-prd-scratch`, 'scratch', 'geostack-prd-scratch'],
    [`${slug}--candidate-runtime`, 'auxiliary', 'candidate-runtime'],
    [`${slug}-public`, 'mismatch', undefined],
    [`${slug}-private-archive`, 'mismatch', undefined],
  ]) {
    await t.test(`${directory} is ${mode}`, async (child) => {
      const { root } = fixture(child, { directory, repository: profile.repository });
      const location = repositoryCheckoutLocation(root, profile);
      assert.equal(location.mode, mode);
      assert.equal(location.role, role);
      if (mode === 'canonical') {
        assert.equal(assertStartCheckout(root, profile).startAllowed, true);
        return;
      }
      assert.equal(location.startAllowed, false);
      const reason = mode === 'mismatch'
        ? 'blocked-repository-checkout-name' : 'blocked-noncanonical-repository-checkout';
      assert.throws(() => assertStartCheckout(root, profile), (error) => {
        assert.equal(error.reason, reason);
        return true;
      });
      let fetched = false;
      await assert.rejects(cmdStart(root, ['scope', '--write=base.txt'], {}, profile, {
        out() {}, err() {}, enforceCheckoutName: true,
        remoteName() { fetched = true; return 'origin'; },
      }), (error) => error.reason === reason);
      assert.equal(fetched, false, 'START must refuse before remote effects');
    });
  }
  const archiveSlug = `${slug}-private-archive`;
  const archive = fixture(t, {
    directory: archiveSlug, repository: `github.com/example/${archiveSlug}`,
  });
  const archiveProfile = fixtureProfile(`github.com/example/${archiveSlug}`);
  assert.equal(repositoryCheckoutLocation(archive.root, archiveProfile).mode, 'archive');
  assert.throws(() => assertStartCheckout(archive.root, archiveProfile),
    (error) => error.reason === 'blocked-private-archive');
});

test('doctor reports checkout naming mismatches and registered worktrees are exempt', (t) => {
  const slug = 'agentic-design-system';
  const profile = fixtureProfile(`github.com/example/${slug}`);
  const mismatch = fixture(t, {
    directory: `${slug}-public`, repository: profile.repository,
  });
  const result = doctor(mismatch.root, mismatch.support);
  assert.match(result.stdout,
    /FAIL checkout-name\s+checkout is named agentic-design-system-public; expected agentic-design-system/u);

  const scratch = fixture(t, {
    directory: `${slug}-geostack-prd-scratch`, repository: profile.repository,
  });
  const scratchResult = doctor(scratch.root, scratch.support);
  assert.match(scratchResult.stdout,
    /FAIL\s+checkout-name\s+independent scratch clone for agentic-design-system; START requires the primary canonical checkout/u);

  const canonical = fixture(t, { directory: slug, repository: profile.repository });
  const worktree = join(canonical.parent, 'lane-device--naming');
  canonical.run(['worktree', 'add', '--quiet', '--detach', worktree, 'HEAD']);
  assert.equal(repositoryCheckoutLocation(worktree, profile).mode, 'worktree');
});

test('doctor --local separates local health from offline gh while default doctor stays fail-closed', (t) => {
  const { root, run, support } = fixture(t, { profile: false, directory: 'repo', repository: 'github.com/example/repo' });
  const prProfile = createRepositoryProfile({
    repository: 'github.com/example/repo',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    capabilities: ['protected-integration:pull-request', 'remove-clean-worktree-cleanup-opt-in'],
    requiredChecks: ['test'],
    cleanup: {
      worktreeProjection: 'remove-clean', worktreeRegistration: 'remove-clean',
      localBranch: 'retain', remoteBranch: 'retain', remoteTrackingRef: 'retain', unreachableObjects: 'retain',
    },
  });
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
  mkdirSync(join(root, '.github/workflows'), { recursive: true });
  writeFileSync(join(root, '.github/workflows/ci.yml'), 'name: ci\non: pull_request\njobs:\n  test:\n    runs-on: ubuntu-latest\n');
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({
    name: 'consumer-repo', private: true,
    scripts: {
      doctor: 'agentic-os doctor', lane: 'agentic-os start', land: 'agentic-os land',
      successor: 'agentic-os successor', 'release:common': 'agentic-os release-common', 'sync:canonical': 'agentic-os canonical-sync',
    },
  }, null, 2)}\n`);
  run(['add', '.gitignore', '.github/workflows/ci.yml', 'package.json']);
  commit(run, root, '.agentic-os.json', `${JSON.stringify(prProfile, null, 2)}\n`, 'pr profile');
  ensureRepositoryTrust(root, prProfile, { allowCreate: true });
  run(['remote', 'add', 'origin', 'https://github.com/example/repo.git']);
  run(['update-ref', 'refs/remotes/origin/main', run(['rev-parse', 'HEAD'])]);

  const pkgRoot = fileURLToPath(new URL('..', import.meta.url));
  const localPkg = join(root, 'node_modules/agentic-os');
  mkdirSync(localPkg, { recursive: true });
  for (const item of ['bin', 'src', 'lib', 'runtime', 'catalog', '.githooks', 'package.json']) {
    cpSync(join(pkgRoot, item), join(localPkg, item), { recursive: true });
  }
  const localCli = join(localPkg, 'bin/agentic-os.mjs');

  writeFileSync(join(support, 'gh'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "gh version 2.0.0"; exit 0; fi\nexit 1\n');
  chmodSync(join(support, 'gh'), 0o755);

  const setup = spawnSync(process.execPath, [localCli, 'setup'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${support}:${process.env.PATH}` },
  });
  assert.equal(setup.status, 0, setup.stderr);

  const localRun = spawnSync(process.execPath, [localCli, 'doctor', '--local', '--json'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${support}:${process.env.PATH}` },
  });
  assert.equal(localRun.status, 0, `${localRun.stdout}\n${localRun.stderr}`);
  const localReport = JSON.parse(localRun.stdout);
  assert.equal(localReport.schema, 'agentic-os/doctor-report/v1');
  assert.equal(localReport.mode, 'local');
  assert.equal(localReport.localOk, true);
  assert.equal(localReport.providerObserved, false);
  assert.equal(localReport.providerOk, null);

  const fullRun = spawnSync(process.execPath, [localCli, 'doctor', '--json'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${support}:${process.env.PATH}` },
  });
  assert.equal(fullRun.status, 1);
  const fullReport = JSON.parse(fullRun.stdout);
  assert.equal(fullReport.ok, false);
  assert.equal(fullReport.localOk, true);
  assert.equal(fullReport.providerFailures, 1);
  assert.ok(fullReport.findings.some((f) => f.id === 'provider-observation' && f.ok === false));
  assert.ok(fullReport.findings.some((f) => f.id === 'pull-request' && f.unknown === true));
  assert.ok(fullReport.findings.some((f) => f.id === 'required-checks' && f.unknown === true));
  assert.ok(fullReport.findings.filter((f) => f.id !== 'provider-observation').every((f) => f.ok === true));

  const pinHelp = spawnSync(process.execPath, [localCli, 'pin', '--consumer=/nonexistent', '--source-control'], {
    cwd: root, encoding: 'utf8', env: { ...process.env },
  });
  assert.doesNotMatch(pinHelp.stderr, /blocked-invalid-arguments/u);
});

test('START lists every refusal it can detect without reading an untrusted profile, and still creates nothing', (t) => {
  const start = (root) => spawnSync(process.execPath, [CLI, 'start', 'probe', '--write=base.txt'], { cwd: root, encoding: 'utf8' });
  const untrusted = fixture(t, { profile: false, directory: 'wrongname' });
  untrusted.run(['remote', 'add', 'origin', 'https://github.com/example/repo.git']);
  const before = untrusted.run(['for-each-ref']), result = start(untrusted.root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /blocked-start-refusals: 2[^]*blocked-repository-trust-missing[^]*blocked-repository-checkout-name/u);
  assert.equal(untrusted.run(['for-each-ref']), before);
  const single = fixture(t, { profile: false, directory: 'repo' });
  assert.match(start(single.root).stderr, /^agentic-os: blocked-repository-trust-missing: /u);
  const misnamed = fixture(t, { directory: 'wrongname', profile: false });
  commitProfile(misnamed.run, misnamed.root);
  assert.match(start(misnamed.root).stderr, /^agentic-os: blocked-repository-checkout-name: START needs canonical repo; found wrongname \(mismatch\)\n$/u);
});

test('START refuses a missing repository-wide macOS ignore before effects', (t) => {
  const { parent, root, run } = fixture(t);
  const beforeRefs = run(['for-each-ref']);
  const emptyConfig = join(parent, 'empty-gitconfig');
  writeFileSync(emptyConfig, '');
  const result = spawnSync(process.execPath, [CLI, 'start', 'no-ignore',
    '--device=test-device', '--write=base.txt'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, HOME: parent,
      XDG_CONFIG_HOME: join(parent, '.config'), GIT_CONFIG_GLOBAL: emptyConfig,
      GIT_CONFIG_NOSYSTEM: '1' },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^blocked-start-ds-store-policy:/u);
  assert.equal(run(['for-each-ref']), beforeRefs);
  assert.equal(run(['worktree', 'list', '--porcelain']).split('\n').filter(line => line.startsWith('worktree ')).length, 1);
  assert.equal(existsSync(join(parent, '.worktrees')), false);
});
