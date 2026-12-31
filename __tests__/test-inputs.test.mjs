import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, readlinkSync, chmodSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { directGitPath, executionEnvironment, gitOnlyFolder, readGit, readRegular, safePath, snapshot, snapshotReader } from '../bin/agentic-os-test-inputs.mjs';
import { runtimeDigest } from '../bin/agentic-os-validation.mjs';
import { ciEvaluatorAllocation } from '../bin/agentic-os-tests.mjs';
import { ciArguments } from '../bin/agentic-os-test-ci.mjs';
import { consumerSnapshotReader } from '../bin/agentic-os-validation-inputs.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'impact inputs '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
  writeFileSync(join(root, 'package.json'), '{}\n'); writeFileSync(join(root, 'a.mjs'), 'export const a=1;\n');
  writeFileSync(join(root, '.gitignore'), 'package-lock.json\n');
  git('add', '.'); git('commit', '-qm', 'base'); const base = git('rev-parse', 'HEAD');
  return { root, git, base, observe: extra => snapshot({ root, base, ...extra }) };
}
test('committed, staged, unstaged and new paths are included; hidden flags cannot mask bytes', t => {
  const f = fixture(t); f.git('switch', '-qc', 'lane');
  writeFileSync(join(f.root, 'committed.mjs'), '1'); f.git('add', '.'); f.git('commit', '-qm', 'lane');
  writeFileSync(join(f.root, 'staged.mjs'), '2'); f.git('add', '.');
  writeFileSync(join(f.root, 'untracked.mjs'), '3');
  f.git('update-index', '--assume-unchanged', 'a.mjs');
  writeFileSync(join(f.root, 'a.mjs'), 'export const a=2;\n');
  assert.deepEqual(f.observe().changed, ['a.mjs', 'committed.mjs', 'staged.mjs', 'untracked.mjs']);
  assert.throws(() => f.observe({ committed: true }), /dirty-ci/);
});
test('rename/deletion and executable modes are compared against the old tree', t => {
  const f = fixture(t); renameSync(join(f.root, 'a.mjs'), join(f.root, 'b.mjs'));
  chmodSync(join(f.root, 'package.json'), 0o755);
  assert.deepEqual(f.observe().changed, ['a.mjs', 'b.mjs', 'package.json']);
});
test('same-size and restored-time changes invalidate source identity', t => {
  const f = fixture(t), before = f.observe();
  writeFileSync(join(f.root, 'a.mjs'), 'export const a=2;\n'); utimesSync(join(f.root, 'a.mjs'), 1, 1);
  assert.notEqual(f.observe().identity.sourceDigest, before.identity.sourceDigest);
});
test('Git baseline is the merge base and a missing baseline fails', t => {
  const f = fixture(t); f.git('switch', '-qc', 'lane');
  writeFileSync(join(f.root, 'lane.txt'), 'lane'); f.git('add', '.'); f.git('commit', '-qm', 'lane');
  f.git('switch', '-q', 'main'); writeFileSync(join(f.root, 'main.txt'), 'main');
  f.git('add', '.'); f.git('commit', '-qm', 'main'); f.git('switch', '-q', 'lane');
  const observed = f.observe({ base: 'main' });
  assert.equal(observed.identity.baseRevision, f.base); assert.deepEqual(observed.changed, ['lane.txt']);
  assert.throws(() => f.observe({ base: 'missing' }), /blocked-test-git/);
  assert.throws(() => f.observe({ head: 'main' }), /checkout-head/);
});
test('CI uses the exact event baseline and hydrates only its shallow commit when absent', t => {
  const f = fixture(t), temporary = mkdtempSync(join(tmpdir(), 'aos-shallow-ci-'));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  f.git('switch', '-qc', 'event-base'); writeFileSync(join(f.root, 'event-base-only.txt'), 'base\n');
  f.git('add', '.'); f.git('commit', '-qm', 'event baseline');
  const baseline = f.git('rev-parse', 'HEAD');
  f.git('switch', '-q', 'main'); writeFileSync(join(f.root, 'head-only.txt'), 'head\n');
  f.git('add', '.'); f.git('commit', '-qm', 'event head');
  const remote = join(temporary, 'source.git'), clone = join(temporary, 'clone');
  execFileSync('git', ['init', '--quiet', '--bare', remote]);
  f.git('remote', 'add', 'origin', pathToFileURL(remote).href);
  f.git('push', '--quiet', 'origin', 'event-base:refs/heads/event-base', 'main:refs/heads/main');
  execFileSync('git', ['clone', '--quiet', '--depth=1', '--branch=main',
    pathToFileURL(remote).href, clone], { cwd: temporary });

  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(workflow, /fetch-depth: 2/u);
  const owner = readFileSync(new URL('../.github/actions/owner-reuse/action.yml', import.meta.url), 'utf8');
  assert.match(workflow, /uses: \.\/\.github\/actions\/owner-reuse[\s\S]+run: npm run check:ci/u);
  assert.doesNotMatch(workflow, /git .*fetch /u);
  assert.match(owner, /fetch --quiet --depth=1 --no-tags --no-recurse-submodules/u);
  assert.match(owner, /fetch_commit "\$protected_base"/u);
  assert.equal(readGit(clone, ['rev-parse', '--is-shallow-repository']).trim(), 'true');
  assert.throws(() => readGit(clone, ['cat-file', '-e', `${baseline}^{commit}`]), /blocked-test-git/u);
  execFileSync('git', ['fetch', '--no-tags', '--no-recurse-submodules', '--depth=1', 'origin', baseline], { cwd: clone });
  assert.doesNotThrow(() => readGit(clone, ['cat-file', '-e', `${baseline}^{commit}`]));
  assert.throws(() => snapshot({ root: clone, base: baseline, committed: true }), /blocked-test-git:merge-base/);
  const exact = snapshot({ root: clone, base: baseline, committed: true, directBase: true });
  assert.equal(exact.identity.baseRevision, baseline);
  assert.equal(exact.identity.baseStrategy, 'provider-event');
  assert.deepEqual(exact.changed, ['event-base-only.txt', 'head-only.txt']);
  assert.throws(() => snapshot({ root: clone, base: baseline, directBase: true }), /blocked-test-direct-base-mode/);
});
test('test identity ignores unrelated shared refs but binds requested refs', t => {
  const f = fixture(t); f.git('switch', '-qc', 'lane');
  const before = f.observe({ base: 'main' }).identity;
  f.git('update-ref', 'refs/remotes/origin/unrelated-device', f.base);
  const unrelated = f.observe({ base: 'main' }).identity;
  assert.deepEqual(unrelated, before);
  const next = f.git('commit-tree', `${f.base}^{tree}`, '-p', f.base, '-m', 'advance shared base');
  f.git('update-ref', 'refs/heads/main', next, f.base);
  const relevant = f.observe({ base: 'main' }).identity;
  assert.notEqual(relevant.requestedBase, before.requestedBase);
  assert.notEqual(relevant.refsDigest, before.refsDigest);
});
for (const consumer of [false, true]) test(`workflow navigation is separate from executable Git inputs: consumer=${consumer}`, t => {
  const f = fixture(t), observe = consumer ? consumerSnapshotReader({ root: f.root, base: f.base }) : f.observe;
  const before = observe().identity;
  for (const key of ['workflowManifest', ...['owner', 'member', 'ref'].map(kind => `workflow-${kind}-${'a'.repeat(64)}`)])
    f.git('config', `agentic-os.${key}`, '/retained/independent/manifest.json');
  assert.deepEqual(observe().identity, before);
  for (const key of ['core.autocrlf', 'agentic-os.workspaceRoot', 'agentic-os.workflow-policy', 'agentic-os.workflow-owner-other']) {
    const prior = observe().identity.configurationDigest;
    f.git('config', key, 'false');
    assert.notEqual(observe().identity.configurationDigest, prior, key);
  }
});
for (const consumer of [false, true]) test(`unrelated branch tracking cannot invalidate validation: consumer=${consumer}`, t => {
  const f = fixture(t), observe = consumer ? consumerSnapshotReader({ root: f.root, base: f.base }) : f.observe;
  f.git('tag', 'main'); // An ambiguous short ref must not hide current-branch tracking.
  const before = observe().identity;
  for (const key of ['remote', 'merge', 'pushRemote']) f.git('config', `branch.another.lane.${key}`, 'origin');
  assert.deepEqual(observe().identity, before);
  for (const key of ['branch.main.remote', 'branch.main.merge', 'branch.main.pushRemote',
    'branch.another.lane.rebase', 'remote.origin.url', 'core.hooksPath']) {
    const prior = observe().identity.configurationDigest;
    f.git('config', key, 'changed');
    assert.notEqual(observe().identity.configurationDigest, prior, key);
  }
  f.git('switch', '--detach', '-q', f.base);
  const detached = observe().identity;
  f.git('config', 'branch.main.remote', 'another-remote');
  assert.deepEqual(observe().identity, detached);
});
test('ignored npm inputs bind receipts, while symlinks and escaping paths fail', t => {
  const f = fixture(t); writeFileSync(join(f.root, 'package-lock.json'), '{}');
  assert.ok(f.observe().changed.includes('package-lock.json'));
  for (const path of ['../escape', '/absolute', '.git/config', 'a\\b']) assert.throws(() => safePath(path));
  symlinkSync(join(f.root, 'a.mjs'), join(f.root, 'link.mjs')); assert.throws(() => f.observe(), /blocked-test-file/);
  mkdirSync(join(f.root, 'dir')); symlinkSync(join(f.root, 'dir'), join(f.root, 'alias'));
  assert.throws(() => readRegular(f.root, 'alias/a.mjs'), /non-directory/);
});
test('environment transport labels are removed from execution as well as fingerprints', () => {
  assert.deepEqual(executionEnvironment({ NODE_OPTIONS: '--trace-warnings', npm_lifecycle_event: 'land', _: 'npm' }),
    { NODE_OPTIONS: '--trace-warnings' });
  assert.deepEqual(executionEnvironment({ CODEX_TOOL_CALL_ID: 'one', NODE_ENV: 'test' }),
    executionEnvironment({ CODEX_TOOL_CALL_ID: 'two', NODE_ENV: 'test' }));
});
test('macOS checks replace only the Git launcher and keep every other PATH choice', t => {
  const folder = mkdtempSync(join(tmpdir(), 'git-choice-')); t.after(() => rmSync(folder, { recursive: true, force: true }));
  const only = '/private/only-git', on = (PATH, find = () => only, platform = 'darwin') => directGitPath({ PATH }, { platform, find });
  assert.equal(on('/opt/tools/bin:/usr/bin:/bin'), `/opt/tools/bin:${only}:/usr/bin:/bin`);
  for (const find of [() => null, () => '', () => 'relative']) assert.equal(on('/usr/bin:/bin', find), '/usr/bin:/bin');
  const unused = () => assert.fail('lookup is not needed');
  writeFileSync(join(folder, 'git'), '');
  assert.equal(on(`${folder}:/usr/bin`, unused), `${folder}:/usr/bin`, 'a Git chosen earlier stays chosen');
  assert.equal(on('/usr/bin:/bin', unused, 'linux'), '/usr/bin:/bin');
  assert.equal(on('/opt/tools/bin', unused), '/opt/tools/bin');
  assert.equal(directGitPath({}, { platform: 'darwin', find: unused }), undefined);
  const once = executionEnvironment(), which = (name, env) => execFileSync('/bin/sh', ['-c', `command -v ${name} || true`], { env, encoding: 'utf8' }).trim();
  assert.deepEqual(executionEnvironment(once), once, 'a nested check does not grow PATH');
  for (const name of ['cc', 'clang', 'make', 'python3', 'ld', 'node', 'sh'])
    assert.equal(which(name, once), which(name, process.env), `${name} must stay the program the caller would run`);
  const git = (...args) => execFileSync('git', args, { env: once, encoding: 'utf8' }).trim();
  assert.equal(git('--version'), execFileSync('git', ['--version'], { encoding: 'utf8' }).trim());
  assert.ok(readdirSync(git('--exec-path')).includes('git-remote-https'), 'Git still finds its own helpers');
});
test('the Git-only folder holds Git alone, is reused, and is refused when it was changed', t => {
  const parent = mkdtempSync(join(tmpdir(), 'git-only-')); t.after(() => rmSync(parent, { recursive: true, force: true }));
  const install = join(parent, 'install'), git = join(install, 'bin/git');
  for (const name of ['bin', 'libexec', 'share']) mkdirSync(join(install, name), { recursive: true });
  for (const name of ['git', 'git-upload-pack', 'gitk', 'cc', 'python3']) writeFileSync(join(install, 'bin', name), '');
  const bin = gitOnlyFolder(git, parent), root = join(bin, '..');
  assert.deepEqual(readdirSync(bin).sort(), ['git', 'git-upload-pack']);
  assert.deepEqual(readdirSync(root).sort(), ['bin', 'libexec', 'share']);
  assert.equal(readlinkSync(join(root, 'libexec')), join(install, 'libexec'));
  assert.equal(gitOnlyFolder(git, parent), bin, 'the same folder serves later checks');
  writeFileSync(join(bin, 'cc'), ''); assert.equal(gitOnlyFolder(git, parent), null, 'an added program');
  rmSync(join(bin, 'cc')); rmSync(join(bin, 'git')); symlinkSync('/elsewhere/git', join(bin, 'git'));
  assert.equal(gitOnlyFolder(git, parent), null, 'a replaced link');
  rmSync(join(bin, 'git')); assert.equal(gitOnlyFolder(git, parent), bin);
  chmodSync(root, 0o777); assert.equal(gitOnlyFolder(git, parent), null, 'a folder others could write to');
});
test('CI binds PR merge parents, merge groups and push-before to the actual checkout', () => {
  const base = 'a'.repeat(40), head = 'b'.repeat(40), merge = 'c'.repeat(40);
  const pr = { pull_request: { base: { sha: base }, head: { sha: head }, merge_commit_sha: null } };
  assert.deepEqual(ciArguments(pr, 'pull_request', merge, [base, head]),
    ['affected', `--base=${base}`, `--head=${merge}`, '--committed', '--fresh']);
  assert.throws(() => ciArguments(pr, 'pull_request', merge, [head, base]), /merge-parents/);
  assert.ok(ciArguments({ merge_group: { base_sha: base, head_sha: merge } }, 'merge_group', merge).includes(`--base=${base}`));
  assert.ok(ciArguments({ before: base, after: head }, 'push', head).includes(`--head=${head}`));
  assert.throws(() => ciArguments({ before: '0'.repeat(40), after: head }, 'push', head), /revision/);
  assert.throws(() => ciArguments({ before: base, after: merge }, 'push', head), /revision/);
  assert.throws(() => ciArguments({}, 'workflow_dispatch', head), /event/);
});

test('run-local snapshots reuse unchanged file objects but detect restored timestamps, new paths and deletion', t => {
  const f = fixture(t), observe = snapshotReader({ root: f.root, base: f.base });
  const first = observe(), second = observe();
  assert.equal(first.before, second.before);
  assert.equal(first.after.get('a.mjs'), second.after.get('a.mjs'));
  writeFileSync(join(f.root, 'a.mjs'), 'export const a=9;\n'); utimesSync(join(f.root, 'a.mjs'), 1, 1);
  const third = observe();
  assert.notEqual(third.after.get('a.mjs').digest, first.after.get('a.mjs').digest);
  writeFileSync(join(f.root, 'new.mjs'), 'new'); rmSync(join(f.root, 'a.mjs'));
  assert.deepEqual(observe().changed, ['a.mjs', 'new.mjs']);
});

test('working snapshot cache evicts deleted tracked and retired untracked paths', t => {
  const f = fixture(t), cache = { working: new Map(), committed: new Map() };
  const observe = () => snapshot({ root: f.root, base: f.base }, cache);
  writeFileSync(join(f.root, 'transient.mjs'), 'transient');
  const first = observe(), retained = first.after.get('package.json');
  rmSync(join(f.root, 'a.mjs')); rmSync(join(f.root, 'transient.mjs'));
  const second = observe();
  assert.equal(second.after.get('package.json'), retained, 'unchanged file remains reusable');
  assert.equal(cache.working.size, second.after.size, 'cache retains only observed files');
  assert.ok(!cache.working.has(join(second.identity.root, 'a.mjs')), 'missing tracked file is evicted');
  assert.ok(!cache.working.has(join(second.identity.root, 'transient.mjs')), 'retired untracked file is evicted');
  assert.ok(first.after.has('a.mjs'), 'earlier snapshots remain intact');
});

test('owner runtime digests reuse unchanged bounded bytes within one invocation', t => {
  const cache = new Map(), before = runtimeDigest(cache), retained = [...cache.values()];
  assert.equal(cache.size, 13, 'the fixed owner list bounds retained files');
  assert.equal(runtimeDigest(cache), before);
  assert.ok([...cache.values()].every((file, index) => file === retained[index]));
});


test('CI evaluator allocation requires the exact budgets owner and current provider context', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const revision = 'a'.repeat(40), env = { GITHUB_ACTIONS: 'true', GITHUB_JOB: 'test', GITHUB_SHA: revision,
    GITHUB_REPOSITORY: 'example/owner', GITHUB_WORKFLOW_REF: 'example/owner/.github/workflows/ci.yml@refs/heads/main',
    GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1' };
  const result = ciEvaluatorAllocation(workflow, env, revision);
  assert.equal(result.name, 'budgets'); assert.equal(result.status, 'not-observed');
  assert.equal(result.workflowDigest.length, 64);
  for (const key of Object.keys(env)) {
    const bad = { ...env }; delete bad[key];
    assert.throws(() => ciEvaluatorAllocation(workflow, bad, revision), /evaluator-owner/);
  }
  for (const changed of [workflow.replace('run: npm run evals', 'run: true'),
    workflow.replace('    name: budgets', '    name: optional'),
    workflow.replace('    name: budgets', '    name: budgets\n    continue-on-error: true')])
    assert.throws(() => ciEvaluatorAllocation(changed, env, revision), /evaluator-owner/);
  assert.throws(() => ciEvaluatorAllocation(workflow, env, 'b'.repeat(40)), /evaluator-owner/);
});
test('the CI entry really loads the test runner that its own modules import', t => {
  const { root } = fixture(t), entry = new URL('../bin/agentic-os-test-ci.mjs', import.meta.url), event = join(root, 'event.json');
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).trim();
  // The runner is loaded before this foreign revision is refused, so no suite starts.
  writeFileSync(event, JSON.stringify({ before: head, after: 'f'.repeat(40) }));
  const run = spawnSync(process.execPath, [entry.pathname], { encoding: 'utf8', timeout: 30_000,
    env: { ...process.env, GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_EVENT_PATH: event, GITHUB_SHA: head } });
  assert.equal(run.stderr.trim(), 'blocked-test-ci-revision'); assert.equal(run.status, 1);
});
