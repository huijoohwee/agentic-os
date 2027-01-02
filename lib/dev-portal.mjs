// Local home page that starts and stops each fleet repository's own `npm run dev`.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, sep } from 'node:path';
import { promisify, stripVTControlCharacters } from 'node:util';
import { renderPortalPage } from './dev-portal-page.mjs';

const run = promisify(execFile);
const LOG_LIMIT = 16_384;
const LOCAL_URL = /https?:\/\/(?:127\.0\.0\.1|localhost):\d{2,5}(?:\/[^\s"'<>)]*)?/gu;
// Only these design system files are served, so the page uses the shared parts instead of its own.
const STYLES = ['vendor/shared-ui-profile.css', 'toolbar.css', 'vendor/graph-profile.css', 'graph-theme.css', 'panel-section.css', 'collection-layout.css', 'action.css'];
const MODULES = ['action.js', 'toolbar-icons.js', 'icons.json'];
const TYPES = { css: 'text/css', js: 'text/javascript', json: 'application/json' };

/** Catalog repositories that are checked out beside this one and define a `dev` script. */
export function devRepositories(root, catalog) {
  return catalog.repositories.flatMap(({ directory }) => {
    const cwd = join(root, directory);
    try {
      return JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')).scripts?.dev
        ? [{ name: directory, cwd: realpathSync(cwd) }] : [];
    } catch { return []; }
  });
}

/** Local servers already listening, by working folder. Empty where `lsof` is unavailable. */
export async function listeningFolders() {
  const lsof = async args => (await run('lsof', args, { timeout: 5000 }).catch(error => ({ stdout: error.stdout ?? '' }))).stdout;
  const ports = new Map();
  let pid;
  for (const line of (await lsof(['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'])).split('\n')) {
    if (line[0] === 'p') pid = line.slice(1);
    else if (line[0] === 'n' && pid) ports.set(pid, new Set([...(ports.get(pid) ?? []), Number(line.split(':').at(-1))]));
  }
  if (!ports.size) return [];
  const found = [];
  for (const line of (await lsof(['-a', '-p', [...ports.keys()].join(','), '-d', 'cwd', '-Fpn'])).split('\n')) {
    if (line[0] === 'p') pid = line.slice(1);
    else if (line[0] === 'n') for (const port of ports.get(pid) ?? []) found.push({ pid: Number(pid), cwd: line.slice(1), port });
  }
  return found;
}

/** The loopback address of a web page on this port, or null for helper ports such as debuggers. */
export async function pageUrl(port) {
  // `localhost` also covers a server that listens on IPv6 only.
  for (const url of [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`]) {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) }).catch(() => null);
    const page = response?.ok && response.headers.get('content-type')?.startsWith('text/html');
    await response?.body?.cancel();
    if (page) return url;
  }
  return null;
}

export function createDevPortal({ repositories, styleRoot, listening = listeningFolders, probe = pageUrl, command = ['npm', ['run', 'dev']] }) {
  const token = randomBytes(24).toString('hex');
  const started = new Map();

  function start({ name, cwd }) {
    if (started.get(name)?.child) return;
    const server = { log: '', url: null, exit: null };
    // A port meant for the portal must not reach the app; each app keeps its own default.
    const { PORT, HOST, ...env } = process.env;
    // A separate process group lets Stop end the whole `npm run dev` tree.
    const child = spawn(...command, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    server.child = child;
    const read = chunk => {
      server.log = (server.log + stripVTControlCharacters(String(chunk))).slice(-LOG_LIMIT);
      server.url ??= server.log.match(LOCAL_URL)?.at(-1) ?? null;
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    const ended = reason => { server.child = null; server.url = null; server.exit = server.stopping ? null : reason; };
    child.on('error', error => ended(error.message));
    child.on('exit', (code, signal) => ended(`exited with ${signal ?? `code ${code}`}`));
    started.set(name, server);
  }

  function stop(name) {
    const server = started.get(name);
    if (!server?.child) return;
    server.stopping = true;
    const { pid } = server.child;
    const signal = kind => { try { process.kill(-pid, kind); } catch (error) { if (error.code !== 'ESRCH') throw error; } };
    signal('SIGTERM');
    setTimeout(() => server.child?.pid === pid && signal('SIGKILL'), 5000).unref();
  }

  async function state() {
    const others = await listening();
    return Promise.all(repositories.map(async ({ name, cwd }) => {
      const server = started.get(name);
      if (server?.child) return { name, status: server.url ? 'running' : 'starting', urls: server.url ? [server.url] : [], log: server.log };
      const ports = [...new Set(others.filter(item => item.cwd === cwd || item.cwd.startsWith(cwd + sep)).map(item => item.port))];
      if (ports.length) {
        const urls = (await Promise.all(ports.sort((a, b) => a - b).map(probe))).filter(Boolean);
        return { name, status: 'outside', urls, detail: urls.length ? '' : `ports ${ports.join(', ')}`, log: '' };
      }
      return { name, status: server?.exit ? 'failed' : 'stopped', urls: [], detail: server?.exit ?? '', log: server?.exit ? server.log : '' };
    }));
  }

  const reply = (response, status, type, body) => {
    response.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    response.end(body);
  };

  async function handle(request, response) {
    // A page on another origin, including one using a rebound DNS name, must not start processes.
    if (!/^(?:127\.0\.0\.1|localhost):\d+$/u.test(request.headers.host ?? '')) return reply(response, 403, 'text/plain', 'Forbidden');
    const { pathname } = new URL(request.url, 'http://portal');
    if (request.method === 'GET' && pathname === '/') {
      const present = path => styleRoot && existsSync(join(styleRoot, path));
      return reply(response, 200, 'text/html', renderPortalPage({ token,
        styles: STYLES.filter(present).map(path => `/design/${path}`), design: MODULES.every(present) }));
    }
    if (request.method === 'GET' && pathname === '/state') return reply(response, 200, 'application/json', JSON.stringify(await state()));
    const asset = [...STYLES, ...MODULES].find(path => pathname === `/design/${path}`);
    if (request.method === 'GET' && asset && styleRoot && existsSync(join(styleRoot, asset))) {
      return reply(response, 200, TYPES[asset.split('.').at(-1)], readFileSync(join(styleRoot, asset)));
    }
    const action = /^\/(start|stop)\/([\w.-]+)$/u.exec(pathname);
    if (request.method === 'POST' && action) {
      if (request.headers['x-portal-token'] !== token) return reply(response, 403, 'text/plain', 'Reload the page');
      const repository = repositories.find(item => item.name === action[2]);
      if (!repository) return reply(response, 404, 'text/plain', 'Unknown repository');
      if (action[1] === 'start') start(repository);
      else stop(repository.name);
      return reply(response, 202, 'text/plain', 'Accepted');
    }
    return reply(response, 404, 'text/plain', 'Not found');
  }

  const server = createServer((request, response) => handle(request, response)
    .catch(error => reply(response, 500, 'text/plain', error.message)));
  return {
    server,
    close() {
      for (const name of started.keys()) stop(name);
      server.close();
    },
  };
}
