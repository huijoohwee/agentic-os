/** Verify installed npm package files against the lockfile's integrity-bound archives. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { promises as fs, realpathSync, createReadStream } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const fail = text => { throw new Error(`installed dependencies: ${text}`); };
const githubRepository = value => /^(?:github:|(?:git\+)?(?:https:\/\/|ssh:\/\/git@|git@)github\.com[:/])([^/#]+\/[^/#]+?)(?:\.git)?#/i.exec(value)?.[1].toLowerCase();

async function hashFile(path, algorithm) {
  const hash = createHash(algorithm);
  for await (const chunk of createReadStream(path, { highWaterMark: 64 * 1024 })) hash.update(chunk);
  return hash.digest();
}

async function compareFiles(expected, actual, a, b) {
  let left, right;
  try {
    left = await fs.open(expected, 'r'); right = await fs.open(actual, 'r');
    let position = 0;
    for (;;) {
      const first = await left.read(a, 0, a.length, position);
      const second = await right.read(b, 0, b.length, position);
      if (first.bytesRead !== second.bytesRead || !a.subarray(0, first.bytesRead).equals(b.subarray(0, second.bytesRead))) return false;
      if (!first.bytesRead) return true;
      position += first.bytesRead;
    }
  } finally { await left?.close(); await right?.close(); }
}

async function clearTemporary(path) {
  const stat = await fs.lstat(path).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  if (!stat) return;
  if (stat.isDirectory() && !stat.isSymbolicLink()) {
    await fs.chmod(path, 0o700);
    for (const name of await fs.readdir(path)) await clearTemporary(join(path, name));
    await fs.rmdir(path);
  } else await fs.unlink(path);
}

function resolveDependency(packages, location, name) {
  let directory = location;
  while (directory && directory !== '.') {
    const candidate = `${directory}/node_modules/${name}`;
    if (Object.hasOwn(packages, candidate)) return candidate;
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  const candidate = `node_modules/${name}`;
  return Object.hasOwn(packages, candidate) ? candidate : null;
}

function platformOutput(name, relative) {
  if (name === 'esbuild' && relative === 'bin/esbuild')
    return { dependency: `@esbuild/${process.platform}-${process.arch}`, file: process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild' };
  if (name === 'workerd' && relative === 'bin/workerd') {
    const os = { darwin: 'darwin', linux: 'linux', win32: 'windows' }[process.platform];
    const cpu = process.arch === 'x64' ? '64' : process.arch;
    return os ? { dependency: `@cloudflare/workerd-${os}-${cpu}`, file: process.platform === 'win32' ? 'bin/workerd.exe' : 'bin/workerd' } : null;
  }
  return null;
}

export async function verifyInstalledDependencies(root, options = {}) {
  return verify(root, options, null);
}

async function verify(root, options, shard) {
  root = resolve(root);
  const cache = resolve(options.cache ?? process.env.npm_config_cache ?? join(homedir(), '.npm'));
  const lock = JSON.parse(await fs.readFile(join(root, 'package-lock.json'), 'utf8'));
  if (lock.lockfileVersion !== 3 || !lock.packages || !lock.packages['']) fail('npm lockfile v3 is required');
  if (!shard) for (const [location, entry] of Object.entries(lock.packages)) {
    if (location.includes('node_modules/')) continue;
    if (location.startsWith('/') || location.split('/').includes('..')) fail(`invalid workspace path ${location}`);
    const manifest = JSON.parse(await fs.readFile(join(root, location, 'package.json'), 'utf8'));
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      const expected = entry[field] ?? {}, declared = manifest[field] ?? {};
      if (Object.keys(expected).length !== Object.keys(declared).length || Object.entries(declared).some(([name, spec]) => expected[name] !== spec))
        fail(`manifest and lockfile differ in ${location || '.'} ${field}; run npm install`);
      for (const [name, spec] of Object.entries(declared)) {
        const pinned = typeof spec === 'string' && /(?:#|\/tar\.gz\/)([a-f0-9]{40})$/i.exec(spec);
        if (!pinned) continue;
        const source = resolveDependency(lock.packages, location, name);
        const resolved = source && lock.packages[source]?.resolved;
        const actual = typeof resolved === 'string' && /(?:#|\/tar\.gz\/)([a-f0-9]{40})$/i.exec(resolved);
        if (!actual || actual[1].toLowerCase() !== pinned[1].toLowerCase())
          fail(`resolved revision differs from declared pin for ${location || '.'} ${name}`);
        const repository = githubRepository(spec);
        if (repository && githubRepository(resolved) !== repository)
          fail(`resolved repository differs from declared pin for ${location || '.'} ${name}`);
        if (spec.startsWith('https://codeload.github.com/') && spec !== resolved)
          fail(`resolved archive differs from declared pin for ${location || '.'} ${name}`);
      }
    }
  }
  const containers = new Set(['node_modules']);
  for (const location of Object.keys(lock.packages)) {
    if (!location) continue;
    if (location.includes('node_modules/')) {
      const offset = location.lastIndexOf('node_modules/');
      containers.add(location.slice(0, offset) + 'node_modules');
      if (!lock.packages[location].link) containers.add(location + '/node_modules');
    } else containers.add(location + '/node_modules');
  }
  if (!shard) for (const container of containers) {
    const entries = await fs.readdir(join(root, container), { withFileTypes: true }).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const parent = `${container}/${entry.name}`;
      if (entry.name.startsWith('@')) {
        if (!entry.isDirectory()) fail(`invalid package scope ${parent}`);
        for (const child of await fs.readdir(join(root, parent))) {
          if (!Object.hasOwn(lock.packages, `${parent}/${child}`)) fail(`unlocked package ${parent}/${child}; run npm ci`);
        }
      } else if (!Object.hasOwn(lock.packages, parent)) fail(`unlocked package ${parent}; run npm ci`);
    }
  }
  const locations = Object.keys(lock.packages).filter(location => location.includes('node_modules/'));
  if (!shard && locations.length >= 64) {
    const count = 4;
    const run = index => new Promise((accept, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { task: 'installed-dependencies', root, cache, index, count } });
      let reply;
      worker.once('message', message => { reply = message; });
      worker.once('error', reject);
      worker.once('exit', code => {
        if (code || !reply) reject(new Error(`installed dependencies: worker exited ${code} without a result`));
        else if (reply.error) reject(new Error(reply.error));
        else accept(reply.result);
      });
    });
    const settled = await Promise.allSettled(Array.from({ length: count }, (_, index) => run(index)));
    const failure = settled.find(item => item.status === 'rejected');
    if (failure) throw failure.reason;
    const parts = settled.map(item => item.value), archivedFiles = new Map();
    for (const part of parts) for (const [digest, entries] of part.archivedFiles)
      archivedFiles.set(digest, [...(archivedFiles.get(digest) ?? []), ...entries]);
    const generated = parts.flatMap(part => part.generated);
    verifyGenerated(generated, archivedFiles);
    return { verified: parts.reduce((sum, part) => sum + part.verified, 0),
      optionalMissing: parts.reduce((sum, part) => sum + part.optionalMissing, 0),
      workspaceLinks: parts.reduce((sum, part) => sum + part.workspaceLinks, 0), generatedVerified: generated.length };
  }
  let verified = 0, optionalMissing = 0, workspaceLinks = 0;
  const archivedFiles = new Map(), generated = [];
  const leftBuffer = Buffer.allocUnsafe(64 * 1024), rightBuffer = Buffer.allocUnsafe(64 * 1024);
  const temp = await fs.mkdtemp(join(tmpdir(), 'agentic-installed-dependencies-'));
  try {
    let index = 0;
    for (const [location, item] of Object.entries(lock.packages)) {
      if (!location || !location.includes('node_modules/')) continue;
      if (shard && index++ % shard.count !== shard.index) continue;
      if (location.startsWith('/') || location.split('/').some(part => part === '..' || !part)) fail(`invalid lock path ${location}`);
      const installed = resolve(root, location);
      if (!installed.startsWith(root + sep)) fail(`invalid lock path ${location}`);
      const stat = await fs.lstat(installed).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
      if (!stat) { if (item.optional) { optionalMissing++; continue; } fail(`missing ${location}`); }
      if (item.link) {
        if (!stat.isSymbolicLink() || typeof item.resolved !== 'string') fail(`invalid workspace link ${location}`);
        const expected = resolve(root, item.resolved), actual = await fs.realpath(installed);
        if (!expected.startsWith(root + sep) || actual !== await fs.realpath(expected)) fail(`workspace link differs ${location}`);
        workspaceLinks++; continue;
      }
      if (!stat.isDirectory() || stat.isSymbolicLink()) fail(`invalid package directory ${location}`);
      const integrity = String(item.integrity ?? '').split(' ').find(value => /^sha(512|384|256|1)-[A-Za-z0-9+/]+={0,2}$/.test(value));
      if (!integrity) fail(`missing supported integrity for ${location}`);
      const [algorithm, encoded] = integrity.split('-'), digest = Buffer.from(encoded, 'base64');
      if (digest.toString('base64') !== encoded) fail(`invalid integrity for ${location}`);
      const hex = digest.toString('hex'), archive = join(cache, '_cacache/content-v2', algorithm, hex.slice(0, 2), hex.slice(2, 4), hex.slice(4));
      const size = await fs.stat(archive).then(stat => stat.size).catch(() => fail(`cached archive unavailable for ${location}; run npm ci`));
      if (size > 128_000_000 || !(await hashFile(archive, algorithm)).equals(digest)) fail(`archive integrity mismatch for ${location}`);
      const listing = spawnSync('tar', ['-tzf', archive], { encoding: 'utf8', maxBuffer: 16_000_000, timeout: 30000 });
      if (listing.status !== 0) fail(`cannot list ${location}`);
      const names = listing.stdout.split('\n').filter(Boolean);
      const types = spawnSync('tar', ['-tvzf', archive], { encoding: 'utf8', maxBuffer: 32_000_000, timeout: 30000 });
      if (types.status !== 0 || types.stdout.split('\n').some(line => line && !['-', 'd'].includes(line[0]))) fail(`archive has unsupported entries for ${location}`);
      const prefix = names[0]?.split('/')[0];
      if (!prefix || names.some(name => (name !== prefix && !name.startsWith(prefix + '/')) || name.split('/').includes('..'))) fail(`invalid archive paths for ${location}`);
      const output = join(temp, prefix);
      await clearTemporary(output);
      const unpack = spawnSync('tar', ['-xzf', archive, '-C', temp], { encoding: 'utf8', timeout: 30000 });
      if (unpack.status !== 0) fail(`cannot extract ${location}`);
      const permissions = spawnSync('chmod', ['-R', 'u+rwX', output], { encoding: 'utf8', timeout: 30000 });
      if (permissions.status !== 0) fail(`cannot inspect extracted ${location}`);
      const paths = names.filter(name => name !== prefix && !name.endsWith('/')).map(name => name.slice(prefix.length + 1));
      const files = [];
      for (const relative of paths) if ((await fs.lstat(join(output, relative))).isFile()) files.push(relative);
      let packageName;
      try { packageName = JSON.parse(await fs.readFile(join(output, 'package.json'), 'utf8')).name; } catch { fail(`invalid package manifest for ${location}`); }
      const installedName = relative => {
        if (relative === '.gitignore' || relative.endsWith('/.gitignore')) {
          const renamed = relative.slice(0, -'.gitignore'.length) + '.npmignore';
          if (!files.includes(renamed)) return renamed;
        }
        return relative;
      };
      const expectedFiles = new Set(files.map(installedName));
      const pending = [''];
      while (pending.length) {
        const directory = pending.pop();
        for (const entry of await fs.readdir(join(installed, directory), { withFileTypes: true })) {
          if (!directory && entry.name === 'node_modules') continue;
          const relative = directory ? `${directory}/${entry.name}` : entry.name;
          if (entry.isDirectory()) pending.push(relative);
          else if (!expectedFiles.has(relative)) fail(`untracked file ${location}/${relative}; run npm ci`);
        }
      }
      for (const relative of files) {
        const expected = join(output, relative), actual = join(installed, installedName(relative));
        let matches;
        try { matches = await compareFiles(expected, actual, leftBuffer, rightBuffer); } catch { fail(`missing ${location}/${relative}; run npm ci`); }
        if ((packageName.startsWith('@esbuild/') && ['bin/esbuild', 'esbuild.exe'].includes(relative))
          || (packageName.startsWith('@cloudflare/workerd-') && ['bin/workerd', 'bin/workerd.exe'].includes(relative))) {
          const digest = (await hashFile(expected, 'sha256')).toString('hex');
          const prior = archivedFiles.get(digest) ?? []; prior.push({ location, relative }); archivedFiles.set(digest, prior);
        }
        if (!matches) {
          const output = item.hasInstallScript && platformOutput(packageName, relative);
          if (!output) fail(`changed ${location}/${relative}; run npm ci`);
          const version = item.optionalDependencies?.[output.dependency];
          const source = resolveDependency(lock.packages, location, output.dependency);
          if (!source || !version || lock.packages[source]?.version !== version || item.version !== version) fail(`missing exact platform dependency for ${location}`);
          generated.push({ location, relative, hash: (await hashFile(actual, 'sha256')).toString('hex'), source, sourceFile: output.file });
        }
      }
      verified++;
    }
  } finally { await clearTemporary(temp); }
  if (shard) return { verified, optionalMissing, workspaceLinks, archivedFiles: [...archivedFiles], generated };
  verifyGenerated(generated, archivedFiles);
  return { verified, optionalMissing, workspaceLinks, generatedVerified: generated.length };
}

function verifyGenerated(generated, archivedFiles) {
  for (const file of generated) {
    const source = (archivedFiles.get(file.hash) ?? []).find(row => row.location === file.source && row.relative === file.sourceFile);
    if (!source) fail(`install-generated ${file.location}/${file.relative} has no matching locked dependency file`);
  }
}

if (!isMainThread && workerData?.task === 'installed-dependencies') {
  verify(workerData.root, { cache: workerData.cache }, { index: workerData.index, count: workerData.count })
    .then(result => parentPort.postMessage({ result }), error => parentPort.postMessage({ error: error.message }));
}

if (isMainThread && process.argv[1] && realpathSync(resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  verifyInstalledDependencies(process.cwd()).then(result => console.log(JSON.stringify(result)), error => {
    console.error(error.message); process.exitCode = 1;
  });
}
