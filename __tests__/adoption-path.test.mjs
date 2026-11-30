import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { RETAIN_ALL_CLEANUP, validateRepositoryProfile } from '../src/governance.mjs';

const source = resolve(import.meta.dirname, '..');
const shapes = [
  { name: 'no-manifest', branch: 'main' },
  { name: 'scripted', branch: 'main', manifest: { private: true, scripts: { test: 'node check.cjs' } } },
  { name: 'other-branch', branch: 'stable' },
  { name: 'scripted-refusals', branch: 'stable', negative: true, manifest: { private: true, scripts: { test: 'node check.cjs' } } },
];

test('adoption-path: exercise the installed package in three unrelated repositories', async t => {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'packed-adoption-')));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const env = {
    ...process.env, HOME: parent, AGENTIC_OS_DEVICE: 'fixture', GIT_ALLOW_PROTOCOL: 'file', GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0',
    npm_config_offline: 'true', npm_config_cache: join(parent, 'cache'),
    npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false',
  };
  const offline = (cmd, args, cwd) => process.platform === 'darwin' && cwd !== source
    && !cwd.includes('scripted') ? ['/usr/bin/sandbox-exec', '-p', '(version 1)(allow default)(deny network*)', cmd, ...args] : [cmd, ...args];
  const run = (cwd, cmd, args) => {
    const [program, ...parameters] = offline(cmd, args, cwd);
    return spawnSync(program, parameters, { cwd, env, encoding: 'utf8', timeout: 60_000 });
  };
  const must = result => {
    assert.equal(result.status, 0, String(result.error ?? result.stderr) + result.stdout);
    return result.stdout.trim();
  };
  const [packed] = JSON.parse(must(run(source, process.execPath, ['--no-warnings', '--experimental-vm-modules', 'scripts/pack-pipeline.mjs', '--destination=' + parent])));
  for (const { name, branch, manifest, negative } of shapes) {
    const root = join(parent, name), remote = join(parent, name + '-origin.git');
    mkdirSync(root);
    const git = (...args) => must(run(root, 'git', args));
    git('init', '--quiet', '--bare', '--initial-branch=' + branch, remote);
    git('init', '--quiet', '--initial-branch=' + branch);
    git('config', 'user.email', 'adoption@example.invalid');
    git('config', 'user.name', 'Fixture Owner');
    if (name !== 'no-manifest') writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
    if (manifest) {
      writeFileSync(join(root, 'package.json'), JSON.stringify(manifest));
      writeFileSync(join(root, '.gitattributes'), 'check.cjs export-ignore\n');
      writeFileSync(join(root, 'check.cjs'), "if (!require('node:fs').readFileSync('README.md', 'utf8').includes('Reviewed')) process.exit(1)\n");
    }
    git('add', '.');
    git('commit', '--quiet', '--allow-empty', '-m', 'fresh repository');
    git('remote', 'add', 'origin', name === 'other-branch' ? '../' + name + '-origin.git' : remote);
    git('push', '--quiet', '--set-upstream', 'origin', branch);
    const binary = join(root, 'node_modules/.bin/airvio'), commands = [];
    const step = (cwd, executable, args) => { commands.push(args[0]); return must(run(cwd, executable, args)); };
    step(root, 'npm', ['install', '--offline', '--no-save', '--package-lock=false', '--ignore-scripts', join(parent, packed.filename)]);
    assert.equal(existsSync(join(root, 'package.json')), Boolean(manifest));
    const cli = (...args) => run(root, join(root, 'node_modules/.bin/airvio'), args);
    if (negative) {
      for (const [args, reason] of [
        [['setup'], /blocked-repository-profile-missing/],
        [['profile', 'init', '--repository=github.com/example/fixture'], /differs from observed remote identity/],
        [['doctor'], /blocked-repository-trust-missing/],
        [['start', 'first-change', '--write=README.md'], /blocked-repository-trust-missing/],
      ]) {
        const result = cli(...args);
        assert.equal(result.status, 1, name + ': ' + result.stdout);
        assert.match(result.stderr, reason);
      }
      const first = must(cli('profile', 'init'));
      const profile = validateRepositoryProfile(JSON.parse(first));
      assert.equal(profile.repository, pathToFileURL(remote).href);
      assert.deepEqual(profile.canonical, { localRef: 'refs/heads/' + branch, remoteRef: 'refs/remotes/origin/' + branch });
      assert.deepEqual(profile.cleanup, RETAIN_ALL_CLEANUP);
      assert.deepEqual(profile.gates, ['approve']);
      assert.equal(must(cli('profile', 'init')), first);
      assert.equal(existsSync(join(root, '.agentic-os.json')), false);
      assert.equal(existsSync(join(root, '.git/agentic-os/repository-trust.json')), false);
      assert.equal(git('status', '--porcelain'), '');
      writeFileSync(join(root, '.agentic-os.json'), first + '\n');
      assert.match(cli('setup').stderr, /blocked-repository-profile-missing/);
      rmSync(join(root, '.agentic-os.json'));
    }
    commands.push('setup');
    await new Promise((done, reject) => {
      const [program, ...parameters] = offline(binary, ['setup', '--adopt'], root);
      const child = spawn(program, parameters, { cwd: root, env, timeout: 60_000 });
      let output = '', errors = '', answered = false;
      child.stderr.on('data', data => { errors += data; });
      child.stdout.on('data', data => {
        output += data;
        if (answered || !output.includes('"profileDigest"')) return;
        const reviewed = validateRepositoryProfile(JSON.parse(output));
        assert.equal(reviewed.repository, pathToFileURL(remote).href);
        answered = true;
        child.stdin.end(reviewed.profileDigest + '\n');
      });
      child.on('error', reject);
      child.on('close', code => code === 0 ? done() : reject(new Error(output + errors)));
    });
    const opened = step(root, binary, ['start', 'first-change', '--write=README.md']);
    const lane = opened.match(/^worktree (.+)$/mu)?.[1];
    assert.ok(lane, opened);
    writeFileSync(join(lane, 'README.md'), 'Reviewed change\n');
    const publish = () => JSON.parse(step(lane, binary, ['land', '--message=Document first change']).split('\n').at(-1));
    if (negative) {
      writeFileSync(join(lane, 'README.md'), 'Fail the required check\n');
      assert.match(run(lane, binary, ['land', '--message=Exercise failed check']).stderr, /blocked-local-check-failed/);
      assert.notEqual(git('rev-parse', 'HEAD'), must(run(lane, 'git', ['rev-parse', 'HEAD'])));
      writeFileSync(join(lane, 'README.md'), 'Reviewed change\n');
    }
    let published = publish();
    const selection = () => ['--ref=' + published.ref, '--expected-head=' + published.head];
    if (negative) {
      assert.match(cli('integrate', ...selection()).stderr, /blocked-local-approval-required/);
      must(cli('approve', ...selection()));
      writeFileSync(join(lane, 'README.md'), 'Reviewed revision\n');
      must(run(lane, 'git', ['commit', '-am', 'Unpublished revision']));
      assert.match(cli('integrate', ...selection()).stderr, /blocked-local-head/);
      const before = published.head;
      published = publish();
      assert.notEqual(published.head, before);
      assert.match(cli('integrate', ...selection()).stderr, /blocked-local-approval-required/);
      assert.match(cli('integrate', '--ref=' + published.ref, '--expected-head=' + before).stderr, /blocked-local-head/);
    }
    const integrated = JSON.parse(step(root, binary, ['approve', ...selection(), '--integrate']));
    assert.equal(integrated.state, 'integrated');
    assert.equal(must(run(remote, 'git', ['rev-parse', 'refs/heads/' + branch])), published.head);
    if (!negative) assert.deepEqual(commands, ['install', 'setup', 'start', 'land', 'approve']);
    const view = must(cli('status', '--pipeline'));
    assert.equal(must(cli('status', '--pipeline')), view);
    assert.deepEqual(JSON.parse(view).stages.map(stage => stage.stage),
      ['open', 'author', 'check', 'publish', 'approve', 'integrate', 'close']);
    assert.equal(existsSync(join(root, '.git/agentic-os/repository-trust.json')), true);
  }
});
