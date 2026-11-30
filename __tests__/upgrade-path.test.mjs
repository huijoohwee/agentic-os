import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { describeHookRuntime } from '../bin/agentic-os-hook-runtime.mjs';
import { verifiedRegistryPin } from '../bin/composition-pin.mjs';

test('upgrade-path: an exact cached registry release authenticates a prior runtime in one setup', t => {
  const root = resolve(import.meta.dirname, '..'), temp = realpathSync(mkdtempSync(join(tmpdir(), 'registry-upgrade-')));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const cache = join(temp, 'cache'), env = { ...process.env, HOME: temp, npm_config_cache: cache,
    npm_config_offline: 'true', npm_config_audit: 'false', npm_config_fund: 'false', GIT_ALLOW_PROTOCOL: 'file',
    GIT_AUTHOR_NAME: 'Owner', GIT_AUTHOR_EMAIL: 'owner@example.invalid', GIT_COMMITTER_NAME: 'Owner', GIT_COMMITTER_EMAIL: 'owner@example.invalid' };
  const run = (cwd, command, args, input) => execFileSync(command, args, { cwd, env, input, encoding: 'utf8', timeout: 60_000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const [current] = JSON.parse(run(root, process.execPath, ['--no-warnings', '--experimental-vm-modules',
    'scripts/pack-pipeline.mjs', '--destination=' + temp]));
  // A second real tarball with different executable bytes and a release id unknown to the successor.
  run(temp, 'tar', ['-xzf', current.filename]);
  const stage = join(temp, 'package'), pkg = JSON.parse(readFileSync(join(stage, 'package.json')));
  const helper = 'src/guard-main.mjs', hookOwner = join(stage, 'bin/agentic-os-hook-runtime.mjs');
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const original = readFileSync(join(stage, helper)), previous = Buffer.concat([original, Buffer.from('\n// previous fixture release\n')]);
  writeFileSync(join(stage, helper), previous);
  writeFileSync(hookOwner, readFileSync(hookOwner, 'utf8').replace(hash(original), hash(previous)));
  const selected = describeHookRuntime(root, { sourceRoot: root });
  const files = selected.manifest.files.map(file => file.path === helper ? { ...file, sha256: hash(previous) } : file);
  pkg.hookRuntime = 'v1-' + hash(JSON.stringify({ schema: selected.manifest.schema, files }));
  assert.notEqual(pkg.hookRuntime, selected.runtimeId);
  pkg.version = '0.0.0-fixture';
  writeFileSync(join(stage, 'package.json'), JSON.stringify(pkg));
  const [prior] = JSON.parse(run(stage, 'npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', temp]));
  const remote = join(temp, 'upstream.git'), checkout = join(temp, 'consumer'), owner = join(temp, 'owner');
  run(temp, 'git', ['init', '--quiet', '--bare', '--initial-branch=trunk', remote]);
  run(temp, 'git', ['clone', '--quiet', remote, checkout]);
  const pin = (dir, pack) => {
    const manifest = { name: 'fixture', private: true, devDependencies: { airvio: pack.version } };
    const lock = { name: 'fixture', requires: true, lockfileVersion: 3, packages: {
      '': manifest, 'node_modules/airvio': { version: pack.version, integrity: pack.integrity,
        resolved: 'https://registry.npmjs.org/airvio/-/' + pack.filename, bin: { airvio: 'bin/airvio.mjs' }, dev: true },
    } };
    const file = join(temp, pack.filename);
    assert.equal(verifiedRegistryPin(manifest, lock, file).version, pack.version);
    assert.throws(() => verifiedRegistryPin({ ...manifest, devDependencies: { airvio: '^' + pack.version } }, lock, file));
    writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
    writeFileSync(join(dir, 'package-lock.json'), JSON.stringify(lock));
    run(dir, 'npm', ['cache', 'add', file]);
  };
  pin(checkout, prior);
  writeFileSync(join(checkout, '.gitignore'), 'node_modules/\n');
  run(checkout, 'git', ['add', '.']);
  run(checkout, 'git', ['commit', '-qm', 'adopt exact predecessor']);
  run(checkout, 'git', ['push', '--quiet', '-u', 'origin', 'trunk']);
  const install = () => run(checkout, 'npm', ['ci', '--offline', '--ignore-scripts']);
  const binary = join(checkout, 'node_modules/.bin/airvio');
  install();
  const profile = JSON.parse(run(checkout, binary, ['profile', 'init']));
  run(checkout, binary, ['setup', '--adopt'], profile.profileDigest + '\n');
  run(checkout, binary, ['doctor']);
  run(temp, 'git', ['clone', '--quiet', remote, owner]);
  pin(owner, current);
  run(owner, 'git', ['add', 'package.json', 'package-lock.json']);
  run(owner, 'git', ['commit', '-qm', 'review exact successor']);
  run(owner, 'git', ['push', '--quiet', 'origin', 'trunk']);
  run(checkout, 'git', ['pull', '--ff-only']);
  install();
  assert.equal(spawnSync(binary, ['doctor'], { cwd: checkout, env }).status, 1);
  run(checkout, binary, ['setup']);
  run(checkout, binary, ['doctor']);
  const result = JSON.parse(run(checkout, binary, ['pin', '--consumer=' + checkout, '--archive=' + join(temp, current.filename)]));
  assert.equal(result.integrity, current.integrity);
  assert.throws(() => run(checkout, binary, ['pin', '--consumer=' + checkout, '--archive=' + join(temp, prior.filename)]));
});
