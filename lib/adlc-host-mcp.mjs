#!/usr/bin/env node
// Host-scoped stdio MCP server for autonomous ADLC lane, publication, and END closeout.
// Delegates all validation, write reservations, CI checks, and standing-grant checks
// to bin/agentic-os.mjs; never exposes --authority-head, keeping authority-controlling
// changes gated on explicit human promotion.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { lstatSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { laneArguments } from '../bin/agentic-os-argv.mjs';
import { isLaneRef } from '../src/lane-id.mjs';
import { createLineFramer } from '../src/mcp-stdio.mjs';
import { suggestWriteScope } from './suggest-write-scope.mjs';

export const PROTOCOL_VERSION = '2025-11-25';
export const SERVER_INFO = Object.freeze({ name: 'agentic-os-adlc-host', version: '0.1.0' });
const CLI_PATH = fileURLToPath(new URL('../bin/agentic-os.mjs', import.meta.url));
const MAX_OUTPUT_BYTES = 256 * 1024;
const SHA40 = /^[0-9a-f]{40}$/u;

const CLI_OUTPUT_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    exitCode: { type: 'integer' },
    stdout: { type: 'string' },
    stderr: { type: 'string' },
    cwd: { type: 'string' },
  },
  required: ['exitCode', 'stdout', 'stderr', 'cwd'],
  additionalProperties: false,
});

export const ADLC_HOST_TOOLS = Object.freeze([
  {
    name: 'adlc_doctor',
    description: 'Inspect local harness and remote GitHub configuration for a workspace repository.',
    inputSchema: {
      type: 'object',
      properties: { repo: { type: 'string', minLength: 1, maxLength: 1024 } },
      required: ['repo'],
      additionalProperties: false,
    },
    outputSchema: CLI_OUTPUT_SCHEMA,
    annotations: Object.freeze({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }),
  },
  {
    name: 'adlc_status',
    description: 'Inspect active lanes and provider queue status for a workspace repository.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: { type: 'string', minLength: 1, maxLength: 1024 },
        device: { type: 'string', minLength: 1, maxLength: 128 },
      },
      required: ['repo'],
      additionalProperties: false,
    },
    outputSchema: CLI_OUTPUT_SCHEMA,
    annotations: Object.freeze({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }),
  },
  {
    name: 'adlc_suggest_scope',
    description: 'Derive minimal --write paths, affected tests, active worktree overlaps, and autonomy class for target files.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: { type: 'string', minLength: 1, maxLength: 1024 },
        seedPaths: { type: 'array', minItems: 1, maxItems: 64, items: { type: 'string', minLength: 1, maxLength: 4096 } },
        maxHops: { type: 'integer', minimum: 0, maximum: 4 },
        includeTests: { type: 'boolean' },
      },
      required: ['repo', 'seedPaths'],
      additionalProperties: false,
    },
    outputSchema: CLI_OUTPUT_SCHEMA,
    annotations: Object.freeze({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }),
  },
  {
    name: 'adlc_lane',
    description: 'Open or reuse a guarded ADLC lane worktree via native START.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: { type: 'string', minLength: 1, maxLength: 1024 },
        scope: { type: 'string', pattern: '^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$' },
        writePaths: { type: 'array', minItems: 1, maxItems: 128, items: { type: 'string', minLength: 1, maxLength: 4096 } },
        planningPath: { type: 'string', minLength: 1, maxLength: 4096 },
        mission: { type: 'string', minLength: 1, maxLength: 4096 },
        checkoutLimit: { type: 'integer', minimum: 0, maximum: 5 },
        expectedHead: { type: 'string', pattern: '^[0-9a-f]{40}$' },
        readmit: { type: 'boolean' },
      },
      required: ['repo', 'scope', 'writePaths'],
      additionalProperties: false,
    },
    outputSchema: CLI_OUTPUT_SCHEMA,
    annotations: Object.freeze({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }),
  },
  {
    name: 'adlc_land',
    description: 'Commit reserved changes and publish/update the exact-head PR from an admitted lane worktree.',
    inputSchema: {
      type: 'object',
      properties: {
        worktree: { type: 'string', minLength: 1, maxLength: 1024 },
        message: { type: 'string', minLength: 1, maxLength: 512 },
        title: { type: 'string', minLength: 1, maxLength: 256 },
        bodyFile: { type: 'string', minLength: 1, maxLength: 1024 },
        mergeOriginMain: { type: 'boolean' },
      },
      required: ['worktree'],
      additionalProperties: false,
    },
    outputSchema: CLI_OUTPUT_SCHEMA,
    annotations: Object.freeze({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }),
  },
  {
    name: 'adlc_complete',
    description: 'Autonomously wait for required checks, merge under .agentic-os/autonomous-merge, sync canonical main, verify Dev release, and clean up the integrated worktree.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: { type: 'string', minLength: 1, maxLength: 1024 },
        ref: { type: 'string', minLength: 1, maxLength: 256 },
        expectedHead: { type: 'string', pattern: '^[0-9a-f]{40}$' },
        effects: { type: 'string', enum: ['end', 'merge', 'sync', 'cleanup', 'merge,sync', 'sync,cleanup', 'merge,sync,cleanup'] },
        timeoutMs: { type: 'integer', minimum: 0, maximum: 300000 },
        stopped: { type: 'boolean' },
      },
      required: ['repo', 'ref'],
      additionalProperties: false,
    },
    outputSchema: CLI_OUTPUT_SCHEMA,
    annotations: Object.freeze({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }),
  },
]);

function rpcError(code, message) {
  return Object.assign(new Error(message), { code });
}

function plain(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function exactKeys(value, allowed) {
  if (!plain(value) || Object.keys(value).some(k => !allowed.includes(k))) {
    throw rpcError(-32602, 'Unexpected or malformed arguments');
  }
}

function safeString(value, max, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw rpcError(-32602, `Invalid ${label}`);
  }
  return value;
}

export function resolveWorkspaceTarget(target, workspaceRoot) {
  safeString(target, 1024, 'target path');
  const root = realpathSync(workspaceRoot);
  let resolved;
  try {
    resolved = realpathSync(resolve(root, target));
  } catch {
    throw rpcError(-32602, `Target directory does not exist: ${target}`);
  }
  if (resolved !== root && !resolved.startsWith(`${root}/`)) {
    throw rpcError(-32602, 'Target escapes configured workspace root');
  }
  const profileStat = lstatSync(join(resolved, '.agentic-os.json'), { throwIfNoEntry: false });
  if (!profileStat?.isFile() || profileStat.isSymbolicLink()) {
    throw rpcError(-32602, 'Target lacks a regular .agentic-os.json profile');
  }
  return resolved;
}

function buildHostEnv(baseEnv = process.env) {
  const extraPaths = [dirname(process.execPath), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];
  const existing = (baseEnv.PATH ?? '').split(':').filter(Boolean);
  for (const p of extraPaths) {
    if (!existing.includes(p)) existing.push(p);
  }
  return { ...baseEnv, PATH: existing.join(':') };
}

export function buildAdlcToolPlan(name, args = {}, workspaceRoot) {
  if (name === 'adlc_doctor') {
    exactKeys(args, ['repo']);
    return { cwd: resolveWorkspaceTarget(args.repo, workspaceRoot), argv: ['doctor'], timeoutMs: 30_000 };
  }
  if (name === 'adlc_status') {
    exactKeys(args, ['repo', 'device']);
    const cwd = resolveWorkspaceTarget(args.repo, workspaceRoot);
    const argv = ['status'];
    if (args.device !== undefined) argv.push(`--device=${safeString(args.device, 128, 'device')}`);
    return { cwd, argv, timeoutMs: 30_000 };
  }
  if (name === 'adlc_suggest_scope') {
    exactKeys(args, ['repo', 'seedPaths', 'maxHops', 'includeTests']);
    const cwd = resolveWorkspaceTarget(args.repo, workspaceRoot);
    if (!Array.isArray(args.seedPaths) || args.seedPaths.length === 0 || args.seedPaths.length > 64) {
      throw rpcError(-32602, 'seedPaths must be an array of 1..64 paths');
    }
    const seedPaths = args.seedPaths.map((p, idx) => safeString(p, 4096, `seedPaths[${idx}]`));
    const maxHops = args.maxHops ?? 1;
    if (!Number.isInteger(maxHops) || maxHops < 0 || maxHops > 4) throw rpcError(-32602, 'maxHops must be 0..4');
    const includeTests = args.includeTests ?? true;
    if (typeof includeTests !== 'boolean') throw rpcError(-32602, 'includeTests must be boolean');
    return {
      cwd,
      argv: ['suggest-write-scope', `--seed=${seedPaths.join(',')}`, `--max-hops=${maxHops}`, ...(includeTests ? [] : ['--no-tests'])],
      localEval: () => {
        const report = suggestWriteScope({ root: cwd, seedPaths, maxHops, includeTests });
        return { exitCode: 0, stdout: JSON.stringify(report), stderr: '', cwd };
      },
      timeoutMs: 15_000,
    };
  }
  if (name === 'adlc_lane') {
    if (!plain(args) || !Object.hasOwn(args, 'repo')) throw rpcError(-32602, 'adlc_lane requires repo');
    const { repo, ...rest } = args;
    const cwd = resolveWorkspaceTarget(repo, workspaceRoot);
    const argv = laneArguments(rest, msg => { throw rpcError(-32602, msg); });
    return { cwd, argv, timeoutMs: 60_000 };
  }
  if (name === 'adlc_land') {
    exactKeys(args, ['worktree', 'message', 'title', 'bodyFile', 'mergeOriginMain']);
    const cwd = resolveWorkspaceTarget(args.worktree, workspaceRoot);
    const argv = ['land'];
    if (args.message !== undefined) argv.push(`--message=${safeString(args.message, 512, 'message')}`);
    if (args.title !== undefined) argv.push(`--title=${safeString(args.title, 256, 'title')}`);
    if (args.bodyFile !== undefined) argv.push(`--body-file=${safeString(args.bodyFile, 1024, 'bodyFile')}`);
    if (args.mergeOriginMain !== undefined && typeof args.mergeOriginMain !== 'boolean') {
      throw rpcError(-32602, 'mergeOriginMain must be boolean');
    }
    return { cwd, argv, mergeOriginMain: args.mergeOriginMain === true, timeoutMs: 90_000 };
  }
  if (name === 'adlc_complete') {
    exactKeys(args, ['repo', 'ref', 'expectedHead', 'effects', 'timeoutMs', 'stopped']);
    const cwd = resolveWorkspaceTarget(args.repo, workspaceRoot);
    if (typeof args.ref !== 'string' || !isLaneRef(args.ref)) throw rpcError(-32602, 'Invalid lane ref');
    const effects = args.effects ?? 'end';
    if (!['end', 'merge', 'sync', 'cleanup', 'merge,sync', 'sync,cleanup', 'merge,sync,cleanup'].includes(effects)) {
      throw rpcError(-32602, 'Invalid effects');
    }
    const stopped = args.stopped ?? true;
    if (typeof stopped !== 'boolean') throw rpcError(-32602, 'stopped must be boolean');
    const timeoutMs = args.timeoutMs ?? 240_000;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 300_000) {
      throw rpcError(-32602, 'timeoutMs must be 0..300000');
    }
    const argv = ['release-common', 'complete-adlc', '--apply', `--ref=${args.ref}`, `--effects=${effects}`, `--timeout-ms=${timeoutMs}`];
    if (args.expectedHead !== undefined) {
      if (typeof args.expectedHead !== 'string' || !SHA40.test(args.expectedHead)) throw rpcError(-32602, 'Invalid expectedHead');
      argv.push(`--expected-head=${args.expectedHead}`);
    }
    if (stopped) argv.push('--stopped');
    return { cwd, argv, timeoutMs: timeoutMs + 30_000 };
  }
  throw rpcError(-32602, `Unknown tool: ${String(name)}`);
}

function runProcess(cliPath, argv, { cwd, timeoutMs, env }) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [cliPath, ...argv], {
      cwd,
      env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '', settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) rejectPromise(err);
      else resolvePromise(val);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch {}
      finish(null, { exitCode: 124, stdout, stderr: `${stderr}\ntimed out after ${timeoutMs}ms\n`, cwd });
    }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      if (Buffer.byteLength(stdout + chunk) <= MAX_OUTPUT_BYTES) stdout += chunk;
    });
    child.stderr.on('data', chunk => {
      if (Buffer.byteLength(stderr + chunk) <= MAX_OUTPUT_BYTES) stderr += chunk;
    });
    child.once('error', err => finish(err));
    child.once('close', code => finish(null, { exitCode: Number.isInteger(code) ? code : 1, stdout, stderr, cwd }));
  });
}

export async function handleAdlcHostRequest(message, {
  workspaceRoot,
  runCliImpl = (argv, opts) => runProcess(CLI_PATH, argv, opts),
  env = process.env,
} = {}) {
  if (!plain(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  if (!Object.hasOwn(message, 'id')) return null;
  const { id, method, params = {} } = message;
  try {
    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      };
    }
    if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
    if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: ADLC_HOST_TOOLS } };
    if (method === 'tools/call') {
      if (!plain(params) || typeof params.name !== 'string') throw rpcError(-32602, 'Invalid tools/call params');
      const plan = buildAdlcToolPlan(params.name, params.arguments ?? {}, workspaceRoot);
      const hostEnv = buildHostEnv(env);
      if (plan.mergeOriginMain) {
        const branch = execFileSync('git', ['branch', '--show-current'], { cwd: plan.cwd, env: hostEnv, encoding: 'utf8' }).trim();
        if (!isLaneRef(branch)) throw rpcError(-32602, 'mergeOriginMain requires an active lane branch');
        execFileSync('git', ['fetch', 'origin', 'main'], { cwd: plan.cwd, env: hostEnv, stdio: 'pipe', timeout: 30_000 });
        execFileSync('git', ['merge', '--no-edit', 'origin/main'], { cwd: plan.cwd, env: hostEnv, stdio: 'pipe', timeout: 30_000 });
      }
      const out = typeof plan.localEval === 'function'
        ? plan.localEval()
        : await runCliImpl(plan.argv, { cwd: plan.cwd, timeoutMs: plan.timeoutMs, env: hostEnv });
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(out) }],
          structuredContent: out,
          isError: out.exitCode !== 0,
        },
      };
    }
    throw rpcError(-32601, `Method not found: ${method}`);
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: Number.isInteger(err?.code) ? err.code : -32603,
        message: err?.message ?? 'Internal error',
      },
    };
  }
}

export async function serveAdlcHostStdio({ workspaceRoot, input = process.stdin, output = process.stdout, env = process.env } = {}) {
  const root = realpathSync(workspaceRoot);
  const write = async msg => {
    if (!output.write(`${JSON.stringify(msg)}\n`)) await once(output, 'drain');
  };
  const pending = new Set();
  const framer = createLineFramer({
    onLine: line => {
      if (!line.trim()) return;
      let parsed;
      try { parsed = JSON.parse(line); } catch {
        const p = write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
        pending.add(p); p.finally(() => pending.delete(p));
        return;
      }
      const task = handleAdlcHostRequest(parsed, { workspaceRoot: root, env }).then(res => res ? write(res) : undefined);
      pending.add(task);
      task.finally(() => pending.delete(task));
    },
    onOversize: () => {
      const p = write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Message too large' } });
      pending.add(p); p.finally(() => pending.delete(p));
    },
  });
  input.setEncoding?.('utf8');
  await new Promise((resolvePromise, rejectPromise) => {
    input.on('data', chunk => framer.push(chunk));
    input.once('end', resolvePromise);
    input.once('error', rejectPromise);
  });
  framer.end();
  await Promise.allSettled([...pending]);
}

function parseWorkspaceArg(argv) {
  const arg = argv.find(item => item.startsWith('--workspace='));
  return arg ? arg.slice('--workspace='.length) : process.cwd();
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  serveAdlcHostStdio({ workspaceRoot: parseWorkspaceArg(process.argv.slice(2)) }).catch(err => {
    process.stderr.write(`adlc-host-mcp: ${err?.message ?? String(err)}\n`);
    process.exitCode = 1;
  });
}
