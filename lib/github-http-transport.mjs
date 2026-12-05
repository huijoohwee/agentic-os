/** Zero-dependency synchronous Node GitHub HTTP transport, worker, and CLI fallback. */
import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, constants, lstatSync, readSync, realpathSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { remoteRepositoryIdentity, repositoryIdentity } from '../src/github-rest.mjs';

export const GITHUB_HTTP_WORKER_PATH = fileURLToPath(import.meta.url);
const MAX_CA_BYTES = 2 * 1024 * 1024, MAX_REQUEST_BYTES = 1_048_576, MAX_RESPONSE_BYTES = 16 * 1024 * 1024, MAX_TIMEOUT_MS = 15_000;
const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/u;
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH']);
const SAFE_WORKER_ENV_KEYS = Object.freeze([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'COMSPEC',
  'LANG', 'LC_ALL', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy',
]);
const TLS_ERROR_PATTERN = /x509:|certificate is not trusted|unknown authority|failed to verify certificate|tls:\s*failed|self[- ]signed certificate/iu;
const tokenCache = new Map();
let tlsFallbackPath = null;

export function clearTokenCache() { tokenCache.clear(); }
export function resetTlsFallbackState() { tlsFallbackPath = null; }
export function commandTimeout(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_TIMEOUT_MS)
    throw new RangeError('GitHub CLI timeoutMs must be an integer from 1 to 15000');
  return value;
}

export function validateLoopbackOrigin(value) {
  if (typeof value !== 'string' || !value) throw new TypeError('Loopback test origin must be a non-empty URL');
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || !['127.0.0.1', '[::1]'].includes(parsed.hostname)
    || !parsed.port || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash)
    throw new TypeError('GitHub HTTP test origin must be an exact loopback origin');
  return parsed.origin;
}

export function buildPinnedGithubUrl({ host = 'github.com', endpoint, graphql = false, apiOrigin = null }) {
  const normalizedHost = String(host || 'github.com').toLowerCase();
  if (!HOST_PATTERN.test(normalizedHost)) throw new TypeError('Invalid GitHub hostname');
  if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 4096
    || /[\x00-\x1f\x7f\s\\]/u.test(endpoint) || endpoint.includes('://') || endpoint.startsWith('//'))
    throw new TypeError('Invalid GitHub API endpoint');
  const clean = endpoint.replace(/^\/+/u, ''), [pathname, query = ''] = clean.split('?', 2);
  if (!pathname || pathname.split('/').some((part) => part === '..' || part === '.'))
    throw new TypeError('GitHub API endpoint contains unsafe path traversal');
  const suffix = query ? `${pathname}?${query}` : pathname;
  if (apiOrigin !== null && apiOrigin !== undefined) {
    const origin = validateLoopbackOrigin(apiOrigin);
    return graphql ? `${origin}/graphql` : `${origin}/${suffix}`;
  }
  if (normalizedHost === 'github.com') return graphql ? 'https://api.github.com/graphql' : `https://api.github.com/${suffix}`;
  return graphql ? `https://${normalizedHost}/api/graphql` : `https://${normalizedHost}/api/v3/${suffix}`;
}

export function validateCaFile(candidate) {
  if (typeof candidate !== 'string' || !candidate || candidate.length > 4096
    || !isAbsolute(candidate) || /[\x00-\x1f\x7f]/u.test(candidate)) return null;
  try {
    const resolved = realpathSync(candidate), stats = lstatSync(resolved);
    if (!stats.isFile() || stats.size <= 0 || stats.size > MAX_CA_BYTES) return null;
    accessSync(resolved, constants.R_OK);
    return resolved;
  } catch { return null; }
}

export function buildWorkerEnvironment(sourceEnv = process.env) {
  const env = {};
  for (const key of SAFE_WORKER_ENV_KEYS) {
    const value = sourceEnv?.[key];
    if (typeof value === 'string' && value.length > 0) env[key] = value;
  }
  const caPath = validateCaFile(sourceEnv?.NODE_EXTRA_CA_CERTS) ?? validateCaFile(sourceEnv?.GIT_SSL_CAINFO)
    ?? validateCaFile(sourceEnv?.SSL_CERT_FILE) ?? validateCaFile(sourceEnv?.CURL_CA_BUNDLE);
  if (caPath) env.NODE_EXTRA_CA_CERTS = caPath;
  if (env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy) env.NODE_USE_ENV_PROXY = '1';
  return env;
}

export function isGhTlsError(errorOrText) {
  const raw = typeof errorOrText === 'string' ? errorOrText
    : `${errorOrText?.stderr ?? ''}\n${errorOrText?.stdout ?? ''}\n${errorOrText?.message ?? ''}`;
  return TLS_ERROR_PATTERN.test(raw);
}

const redactToken = (text, token) => {
  const message = String(text ?? '');
  return token && message.includes(token) ? message.replaceAll(token, '[redacted-token]') : message;
};

function terminateProcessGroup(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { timeout: 1_000, stdio: 'ignore', windowsHide: true });
    else process.kill(-pid, 'SIGKILL');
  } catch (error) { if (error.code !== 'ESRCH') throw error; }
}

export function resolveGithubToken({ host = 'github.com', cwd = process.cwd(), env = process.env, timeoutMs = 3_000 } = {}) {
  const normalizedHost = String(host || 'github.com').toLowerCase();
  if (normalizedHost === 'github.com') {
    const direct = (typeof env?.GH_TOKEN === 'string' && env.GH_TOKEN.trim())
      || (typeof env?.GITHUB_TOKEN === 'string' && env.GITHUB_TOKEN.trim());
    if (direct) return direct;
  }
  const cacheKey = `${normalizedHost}\0${env?.PATH ?? ''}`;
  if (tokenCache.has(cacheKey)) return tokenCache.get(cacheKey);
  const bound = Math.max(100, Math.min(timeoutMs, 3_000));
  let token = '';
  try {
    token = execFileSync('gh', ['auth', 'token', '--hostname', normalizedHost], {
      cwd, env, encoding: 'utf8', timeout: bound, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch { /* fall through to git credential fill */ }
  if (!token) {
    try {
      const filled = execFileSync('git', ['-c', 'credential.interactive=false', 'credential', 'fill'], {
        cwd, env, input: `protocol=https\nhost=${normalizedHost}\n\n`, encoding: 'utf8',
        timeout: bound, killSignal: 'SIGKILL', stdio: ['pipe', 'pipe', 'ignore'],
      });
      const line = filled.split(/\r?\n/u).find((entry) => entry.startsWith('password='));
      if (line) token = line.slice('password='.length).trim();
    } catch { /* no credential helper token available */ }
  }
  if (token) tokenCache.set(cacheKey, token);
  return token || null;
}

export function formatHttpErrorMessage(raw, status) {
  const text = String(raw ?? '').trim();
  if (!text) return status ? `HTTP ${status}` : 'GitHub HTTP request failed';
  try {
    const start = text.indexOf('{'), end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      const parsed = JSON.parse(text.slice(start, end + 1));
      const detail = (parsed.errors ?? []).map((entry) => (typeof entry === 'string' ? entry : entry?.message ?? '')).filter(Boolean).join('; ');
      const combined = [parsed.message, detail].filter(Boolean).join(' ').replace(/\s+/gu, ' ').trim();
      if (combined) return combined;
    }
  } catch { /* non-JSON error text */ }
  return text.split('\n').filter(Boolean).slice(0, 2).join(' ');
}

export function executeGithubHttpRequest({
  host = 'github.com', method = 'GET', endpoint, body = null, headers = null,
  graphql = false, rawText = false, token, timeoutMs = MAX_TIMEOUT_MS,
  maxBytes = MAX_RESPONSE_BYTES, cwd = process.cwd(), env = process.env, apiOrigin = null,
} = {}) {
  const boundTimeout = commandTimeout(timeoutMs);
  if (env?.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    return { ok: false, status: null, data: null, error: 'Refusing GitHub HTTP request with TLS verification disabled' };
  }
  const resolvedToken = token === undefined ? resolveGithubToken({ host, cwd, env, timeoutMs: Math.min(boundTimeout, 3_000) }) : token;
  buildPinnedGithubUrl({ host, endpoint: graphql ? 'graphql' : endpoint, graphql, apiOrigin });
  const payload = JSON.stringify({
    host, method, endpoint: graphql ? 'graphql' : endpoint, body, headers,
    graphql, rawText, token: resolvedToken ?? '', timeoutMs: boundTimeout,
    maxBytes, ...(apiOrigin ? { apiOrigin } : {}),
  });
  const result = spawnSync(process.execPath, [GITHUB_HTTP_WORKER_PATH, '--worker'], {
    cwd, env: buildWorkerEnvironment(env), input: payload, encoding: 'utf8',
    detached: process.platform !== 'win32', timeout: boundTimeout + 500,
    killSignal: 'SIGKILL', maxBuffer: Math.min(maxBytes + 65_536, 17 * 1024 * 1024),
    stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
  try { terminateProcessGroup(result.pid); } catch { /* ignore cleanup race */ }
  if (result.error?.code === 'ETIMEDOUT') return { ok: false, status: null, data: null, error: `GitHub CLI timed out after ${boundTimeout}ms` };
  if (result.error || result.status !== 0 || !result.stdout) {
    return { ok: false, status: null, data: null, error: result.error?.message || 'GitHub HTTP worker failed' };
  }
  try {
    const parsed = JSON.parse(result.stdout);
    if (parsed.timedOut) return { ok: false, status: null, data: null, error: `GitHub CLI timed out after ${boundTimeout}ms` };
    if (!parsed.ok) return { ok: false, status: parsed.status ?? null, data: null, error: formatHttpErrorMessage(parsed.error, parsed.status) };
    return { ok: true, status: parsed.status ?? 200, data: parsed.data, raw: parsed.raw };
  } catch { return { ok: false, status: null, data: null, error: 'GitHub HTTP worker returned invalid JSON' }; }
}

function parseRepoSpec(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim();
  const remote = remoteRepositoryIdentity(trimmed);
  if (remote) return { host: remote.host, name: remote.name };
  const qualified = repositoryIdentity(trimmed);
  if (qualified) return { host: qualified.host, name: qualified.name };
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(trimmed) ? { host: 'github.com', name: trimmed } : null;
}

const parseTypedField = (raw) => (raw === 'true' ? true : raw === 'false' ? false : raw === 'null' ? null
  : /^-?(?:0|[1-9][0-9]*)$/u.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : raw);

const pickFields = (obj, fields) => {
  if (!fields?.length) return obj;
  const out = {};
  for (const field of fields) if (Object.hasOwn(obj, field)) out[field] = obj[field];
  return out;
};

function applySimpleJq(data, expr) {
  const match = String(expr ?? '').trim().match(/^\{([A-Za-z0-9_]+(?:\s*,\s*[A-Za-z0-9_]+)*)\}$/u);
  if (!match || !data || typeof data !== 'object' || Array.isArray(data)) return { ok: false };
  const projected = {};
  for (const key of match[1].split(',').map((part) => part.trim())) projected[key] = Object.hasOwn(data, key) ? data[key] : null;
  return { ok: true, data: projected };
}

function projectPullRequest(pr, fields) {
  return pickFields({
    number: pr.number, state: pr.merged_at ? 'MERGED' : pr.state === 'open' ? 'OPEN' : 'CLOSED',
    url: pr.html_url, mergeStateStatus: null, headRefOid: pr.head?.sha ?? null,
    headRefName: pr.head?.ref ?? null, baseRefName: pr.base?.ref ?? null,
    body: typeof pr.body === 'string' ? pr.body : '',
    headRepository: pr.head?.repo ? { nameWithOwner: pr.head.repo.full_name, url: pr.head.repo.html_url } : null,
    baseRepository: pr.base?.repo ? { nameWithOwner: pr.base.repo.full_name, url: pr.base.repo.html_url } : null,
    isCrossRepository: Boolean(pr.head?.repo?.full_name && pr.base?.repo?.full_name && pr.head.repo.full_name !== pr.base.repo.full_name),
    autoMergeRequest: pr.auto_merge ? { enabledAt: pr.auto_merge.enabled_at ?? null } : null,
    mergeCommit: pr.merge_commit_sha ? { oid: pr.merge_commit_sha } : null,
  }, fields);
}

function parseOptionMap(tokens, valuedFlags) {
  const positionals = [], options = new Map(), multi = new Map();
  let afterDoubleDash = false;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!afterDoubleDash && token === '--') { afterDoubleDash = true; continue; }
    if (!afterDoubleDash && token.startsWith('-')) {
      const equals = token.indexOf('='), flag = equals > 0 ? token.slice(0, equals) : token;
      if (valuedFlags.has(flag)) {
        const value = equals > 0 ? token.slice(equals + 1) : tokens[++index];
        if (value === undefined) return null;
        if (!multi.has(flag)) multi.set(flag, []);
        multi.get(flag).push(value); options.set(flag, value);
      } else options.set(flag, true);
    } else positionals.push(token);
  }
  return { positionals, options, multi };
}

const okResult = (value) => ({ ok: true, value, error: null, httpStatus: null });
const errResult = (error, httpStatus = null) => ({ ok: false, value: null, error, httpStatus });

function handleApiCommand(rest, reqOpts, json) {
  const parsed = parseOptionMap(rest, new Set(['--hostname', '--method', '-X', '-H', '-f', '-F', '--jq']));
  if (!parsed || parsed.positionals.length !== 1) return errResult('Unsupported gh api invocation');
  const endpoint = parsed.positionals[0], host = parsed.options.get('--hostname') ?? 'github.com';
  const explicitMethod = parsed.options.get('--method') ?? parsed.options.get('-X'), headers = {}, fields = [];
  for (const rawHeader of parsed.multi.get('-H') ?? []) {
    const colon = rawHeader.indexOf(':');
    if (colon > 0) headers[rawHeader.slice(0, colon).trim()] = rawHeader.slice(colon + 1).trim();
  }
  for (const raw of parsed.multi.get('-f') ?? []) { const eq = raw.indexOf('='); if (eq > 0) fields.push({ key: raw.slice(0, eq), value: raw.slice(eq + 1) }); }
  for (const raw of parsed.multi.get('-F') ?? []) { const eq = raw.indexOf('='); if (eq > 0) fields.push({ key: raw.slice(0, eq), value: parseTypedField(raw.slice(eq + 1)) }); }
  if (endpoint === 'graphql') {
    const queryEntry = fields.find((entry) => entry.key === 'query');
    if (!queryEntry) return errResult('GraphQL query missing');
    const variables = Object.fromEntries(fields.filter((entry) => entry.key !== 'query').map((entry) => [entry.key, entry.value]));
    const res = executeGithubHttpRequest({
      ...reqOpts, host, method: 'POST', endpoint: 'graphql', graphql: true,
      headers, body: { query: String(queryEntry.value), variables }, rawText: !json,
    });
    if (!res.ok) return errResult(res.error, res.status);
    if (json && Array.isArray(res.data?.errors) && res.data.errors.length > 0 && !res.data?.data) {
      return errResult(`graphql: ${res.data.errors.map((e) => e?.message ?? String(e)).join('; ')}`, res.status);
    }
    return okResult(!json && typeof res.data === 'string' ? res.data.trim() : res.data);
  }
  const method = (explicitMethod ?? (fields.length > 0 ? 'POST' : 'GET')).toUpperCase();
  let targetEndpoint = endpoint, body = null;
  if (method === 'GET' && fields.length > 0) {
    const params = new URLSearchParams();
    for (const entry of fields) params.append(entry.key, String(entry.value));
    targetEndpoint += `${targetEndpoint.includes('?') ? '&' : '?'}${params.toString()}`;
  } else if (method !== 'GET' && fields.length > 0) body = Object.fromEntries(fields.map((entry) => [entry.key, entry.value]));
  const res = executeGithubHttpRequest({ ...reqOpts, host, method, endpoint: targetEndpoint, headers, body, rawText: !json });
  if (!res.ok) return errResult(res.error, res.status);
  let value = !json && typeof res.data === 'string' ? res.data.trim() : res.data;
  if (parsed.options.has('--jq')) {
    const projected = applySimpleJq(value, parsed.options.get('--jq'));
    if (!projected.ok) return errResult('Unsupported --jq projection');
    value = projected.data;
  }
  return okResult(value);
}

function handleRepoView(rest, reqOpts) {
  const parsed = parseOptionMap(rest, new Set(['--json']));
  const target = parsed?.positionals.length === 1 ? parseRepoSpec(parsed.positionals[0]) : null;
  if (!target) return errResult('Invalid repository reference');
  const res = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'GET', endpoint: `repos/${target.name}` });
  if (!res.ok || !res.data) return errResult(res.error, res.status);
  const full = { nameWithOwner: res.data.full_name, defaultBranchRef: typeof res.data.default_branch === 'string' ? { name: res.data.default_branch } : null, url: res.data.html_url };
  return okResult(pickFields(full, String(parsed.options.get('--json') ?? '').split(',').filter(Boolean)));
}

function handlePrCommand(sub, rest, reqOpts, json) {
  const parsed = parseOptionMap(rest, new Set(['--state', '--head', '--base', '--limit', '--json', '--repo', '--title', '--body', '--match-head-commit']));
  const target = parsed ? parseRepoSpec(parsed.options.get('--repo')) : null;
  if (!target) return errResult('gh pr requires valid --repo');
  const owner = target.name.split('/')[0], fields = String(parsed.options.get('--json') ?? '').split(',').filter(Boolean);
  if (sub === 'list') {
    const reqState = String(parsed.options.get('--state') ?? 'open').toLowerCase();
    const limit = Math.max(1, Math.min(100, Number(parsed.options.get('--limit') ?? 30) || 30));
    const params = new URLSearchParams({ state: reqState === 'merged' ? 'closed' : reqState, per_page: String(limit) });
    const head = parsed.options.get('--head');
    if (head) params.set('head', head.includes(':') ? head : `${owner}:${head}`);
    const res = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'GET', endpoint: `repos/${target.name}/pulls?${params}` });
    if (!res.ok || !Array.isArray(res.data)) return errResult(res.error, res.status);
    return okResult((reqState === 'merged' ? res.data.filter((pr) => Boolean(pr.merged_at)) : res.data).map((pr) => projectPullRequest(pr, fields)));
  }
  if (sub === 'view') {
    const selector = parsed.positionals[0];
    if (!selector) return errResult('gh pr view requires a PR selector');
    if (/^[1-9][0-9]*$/u.test(selector)) {
      const res = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'GET', endpoint: `repos/${target.name}/pulls/${selector}` });
      return res.ok && res.data ? okResult(projectPullRequest(res.data, fields)) : errResult(res.error, res.status);
    }
    const headParam = selector.includes(':') ? selector : `${owner}:${selector}`;
    for (const state of ['open', 'all']) {
      const res = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'GET', endpoint: `repos/${target.name}/pulls?${new URLSearchParams({ state, head: headParam, per_page: '2' })}` });
      if (!res.ok) return errResult(res.error, res.status);
      const match = Array.isArray(res.data) ? res.data.find((pr) => pr?.head?.ref === selector) : null;
      if (match) return okResult(projectPullRequest(match, fields));
    }
    return errResult('no pull requests found for branch', 404);
  }
  if (sub === 'create') {
    const res = executeGithubHttpRequest({
      ...reqOpts, host: target.host, method: 'POST', endpoint: `repos/${target.name}/pulls`,
      body: { base: parsed.options.get('--base'), head: parsed.options.get('--head'), title: parsed.options.get('--title') ?? parsed.options.get('--head'), body: parsed.options.get('--body') ?? '' },
    });
    return res.ok ? okResult(json ? res.data : String(res.data?.html_url ?? '')) : errResult(res.error, res.status);
  }
  if (sub === 'edit') {
    const selector = parsed.positionals[0];
    let number = /^[1-9][0-9]*$/u.test(selector ?? '') ? Number(selector) : null;
    if (number === null && selector) {
      const listed = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'GET', endpoint: `repos/${target.name}/pulls?${new URLSearchParams({ state: 'open', head: `${owner}:${selector}`, per_page: '2' })}` });
      if (!listed.ok) return errResult(listed.error, listed.status);
      const matches = (listed.data ?? []).filter((pr) => pr?.state === 'open' && pr?.head?.ref === selector);
      if (matches.length !== 1) return errResult('Unable to resolve single open PR for edit', 404);
      number = matches[0].number;
    }
    if (!number) return errResult('gh pr edit requires a PR number or branch');
    const patch = { ...(parsed.options.has('--body') ? { body: parsed.options.get('--body') } : {}), ...(parsed.options.has('--title') ? { title: parsed.options.get('--title') } : {}) };
    const res = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'PATCH', endpoint: `repos/${target.name}/pulls/${number}`, body: patch });
    return res.ok ? okResult(json ? res.data : String(res.data?.html_url ?? '')) : errResult(res.error, res.status);
  }
  if (sub === 'merge') {
    const selector = parsed.positionals[0], sha = parsed.options.get('--match-head-commit');
    if (!/^[1-9][0-9]*$/u.test(selector ?? '') || parsed.options.get('--squash') !== true || !/^[0-9a-f]{40}$/u.test(sha ?? '')) {
      return errResult('gh pr merge requires PR number, --squash, and exact 40-hex --match-head-commit');
    }
    const res = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'PUT', endpoint: `repos/${target.name}/pulls/${selector}/merge`, body: { merge_method: 'squash', sha } });
    if (!res.ok || res.data?.merged !== true) return errResult(res.error || 'Pull request merge was not confirmed', res.status);
    return okResult(json ? res.data : String(res.data.sha ?? 'merged'));
  }
  return errResult(`Unsupported gh pr subcommand: ${sub}`);
}

function handleRunView(rest, reqOpts, json) {
  const parsed = parseOptionMap(rest, new Set(['--repo', '--json', '--job', '--attempt']));
  const target = parsed && /^[1-9][0-9]*$/u.test(parsed.positionals[0] ?? '') ? parseRepoSpec(parsed.options.get('--repo')) : null;
  if (!target) return errResult('Unsupported gh run view invocation');
  if (parsed.options.get('--log') === true && parsed.options.has('--job')) {
    const jobId = parsed.options.get('--job');
    if (!/^[1-9][0-9]*$/u.test(jobId)) return errResult('Invalid job id');
    const res = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'GET', endpoint: `repos/${target.name}/actions/jobs/${jobId}/logs`, rawText: true });
    return res.ok ? okResult(res.data) : errResult(res.error, res.status);
  }
  const runId = parsed.positionals[0];
  const run = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'GET', endpoint: `repos/${target.name}/actions/runs/${runId}` });
  if (!run.ok || !run.data) return errResult(run.error, run.status);
  const jobsRes = executeGithubHttpRequest({ ...reqOpts, host: target.host, method: 'GET', endpoint: `repos/${target.name}/actions/runs/${runId}/jobs?per_page=100` });
  const jobs = Array.isArray(jobsRes.data?.jobs) ? jobsRes.data.jobs.map((job) => ({
    databaseId: job.id, name: job.name, status: job.status, conclusion: job.conclusion, startedAt: job.started_at, completedAt: job.completed_at, url: job.html_url,
  })) : [];
  const full = {
    databaseId: run.data.id, attempt: run.data.run_attempt, workflowDatabaseId: run.data.workflow_id,
    headSha: run.data.head_sha, createdAt: run.data.created_at, startedAt: run.data.run_started_at,
    updatedAt: run.data.updated_at, status: run.data.status, conclusion: run.data.conclusion, url: run.data.html_url, jobs,
  };
  const fields = String(parsed.options.get('--json') ?? '').split(',').filter(Boolean);
  return okResult(fields.length ? pickFields(full, fields) : json ? full : JSON.stringify(full));
}

export function runGhViaHttp(args, { cwd = process.cwd(), json = true, timeoutMs = MAX_TIMEOUT_MS, maxBytes = MAX_RESPONSE_BYTES, env = process.env, token, apiOrigin = null } = {}) {
  if (!Array.isArray(args) || args.length === 0) return errResult('GitHub command arguments missing');
  const reqOpts = { cwd, timeoutMs: commandTimeout(timeoutMs), maxBytes, env, token, apiOrigin };
  if (args[0] === 'api') return handleApiCommand(args.slice(1), reqOpts, json);
  if (args[0] === 'repo' && args[1] === 'view') return handleRepoView(args.slice(2), reqOpts);
  if (args[0] === 'pr' && args.length >= 2) return handlePrCommand(args[1], args.slice(2), reqOpts, json);
  if (args[0] === 'run' && args[1] === 'view') return handleRunView(args.slice(2), reqOpts, json);
  return errResult(`Unsupported GitHub HTTP fallback command: ${args[0]}`);
}

export function executeGithubApiRead(path, { cwd = process.cwd(), timeoutMs = MAX_TIMEOUT_MS, maxBytes = 499_000, env = process.env, token, apiOrigin = null } = {}) {
  return executeGithubHttpRequest({ host: 'github.com', method: 'GET', endpoint: path, timeoutMs, maxBytes, cwd, env, token, apiOrigin });
}

export function readGithubApiWithFallback(path, { cwd, timeoutMs = MAX_TIMEOUT_MS, maxBytes = 499_000, env = process.env, refuse, apiOrigin = null }) {
  const readViaHttp = () => {
    const res = executeGithubApiRead(path, { cwd, timeoutMs, maxBytes, env, apiOrigin });
    if (!res.ok) return refuse('provider-read');
    if (res.data === null || res.data === undefined) return refuse('provider-json');
    return res.data;
  };
  if (env?.AGENTIC_OS_GITHUB_TRANSPORT === 'node-http' || tlsFallbackPath === (env?.PATH ?? '')) return readViaHttp();
  const result = spawnSync('gh', ['api', '--hostname', 'github.com', '-H', 'Accept: application/vnd.github+json',
    '-H', 'X-GitHub-Api-Version: 2022-11-28', path], {
    cwd, encoding: 'utf8', maxBuffer: maxBytes, timeout: timeoutMs, killSignal: 'SIGKILL',
    detached: process.platform !== 'win32', env: { ...env, GH_PROMPT_DISABLED: '1', GH_PAGER: 'cat' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try { terminateProcessGroup(result.pid); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  if (result.error?.code !== 'ETIMEDOUT' && (result.error?.code === 'ENOENT' || (result.status !== 0 && isGhTlsError(result)))) {
    if (isGhTlsError(result)) tlsFallbackPath = env?.PATH ?? '';
    return readViaHttp();
  }
  if (result.error || result.status !== 0) return refuse('provider-read');
  try { return JSON.parse(result.stdout); } catch { return refuse('provider-json'); }
}

export function isGithubProviderAvailable({ cwd = process.cwd(), timeoutMs = 2_000, env = process.env } = {}) {
  try {
    const bound = commandTimeout(timeoutMs);
    if (env?.AGENTIC_OS_GITHUB_TRANSPORT === 'node-http') return Boolean(resolveGithubToken({ cwd, env, timeoutMs: bound }));
    execFileSync('gh', ['--version'], { cwd, env, stdio: 'ignore', timeout: bound, killSignal: 'SIGKILL' });
    return true;
  } catch (error) {
    return error?.code === 'ENOENT' ? Boolean(resolveGithubToken({ cwd, env, timeoutMs })) : false;
  }
}

export function runGithubCliWithFallback(args, { cwd = process.cwd(), json = true, input, timeoutMs = MAX_TIMEOUT_MS, env = process.env, formatMessage, formatStatus, apiOrigin = null } = {}) {
  try {
    const bound = commandTimeout(timeoutMs), currentPath = env?.PATH ?? '';
    if (env?.AGENTIC_OS_GITHUB_TRANSPORT === 'node-http' || tlsFallbackPath === currentPath) return runGhViaHttp(args, { cwd, json, timeoutMs: bound, env, apiOrigin });
    try {
      const out = execFileSync('gh', args, { cwd, env, input, encoding: 'utf8', stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], maxBuffer: MAX_RESPONSE_BYTES, timeout: bound, killSignal: 'SIGKILL' });
      return okResult(json ? JSON.parse(out || 'null') : out.trim());
    } catch (error) {
      if (error.code !== 'ETIMEDOUT' && (error.code === 'ENOENT' || isGhTlsError(error))) {
        if (isGhTlsError(error)) tlsFallbackPath = currentPath;
        return runGhViaHttp(args, { cwd, json, timeoutMs: bound, env, apiOrigin });
      }
      return errResult(error.code === 'ETIMEDOUT' ? `GitHub CLI timed out after ${bound}ms` : formatMessage(error), error.code === 'ETIMEDOUT' ? null : formatStatus(error));
    }
  } catch (error) { return errResult(formatMessage(error)); }
}

async function runWorker() {
  let token = '';
  try {
    if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new Error('Refusing GitHub HTTP request with TLS verification disabled');
    const buffer = Buffer.alloc(MAX_REQUEST_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      let count = 0;
      try { count = readSync(0, buffer, length, buffer.length - length, null); } catch (error) { if (error.code === 'EAGAIN') continue; throw error; }
      if (count === 0) break;
      length += count;
    }
    if (length > MAX_REQUEST_BYTES) throw new RangeError('GitHub HTTP request payload exceeds byte limit');
    const payload = JSON.parse(buffer.subarray(0, length).toString('utf8'));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new TypeError('GitHub HTTP payload must be an object');
    const method = String(payload.method ?? 'GET').toUpperCase();
    if (!ALLOWED_METHODS.has(method)) throw new TypeError(`Unsupported HTTP method: ${method}`);
    const timeoutMs = commandTimeout(Number(payload.timeoutMs ?? MAX_TIMEOUT_MS)), maxBytes = Number(payload.maxBytes ?? MAX_RESPONSE_BYTES);
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_RESPONSE_BYTES) throw new RangeError('GitHub HTTP maxBytes is out of bounds');
    token = typeof payload.token === 'string' ? payload.token.trim() : '';
    const url = buildPinnedGithubUrl({ host: payload.host ?? 'github.com', endpoint: payload.graphql ? 'graphql' : payload.endpoint, graphql: payload.graphql === true, apiOrigin: payload.apiOrigin ?? null });
    const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'agentic-os-github-http/1' };
    if (payload.headers && typeof payload.headers === 'object') {
      for (const [key, value] of Object.entries(payload.headers)) {
        const lower = String(key).toLowerCase();
        if (lower !== 'authorization' && lower !== 'host' && !/[\r\n\0]/u.test(`${key}${value}`)) headers[lower] = String(value);
      }
    }
    if (token) headers.authorization = `Bearer ${token}`;
    let body;
    if (payload.body !== undefined && payload.body !== null && method !== 'GET') {
      headers['content-type'] = 'application/json';
      body = typeof payload.body === 'string' ? payload.body : JSON.stringify(payload.body);
    }
    const response = await fetch(url, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    const reader = response.body?.getReader(), chunks = [];
    let total = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel().catch(() => {}); throw new RangeError(`GitHub HTTP response exceeded ${maxBytes} bytes`); }
      chunks.push(value);
    }
    const text = Buffer.concat(chunks, total).toString('utf8');
    let parsed = null;
    if (!payload.rawText && text.length > 0) { try { parsed = JSON.parse(text); } catch { parsed = null; } }
    const ok = response.status >= 200 && response.status < 300;
    process.stdout.write(JSON.stringify(ok
      ? { ok: true, status: response.status, data: payload.rawText ? text : parsed, raw: payload.rawText ? text : undefined }
      : { ok: false, status: response.status, error: redactToken(text || `HTTP ${response.status}`, token) }));
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.code === 'ABORT_ERR';
    process.stdout.write(JSON.stringify({
      ok: false, status: null, timedOut,
      error: timedOut ? 'GitHub HTTP request timed out' : redactToken(error?.cause?.message || error?.message || 'GitHub HTTP request failed', token),
    }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href
  && process.argv.includes('--worker')) await runWorker();
