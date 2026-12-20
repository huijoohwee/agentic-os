import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, fstatSync, lstatSync, openSync, readSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { acquireOperationLock, currentBranch, finishOperationLock, git, gitDir, headSha, worktrees } from '../src/git.mjs';
import { readBoundedStableFile } from '../src/cleanup-manifest.mjs';
import { writePrivateFileExclusive } from '../src/file-integrity.mjs';
import { isLaneRef } from '../src/lane-id.mjs';

const receiptName = 'agentic-os-review-preview.json';
const exact = value => typeof value === 'string' && /^[a-f0-9]{40}$/u.test(value);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const runGit = (cwd, ...args) => git(args, { cwd });

function comparisonBase(cwd, base, head) {
  if (!exact(base) || !exact(head)) throw Error('Review preview requires exact Git revisions');
  const fork = runGit(cwd, 'merge-base', base, head);
  if (!exact(fork)) throw Error('Review preview requires an available Git comparison base');
  return fork;
}

// Dev startup is opt-in per checkout. The source review gate applies independently.
function devAdapter(cwd) {
  const manifest = join(cwd, '.agentic-os-review-preview.json');
  if (!lstatSync(manifest, { throwIfNoEntry: false })) return null;
  const config = JSON.parse(readBoundedStableFile(manifest, 32_000, 'review-preview-manifest'));
  if (!config || !['env', 'vite'].includes(config.portMode) || typeof config.selector !== 'string' ||
      !config.selector.trim() || config.selector.length > 256 || !Array.isArray(config.paths) ||
      config.paths.length > 64 || config.paths.some(path => typeof path !== 'string' || path.length > 256 ||
        path.split('/').some(part => !part || part === '.' || part === '..' || /[\x00-\x1f\\]/u.test(part))))
    throw Error('Invalid .agentic-os-review-preview.json configuration');
  return config;
}

function needsDev(adapter, cwd, base, head) {
  return Boolean(adapter && (!adapter.paths.length ||
    runGit(cwd, '--literal-pathspecs', 'diff', '--name-only', base, head, '--', ...adapter.paths)));
}

const previewSchema = 'agentic-os/review-preview/v2';

function saveReceipt(cwd, proof) {
  const dest = join(gitDir(cwd), receiptName);
  const stage = dest + '-' + randomUUID();
  try {
    writePrivateFileExclusive(stage, Buffer.from(JSON.stringify(proof)), { maxBytes: 8192 });
    renameSync(stage, dest);
  } finally { rmSync(stage, { force: true }); }
}

export function loopbackReviewUrl(input) {
  const url = new URL(input);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.username || url.password)
    throw Error('Review previews require a local HTTP URL at 127.0.0.1 with an explicit port');
  return url;
}

function assertCheckout(cwd, ref, head) {
  if (!isLaneRef(ref) || currentBranch(cwd) !== ref || headSha('HEAD', cwd) !== head ||
      !worktrees(cwd).some(entry => entry.path === cwd && entry.branch === ref) ||
      runGit(cwd, 'status', '--porcelain', '--untracked-files=all'))
    throw Error('Review preview requires a clean registered lane at the exact candidate');
}

function readReceipt(cwd) {
  const path = join(gitDir(cwd), receiptName);
  if (!lstatSync(path, { throwIfNoEntry: false })) return null;
  return JSON.parse(readBoundedStableFile(path, 8192, 'review-preview-receipt'));
}

async function readPage(url, head) {
  const response = await fetch(loopbackReviewUrl(url), { redirect: 'error', signal: AbortSignal.timeout(3000) });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html') ||
      response.headers.get('x-agentic-dev-revision') !== head) {
    await response.body?.cancel();
    throw Error('The Dev page is unavailable or is serving a different revision');
  }
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes >= 500000) throw Error('Dev review page exceeds the preview byte budget');
    hash.update(chunk);
  }
  return { documentDigest: hash.digest('hex'), instance: response.headers.get('x-agentic-review-instance') };
}

async function readBrowser(cwd, url, head, documentDigest, selector) {
  const loadConsumerModule = createRequire(join(cwd, 'package.json'));
  let chromium;
  try { ({ chromium } = loadConsumerModule('playwright')); }
  catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    ({ chromium } = loadConsumerModule('playwright-core'));
  }
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  try {
    const page = await browser.newPage();
    const ownerUrl = loopbackReviewUrl(url);
    // Review the browser-rendered UI locally, with feature-initiated network calls confined to Dev.
    await page.context().route('**/*', route => new URL(route.request().url()).origin === ownerUrl.origin
      ? route.continue() : route.abort());
    for (const load of [() => page.goto(url, { timeout: 15000 }), () => page.reload({ timeout: 15000 })]) {
      const response = await load();
      if (!response?.ok() || new URL(response.url()).origin !== ownerUrl.origin ||
          response.headers()['x-agentic-dev-revision'] !== head || sha256(await response.body()) !== documentDigest)
        throw Error('The browser loaded a stale or different Dev document');
      await page.locator(selector).first().waitFor({ state: 'visible', timeout: 15000 });
    }
  } finally {
    await browser.close();
  }
}

function signalGroup(pid) {
  try { process.kill(-pid, 'SIGTERM'); }
  catch (error) { if (error.code !== 'ESRCH') throw error; }
}

function readLogTail(log) {
  const fd = openSync(log, 'r');
  try {
    const size = fstatSync(fd).size;
    const bytes = Buffer.alloc(Math.min(size, 65536));
    return bytes.subarray(0, readSync(fd, bytes, 0, bytes.length, size - bytes.length)).toString();
  } finally { closeSync(fd); }
}

async function startPreview(cwd, owner) {
  let args = [];
  if (owner.portMode === 'vite') {
    const socket = createServer();
    await new Promise((resolve, reject) => {
      socket.once('error', reject);
      socket.listen(0, '127.0.0.1', resolve);
    });
    const port = socket.address().port;
    await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
    args = ['--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'];
  }
  const instance = randomUUID();
  const log = join(gitDir(cwd), 'review-preview-' + instance + '.log');
  const fd = openSync(log, 'wx', 0o600);
  let child;
  try {
    child = spawn('npm', ['run', 'dev', ...args], {
      cwd, detached: true, stdio: ['ignore', fd, fd],
      env: { ...process.env, HOST: '127.0.0.1', PORT: '0', AGENTIC_OS_REVIEW_INSTANCE: instance,
        AGENTIC_OS_DEV_ROOT: cwd, AGENTIC_OS_DEV_REVISION: headSha('HEAD', cwd) },
    });
  } finally { closeSync(fd); }
  let failed;
  child.on('error', error => { failed = error; });
  try {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (failed || child.exitCode !== null || child.signalCode !== null) break;
      const url = readLogTail(log).match(/http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}(?:\/|(?=\s|$))/u)?.[0];
      if (url) {
        child.unref();
        return { url, instance, pid: child.pid, log };
      }
      await delay(500);
    }
    throw Error('Dev did not report a loopback URL. See ' + log);
  } catch (error) {
    if (child.pid) signalGroup(child.pid);
    throw error;
  }
}

export async function prepareReviewPreview({ repository, cwd, base, url, route = '/', browser = readBrowser }) {
  const ref = currentBranch(cwd), head = headSha('HEAD', cwd);
  assertCheckout(cwd, ref, head);
  const fork = comparisonBase(cwd, base, head);
  const owner = devAdapter(cwd);
  const useDev = url !== undefined || needsDev(owner, cwd, fork, head);
  if (!useDev && route !== '/') throw Error('Supply a loopback --url to review this Dev route');
  const binding = { schema: previewSchema, repository, ref, head, base: fork, state: 'ready', authority: false,
    diff: ['git', 'diff', '--no-ext-diff', '--no-textconv', fork, head] };
  const lock = acquireOperationLock('agentic-os-review-preview', cwd);
  let started;
  let saved = false;
  try {
    const previous = readReceipt(cwd);
    if (!useDev) {
      if (previous?.kind === 'dev' && previous.head === head && previous.base === fork &&
          previous.repository === repository && previous.ref === ref &&
          await readPage(previous.url, head).then(page => page.documentDigest === previous.documentDigest && page.instance === previous.instance, () => false)) return previous;
      const proof = { ...binding, kind: 'source' };
      assertCheckout(cwd, ref, head);
      saveReceipt(cwd, proof);
      return proof;
    }
    const reusable = previous?.state === 'ready' && previous.head === head && typeof previous.url === 'string'
      && await readPage(previous.url, head).then(page => page.documentDigest === previous.documentDigest && page.instance === previous.instance, () => false);
    if (!url && !reusable) started = await startPreview(cwd, owner);
    const origin = loopbackReviewUrl(url ?? started?.url ?? previous.url);
    const target = route === '/' && url ? origin : new URL(route, origin);
    if (target.origin !== origin.origin) throw Error('Review route must stay on the Dev origin');
    const observed = await readPage(target, head);
    if (started && observed.instance !== started.instance) throw Error('Dev process identity changed at startup');
    await browser(cwd, target.href, head, observed.documentDigest, owner?.selector ?? 'body');
    const confirmed = await readPage(target, head);
    if (confirmed.documentDigest !== observed.documentDigest || confirmed.instance !== observed.instance)
      throw Error('Dev page changed during browser verification');
    assertCheckout(cwd, ref, head);
    const managed = started ?? (reusable && origin.origin === new URL(previous.url).origin ? previous : null);
    const proof = { ...binding, kind: 'dev', url: target.href, ...observed,
      ...(managed?.pid && { pid: managed.pid, log: managed.log }) };
    saveReceipt(cwd, proof);
    saved = true;
    if (previous?.instance && Number.isSafeInteger(previous.pid) && previous.pid > 1 && previous.pid !== proof.pid) {
      const old = await readPage(previous.url, previous.head).catch(() => null);
      if (old?.instance === previous.instance && old.documentDigest === previous.documentDigest) signalGroup(previous.pid);
    }
    return proof;
  } finally {
    if (!saved && started) signalGroup(started.pid);
    finishOperationLock(lock, { label: 'review-preview' });
  }
}

export async function verifyReviewPreview({ repository, cwd, ref, head, base }) {
  const lane = worktrees(cwd).find(entry => entry.branch === ref);
  if (!lane) throw Error('Start the registered review worktree before merging');
  assertCheckout(lane.path, ref, head);
  const proof = readReceipt(lane.path);
  if (proof?.schema !== previewSchema || proof.state !== 'ready' ||
      proof.repository !== repository || proof.ref !== ref || proof.head !== head || proof.base !== comparisonBase(cwd, base, head) || proof.authority !== false)
    throw Error('Run agentic-os review-preview for this exact candidate before requesting merge approval');
  if (proof.kind === 'source' && !needsDev(devAdapter(lane.path), lane.path, proof.base, head)) return proof;
  if (proof.kind !== 'dev') throw Error('Run agentic-os review-preview for this exact candidate');
  const observed = await readPage(proof.url, head);
  if (observed.documentDigest !== proof.documentDigest || observed.instance !== proof.instance)
    throw Error('The reviewed Dev page changed. Run agentic-os review-preview again');
  assertCheckout(lane.path, ref, head);
  return proof;
}
