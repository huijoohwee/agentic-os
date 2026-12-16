/** Run explicit cross-repository END entries through each repository's native CLI. */
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isLaneRef } from '../src/lane-id.mjs';

const schema = 'agentic-os/cross-repo-end-manifest/v1', PASS_BUDGET_MS = 300_000;
const closeoutStates = new Set(['blocked', 'cleanup_pending', 'continuable', 'delivery_pending', 'delivery_scope_pending', 'retirement_pending', 'complete']),
  fail = (reason, message) => Object.assign(new Error(message), { reason: `blocked-cross-repo-end-${reason}` }), line = value => process.stdout.write(`${value}\n`);

export function validateEndManifest(value) {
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

function native(cliPath, repository, args, timeout = 10_000) {
  if (typeof cliPath !== 'string' || !isAbsolute(cliPath))
    throw fail('trusted-cli', 'native END requires the committed Agentic OS CLI from canonical');
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: repository, encoding: 'utf8', timeout, maxBuffer: 1_048_576,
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

function ensureRunnerCanonical() {
  const root = realpathSync(process.cwd()), top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8', timeout: 10_000 });
  const profile = JSON.parse(readFileSync(join(root, '.agentic-os.json'), 'utf8')),
    localRef = profile.canonical?.localRef, remoteRef = profile.canonical?.remoteRef,
    expectedBranch = localRef?.match(/^refs\/heads\/(.+)$/u)?.[1];
  const branch = spawnSync('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 10_000 });
  if (top.status !== 0 || top.stdout.trim() !== root || !expectedBranch
    || branch.status !== 0 || branch.stdout.trim() !== expectedBranch)
    throw fail('invocation-canonical', 'run the cross-repository END runner from this repository\'s canonical checkout');
  const cliPath = join(root, 'bin/agentic-os.mjs'), cli = lstatSync(cliPath, { throwIfNoEntry: false });
  const clean = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: root, encoding: 'utf8', timeout: 10_000 });
  const canonical = spawnSync('git', ['rev-parse', '--verify', localRef], { cwd: root, encoding: 'utf8', timeout: 10_000 });
  const tracking = typeof remoteRef === 'string' && remoteRef.startsWith('refs/remotes/')
    ? spawnSync('git', ['rev-parse', '--verify', remoteRef], { cwd: root, encoding: 'utf8', timeout: 10_000 }) : null;
  if (!cli?.isFile() || cli.isSymbolicLink() || realpathSync(cliPath) !== cliPath
    || clean.status !== 0 || clean.stdout.trim() || canonical.status !== 0
    || !tracking || tracking.status !== 0 || canonical.stdout.trim() !== tracking.stdout.trim())
    throw fail('trusted-cli', 'run only from a clean canonical checkout aligned with its remote-tracking revision');
  return cliPath;
}

function statusFor(entry, remainingMs = 10_000, cliPath) {
  const result = native(cliPath, entry.repository, ['completion', 'status', `--ref=${entry.ref}`], Math.max(1, Math.min(10_000, remainingMs)));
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
  cliPath = null, out = line, now = () => performance.now(), timeoutMs = PASS_BUDGET_MS } = {}) {
  if (typeof apply !== 'function') throw new TypeError('native END adapter is required');
  const deadline = now() + timeoutMs;
  const prepared = [];
  for (const entry of entries) {
    const remaining = Math.ceil(deadline - now());
    if (remaining <= 0) { prepared.push({ entry, state: 'deferred', reason: 'manifest-time-budget' }); continue; }
    try {
      validateRepository(entry.repository);
      const status = await observe(entry, remaining, cliPath), check = preflight(entry, status);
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
        const code = await apply(item.entry, remaining);
        result = { ...result, status: code === 0 ? 'complete' : code === 2 ? 'waiting' : 'blocked', exitCode: code };
      } catch (error) { result = { ...result, status: 'blocked', reason: error.reason ?? 'native-end-failed' }; }
    }
    results.push(result);
    out(JSON.stringify({ schema: 'agentic-os/cross-repo-end-run/v1', authority: false, receipt: false, ...result }));
  }
  const code = results.some(row => ['blocked', 'dirty', 'stale'].includes(row.status)) ? 1
    : results.some(row => ['waiting', 'deferred'].includes(row.status)) ? 2 : 0;
  return { code, results };
}

function readManifest(path) {
  if (!isAbsolute(path)) throw fail('manifest-path', '--manifest must be absolute');
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.isSymbolicLink() || stat.size > 65_536) throw fail('manifest-path', 'manifest must be a regular file no larger than 64 KiB');
  return validateEndManifest(JSON.parse(readFileSync(path, 'utf8')));
}

export async function main(args = process.argv.slice(2), { out = line, err = message => process.stderr.write(`${message}\n`),
  validateInvocation = ensureRunnerCanonical } = {}) {
  const manifestArg = args.find(arg => arg.startsWith('--manifest=')), extra = args.filter(arg => arg !== manifestArg && arg !== '--timings');
  if (!manifestArg || extra.length || args.filter(arg => arg === '--timings').length > 1) {
    err('usage: node scripts/agentic-os-cross-repo-end.mjs --manifest=<absolute-json> [--timings]'); return 2;
  }
  try {
    const cliPath = validateInvocation();
    const entries = readManifest(manifestArg.slice('--manifest='.length));
    const timings = args.includes('--timings');
    return (await runCrossRepoEnd(entries, { out, cliPath, observe: statusFor, apply: (entry, remaining) => {
      const args = ['release-common', 'complete-adlc', '--apply', `--ref=${entry.ref}`, `--expected-head=${entry.expectedHead}`,
        `--effects=${entry.effects.join(',')}`, `--timeout-ms=${Math.max(1, Math.min(60_000, remaining))}`];
      if (entry.writersStopped) args.push('--stopped');
      if (timings) args.push('--timings');
      const timeout = Math.max(1, Math.min(70_000, remaining + 2_000));
      const result = native(cliPath, entry.repository, args, timeout);
      if (result.stdout) for (const output of result.stdout.trimEnd().split('\n')) out(output);
      if (result.stderr) err(result.stderr.trimEnd());
      if (result.error) throw result.error;
      return result.status ?? 1;
    }})).code;
  } catch (error) { err(`${error.reason ?? 'blocked-cross-repo-end'}: ${error.message}`); return 1; }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  process.exitCode = await main();
