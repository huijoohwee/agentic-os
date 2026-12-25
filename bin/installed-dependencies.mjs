/** Verify installed npm package files against the lockfile's integrity-bound archives. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const fail = text => { throw new Error(`installed dependencies: ${text}`); };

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

export async function verifyInstalledDependencies(root, options = {}) {
  root = resolve(root);
  const cache = resolve(options.cache ?? process.env.npm_config_cache ?? join(homedir(), '.npm'));
  const lock = JSON.parse(await fs.readFile(join(root, 'package-lock.json'), 'utf8'));
  if (lock.lockfileVersion !== 3 || !lock.packages || !lock.packages['']) fail('npm lockfile v3 is required');
  for (const [location, entry] of Object.entries(lock.packages)) {
    if (location.includes('node_modules/')) continue;
    if (location.startsWith('/') || location.split('/').includes('..')) fail(`invalid workspace path ${location}`);
    const manifest = JSON.parse(await fs.readFile(join(root, location, 'package.json'), 'utf8'));
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      const expected = entry[field] ?? {}, declared = manifest[field] ?? {};
      if (Object.keys(expected).length !== Object.keys(declared).length || Object.entries(declared).some(([name, spec]) => expected[name] !== spec))
        fail(`manifest and lockfile differ in ${location || '.'} ${field}; run npm install`);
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
  for (const container of containers) {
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
  let verified = 0, optionalMissing = 0, workspaceLinks = 0;
  const archivedFiles = new Map(), generated = [];
  const temp = await fs.mkdtemp(join(tmpdir(), 'agentic-installed-dependencies-'));
  try {
    for (const [location, item] of Object.entries(lock.packages)) {
      if (!location || !location.includes('node_modules/')) continue;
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
      const bytes = await fs.readFile(archive).catch(() => fail(`cached archive unavailable for ${location}; run npm ci`));
      if (bytes.length > 128_000_000 || !createHash(algorithm).update(bytes).digest().equals(digest)) fail(`archive integrity mismatch for ${location}`);
      const listing = spawnSync('tar', ['-tzf', archive], { encoding: 'utf8', maxBuffer: 16_000_000, timeout: 30000 });
      if (listing.status !== 0) fail(`cannot list ${location}`);
      const names = listing.stdout.split('\n').filter(Boolean);
      const types = spawnSync('tar', ['-tvzf', archive], { encoding: 'utf8', maxBuffer: 32_000_000, timeout: 30000 });
      if (types.status !== 0 || types.stdout.split('\n').some(line => line && !['-', 'd'].includes(line[0]))) fail(`archive has unsupported entries for ${location}`);
      const prefix = names[0]?.split('/')[0];
      if (!prefix || names.some(name => !name.startsWith(prefix + '/') || name.split('/').includes('..'))) fail(`invalid archive paths for ${location}`);
      const output = join(temp, prefix);
      await fs.rm(output, { recursive: true, force: true });
      const unpack = spawnSync('tar', ['-xzf', archive, '-C', temp], { encoding: 'utf8', timeout: 30000 });
      if (unpack.status !== 0) fail(`cannot extract ${location}`);
      let files = names.filter(name => !name.endsWith('/')).map(name => name.slice(prefix.length + 1));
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
        let left, right;
        try { left = await fs.readFile(expected); right = await fs.readFile(actual); } catch { fail(`missing ${location}/${relative}; run npm ci`); }
        const digest = createHash('sha256').update(left).digest('hex');
        const prior = archivedFiles.get(digest) ?? []; prior.push({ location, relative }); archivedFiles.set(digest, prior);
        if (!left.equals(right)) {
          if (!item.hasInstallScript || packageName !== 'esbuild' || relative !== 'bin/esbuild') fail(`changed ${location}/${relative}; run npm ci`);
          const platformName = `@esbuild/${process.platform}-${process.arch}`;
          const version = item.optionalDependencies?.[platformName];
          const source = resolveDependency(lock.packages, location, platformName);
          if (!source || !version || lock.packages[source]?.version !== version || item.version !== version) fail(`missing exact esbuild platform dependency for ${location}`);
          generated.push({ location, relative, hash: createHash('sha256').update(right).digest('hex'), source, sourceFile: process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild' });
        }
      }
      verified++;
    }
    for (const file of generated) {
      const source = (archivedFiles.get(file.hash) ?? []).find(row => row.location === file.source && row.relative === file.sourceFile);
      if (!source) fail(`install-generated ${file.location}/${file.relative} has no matching locked dependency file`);
    }
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
  return { verified, optionalMissing, workspaceLinks, generatedVerified: generated.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  verifyInstalledDependencies(process.cwd()).then(result => console.log(JSON.stringify(result)), error => {
    console.error(error.message); process.exitCode = 1;
  });
}
