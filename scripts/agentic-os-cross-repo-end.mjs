/** Run explicit cross-repository END entries through each repository's native CLI. */
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, resolve, join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { TextDecoder } from 'node:util';

const schema = 'agentic-os/cross-repo-end-manifest/v1', PASS_BUDGET_MS = 300_000;
const RUNTIME_PATHS = ['bin', 'lib', 'runtime', 'scripts', 'src'], MAX_RUNTIME_FILES = 2_048,
  MAX_RUNTIME_FILE_BYTES = 2 * 1024 * 1024, MAX_RUNTIME_TOTAL_BYTES = 32 * 1024 * 1024;
const closeoutStates = new Set(['blocked', 'cleanup_pending', 'continuable', 'delivery_pending', 'delivery_scope_pending', 'retirement_pending', 'complete']),
  fail = (reason, message) => Object.assign(new Error(message), { reason: `blocked-cross-repo-end-${reason}` }), line = value => process.stdout.write(`${value}\n`),
  utf8 = new TextDecoder('utf-8', { fatal: true });

function gitBytes(root, args, reason = 'runtime-observation', input) {
  const result = spawnSync('git', args, { cwd: root, input, encoding: null, timeout: 10_000, maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw fail(reason, result.error?.message ?? 'canonical Git evidence is unavailable');
  return result.stdout;
}

function nulRecords(bytes, reason) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.at(-1) !== 0) throw fail(reason, 'Git returned a malformed NUL-delimited inventory');
  try { return utf8.decode(bytes).slice(0, -1).split('\0'); }
  catch { throw fail(reason, 'Git inventory contains invalid UTF-8'); }
}

function repositoryTree(root, revision) {
  const entries = new Map();
  for (const record of nulRecords(gitBytes(root, ['ls-tree', '-r', '-l', '-z', '--full-tree', revision, '--',
    ...RUNTIME_PATHS, '.agentic-os.json', 'package.json']), 'runtime-tree')) {
    const tab = record.indexOf('\t'), fields = record.slice(0, tab).trim().split(/\s+/u), path = record.slice(tab + 1);
    if (tab < 0 || !/^(?:100644|100755|120000|160000)$/u.test(fields[0])
      || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u.test(fields[2]) || entries.has(path))
      throw fail('runtime-tree', 'protected Git tree is malformed');
    entries.set(path, { mode: fields[0], oid: fields[2], size: fields[3] === '-' ? null : Number(fields[3]) });
  }
  return entries;
}

/** Verify the canonical CLI source set and its Git index without trusting status summaries. */
export function verifyProtectedRuntime(root, revision) {
  root = realpathSync(root);
  const tree = repositoryTree(root, revision), hidden = nulRecords(gitBytes(root, ['ls-files', '-v', '-z']), 'hidden-index');
  if (hidden.some(record => record.length < 3 || record[0] !== 'H' || record[1] !== ' '))
    throw fail('hidden-index', 'canonical index has assume-unchanged or skip-worktree entries');
  const staged = spawnSync('git', ['diff', '--cached', '--quiet', '--no-ext-diff', '--no-textconv', 'HEAD', '--'], {
    cwd: root, timeout: 10_000, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
  if (staged.error || staged.status !== 0) throw fail('index-drift', 'canonical index differs from its protected commit');
  const profileBlob = tree.get('.agentic-os.json'), packageBlob = tree.get('package.json');
  if (!profileBlob || !packageBlob) throw fail('runtime-metadata', 'protected profile or package metadata is missing');
  const files = [...tree];
  if (files.length > MAX_RUNTIME_FILES) throw fail('runtime-budget', 'canonical runtime file count exceeds its bound');
  let totalBytes = 0;
  const identities = [];
  for (const [path, file] of files) {
    if (!/^[^\n\r\0]+$/u.test(path) || !['100644', '100755'].includes(file.mode)
      || file.size === null || file.size > MAX_RUNTIME_FILE_BYTES)
      throw fail('runtime-budget', `canonical runtime file is unsupported or exceeds its per-file bound: ${path}`);
    totalBytes += file.size;
    if (totalBytes > MAX_RUNTIME_TOTAL_BYTES) throw fail('runtime-budget', 'canonical runtime bytes exceed their total bound');
    const absolute = join(root, path);
    for (let parent = dirname(absolute); parent !== root; parent = dirname(parent)) {
      const stat = lstatSync(parent, { throwIfNoEntry: false });
      if (!stat?.isDirectory() || stat.isSymbolicLink()) throw fail('runtime-path', 'protected runtime parent is missing or linked');
    }
    const stat = lstatSync(absolute, { bigint: true, throwIfNoEntry: false });
    if (!stat?.isFile() || stat.isSymbolicLink() || Number(stat.size) !== file.size
      || (stat.mode & 0o111n ? '100755' : '100644') !== file.mode)
      throw fail('runtime-type', `canonical runtime file type or mode differs from Git: ${path}`);
    identities.push([path, file, [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].map(String).join(':')]);
  }
  const hashes = gitBytes(root, ['hash-object', '--no-filters', '--stdin-paths'], 'runtime-hash', `${files.map(([path]) => path).join('\n')}\n`)
    .toString('ascii').trim().split(/\r?\n/u);
  if (hashes.length !== files.length) throw fail('runtime-hash', 'Git returned an incomplete runtime hash list');
  for (let index = 0; index < files.length; index += 1) if (hashes[index] !== files[index][1].oid)
    throw fail('runtime-bytes', `working bytes differ from protected Git blob: ${files[index][0]}`);
  for (const [path, , before] of identities) {
    const after = lstatSync(join(root, path), { bigint: true, throwIfNoEntry: false });
    if (!after || [after.dev, after.ino, after.mode, after.size, after.mtimeNs, after.ctimeNs].map(String).join(':') !== before)
      throw fail('runtime-race', `protected runtime changed during hash verification: ${path}`);
  }
  let profile, packageManifest;
  try { profile = JSON.parse(utf8.decode(gitBytes(root, ['cat-file', 'blob', profileBlob.oid], 'runtime-profile'))); }
  catch { throw fail('runtime-metadata', 'protected repository profile is invalid JSON'); }
  try { packageManifest = JSON.parse(utf8.decode(gitBytes(root, ['cat-file', 'blob', packageBlob.oid], 'runtime-package'))); }
  catch { throw fail('runtime-metadata', 'protected package metadata is invalid JSON'); }
  if (Object.keys(packageManifest.dependencies ?? {}).length)
    throw fail('runtime-dependency', 'canonical CLI runtime declares an external package dependency');
  const dirty = spawnSync('git', ['diff', '--quiet', '--no-ext-diff', '--no-textconv', 'HEAD', '--'], {
      cwd: root, timeout: 10_000, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    }), untracked = gitBytes(root, ['ls-files', '--others', '--exclude-standard', '-z'], 'canonical-untracked');
  if (dirty.error || dirty.status !== 0 || untracked.length) throw fail('runtime-dirty', 'canonical checkout has ordinary tracked or untracked changes');
  const current = gitBytes(root, ['rev-parse', 'HEAD']).toString('ascii').trim();
  if (current !== revision) throw fail('runtime-race', 'canonical HEAD moved during runtime verification');
  return profile;
}

export function validateEndManifest(value, { isLaneRef } = {}) {
  if (typeof isLaneRef !== 'function') throw new TypeError('trusted lane-ref validator is required');
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !['schema', 'entries'].includes(key)) || value.schema !== schema
    || !Array.isArray(value.entries) || value.entries.length < 1 || value.entries.length > 32)
    throw fail('manifest', 'manifest must select 1 to 32 repositories using the supported schema');
  const repositories = new Set();
  return value.entries.map((entry, index) => {
    const allowed = ['repository', 'ref', 'expectedHead', 'effects', 'writersStopped'];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).some(key => !allowed.includes(key))
      || typeof entry.repository !== 'string' || !isAbsolute(entry.repository) || typeof entry.ref !== 'string' || !isLaneRef(entry.ref)
      || !/^[a-f0-9]{40}$/u.test(entry.expectedHead)
      || !Array.isArray(entry.effects) || entry.effects.length < 1
      || new Set(entry.effects).size !== entry.effects.length || entry.effects.some(effect => !['merge', 'sync', 'cleanup'].includes(effect))
      || entry.writersStopped !== undefined && entry.writersStopped !== true
      || entry.effects.includes('cleanup') && entry.writersStopped !== true)
      throw fail('entry', `manifest entry ${index + 1} is invalid or lacks an explicit stopped-writer assertion`);
    const repository = resolve(entry.repository);
    if (repositories.has(repository)) throw fail('duplicate-repository', 'select at most one exact lane per repository');
    repositories.add(repository);
    return { repository, ref: entry.ref, expectedHead: entry.expectedHead, effects: [...entry.effects], writersStopped: entry.writersStopped === true };
  });
}

function native(cliPath, repository, args, timeout = 10_000, verifyInvocation = null) {
  const started = performance.now();
  if (typeof cliPath !== 'string' || !isAbsolute(cliPath))
    throw fail('trusted-cli', 'native END requires the committed Agentic OS CLI from canonical');
  if (verifyInvocation && verifyInvocation() !== cliPath)
    throw fail('trusted-cli', 'canonical runtime changed after its protected-source check');
  const remainingTimeout = Math.max(1, timeout - Math.ceil(performance.now() - started));
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: repository, encoding: 'utf8', timeout: remainingTimeout, maxBuffer: 1_048_576,
  });
}

function ensureCanonical(repository) {
  const stat = lstatSync(repository, { throwIfNoEntry: false });
  if (!stat?.isDirectory() || stat.isSymbolicLink() || realpathSync(repository) !== repository)
    throw fail('repository-path', 'repository path must be an absolute, real canonical checkout path');
  const result = spawnSync('git', ['-C', repository, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 10_000 });
  if (result.status !== 0 || result.stdout.trim() !== repository)
    throw fail('repository-identity', 'manifest path must identify a Git repository root');
}

function ensureRunnerCanonical(cwd = process.cwd()) {
  const root = realpathSync(cwd), top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8', timeout: 10_000 }),
    head = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 10_000 });
  if (top.status !== 0 || top.stdout.trim() !== root || head.status !== 0 || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u.test(head.stdout.trim()))
    throw fail('invocation-canonical', 'run the cross-repository END runner from a real canonical Git checkout');
  const revision = head.stdout.trim(), profile = verifyProtectedRuntime(root, revision),
    localRef = profile.canonical?.localRef, remoteRef = profile.canonical?.remoteRef,
    expectedBranch = localRef?.match(/^refs\/heads\/(.+)$/u)?.[1];
  const branch = spawnSync('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 10_000 }),
    canonical = typeof localRef === 'string' ? spawnSync('git', ['rev-parse', '--verify', '--end-of-options', `${localRef}^{commit}`], { cwd: root, encoding: 'utf8', timeout: 10_000 }) : null,
    tracking = typeof remoteRef === 'string' && remoteRef.startsWith('refs/remotes/')
      ? spawnSync('git', ['rev-parse', '--verify', '--end-of-options', `${remoteRef}^{commit}`], { cwd: root, encoding: 'utf8', timeout: 10_000 }) : null;
  if (!expectedBranch || branch.status !== 0 || branch.stdout.trim() !== expectedBranch
    || !canonical || canonical.status !== 0 || canonical.stdout.trim() !== revision
    || !tracking || tracking.status !== 0 || tracking.stdout.trim() !== revision)
    throw fail('trusted-cli', 'run only from a protected canonical revision aligned with its remote-tracking revision');
  const runnerPath = process.argv[1] ? resolve(process.argv[1]) : null,
    expectedRunner = join(root, 'scripts/agentic-os-cross-repo-end.mjs');
  if (runnerPath !== expectedRunner || realpathSync(expectedRunner) !== expectedRunner)
    throw fail('trusted-runner', 'run the protected cross-repository END entrypoint from canonical');
  const cliPath = join(root, 'bin/agentic-os.mjs'), cli = lstatSync(cliPath, { throwIfNoEntry: false });
  if (!cli?.isFile() || cli.isSymbolicLink() || realpathSync(cliPath) !== cliPath)
    throw fail('trusted-cli', 'the committed canonical Agentic OS CLI is unavailable');
  return cliPath;
}

function statusFor(entry, remainingMs = 10_000, cliPath, verifyInvocation) {
  const result = native(cliPath, entry.repository, ['completion', 'status', `--ref=${entry.ref}`], Math.max(1, Math.min(10_000, remainingMs)), verifyInvocation);
  if (result.error || result.status !== 0) throw fail('status', result.error?.message ?? (result.stderr.trim() || 'native status command failed'));
  try {
    const status = JSON.parse(result.stdout.trim());
    if (status.schema !== 'agentic-os/completion-status/v1' || status.ref !== entry.ref) throw new Error('native status identity mismatch');
    return status;
  } catch (error) { throw fail('status', error.message); }
}

function preflight(entry, status) {
  if (status.lane?.head !== entry.expectedHead) return { state: 'stale', reason: 'expected-head-mismatch' };
  if (status.closeout?.adlcState === 'complete') return { state: 'complete', reason: null };
  if (typeof status.lane?.mounted !== 'boolean' || typeof status.lane?.clean !== 'boolean'
    || typeof status.lane?.dirtyState !== 'string' || !closeoutStates.has(status.closeout?.adlcState))
    return { state: 'blocked', reason: 'native-status-incomplete' };
  if (status.lane.mounted !== true || status.lane.clean !== true || status.lane.dirtyState !== 'clean')
    return { state: 'dirty', reason: status.lane.mounted !== true || status.lane.dirtyState === 'unobservable-at-missing-path'
      ? 'lane-bytes-unobservable' : 'lane-bytes-preserved' };
  if (status.closeout.adlcState === 'blocked') return { state: 'blocked', reason: 'native-closeout-blocked' };
  return { state: 'ready', reason: null };
}

/** Preflight every selected repo, then continue independent eligible entries sequentially. */
export async function runCrossRepoEnd(entries, { observe = statusFor, apply, validateRepository = ensureCanonical,
  cliPath = null, verifyInvocation = null, out = line, now = () => performance.now(), timeoutMs = PASS_BUDGET_MS } = {}) {
  if (typeof apply !== 'function') throw new TypeError('native END adapter is required');
  const deadline = now() + timeoutMs;
  const prepared = [];
  for (const entry of entries) {
    const remaining = Math.ceil(deadline - now());
    if (remaining <= 0) { prepared.push({ entry, state: 'deferred', reason: 'manifest-time-budget' }); continue; }
    try {
      validateRepository(entry.repository);
      const status = await observe(entry, remaining, cliPath, verifyInvocation), check = preflight(entry, status);
      prepared.push({ entry, ...check });
    } catch (error) { prepared.push({ entry, state: 'blocked', reason: error.reason ?? 'status-observation-failed' }); }
  }
  const results = [];
  for (const item of prepared) {
    let result = { repository: item.entry.repository, ref: item.entry.ref, expectedHead: item.entry.expectedHead, status: item.state, reason: item.reason };
    if (item.state === 'ready') {
      const remaining = Math.ceil(deadline - now());
      if (remaining <= 0) result = { ...result, status: 'deferred', reason: 'manifest-time-budget' };
      else try {
        const code = await apply(item.entry, remaining, verifyInvocation);
        if (code !== 0) result = { ...result, status: code === 2 ? 'waiting' : 'blocked', exitCode: code };
        else {
          const postRemaining = Math.ceil(deadline - now());
          if (postRemaining <= 0) result = { ...result, status: 'waiting', reason: 'post-end-status-deferred', exitCode: 2 };
          else {
            const settled = preflight(item.entry, await observe(item.entry, postRemaining, cliPath, verifyInvocation));
            result = settled.state === 'complete'
              ? { ...result, status: 'complete', reason: null, exitCode: 0 }
              : ['blocked', 'stale', 'dirty'].includes(settled.state)
                ? { ...result, status: 'blocked', reason: `post-end-${settled.reason}`, exitCode: 1 }
                : { ...result, status: 'waiting', reason: 'native-end-postcondition-not-complete', exitCode: 2 };
          }
        }
      } catch (error) { result = { ...result, status: 'blocked', reason: error.reason ?? 'native-end-failed' }; }
    }
    results.push(result);
    out(JSON.stringify({ schema: 'agentic-os/cross-repo-end-run/v1', authority: false, receipt: false, ...result }));
  }
  const code = results.some(row => ['blocked', 'dirty', 'stale'].includes(row.status)) ? 1
    : results.some(row => ['waiting', 'deferred'].includes(row.status)) ? 2 : 0;
  return { code, results };
}

function readManifest(path, isLaneRef) {
  if (!isAbsolute(path)) throw fail('manifest-path', '--manifest must be absolute');
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.isSymbolicLink() || stat.size > 65_536) throw fail('manifest-path', 'manifest must be a regular file no larger than 64 KiB');
  return validateEndManifest(JSON.parse(readFileSync(path, 'utf8')), { isLaneRef });
}

export async function main(args = process.argv.slice(2), { out = line, err = message => process.stderr.write(`${message}\n`),
  validateInvocation = ensureRunnerCanonical } = {}) {
  const manifestArg = args.find(arg => arg.startsWith('--manifest=')), extra = args.filter(arg => arg !== manifestArg && arg !== '--timings');
  if (!manifestArg || extra.length || args.filter(arg => arg === '--timings').length > 1) {
    err('usage: node scripts/agentic-os-cross-repo-end.mjs --manifest=<absolute-json> [--timings]'); return 2;
  }
  try {
    const verifyInvocation = () => validateInvocation(), cliPath = verifyInvocation();
    const { isLaneRef } = await import('../src/lane-id.mjs');
    const entries = readManifest(manifestArg.slice('--manifest='.length), isLaneRef);
    const timings = args.includes('--timings');
    return (await runCrossRepoEnd(entries, { out, cliPath, verifyInvocation, observe: statusFor, apply: (entry, remaining, verify) => {
      const args = ['release-common', 'complete-adlc', '--apply', `--ref=${entry.ref}`, `--expected-head=${entry.expectedHead}`,
        `--effects=${entry.effects.join(',')}`, `--timeout-ms=${Math.max(1, Math.min(60_000, remaining))}`];
      if (entry.writersStopped) args.push('--stopped');
      if (timings) args.push('--timings');
      const timeout = Math.max(1, Math.min(70_000, remaining + 2_000));
      const result = native(cliPath, entry.repository, args, timeout, verify);
      if (result.stdout) for (const output of result.stdout.trimEnd().split('\n')) out(output);
      if (result.stderr) err(result.stderr.trimEnd());
      if (result.error) throw result.error;
      return result.status ?? 1;
    }})).code;
  } catch (error) { err(`${error.reason ?? 'blocked-cross-repo-end'}: ${error.message}`); return 1; }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  process.exitCode = await main();
