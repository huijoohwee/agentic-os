/** Session-scoped refresh. Source bytes, branches and execution authority remain source-owned. */
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { acquireOperationLock, finishOperationLock, observeGit, repoRoot } from '../src/git.mjs';
import { hydrateWorkspace, runWorkspace, selectedSources, workspaceConfiguration } from './agentic-os-workspace.mjs';

import { flag, option } from './agentic-os-argv.mjs';

const fail = reason => { throw new Error(`blocked-workspace-${reason}`); };
export function watchSettings({ intervalMs = 30000, durationMs = 28800000 } = {}) {
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1000 || intervalMs > 300000
    || !Number.isSafeInteger(durationMs) || durationMs < 1 || durationMs > 43200000) fail('watch-budget');
  return { intervalMs, durationMs };
}
export function workspaceSource(root, policy) {
  const selected = observeGit(['config', '--local', '--get-all', 'agentic-os.workspaceRoot'],
    { cwd: root, allowFail: true, maxBuffer: 8192 });
  if (!selected || /[\r\n\x00]/u.test(selected)) fail('enrollment-required');
  const revision = observeGit(['rev-parse', '--verify', `${policy.protectedRef}^{commit}`], { cwd: root });
  const config = workspaceConfiguration(root, revision);
  if (config.schema !== 'agentic-os/workspace/v2') fail('sync-requires-v2');
  return selectedSources(root, policy, selected, config, ['memory', 'todo', 'artifacts']).container;
}
export function syncWorkspace(root, policy, { offline = false } = {}) {
  workspaceSource(root, policy);
  return hydrateWorkspace(root, policy, { offline, sync: true });
}

const TODO_CONTRACT = '.todo/docs/TODO.md', BOARD_PATH = '.todo/docs/kanban.md';
const MAX_BOARD_BYTES = 64 * 1024, SHA = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u;
export function readWorkspaceKanban(root, policy) {
  const observation = hydrateWorkspace(root, policy, { offline: true, source: 'todo' });
  if (observation.status !== 'observed') fail('kanban-enrollment-required');
  const todo = observation.sources?.todo;
  if (!todo || !SHA.test(observation.configRevision ?? '') || !SHA.test(todo.sourceRevision ?? '')
    || todo.entry?.path !== TODO_CONTRACT || todo.status !== 'offline-local' || todo.remoteRevision !== null)
    fail('kanban-source-binding');
  const sourceRoot = realpathSync(todo.root);
  if (sourceRoot !== todo.root || repoRoot(sourceRoot) !== sourceRoot) fail('kanban-source-root');
  const entry = observeGit(['ls-tree', todo.sourceRevision, '--', BOARD_PATH], { cwd: sourceRoot, maxBuffer: 4096 });
  const match = entry.match(/^100644 blob ([a-f0-9]{40}(?:[a-f0-9]{24})?)\t(.+)$/u);
  if (!match || match[2] !== BOARD_PATH) fail('kanban-board-file');
  const sourceBlob = match[1], size = observeGit(['cat-file', '-s', sourceBlob], { cwd: sourceRoot, maxBuffer: 4096 });
  if (!/^(0|[1-9][0-9]*)$/u.test(size)) fail('kanban-byte-budget');
  const byteLength = Number(size);
  if (!Number.isSafeInteger(byteLength) || byteLength < 1 || byteLength > MAX_BOARD_BYTES) fail('kanban-byte-budget');
  const bytes = observeGit(['cat-file', 'blob', sourceBlob], { cwd: sourceRoot, binary: true, maxBuffer: byteLength + 1 });
  if (!Buffer.isBuffer(bytes) || bytes.length !== byteLength) fail('kanban-blob-size');
  let content;
  try { content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { fail('kanban-utf8'); }
  if (content.includes('\0')) fail('kanban-binary-content');
  return { schema: 'agentic-os/workspace-kanban-snapshot/v1', status: 'available',
    configRevision: observation.configRevision, sourceRevision: todo.sourceRevision,
    sourcePath: BOARD_PATH, sourceBlob, contentSha256: createHash('sha256').update(bytes).digest('hex'),
    byteLength, freshness: { status: todo.status, remoteRevision: null }, content, grantsAuthority: false };
}

/** Inject time/sleep only for deterministic lifecycle tests; production uses monotonic elapsed time. */
export async function watchLoop({ observe, emit, signal, wake,
  intervalMs = 30000, durationMs = 28800000, now = () => performance.now(),
  sleep = (ms, signal) => delay(ms, undefined, { signal }) }) {
  watchSettings({ intervalMs, durationMs });
  const started = now();
  let signature = null, failures = 0, attempt = 0;
  while (!signal?.aborted && now() - started < durationMs) {
    const receipt = await observe();
    attempt++;
    const memory = receipt.sources?.memory;
    const next = JSON.stringify([receipt.sourceRevision, receipt.configRevision, memory?.status, memory?.refreshError]);
    if (next !== signature) { emit(receipt); signature = next; }
    failures = memory?.refreshError ? failures + 1 : 0;
    const timeout = Math.min(intervalMs * 2 ** Math.min(failures, 5), 300000, durationMs - (now() - started));
    if (timeout <= 0 || signal?.aborted) break;
    const waiting = new AbortController();
    const cancel = () => waiting.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    wake?.addEventListener('wake', cancel);
    try { await sleep(timeout, waiting.signal); }
    catch (error) { if (error.name !== 'AbortError') throw error; }
    finally { signal?.removeEventListener('abort', cancel); wake?.removeEventListener('wake', cancel); }
  }
  return { status: 'stopped', attempts: attempt, grantsAuthority: false };
}

export async function watchWorkspace(root, policy, options = {}, out = console.log) {
  const settings = watchSettings(options), source = workspaceSource(root, policy);
  const lock = acquireOperationLock('agentic-os-workspace-watch', source);
  if (!lock) fail('watch-busy');
  const stop = new AbortController(), wake = new EventTarget();
  const cancel = () => stop.abort(), resume = () => wake.dispatchEvent(new Event('wake'));
  process.on('SIGINT', cancel); process.on('SIGTERM', cancel);
  process.on('SIGHUP', resume); process.on('SIGCONT', resume);
  let result, error;
  try {
    result = await watchLoop({ ...settings, signal: stop.signal, wake,
      observe: () => syncWorkspace(root, policy),
      emit: receipt => out(`workspace ${JSON.stringify(receipt)}`) });
  } catch (caught) { error = caught; }
  finally {
    process.off('SIGINT', cancel); process.off('SIGTERM', cancel);
    process.off('SIGHUP', resume); process.off('SIGCONT', resume);
  }
  return finishOperationLock(lock, { label: 'workspace-watch', result, error });
}

export async function runWorkspaceCommand(root, policy, command, argv, out = console.log) {
  if (command === 'memory' && ['search', 'read', 'capture'].includes(argv[0]))
    return (await import('./agentic-os-memory-task.mjs')).runMemoryTask(root, policy, argv, out);
  if (command === 'workspace' && argv[0] === 'kanban') {
    out(`workspace ${JSON.stringify(readWorkspaceKanban(root, policy))}`); return 0;
  }
  if (argv[0] === 'watch' || argv[0] === 'sync') {
    if (argv[0] === 'watch') await watchWorkspace(root, policy,
      { intervalMs: Number(option(argv, 'interval-ms', '30000')),
        durationMs: Number(option(argv, 'duration-ms', '28800000')) }, out);
    else out(`workspace ${JSON.stringify(syncWorkspace(root, policy, { offline: flag(argv, 'offline') }))}`);
    return 0;
  }
  return runWorkspace(root, policy,
    { offline: flag(argv, 'offline'), source: command === 'memory' ? 'memory' : option(argv, 'source') }, out);
}
