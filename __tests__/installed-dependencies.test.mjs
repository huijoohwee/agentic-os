import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyInstalledDependencies } from '../bin/installed-dependencies.mjs';

async function fixture() {
  const root = await fs.mkdtemp(join(tmpdir(), 'agentic-dependency-check-'));
  const cache = join(root, 'cache'), packages = {};
  async function add(name, body, extra = {}, file = 'index.js') {
    const source = join(root, 'source', 'package');
    await fs.rm(source, { recursive: true, force: true });
    await fs.mkdir(source, { recursive: true });
    await fs.mkdir(join(source, file, '..'), { recursive: true });
    await fs.writeFile(join(source, file), body);
    await fs.writeFile(join(source, 'package.json'), JSON.stringify({ name }));
    const archive = join(root, 'archive.tgz');
    execFileSync('tar', ['-czf', archive, '-C', join(root, 'source'), 'package']);
    const bytes = await fs.readFile(archive), digest = createHash('sha512').update(bytes).digest();
    const hex = digest.toString('hex'), target = join(cache, '_cacache/content-v2/sha512', hex.slice(0, 2), hex.slice(2, 4), hex.slice(4));
    await fs.mkdir(join(cache, '_cacache/content-v2/sha512', hex.slice(0, 2), hex.slice(2, 4)), { recursive: true });
    await fs.writeFile(target, bytes);
    const location = `node_modules/${name}`;
    packages[location] = { integrity: `sha512-${digest.toString('base64')}`, ...extra };
    await fs.mkdir(join(root, location), { recursive: true });
    await fs.mkdir(join(root, location, file, '..'), { recursive: true });
    await fs.writeFile(join(root, location, file), body);
    await fs.writeFile(join(root, location, 'package.json'), JSON.stringify({ name }));
    return join(root, location, file);
  }
  return { root, cache, packages, add, async save() {
    await fs.writeFile(join(root, 'package.json'), '{}');
    await fs.writeFile(join(root, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { '': {}, ...packages } }));
  } };
}

test('verifies installed bytes and detects a changed or missing file', async () => {
  const f = await fixture();
  try {
    const file = await f.add('example', 'expected'); await f.save();
    assert.equal((await verifyInstalledDependencies(f.root, { cache: f.cache })).verified, 1);
    await fs.writeFile(file, 'stale');
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /changed node_modules\/example/);
    await fs.unlink(file);
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /missing node_modules\/example/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('checks files across bounded read chunks', async () => {
  const f = await fixture();
  try {
    const body = 'a'.repeat(64 * 1024) + 'tail';
    const file = await f.add('example', body); await f.save();
    assert.equal((await verifyInstalledDependencies(f.root, { cache: f.cache })).verified, 1);
    await fs.writeFile(file, body.slice(0, -1) + 'x');
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /changed node_modules\/example/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('accepts an install output copied from a declared locked dependency and rejects other bytes', async () => {
  const f = await fixture();
  try {
    const platform = `@esbuild/${process.platform}-${process.arch}`;
    const file = await f.add('esbuild', 'launcher', { version: '1.0.0', hasInstallScript: true, optionalDependencies: { [platform]: '1.0.0' } }, 'bin/esbuild');
    await f.add(platform, 'platform-binary', { version: '1.0.0' }, process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild'); await f.save();
    await fs.writeFile(file, 'platform-binary');
    assert.equal((await verifyInstalledDependencies(f.root, { cache: f.cache })).generatedVerified, 1);
    await fs.writeFile(file, 'untrusted-binary');
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /install-generated/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('parallel package checks join generated output evidence across workers', async () => {
  const f = await fixture();
  try {
    const platform = `@esbuild/${process.platform}-${process.arch}`;
    const file = await f.add('esbuild', 'launcher', { version: '1.0.0', hasInstallScript: true, optionalDependencies: { [platform]: '1.0.0' } }, 'bin/esbuild');
    await f.add(platform, 'platform-binary', { version: '1.0.0' }, process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild');
    for (let i = 0; i < 70; i++) f.packages[`node_modules/missing-${i}`] = { optional: true };
    await f.save(); await fs.writeFile(file, 'platform-binary');
    const result = await verifyInstalledDependencies(f.root, { cache: f.cache });
    assert.equal(result.generatedVerified, 1);
    assert.equal(result.optionalMissing, 70);
    await fs.writeFile(file, 'untrusted-binary');
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /install-generated/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('rejects a lockfile mismatch and a missing archive', async () => {
  const f = await fixture();
  try {
    await f.add('example', 'expected'); await f.save();
    await fs.writeFile(join(f.root, 'package.json'), JSON.stringify({ dependencies: { example: '2.0.0' } }));
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /manifest and lockfile differ/);
    await fs.writeFile(join(f.root, 'package.json'), '{}');
    await fs.rm(f.cache, { recursive: true, force: true });
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /archive unavailable/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('binds a declared Git revision to the resolved lock entry', async () => {
  const f = await fixture();
  try {
    const sha = 'a'.repeat(40), other = 'b'.repeat(40);
    await f.add('example', 'expected', { resolved: `git+ssh://git@github.com/example/repo.git#${sha}` });
    const declared = { dependencies: { example: `github:example/repo#${sha}` } };
    await fs.writeFile(join(f.root, 'package.json'), JSON.stringify(declared));
    const save = () => fs.writeFile(join(f.root, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { '': declared, ...f.packages } }));
    await save();
    assert.equal((await verifyInstalledDependencies(f.root, { cache: f.cache })).verified, 1);
    f.packages['node_modules/example'].resolved = `git+ssh://git@github.com/example/repo.git#${other}`;
    await save();
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /resolved revision differs/);
    f.packages['node_modules/example'].resolved = `git+ssh://git@github.com/other/repo.git#${sha}`;
    await save();
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /resolved repository differs/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('rejects an unrelated install script changing a packaged file', async () => {
  const f = await fixture();
  try {
    const file = await f.add('other', 'original', { hasInstallScript: true }); await f.save();
    await fs.writeFile(file, 'rewritten');
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /changed node_modules\/other/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('rejects unpinned packages and unexpected installed files', async () => {
  const f = await fixture();
  try {
    await f.add('example', 'expected'); await f.save();
    await fs.writeFile(join(f.root, 'node_modules/example/extra.js'), 'unexpected');
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /untracked file/);
    await fs.unlink(join(f.root, 'node_modules/example/extra.js'));
    await fs.mkdir(join(f.root, 'node_modules/unlocked'));
    await assert.rejects(verifyInstalledDependencies(f.root, { cache: f.cache }), /unlocked package/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('the command runs through a symlinked tool installation', async () => {
  const { spawnSync } = await import('node:child_process');
  const f = await fixture();
  try {
    const file = await f.add('example', 'expected'); await f.save();
    const command = join(f.root, 'verify.mjs');
    await fs.symlink(new URL('../bin/installed-dependencies.mjs', import.meta.url).pathname, command);
    const run = () => spawnSync(process.execPath, [command], { cwd: f.root, encoding: 'utf8', env: { ...process.env, npm_config_cache: f.cache } });
    assert.equal(run().status, 0);
    await fs.writeFile(file, 'stale');
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /changed node_modules\/example/);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('verifies the workerd optimized executable against the locked platform package', async () => {
  const f = await fixture();
  try {
    const os = { darwin: 'darwin', linux: 'linux', win32: 'windows' }[process.platform];
    if (!os) return;
    const platform = `@cloudflare/workerd-${os}-${process.arch === 'x64' ? '64' : process.arch}`;
    const file = await f.add('workerd', 'launcher', { version: '1.0.0', hasInstallScript: true, optionalDependencies: { [platform]: '1.0.0' } }, 'bin/workerd');
    await f.add(platform, 'binary', { version: '1.0.0' }, process.platform === 'win32' ? 'bin/workerd.exe' : 'bin/workerd'); await f.save();
    await fs.writeFile(file, 'binary');
    assert.equal((await verifyInstalledDependencies(f.root, { cache: f.cache })).generatedVerified, 1);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});
