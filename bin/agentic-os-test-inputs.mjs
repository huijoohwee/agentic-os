/** Bounded Git and working-byte snapshots used only by the repository's test runner. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { TextDecoder } from 'node:util';
export const LIMITS = Object.freeze({ files: 2048, fileBytes: 499_000, bytes: 16 * 1024 * 1024,
  gitMs: 10_000, testMs: 540_000, sharedContractMs: 1_200_000, outputBytes: 480_000, receiptBytes: 128_000 });
export const hash = value => createHash('sha256').update(value).digest('hex');
const utf8 = new TextDecoder('utf-8', { fatal: true });
const sha = value => typeof value === 'string' && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u.test(value);
/**
 * A private folder with Git's own programs and nothing else, laid out like its installation so Git still finds its
 * helpers and settings. Putting the installation's whole folder on PATH would replace the compiler and Python too.
 */
export function gitOnlyFolder(git, parent = tmpdir()) {
  const prefix = dirname(dirname(git)), root = join(parent, `agentic-os-git-${hash(git).slice(0, 16)}`), bin = join(root, 'bin');
  const programs = readdirSync(dirname(git)).filter(name => /^git(?:-|$)/u.test(name)).sort();
  mkdirSync(bin, { recursive: true, mode: 0o700 });
  const owner = lstatSync(root);
  if (!owner.isDirectory() || owner.uid !== process.getuid() || owner.mode & 0o077) return null;
  for (const [link, target] of [...programs.map(name => [join('bin', name), join(dirname(git), name)]),
    ['libexec', join(prefix, 'libexec')], ['share', join(prefix, 'share')]]) {
    try { symlinkSync(target, join(root, link)); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (readlinkSync(join(root, link)) !== target) return null;
  }
  return readdirSync(bin).sort().join() === programs.join() ? bin : null;
}
const directGit = new Map();
function findDirectGit(environment) {
  const key = JSON.stringify([environment.DEVELOPER_DIR, environment.TOOLCHAINS]);
  if (!directGit.has(key)) {
    let folder = null;
    try {
      const git = execFileSync('/usr/bin/xcrun', ['--find', 'git'], { env: environment, encoding: 'utf8',
        timeout: LIMITS.gitMs, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (isAbsolute(git) && dirname(git) !== '/usr/bin') folder = gitOnlyFolder(git);
    } catch { /* Without developer tools, or with an unusable folder, the inherited PATH stays authoritative. */ }
    directGit.set(key, folder);
  }
  return directGit.get(key);
}
/** macOS /usr/bin/git is a launcher that finds the real Git on every call; look it up once instead. */
export function directGitPath(environment, { platform = process.platform, find = findDirectGit } = {}) {
  const entries = environment.PATH?.split(':') ?? [], launcher = entries.indexOf('/usr/bin');
  // An earlier Git, including one from an enclosing check, already keeps the launcher out of use.
  if (platform !== 'darwin' || launcher < 0
    || entries.slice(0, launcher).some(entry => isAbsolute(entry) && existsSync(join(entry, 'git')))) return environment.PATH;
  const folder = find(environment);
  return folder && isAbsolute(folder) ? entries.toSpliced(launcher, 0, folder).join(':') : environment.PATH;
}
export function executionEnvironment(environment = process.env) {
  // npm nesting changes these transport labels; remove them from both execution and the digest.
  const PATH = directGitPath(environment);
  return Object.fromEntries(Object.entries({ ...environment, ...(PATH === undefined ? {} : { PATH }) }).filter(([key]) =>
    !['npm_lifecycle_event', 'npm_lifecycle_script', 'npm_command', '_', 'NODE_TEST_CONTEXT', 'CODEX_TOOL_CALL_ID'].includes(key))
    .sort(([a], [b]) => a.localeCompare(b)));
}
export function readGit(root, args, { input, binary = false } = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const PATH = directGitPath(process.env);
  Object.assign(env, { ...(PATH === undefined ? {} : { PATH }), GIT_OPTIONAL_LOCKS: '0', GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' });
  try {
    return execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false',
      '-c', 'diff.external=', ...args], { cwd: root, env, input, timeout: LIMITS.gitMs,
      maxBuffer: LIMITS.bytes, encoding: binary ? undefined : 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  } catch { throw new Error(`blocked-test-git:${args[0]}`); }
}
/** Ignore separately guarded workflow navigation and other branches' tracking metadata. */
export function validationGitConfiguration(root) {
  const branch = readGit(root, ['rev-parse', '--symbolic-full-name', 'HEAD']).trim();
  const fields = readGit(root, ['config', '--null', '--list', '--show-origin']).split('\0');
  if (fields.pop() !== '' || fields.length % 2) throw Error('blocked-test-configuration');
  const retained = [];
  for (let index = 0; index < fields.length; index += 2) {
    const key = fields[index + 1].split('\n', 1)[0];
    const tracking = key.match(/^branch\.(.+)\.(?:remote|merge|pushremote)$/u);
    if (tracking && `refs/heads/${tracking[1]}` !== branch) continue;
    if (!/^agentic-os\.(?:workflowmanifest|workflow-(?:owner|member|ref)-[a-f0-9]{64})$/u.test(key))
      retained.push(fields[index], fields[index + 1]);
  }
  if (readGit(root, ['rev-parse', '--symbolic-full-name', 'HEAD']).trim() !== branch) throw Error('blocked-test-configuration-race');
  return JSON.stringify([branch, retained.join('\0')]);
}
const oid = (root, ref) => {
  if (typeof ref !== 'string' || !ref || ref.startsWith('-') || /[\x00-\x20]/u.test(ref))
    throw new Error('blocked-test-ref');
  const result = readGit(root, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();
  if (!sha(result)) throw new Error('blocked-test-ref');
  return result;
};
export function safePath(path) {
  if (typeof path !== 'string' || !path || path.startsWith('/') || path.includes('\\')
    || /[\x00-\x1f]/u.test(path) || path.split('/').some(part => ['.', '..', '.git', ''].includes(part)))
    throw new Error('blocked-test-path');
  return path;
}
function fields(value) {
  if (!value.endsWith('\0')) throw new Error('blocked-test-listing');
  const result = value.slice(0, -1).split('\0');
  if (result.length > LIMITS.files) throw new Error('blocked-test-file-count');
  return result;
}
export function readRegular(root, path, limit = LIMITS.fileBytes, cache = null) {
  const absolute = join(root, safePath(path));
  let parent = dirname(absolute);
  while (parent !== root) {
    if (!lstatSync(parent).isDirectory()) throw new Error(`blocked-test-non-directory:${path}`);
    parent = dirname(parent);
  }
  const stat = lstatSync(absolute);
  if (!stat.isFile() || stat.size > limit) throw new Error(`blocked-test-file:${path}`);
  const stamp = value => [value.dev, value.ino, value.mode, value.size, value.mtimeNs, value.ctimeNs].join(':');
  const identity = stamp(lstatSync(absolute, { bigint: true })), previous = cache?.get(absolute);
  if (previous?.identity === identity) return previous.file;
  const bytes = readFileSync(absolute), after = lstatSync(absolute);
  if (bytes.length !== stat.size || after.ino !== stat.ino || after.dev !== stat.dev
    || after.mtimeMs !== stat.mtimeMs || after.ctimeMs !== stat.ctimeMs)
    throw new Error(`blocked-test-file-drift:${path}`);
  if (stamp(lstatSync(absolute, { bigint: true })) !== identity) throw new Error(`blocked-test-file-drift:${path}`);
  const file = Object.freeze({ mode: stat.mode & 0o111 ? '100755' : '100644', digest: hash(bytes), text: utf8.decode(bytes) });
  cache?.set(absolute, { identity, file });
  return file;
}
function committedFiles(root, revision, cache) {
  const key = `${root}:${revision}`;
  if (cache?.has(key)) return cache.get(key);
  const listing = readGit(root, ['ls-tree', '-r', '-z', revision]);
  if (!listing) throw new Error('blocked-test-empty-source');
  const entries = fields(listing).map(record => {
    const match = record.match(/^(100644|100755) blob ([a-f0-9]{40,64})\t(.+)$/su);
    if (!match) throw new Error('blocked-test-tree-entry');
    return { mode: match[1], oid: match[2], path: safePath(match[3]) };
  });
  const output = readGit(root, ['cat-file', '--batch'], {
    input: entries.map(entry => entry.oid).join('\n') + '\n', binary: true });
  let offset = 0;
  const files = new Map();
  for (const entry of entries) {
    const newline = output.indexOf(10, offset);
    const header = output.subarray(offset, newline).toString('ascii').split(' ');
    const size = Number(header[2]);
    if (newline < 0 || header[0] !== entry.oid || header[1] !== 'blob'
      || !Number.isSafeInteger(size) || size < 0 || size > LIMITS.fileBytes)
      throw new Error('blocked-test-blob');
    const bytes = output.subarray(newline + 1, newline + 1 + size);
    offset = newline + 1 + size + 1;
    if (bytes.length !== size || output[offset - 1] !== 10) throw new Error('blocked-test-blob-truncated');
    files.set(entry.path, { mode: entry.mode, digest: hash(bytes), text: utf8.decode(bytes) });
  }
  if (offset !== output.length) throw new Error('blocked-test-blob-trailing');
  if (cache?.size >= 4) cache.clear();
  cache?.set(key, files);
  return files;
}
function worktreeFiles(root, cache) {
  const listing = readGit(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const names = new Set(listing ? fields(listing) : []);
  // These are ignored in the dependency-free source package but can affect npm execution.
  for (const path of ['package-lock.json', '.npmrc']) {
    try { lstatSync(join(root, path)); names.add(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  for (const path of cache?.keys() ?? []) if (!names.has(path.slice(root.length + 1))) cache.delete(path);
  const files = new Map(); let bytes = 0;
  for (const path of [...names].sort()) {
    let file;
    try { file = readRegular(root, path, LIMITS.fileBytes, cache); } catch (error) {
      if (error.code === 'ENOENT') { cache?.delete(join(root, path)); continue; } throw error;
    }
    bytes += Buffer.byteLength(file.text);
    if (bytes > LIMITS.bytes) throw new Error('blocked-test-source-byte-budget');
    files.set(path, file);
  }
  return files;
}
export const manifestDigest = files => hash(JSON.stringify([...files].sort(([a], [b]) => a.localeCompare(b))
  .map(([path, file]) => [path, file.mode, file.digest])));
// Cache lifetime is one runner invocation. Every boundary still inventories names, index,
// refs, environment and file identities; only unchanged bytes and immutable Git blobs are reused.
export function snapshotReader(options) {
  const cache = { committed: new Map(), working: new Map() };
  return () => snapshot(options, cache);
}
export function snapshot({ root, base = 'origin/main', head = 'HEAD', committed = false, directBase = false }, cache = null) {
  root = realpathSync(root);
  if (resolve(readGit(root, ['rev-parse', '--show-toplevel']).trim()) !== root) throw new Error('blocked-test-repository-root');
  if (directBase && !committed) throw new Error('blocked-test-direct-base-mode');
  const headRevision = oid(root, head), requestedBase = oid(root, base);
  const actualHead = oid(root, 'HEAD');
  if (actualHead !== headRevision) throw new Error('blocked-test-checkout-head');
  const bases = directBase ? [requestedBase] : readGit(root, ['merge-base', '--all', requestedBase, headRevision]).trim().split('\n');
  if (bases.length !== 1 || !sha(bases[0])) throw new Error('blocked-test-merge-base');
  const baseRevision = bases[0], before = committedFiles(root, baseRevision, cache?.committed);
  const headFiles = committedFiles(root, headRevision, cache?.committed), after = worktreeFiles(root, cache?.working);
  if (committed && manifestDigest(headFiles) !== manifestDigest(after))
    throw new Error('blocked-test-dirty-ci-source');
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(path => {
    const a = before.get(path), b = after.get(path); return a?.digest !== b?.digest || a?.mode !== b?.mode;
  }).sort();
  // Bind only refs that participate in this validation. Git refs are shared by every
  // worktree, so a clone-wide for-each-ref digest lets an unrelated fetch or lane
  // invalidate an otherwise stable check running on this worktree.
  const refsDigest = hash(JSON.stringify({ base: { selector: base, revision: requestedBase },
    head: { selector: head, revision: headRevision }, checkout: actualHead }));
  const identity = { root, requestedBase, baseRevision, baseStrategy: directBase ? 'provider-event' : 'merge-base', headRevision,
    baseTree: readGit(root, ['rev-parse', `${baseRevision}^{tree}`]).trim(),
    headTree: readGit(root, ['rev-parse', `${headRevision}^{tree}`]).trim(),
    sourceDigest: manifestDigest(after), committedSourceDigest: manifestDigest(headFiles),
    indexDigest: hash(readGit(root, ['ls-files', '--stage', '-z'])),
    configurationDigest: hash(validationGitConfiguration(root)),
    refsDigest,
    environmentDigest: hash(JSON.stringify(executionEnvironment())),
    node: process.version, executable: process.execPath, platform: process.platform, arch: process.arch,
    git: readGit(root, ['--version']).trim(),
    packageDigest: after.get('package.json')?.digest ?? null };
  if (oid(root, 'HEAD') !== actualHead) throw new Error('blocked-test-head-drift');
  return { before, after, changed, identity };
}
