/** Loopback-only stateless Streamable HTTP MCP transport and CLI dispatcher (zero runtime dependencies). */
import { lookup } from 'node:dns/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setContentSecurityPolicy } from './content-security-policy.mjs';
import {
  LEGACY_VERSION, MCP_PROFILES, MODERN_VERSION, RpcError, SERVER_INFO, SUPPORTED_VERSIONS,
  errorResponse, handleRequest, hasModernMetadata, hasValidModernMetadata, normalizeMcpProfile, resolveProfileTools,
} from '../src/mcp-server.mjs';
import { MAX_IN_FLIGHT, runCli, serveStdio } from '../src/mcp-stdio.mjs';

export const DEFAULT_HTTP_HOST = '127.0.0.1';
export const DEFAULT_HTTP_PORT = 8788;
export const MAX_HTTP_BODY_BYTES = 256 * 1024;
const MAX_BATCH_SIZE = 16;
const MCP_CSP = "default-src 'none'; frame-ancestors 'none'";
const LOOPBACK_LITERALS = new Set(['127.0.0.1', '::1', '[::1]']);
const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const validId = (v) => typeof v === 'string' || Number.isSafeInteger(v);
const loopbackRangeError = (host) => Object.assign(
  new RangeError(`Streamable HTTP MCP binds only to loopback (127.0.0.1, ::1, or localhost); received "${String(host)}".`),
  { code: 'ERR_MCP_NON_LOOPBACK_HOST' },
);

export function assertLoopbackHost(host = DEFAULT_HTTP_HOST) {
  if (typeof host !== 'string' || host.trim().length === 0 || host !== host.trim()) throw loopbackRangeError(host);
  const lowered = host.toLowerCase();
  if (LOOPBACK_LITERALS.has(lowered)) return lowered.startsWith('[') ? lowered.slice(1, -1) : lowered;
  if (lowered === 'localhost') return 'localhost';
  throw loopbackRangeError(host);
}

async function resolveLoopbackBind(host, lookupImpl = lookup) {
  const normalized = assertLoopbackHost(host);
  if (normalized !== 'localhost') return normalized;
  const records = await lookupImpl('localhost', { all: true });
  if (!Array.isArray(records) || records.length === 0
    || records.some((entry) => entry?.address !== '127.0.0.1' && entry?.address !== '::1')) {
    throw loopbackRangeError(host);
  }
  return 'localhost';
}

export function isLoopbackHostHeader(value) {
  if (typeof value !== 'string' || value.trim().length === 0 || /\s/u.test(value)) return false;
  try {
    const parsed = new URL(`http://${value}`);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
  } catch { return false; }
}

export function isAllowedOriginHeader(value) {
  if (value === undefined) return true;
  if (typeof value !== 'string' || value.trim().length === 0 || value === 'null') return false;
  try {
    const parsed = new URL(value);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.origin !== value) return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
  } catch { return false; }
}

function baseHeaders(extra = {}) {
  const headers = new Headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', ...extra });
  setContentSecurityPolicy(headers, { mode: 'enforce', policy: MCP_CSP });
  return Object.fromEntries(headers.entries());
}
function sendJson(res, status, payload, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, baseHeaders({ 'content-type': 'application/json; charset=utf-8', 'content-length': String(body.byteLength), ...extraHeaders }));
  res.end(body);
}
function sendEmpty(res, status, extraHeaders = {}) {
  res.writeHead(status, baseHeaders({ 'content-length': '0', ...extraHeaders }));
  res.end();
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const declared = req.headers['content-length'];
    if (declared !== undefined) {
      const length = Number(declared);
      if (!Number.isInteger(length) || length < 0)
        return reject(Object.assign(new Error('Invalid Content-Length'), { httpStatus: 400, rpcCode: -32600 }));
      if (length > maxBytes)
        return reject(Object.assign(new Error('Payload Too Large: request exceeds 256 KiB'), { httpStatus: 413, rpcCode: -32600 }));
    }
    const chunks = [];
    let total = 0, settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.byteLength;
      if (total > maxBytes) {
        settled = true; req.resume();
        return reject(Object.assign(new Error('Payload Too Large: request exceeds 256 KiB'), { httpStatus: 413, rpcCode: -32600 }));
      }
      chunks.push(chunk);
    });
    req.once('end', () => {
      if (settled) return;
      settled = true;
      try { resolve(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total)))); }
      catch { reject(Object.assign(new Error('Parse error'), { httpStatus: 400, rpcCode: -32700 })); }
    });
    req.once('error', (error) => { if (!settled) { settled = true; reject(error); } });
  });
}

const validEnvelope = (m) => plainObject(m) && m.jsonrpc === '2.0' && typeof m.method === 'string' && m.method.length > 0
  && (!('params' in m) || plainObject(m.params)) && !('result' in m) && !('error' in m) && (!('id' in m) || validId(m.id));

export function createMcpHttpHandler(options = {}) {
  const profile = normalizeMcpProfile(options.profile);
  const maxBodyBytes = Number.isSafeInteger(options.maxBodyBytes) && options.maxBodyBytes > 0 ? options.maxBodyBytes : MAX_HTTP_BODY_BYTES;
  const maxInFlight = Number.isSafeInteger(options.maxInFlight) && options.maxInFlight > 0 ? options.maxInFlight : MAX_IN_FLIGHT;
  const active = new Set();

  const handler = async (req, res) => {
    if (!isLoopbackHostHeader(req.headers.host))
      return sendJson(res, 403, errorResponse(undefined, new RpcError(-32600, 'Forbidden: loopback Host header required')));
    if (!isAllowedOriginHeader(req.headers.origin))
      return sendJson(res, 403, errorResponse(undefined, new RpcError(-32600, 'Forbidden: cross-origin request rejected')));
    let pathname;
    try { pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname; }
    catch { return sendJson(res, 400, errorResponse(undefined, new RpcError(-32600, 'Malformed request URI'))); }

    if (pathname === '/healthz') {
      if (req.method !== 'GET' && req.method !== 'HEAD')
        return sendJson(res, 405, errorResponse(undefined, new RpcError(-32600, 'Method Not Allowed')), { allow: 'GET, HEAD' });
      const health = {
        ok: true, name: SERVER_INFO.name, version: SERVER_INFO.version, transport: 'streamable-http',
        stateless: true, loopbackOnly: true, profile, toolCount: resolveProfileTools(profile).length,
        supportedVersions: [...SUPPORTED_VERSIONS],
      };
      if (req.method === 'HEAD') {
        const bytes = Buffer.byteLength(JSON.stringify(health), 'utf8');
        res.writeHead(200, baseHeaders({ 'content-type': 'application/json; charset=utf-8', 'content-length': String(bytes) }));
        return res.end();
      }
      return sendJson(res, 200, health);
    }

    if (pathname !== '/mcp') return sendJson(res, 404, errorResponse(undefined, new RpcError(-32601, 'Not Found')));
    if (req.method === 'OPTIONS') return sendEmpty(res, 204, { allow: 'POST, OPTIONS' });
    if (req.method !== 'POST') {
      return sendJson(res, 405, errorResponse(undefined,
        new RpcError(-32600, 'Method Not Allowed: stateless Streamable HTTP accepts POST /mcp only')), { allow: 'POST, OPTIONS' });
    }

    const versionHeader = req.headers['mcp-protocol-version'];
    if (versionHeader !== undefined && (typeof versionHeader !== 'string' || !SUPPORTED_VERSIONS.includes(versionHeader))) {
      return sendJson(res, 400, errorResponse(undefined, new RpcError(-32022, 'Unsupported protocol version',
        { supported: [...SUPPORTED_VERSIONS], requested: versionHeader })));
    }
    if (String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase() !== 'application/json')
      return sendJson(res, 415, errorResponse(undefined, new RpcError(-32600, 'Unsupported Media Type: expected application/json')));

    let payload;
    try { payload = await readJsonBody(req, maxBodyBytes); }
    catch (error) {
      if (Number.isInteger(error?.httpStatus))
        sendJson(res, error.httpStatus, errorResponse(undefined, new RpcError(error.rpcCode, error.message)));
      else if (!res.writableEnded) res.destroy();
      return;
    }

    const isBatch = Array.isArray(payload);
    const items = isBatch ? payload : [payload];
    if (items.length === 0 || items.length > MAX_BATCH_SIZE || (!isBatch && !validEnvelope(payload))) {
      return sendJson(res, 400, errorResponse(!isBatch && validId(payload?.id) ? payload.id : undefined, new RpcError(-32600, 'Invalid Request')));
    }
    const requestCount = items.filter((item) => plainObject(item) && 'id' in item).length;
    if (requestCount > 0 && active.size + requestCount > maxInFlight)
      return sendJson(res, 429, errorResponse(!isBatch && validId(payload?.id) ? payload.id : undefined, new RpcError(-31000, `Too many in-flight requests; limit is ${maxInFlight}`)));

    const controller = new AbortController();
    const entry = { controller, mustDeliver: false };
    if (requestCount > 0) active.add(entry);
    const onDisconnect = () => { if (!res.writableEnded && !entry.mustDeliver) controller.abort(); };
    res.once('close', onDisconnect);
    try {
      const results = [];
      let anyModern = versionHeader === MODERN_VERSION;
      for (const item of items) {
        if (!validEnvelope(item)) { results.push(errorResponse(validId(item?.id) ? item.id : undefined, new RpcError(-32600, 'Invalid Request'))); continue; }
        const modern = hasModernMetadata(item) || versionHeader === MODERN_VERSION;
        if (modern) anyModern = true;
        if (!('id' in item)) {
          if (modern && !hasValidModernMetadata(item)) {
            if (!isBatch) return sendJson(res, 400, errorResponse(undefined, new RpcError(-32602, 'Invalid modern notification metadata')));
            results.push(errorResponse(undefined, new RpcError(-32602, 'Invalid modern notification metadata')));
          }
          continue;
        }
        const response = await handleRequest(item, {
          era: modern ? 'modern' : 'legacy', allowInitialize: true, legacyReady: true, profile,
          runCli: options.runCli ?? runCli, cwd: options.cwd, signal: controller.signal,
          onEffectful: () => { entry.mustDeliver = true; },
        });
        if (response) results.push(response);
      }
      if (res.writableEnded) return;
      const versionOut = { 'mcp-protocol-version': anyModern ? MODERN_VERSION : LEGACY_VERSION };
      if (results.length === 0) return sendEmpty(res, 202, versionOut);
      sendJson(res, 200, isBatch ? results : results[0], versionOut);
    } finally {
      res.off('close', onDisconnect);
      active.delete(entry);
    }
  };

  return { handler, closeActive() { for (const entry of active) if (!entry.mustDeliver) entry.controller.abort(); } };
}

export async function startMcpHttpServer(options = {}) {
  const profile = normalizeMcpProfile(options.profile);
  const bindHost = await resolveLoopbackBind(options.host ?? DEFAULT_HTTP_HOST, options.lookup);
  const port = options.port === undefined ? DEFAULT_HTTP_PORT : options.port;
  if (!Number.isInteger(port) || port < 0 || port > 65_535)
    throw new RangeError(`Invalid MCP HTTP port "${String(port)}"; expected integer 0..65535.`);
  const { handler, closeActive } = createMcpHttpHandler({ ...options, profile });
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ host: bindHost, port, ipv6Only: bindHost === '::1' }, () => { server.off('error', reject); resolve(); });
  });
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const rawHost = bindHost === 'localhost' ? '127.0.0.1' : bindHost;
  const urlHost = rawHost.includes(':') && !rawHost.startsWith('[') ? `[${rawHost}]` : rawHost;
  return {
    server, host: bindHost, port: actualPort, profile,
    url: `http://${urlHost}:${actualPort}/mcp`, healthUrl: `http://${urlHost}:${actualPort}/healthz`,
    async close() { closeActive(); server.closeIdleConnections?.(); await new Promise((resolve) => server.close(() => resolve())); },
  };
}

export function parseMcpCliArgs(argv = [], env = process.env) {
  let transport = null, host, port, profile;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') return { action: 'help' };
    if (arg === '--version' || arg === '-v') return { action: 'version' };
    if (arg === '--stdio' || arg === '--http') {
      const next = arg.slice(2);
      if (transport && transport !== next) throw new TypeError('--stdio and --http are mutually exclusive.');
      transport = next; continue;
    }
    const readValue = (flag) => {
      if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
      if (arg === flag && index + 1 < argv.length) { index += 1; return argv[index]; }
      return null;
    };
    const hostVal = readValue('--host'); if (hostVal !== null) { host = hostVal; continue; }
    const portVal = readValue('--port');
    if (portVal !== null) {
      if (!/^\d+$/u.test(portVal)) throw new RangeError(`Invalid --port "${portVal}"; expected integer 0..65535.`);
      port = Number(portVal); continue;
    }
    const profileVal = readValue('--profile'); if (profileVal !== null) { profile = profileVal; continue; }
    throw new TypeError(`Unknown argument "${arg}".`);
  }
  const selected = transport ?? 'stdio';
  if (selected === 'stdio' && (host !== undefined || port !== undefined)) throw new TypeError('--host and --port require --http.');
  const resolvedProfile = normalizeMcpProfile(profile ?? env.AGENTIC_OS_MCP_PROFILE);
  if (selected === 'http') {
    const resolvedHost = assertLoopbackHost(host ?? DEFAULT_HTTP_HOST);
    const resolvedPort = port ?? DEFAULT_HTTP_PORT;
    if (!Number.isInteger(resolvedPort) || resolvedPort < 0 || resolvedPort > 65_535)
      throw new RangeError(`Invalid --port "${String(resolvedPort)}"; expected integer 0..65535.`);
    return { action: 'http', host: resolvedHost, port: resolvedPort, profile: resolvedProfile };
  }
  return { action: 'stdio', profile: resolvedProfile };
}

export async function runMcpCli(argv = process.argv.slice(2), io = {}) {
  const parsed = parseMcpCliArgs(argv, io.env ?? process.env);
  const stdout = io.stdout ?? process.stdout;
  if (parsed.action === 'help') {
    stdout.write(`Usage: agentic-os-mcp [--stdio | --http [--host=127.0.0.1] [--port=8788]] [--profile=${Object.keys(MCP_PROFILES).join('|')}]\n`);
    return 0;
  }
  if (parsed.action === 'version') { stdout.write(`${SERVER_INFO.name} ${SERVER_INFO.version}\n`); return 0; }
  if (parsed.action === 'stdio') { await serveStdio({ profile: parsed.profile, input: io.stdin, output: io.stdout, cwd: io.cwd }); return 0; }
  const handle = await startMcpHttpServer({ host: parsed.host, port: parsed.port, profile: parsed.profile, cwd: io.cwd });
  stdout.write(`${JSON.stringify({ transport: 'streamable-http', url: handle.url, healthUrl: handle.healthUrl, host: handle.host, port: handle.port, profile: handle.profile })}\n`);
  try {
    if (io.signal) await once(io.signal, 'abort');
    else await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM')]);
  } finally { await handle.close(); }
  return 0;
}
