import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, opendirSync,
  readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isLaneRef } from '../src/lane-id.mjs';

// Read-only Dev verification and bounded closeout; source integration and production delivery retain separate owners.

const owners = new Map([
  ['huijoohwee/agentic-os', { workflow: 'ci.yml' }],
  ['huijoohwee/agentic-skills', { workflow: 'validate.yml' }],
  ['huijoohwee/agentic-base', { workflow: 'ci.yml', port: 4174, asset: 'demo/', file: 'demo/index.html' }],
  ['huijoohwee/agentic-sheets', { workflow: 'check.yml', port: 4177, asset: 'agentic-sheets/artifact-manifest.json', file: 'sheets/dist/artifact-manifest.json' }],
  ['huijoohwee/agentic-trading-platform', { workflow: 'integration.yml', port: 4181, asset: 'trading.css', file: 'web/trading.css' }],
  ['huijoohwee/agentic-commerce-os', { workflow: 'ci.yml', port: 4182, asset: 'agentic-commerce-os/drafts.js', file: 'public/local-first/drafts.js' }],
  ['huijoohwee/agentic-canvas-os', { workflow: 'ci.yml', port: 5175, asset: 'observability-workspace.json', file: 'config/observability-workspace.json', publicManifest: true }],
  ['huijoohwee/agentic-geo', { workflow: 'ci.yml' }],
  ['huijoohwee/81rv10', { exclusion: 'Reference repository with its own validation workflow' }],
  ['huijoohwee/gamexr', { exclusion: 'GameXR owns its integration and runtime release checks' }],
  ['huijoohwee/huijoohwee', { exclusion: 'Generated mirror with its own runtime readiness gate' }],
  ['huijoohwee/joohwee', { workflow: 'ci.yml' }],
  ['huijoohwee/huijoohwee.github.io', { workflow: 'guideline-contract.yml' }],
  ['huijoohwee/agentic-graph', { workflow: 'integration.yml', graph: true }],
  ['huijoohwee/agentic-gateway', { workflow: 'integration.yml', port: 4178, asset: 'references/pin.json', file: 'references/pin.json' }],
  ['huijoohwee/agentic-design-system', { workflow: 'integration.yml', port: 4180, asset: 'catalog.json', file: 'site/catalog.json' }],
]);
const oid = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const runText = (command, args, cwd, timeout = 15000) =>
  execFileSync(command, args, { cwd, timeout, encoding: 'utf8', maxBuffer: 499000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const git = (cwd, ...args) => runText('git', args, cwd);
const github = (path, cwd) => JSON.parse(runText('gh', ['api', '--hostname', 'github.com', path], cwd));
export const devReleaseRepositories = () => [...owners.keys()].map(id => 'github.com/' + id);
export const hasDevReleasePolicy = repository => Boolean(owners.get(repository.replace(/^github\.com\//, '').toLowerCase())?.workflow);
export function verifyAutonomousMergeProtection({ gh, repository, profile, root }) {
  const deny = () => {
    throw Object.assign(
      new Error('Autonomous merge needs enforced PR protection and fresh-base checks; exact-head approval is available'),
      { reason: 'blocked-closeout-merge-protection' },
    );
  };
  const protection = gh(['api', `repos/${repository}/branches/main/protection`, '--hostname', 'github.com'], { cwd: root });
  if (protection) {
    const checks = protection.required_status_checks;
    const contexts = [
      ...(Array.isArray(checks?.contexts) ? checks.contexts : []),
      ...(Array.isArray(checks?.checks) ? checks.checks.map(item => item?.context).filter(Boolean) : []),
    ];
    if (
      protection.enforce_admins?.enabled !== true ||
      protection.allow_force_pushes?.enabled !== false ||
      !protection.required_pull_request_reviews ||
      checks?.strict !== true ||
      !profile.requiredChecks.every(name => contexts.includes(name))
    ) deny();
    return;
  }
  // Classic branch protection is absent; check active non-bypassable GitHub Repository Rulesets on main.
  const summaries = gh(['api', `repos/${repository}/rulesets`, '--method', 'GET', '-F', 'per_page=100', '--hostname', 'github.com'], { cwd: root });
  if (!Array.isArray(summaries) || summaries.length === 0 || summaries.length >= 100) deny();
  const applicable = [];
  for (const summary of summaries) {
    if (summary?.target !== 'branch' || summary?.enforcement !== 'active') continue;
    const full = gh(['api', `repos/${repository}/rulesets/${summary.id}`, '--hostname', 'github.com'], { cwd: root });
    if (!full || full.enforcement !== 'active') continue;
    if (!Array.isArray(full.bypass_actors) || full.bypass_actors.length > 0) continue;
    const inc = full.conditions?.ref_name?.include ?? [];
    const exc = full.conditions?.ref_name?.exclude ?? [];
    const targetsMain = inc.includes('~DEFAULT_BRANCH') || inc.includes('refs/heads/main');
    const excludesMain = exc.some(pattern => pattern === '~DEFAULT_BRANCH' || pattern === 'refs/heads/main' || pattern.includes('*'));
    if (targetsMain && !excludesMain && Array.isArray(full.rules)) applicable.push(...full.rules);
  }
  const hasPr = applicable.some(rule => rule?.type === 'pull_request');
  const hasNoForcePush = applicable.some(rule => rule?.type === 'non_fast_forward');
  const checkRules = applicable.filter(rule => rule?.type === 'required_status_checks');
  const strict = checkRules.some(rule => rule.parameters?.strict_required_status_checks_policy === true);
  const contexts = new Set(
    checkRules.flatMap(rule => rule.parameters?.required_status_checks ?? []).map(entry => entry?.context).filter(Boolean),
  );
  if (!hasPr || !hasNoForcePush || !strict || !profile.requiredChecks.every(name => contexts.has(name))) deny();
}
function protectedRuns({ repository, revision, requiredChecks, cwd }, read) {
  const owner = owners.get(repository);
  if (!owner?.workflow || !oid(revision) || !Array.isArray(requiredChecks) || !requiredChecks.length ||
      requiredChecks.some(name => typeof name !== 'string' || !name.trim())) throw Error('Invalid protected push identity');
  const prefix = 'repos/' + repository + '/actions';
  const query = prefix + '/workflows/' + owner.workflow + '/runs?event=push&branch=main&head_sha=' + revision + '&per_page=1';
  return () => read(query, cwd)?.workflow_runs?.[0];
}
export function protectedPushEvidence(target, read = github) { const latest = protectedRuns(target, read); return verifyPushJobs(target, read, latest, latest()); }
export function verifyCloseoutPrd({ baseRevision, head, cwd }, readGit = git) { if (!oid(baseRevision) || !oid(head)) throw Error('Invalid closeout PRD identity');
  const changed = readGit(cwd, 'diff', '--no-ext-diff', '--name-only', '--diff-filter=ACMRT', '-z', baseRevision + '...' + head, '--').split('\0').filter(Boolean), paths = changed.filter(path => /(?:^|\/)prd-tad-adr-mvp-gtm-[^/]+\.md$/iu.test(path)),
    skillPaths = changed.filter(path => /^(?:agentic-skills\/)?skills\/[a-z0-9-]+\/SKILL\.md$/iu.test(path)).map(path => path.replace(/^agentic-skills\//u, '')), prdShaped = changed.some(path => /(?:^|\/)prd-tad-adr-mvp-gtm[^/]*\.md$/iu.test(path)), documents = paths.map(path => ({ path, source: readGit(cwd, 'show', head + ':' + path) })),
    declarations = documents.flatMap(({ path, source }) => [...source.matchAll(/^Shared-skill disposition:[^\r\n]*$/gimu)].map(match => ({ path, line: match[0] }))), records = documents.flatMap(({ path, source }) => [...source.matchAll(/^Shared-skill disposition:[\t ]*(updated|no-change)[\t ]*[—:][\t ]*(.+?)[\t ]*$/gimu)].map(match => ({ path, disposition: match[1], detail: match[2].trim() })));
  if (changed.length > 0 && paths.length === 0 && skillPaths.length === 0 && !prdShaped) return { path: null, disposition: 'no-change', detail: 'No portable skill source changed in this candidate' };
  if (skillPaths.length > 1) throw Error('END requires one portable Skills source per candidate');
  if (!paths.length) throw Error(skillPaths.length ? 'END requires a changed applicable prd-tad-adr-mvp-gtm-*.md when a portable skill source changes' : 'END requires a changed applicable prd-tad-adr-mvp-gtm-*.md');
  if (declarations.length !== 1 || records.length !== 1 || records[0].detail.length < 12) throw Error('END requires one explicit shared-skill disposition and a reason when a PRD declares one or a portable skill source changes');
  const record = records[0]; if (skillPaths.length && record.disposition !== 'updated') throw Error('A changed portable Skills source requires an updated disposition'); if (record.disposition === 'updated') { const match = record.detail.match(/(?:^|\s)((?:agentic-skills\/)?skills\/[a-z0-9-]+\/SKILL\.md)(?:$|\s)/iu); if (!match) throw Error('An updated disposition must name its portable Skills file'); record.skillPath = match[1].replace(/^agentic-skills\//u, ''); if (skillPaths.length && record.skillPath !== skillPaths[0]) throw Error('The updated disposition must name the changed portable Skills file'); }
  return record; }
export function closeoutPrdBase(pull, { repository, protectedBranch, expectedNumber, expectedHead, laneBase, currentBase, cwd = process.cwd() }) {
  const open = pull?.state === 'open' && pull?.merged !== true, merged = pull?.state === 'closed' && pull?.merged === true, pullBase = pull?.base?.sha,
    ancestor = (older, newer) => { try { git(cwd, 'merge-base', '--is-ancestor', older, newer); return true; } catch { return false; } };
  const reviewedBase = oid(expectedHead) && oid(pullBase) && ancestor(laneBase, pullBase) && ancestor(pullBase, expectedHead) && (open ? pullBase === currentBase : merged && ancestor(pullBase, currentBase));
  if (!pull || typeof pull !== 'object' || Array.isArray(pull) || !Number.isSafeInteger(expectedNumber) || expectedNumber < 1 || !oid(expectedHead) || !oid(laneBase) || !oid(currentBase) || (!open && !merged) || pull.number !== expectedNumber
    || pull.head?.sha !== expectedHead || pull.head?.repo?.full_name !== repository || pull.base?.repo?.full_name !== repository || pull.base?.ref !== protectedBranch || !oid(pullBase) || open && !(reviewedBase || pullBase === laneBase && laneBase === currentBase))
    throw Object.assign(Error('Live PR, lane, and protected base revisions must match before END'), { reason: 'blocked-closeout-prd-base' }); return reviewedBase ? pullBase : laneBase; }
// The successful observation and a fresh read bracket the attempt's required jobs.
function verifyPushJobs({ repository, revision, requiredChecks, cwd }, read, latest, run) {
  const owner = owners.get(repository), prefix = 'repos/' + repository + '/actions';
  const url = 'https://github.com/' + repository + '/actions/runs/' + run?.id;
  if (!isProtectedPushRun(run, repository, owner.workflow, revision) || run.status !== 'completed' || run.conclusion !== 'success')
    throw Error('Wait for successful protected push CI for ' + repository + '@' + revision);
  const page = read(prefix + '/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100', cwd);
  if (!Array.isArray(page?.jobs) || page.total_count !== page.jobs.length || page.jobs.length > 100)
    throw Error('Incomplete push job evidence at ' + url);
  for (const name of requiredChecks) {
    const matches = page.jobs.filter(job => job.name === name);
    if (matches.length !== 1 || matches[0].status !== 'completed' || matches[0].conclusion !== 'success' ||
        matches[0].head_sha !== revision || matches[0].run_id !== run.id)
      throw Error('Required job ' + name + ' did not pass at ' + url);
  }
  const current = latest();
  if (!isProtectedPushRun(current, repository, owner.workflow, revision) || current.status !== 'completed' ||
      current.conclusion !== 'success' || current.id !== run.id || current.run_attempt !== run.run_attempt)
    throw Error('Push run changed during verification at ' + url);
  return { revision, url, attempt: run.run_attempt, jobs: [...requiredChecks] };
}
function isProtectedPushRun(row, repository, workflow, revision) {
  return row?.event === 'push' && row.head_branch === 'main' && row.head_sha === revision &&
    row.repository?.full_name === repository && row.path === '.github/workflows/' + workflow &&
    Number.isSafeInteger(row.id) && row.id > 0 && Number.isSafeInteger(row.run_attempt) && row.run_attempt > 0 &&
    row.html_url === 'https://github.com/' + repository + '/actions/runs/' + row.id;
}
export async function waitForProtectedPushEvidence(target, read, { timeoutMs, sleep = delay, now = Date.now, signal = null }) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 600_000) throw Error('Invalid protected CI wait budget');
  const { repository, revision } = target, owner = owners.get(repository), latest = protectedRuns(target, read);
  const deadline = now() + timeoutMs;
  let stepMs = 5_000, bound = null;
  for (;;) {
    const row = latest();
    if (row) {
      if (!isProtectedPushRun(row, repository, owner.workflow, revision)) throw Error('Protected push run identity changed while waiting');
      const current = { id: row.id, attempt: row.run_attempt };
      if (bound && (bound.id !== current.id || bound.attempt !== current.attempt))
        throw Error('Protected push run or attempt changed while waiting');
      bound ??= current;
      if (row.status === 'completed') {
        if (row.conclusion !== 'success') throw Error('Protected push CI failed at ' + row.html_url);
        return verifyPushJobs(target, read, latest, row);
      }
    } else if (bound) throw Error('Bound protected push run disappeared while waiting');
    const remaining = deadline - now();
    if (timeoutMs === 0 || remaining <= 0) throw Error('Wait for successful protected push CI for ' + repository + '@' + revision);
    await sleep(Math.min(stepMs, remaining), { signal });
    stepMs = Math.min(15_000, stepMs + 5_000);
  }
}
export async function verifySkillsRefresh(read, cwd, wait = {}) {
  const branchPath = 'repos/huijoohwee/agentic-skills/branches/main', revision = read(branchPath, cwd)?.commit?.sha;
  if (!oid(revision)) throw Error('Could not read protected agentic-skills/main');
  const target = { repository: 'huijoohwee/agentic-skills', revision, requiredChecks: ['check', 'test', 'gateway-refresh'], cwd }, evidence = wait.timeoutMs > 0 ? await waitForProtectedPushEvidence(target, read, wait) : protectedPushEvidence(target, read);
  if (read(branchPath, cwd)?.commit?.sha !== revision) throw Error('Protected agentic-skills/main changed during refresh verification; retry END');
  return { revision, evidence };
}
// Development checkouts and package archives can still start a preview. Only a clean
// Git checkout can advertise its startup revision as release evidence.
export function previewRevisionHeaders(cwd) {
  try {
    const revision = git(cwd, 'rev-parse', 'HEAD');
    if (oid(revision) && !git(cwd, 'status', '--porcelain', '--untracked-files=no'))
      return { 'X-Agentic-Dev-Revision': revision };
  } catch { /* Package archives may have no Git metadata. */ }
  return {};
}
function hasDevScript(cwd) {
  try {
    const pkgPath = join(cwd, 'package.json');
    const stat = lstatSync(pkgPath, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.isSymbolicLink()) return false;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    return typeof pkg?.scripts?.dev === 'string' && pkg.scripts.dev.trim().length > 0;
  } catch { return false; }
}
async function verifyPreviewResponse(result, url, owner, cwd, revision) {
  if (result.status !== 200 || result.headers.get('x-agentic-dev-revision') !== revision) {
    await result.body?.cancel();
    throw Error('Refresh the preview at ' + url + ' to ' + revision);
  }
  let expected = execFileSync('git', ['show', revision + ':' + owner.file], { cwd, maxBuffer: 499000 });
  if (owner.publicManifest) {
    const manifest = JSON.parse(expected);
    manifest.repositories = manifest.repositories.map(({ id, label }) => ({ id, label }));
    expected = Buffer.from(JSON.stringify(manifest));
  }
  let offset = 0;
  for await (const chunk of result.body) {
    if (!expected.subarray(offset, offset + chunk.length).equals(chunk)) throw Error('Served asset differs at ' + url + owner.asset);
    offset += chunk.length;
  }
  if (offset !== expected.length) throw Error('Incomplete preview asset at ' + url + owner.asset);
  return url;
}

async function withEphemeralPreview(cwd, port, targetUrl, fn, spawnImpl = spawn) {
  const detached = process.platform !== 'win32';
  const child = spawnImpl('npm', ['run', 'dev'], {
    cwd,
    shell: false,
    detached,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  let exited = false;
  child.once('exit', () => { exited = true; });
  const stopChild = () => {
    if (detached && Number.isInteger(child.pid)) {
      try { process.kill(-child.pid, 'SIGTERM'); return; } catch {}
    }
    try { child.kill('SIGTERM'); } catch {}
  };
  try {
    const deadline = Date.now() + 10_000;
    while (!exited && Date.now() < deadline) {
      const probe = await fetch(targetUrl, { redirect: 'error', signal: AbortSignal.timeout(1500) }).catch(() => null);
      if (probe) return await fn(probe);
      await delay(250);
    }
    return null;
  } finally {
    stopChild();
  }
}
function localRuntimeJson(command, args, cwd, timeout = 120_000) {
  try { return JSON.parse(runText(command, args, cwd, timeout)); }
  catch (error) {
    const output = Buffer.isBuffer(error?.stdout) ? error.stdout.toString('utf8') : String(error?.stdout ?? '');
    if (!output.trim()) throw error;
    return JSON.parse(output.trim());
  }
}
function graphPreviewReady(state, revision, repository) {
  return state?.ready === true && state.source?.revision === revision && state.source?.repository === repository &&
    state.ports?.apex === 5173 && state.probes?.apex === 200 && state.probes?.storage === 200 && state.probes?.storageProxy === 200;
}
async function readPreview(owner, cwd, revision, repository) {
  if (owner.graph) {
    const configuredRoot = process.env.AGENTIC_GRAPH_ROOT || resolve(cwd, '../agentic-graph');
    const graphRoot = realpathSync(configuredRoot);
    const remote = git(graphRoot, 'remote', 'get-url', 'origin');
    const slug = /github\.com[/:]([^/]+\/[^/.]+)(?:\.git)?$/u.exec(remote)?.[1];
    if (slug !== repository || git(graphRoot, 'rev-parse', '--show-toplevel') !== graphRoot)
      throw Error('AGENTIC_GRAPH_ROOT must identify the canonical agentic-graph checkout');
    const runtimeArgs = ['run', '--silent', 'runtime:local:status', '--', '--json', `--repository=${graphRoot}`];
    let state = localRuntimeJson('npm', runtimeArgs, graphRoot);
    if (!graphPreviewReady(state, revision, repository)) {
      state = localRuntimeJson('npm', ['run', '--silent', 'turn:end', '--', '--json', `--repository=${graphRoot}`], graphRoot, 300_000);
    }
    if (!graphPreviewReady(state, revision, repository))
      throw Error('Graph turn:end did not produce exact-revision readiness with successful Apex, storage, and storage proxy probes');
    return 'http://127.0.0.1:5173/';
  }
  if (!owner.asset) return null;
  const port = process.env.PORT ?? owner.port;
  if (port === undefined) throw Error('Set PORT to the loopback port printed by the canonical npm run dev');
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw Error('Invalid local preview port');
  const url = 'http://127.0.0.1:' + port + '/';
  const first = await fetch(url + owner.asset, { redirect: 'error', signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (first) return verifyPreviewResponse(first, url, owner, cwd, revision);
  if (process.env.PORT === undefined && hasDevScript(cwd)) {
    const booted = await withEphemeralPreview(cwd, port, url + owner.asset,
      response => verifyPreviewResponse(response, url, owner, cwd, revision));
    if (booted) return booted;
  }
  throw Error('Start the canonical preview at ' + url);
}

export async function verifyDevRelease({ repository, revision, pr, expectedHead, requiredChecks, cwd },
    { read = github, preview = readPreview, readGit = git, timeoutMs = 0, sleep = delay, now = Date.now, signal = null } = {}) {
  const owner = owners.get(repository);
  if (!owner?.workflow || !oid(revision) || !oid(expectedHead) || !Number.isSafeInteger(pr) || pr < 1) throw Error('Invalid Dev release target');
  const pull = read('repos/' + repository + '/pulls/' + pr, cwd);
  if (!pull?.merged || pull.number !== pr || pull.head?.sha !== expectedHead || pull.base?.ref !== 'main' ||
      pull.base.repo?.full_name !== repository || !oid(pull.merge_commit_sha)) throw Error('Merged PR identity changed');
  const canonical = () => {
    if (readGit(cwd, 'branch', '--show-current') !== 'main' || readGit(cwd, 'rev-parse', 'HEAD') !== revision ||
        readGit(cwd, 'status', '--porcelain', '--untracked-files=no') ||
        read('repos/' + repository + '/branches/main', cwd)?.commit?.sha !== revision)
      throw Error('Sync the clean canonical checkout and recheck the current protected revision');
  };
  canonical();
  readGit(cwd, 'merge-base', '--is-ancestor', pull.merge_commit_sha, revision);
  const deadline = now() + timeoutMs;
  const evidence = [];
  for (const sha of new Set([pull.merge_commit_sha, revision])) {
    const target = { repository, revision: sha, requiredChecks, cwd };
    evidence.push(timeoutMs > 0
      ? await waitForProtectedPushEvidence(target, read, { timeoutMs: Math.max(0, deadline - now()), sleep, now, signal })
      : protectedPushEvidence(target, read));
  }
  const port = await preview(owner, cwd, revision, repository);
  canonical();
  return { schema: 'agentic-os/dev-release/v1', repository, pr, mergeRevision: pull.merge_commit_sha, revision, evidence, port };
}

async function runAuthorizedCloseoutOnce({ ref, expectedHead, effects, stopped = false, authorityHead = null,
  observe, promote, synchronize, integrate, verifySkills, verifySkillsOptions = null, verifyDev, verifyDevOptions = null, cleanup, release, readReceipt, saveReceipt,
  out = () => {}, onStageMetric, now = Date.now }) {
  function fail(reason, message) { throw Object.assign(new Error(message), { reason }); }
  const providerFacing = new Set(['observe', 'merge', 'sync', 'integrate', 'skills-refresh', 'dev-release', 'cleanup']);
  const measure = async (phase, operation) => {
    if (typeof onStageMetric !== 'function') return operation();
    let started;
    try { started = now(); } catch { return operation(); }
    let completed = false;
    try { const value = await operation(); completed = true; return value; }
    finally {
      try { onStageMetric({ schema: 'agentic-os/closeout-timing/v1', phase,
        elapsedMs: Math.max(0, now() - started), stageInvocations: 1,
        providerFacing: providerFacing.has(phase), completed }); } catch { /* diagnostics cannot change closeout */ }
    }
  };
  const selected = new Set(effects), completed = [];
  let devRelease, sharedSkills, lastSummary = null;
  const inspect = async () => {
    const state = await measure('observe', observe);
    if (state.ref !== ref || state.head !== expectedHead || state.reviewHead !== expectedHead)
      fail('blocked-closeout-head-drift', 'Source or review head changed; retain work and reobserve');
    return state;
  };
  const report = (state, code, nextAction) => {
    lastSummary = {
      schema: 'agentic-os/progressive-completion/v2', authority: false, event: 'summary', ref, head: expectedHead,
      selectedEffects: effects, completedEffects: completed, sourceComplete: state.sourceComplete === true,
      workspaceClosed: !state.mounted && state.cleanupSatisfied === true, deliveryState: state.deliveryState ?? 'not-required',
      ...(devRelease && { devRelease }), ...(sharedSkills && { sharedSkills }), nextAction,
    };
    out(JSON.stringify(lastSummary));
    return { code, summary: lastSummary };
  };
  let state = await inspect();
  if (state.reviewState === 'OPEN') {
    if (!selected.has('merge')) return report(state, 2, 'authorize-merge');
    const result = await measure('merge', () => promote({ expectedHead, authorityHead }));
    if (result.receipt?.state === 'auto-merge-armed') await saveReceipt('merge-request', result.receipt); else if (result.receipt && !['waiting', 'blocked'].includes(result.receipt.state)) await saveReceipt('merge', result.receipt);
    state = await inspect();
    if (result.receipt?.state === 'auto-merge-armed' && state.reviewState === 'OPEN') return report(state, 2, 'await-protected-merge');
    if (result.code !== 0 || state.reviewState === 'OPEN') return report(state, result.code || 2, 'wait-required-review-checks');
  }
  if (state.reviewState !== 'MERGED') fail('blocked-closeout-review', 'Closeout requires the exact merged review');
  completed.push('merge');
  if (!state.canonicalCurrent) {
    if (!selected.has('sync')) return report(state, 2, 'authorize-sync');
    const receipt = await measure('sync', synchronize);
    await saveReceipt('sync', receipt);
    state = await inspect();
    if (!state.canonicalCurrent) fail('blocked-closeout-sync', 'Canonical source did not reach the verified target');
  }
  completed.push('sync');
  await measure('integrate', integrate);
  state = await inspect();
  if (state.closeoutPrd && (selected.has('sync') || selected.has('cleanup'))) {
    try {
      if (!verifySkills) throw Error('Shared Skills verifier is unavailable');
      const updatedSkill = state.closeoutPrd.disposition === 'updated';
      const proof = await measure(updatedSkill ? 'skills-refresh' : 'shared-skill-disposition',
        () => verifySkills(state, verifySkillsOptions?.() ?? {}));
      await saveReceipt(proof.disposition?.kind === 'updated' ? 'skills-refresh' : 'shared-skill-disposition', proof);
      sharedSkills = { ready: true, ...proof };
    } catch (error) { sharedSkills = { ready: false, reason: error.message }; return report(state, 2, 'verify-skills-refresh'); }
  }
  if (verifyDev && (selected.has('sync') || selected.has('cleanup'))) {
    try {
      const proof = await measure('dev-release', () => verifyDev(state, verifyDevOptions?.() ?? {}));
      await saveReceipt('dev-release', proof);
      devRelease = { ready: true, ...proof };
    } catch (error) {
      devRelease = { ready: false, reason: error.message };
      return report(state, 2, 'verify-dev-release');
    }
  }
  let receipt = await readReceipt('cleanup');
  if (state.mounted || !state.cleanupSatisfied) {
    if (!selected.has('cleanup')) return report(state, 2, 'authorize-cleanup');
    if (state.mounted && !state.clean) fail('blocked-closeout-dirty', 'Preserve the dirty worktree; no cleanup was attempted');
    const result = await measure('cleanup', () => cleanup({ stopped: true }));
    if (result.code !== 0) return report(await inspect(), result.code, 'cleanup-refused');
    receipt = result.receipt;
    if (!receipt) fail('blocked-closeout-cleanup-receipt', 'Cleanup returned without its owner receipt');
    await saveReceipt('cleanup', receipt);
    state = await inspect();
  }
  if (!state.cleanupSatisfied || state.mounted) return report(state, 2, 'verify-cleanup-receipt');
  completed.push('cleanup');
  await saveReceipt('allocation', await measure('allocation-release', () => release(receipt)));
  return report(state, 0, state.deliveryState === 'pending' ? 'deploy-workflow' : null);
}

const isTransientWait = summary =>
  summary?.nextAction === 'wait-required-review-checks' ||
  (summary?.nextAction === 'verify-skills-refresh' &&
    /^Wait for successful protected push CI for huijoohwee\/agentic-skills@/u.test(summary?.sharedSkills?.reason ?? '')) ||
  (summary?.nextAction === 'verify-dev-release' &&
    /^Wait for successful protected push CI for /u.test(summary?.devRelease?.reason ?? ''));

/** Run one explicitly selected closeout through existing owners; optional timeoutMs polls transient CI waits. */
export async function runAuthorizedCloseout(options) {
  const { ref, expectedHead, effects, stopped = false, authorityHead = null, timeoutMs = 0,
    sleep = delay, now = Date.now, out = () => {}, signal = null, processTarget = process } = options ?? {};
  function fail(reason, message) { throw Object.assign(new Error(message), { reason }); }
  if (!isLaneRef(ref) || !oid(expectedHead) || !Array.isArray(effects) || effects.length === 0
    || new Set(effects).size !== effects.length || effects.some(effect => !['merge', 'sync', 'cleanup'].includes(effect))
    || effects.includes('cleanup') && !stopped || authorityHead !== null && authorityHead !== expectedHead
    || !Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 600_000)
    fail('blocked-closeout-selection', 'Select one exact head and authorized effects; cleanup requires stopped writers');
  const controller = new AbortController();
  const onSigterm = () => controller.abort('SIGTERM');
  const onSigint = () => controller.abort('SIGINT');
  const onAbort = () => controller.abort(signal?.reason ?? 'aborted');
  const throwIfInterrupted = () => {
    if (controller.signal.aborted) {
      fail('blocked-closeout-interrupted', `Closeout interrupted (${String(controller.signal.reason ?? 'aborted')}); release lock cleanly`);
    }
  };
  if (signal?.aborted) onAbort();
  else signal?.addEventListener?.('abort', onAbort, { once: true });
  processTarget?.on?.('SIGTERM', onSigterm);
  processTarget?.on?.('SIGINT', onSigint);
  try {
    throwIfInterrupted();
    if (timeoutMs === 0) {
      const single = await runAuthorizedCloseoutOnce(options);
      throwIfInterrupted();
      return single.code;
    }
    const deadline = now() + timeoutMs;
    let stepMs = 5_000;
    for (;;) {
      throwIfInterrupted();
      let bufferedSummary = null;
      const pass = await runAuthorizedCloseoutOnce({
        ...options,
        verifySkillsOptions: () => ({ timeoutMs: Math.max(0, deadline - now()), sleep, now, signal: controller.signal }),
        verifyDevOptions: () => ({ timeoutMs: Math.max(0, deadline - now()), sleep, now, signal: controller.signal }),
        out: line => {
          const parsed = JSON.parse(line);
          if (parsed?.schema === 'agentic-os/progressive-completion/v2' && parsed?.event === 'summary') bufferedSummary = line;
          else out(line);
        },
      });
      throwIfInterrupted();
      const remaining = deadline - now();
      if (pass.code === 0 || !isTransientWait(pass.summary) || remaining <= 0) {
        if (bufferedSummary) out(bufferedSummary);
        return pass.code;
      }
      await new Promise((resolveWait, rejectWait) => {
        if (controller.signal.aborted) { rejectWait(controller.signal.reason); return; }
        const onStop = () => rejectWait(controller.signal.reason);
        controller.signal.addEventListener('abort', onStop, { once: true });
        Promise.resolve(sleep(Math.min(stepMs, remaining), { signal: controller.signal }))
          .then(resolveWait, rejectWait)
          .finally(() => controller.signal.removeEventListener('abort', onStop));
      }).catch(err => {
        throwIfInterrupted();
        throw err;
      });
      stepMs = Math.min(15_000, stepMs + 5_000);
    }
  } finally {
    processTarget?.off?.('SIGTERM', onSigterm);
    processTarget?.off?.('SIGINT', onSigint);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

export const RECOVERABLE_OPERATION_LOCKS = Object.freeze(['start', 'closeout', 'worktree-cleanup', 'canonical-sync']);
const lockCanonical = v => Array.isArray(v) ? `[${v.map(lockCanonical).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${lockCanonical(v[k])}`).join(',')}}` : JSON.stringify(v);
const lockDigest = v => createHash('sha256').update(lockCanonical(v)).digest('hex');
const lockStatIdentity = s => ({
  dev: String(s.dev), ino: String(s.ino), uid: String(s.uid), mode: String(s.mode & 0o7777n),
  nlink: String(s.nlink), ctimeNs: String(s.ctimeNs), mtimeNs: String(s.mtimeNs),
});

function inspectOperationLock(root, lockName) {
  const lockFail = (code, msg) => { throw Object.assign(new Error(msg), { reason: `blocked-operation-lock-recovery-${code}` }); };
  if (!RECOVERABLE_OPERATION_LOCKS.includes(lockName)) lockFail('name', `Unsupported operation lock: ${String(lockName)}`);
  const repository = realpathSync(git(root, 'rev-parse', '--show-toplevel'));
  if (repository !== resolve(repository)) lockFail('repository-path', 'Canonical repository path must be resolved');
  const common = realpathSync(git(repository, 'rev-parse', '--path-format=absolute', '--git-common-dir'));
  const lockPath = join(common, `agentic-os-${lockName}.lock`);
  const before = lstatSync(lockPath, { bigint: true, throwIfNoEntry: false });
  if (!before) lockFail('missing', `Operation lock agentic-os-${lockName}.lock is absent; no recovery is needed`);
  if (!before.isDirectory() || before.isSymbolicLink()) lockFail('lock-type', 'Operation lock must be a direct directory');
  if (process.getuid && before.uid !== BigInt(process.getuid())) lockFail('lock-owner', 'Operation lock is owned by another OS user');
  const id = lockStatIdentity(before), handle = opendirSync(lockPath);
  let entry;
  try { entry = handle.readSync(); } finally { handle.closeSync(); }
  const after = lstatSync(lockPath, { bigint: true, throwIfNoEntry: false });
  if (!after?.isDirectory() || after.isSymbolicLink() || lockCanonical(id) !== lockCanonical(lockStatIdentity(after))) {
    lockFail('lock-race', 'Operation lock changed during observation');
  }
  if (entry) lockFail('nonempty', `Operation lock agentic-os-${lockName}.lock is non-empty; retain for inspection`);
  const body = {
    schema: 'agentic-os/operation-lock-recovery-plan/v1', lockName, repository, commonDirectory: common,
    branch: git(repository, 'symbolic-ref', '--quiet', '--short', 'HEAD'), head: git(repository, 'rev-parse', '--verify', 'HEAD'),
    lock: { path: lockPath, identity: id }, processOwnershipVerified: false, requiresOperatorStoppedAcknowledgement: true,
  };
  const planDigest = lockDigest(body);
  return Object.freeze({ ...body, planDigest, authorization: `agentic-os:operation-lock-recovery:${lockName}:${planDigest}` });
}

export function planOperationLockRecovery(root, { lockName = 'closeout' } = {}) {
  return inspectOperationLock(root, lockName);
}

export function applyOperationLockRecovery(root, { lockName = 'closeout', planDigest, authorization, stopped = false } = {}) {
  const lockFail = (code, msg) => { throw Object.assign(new Error(msg), { reason: `blocked-operation-lock-recovery-${code}` }); };
  if (stopped !== true) lockFail('stopped', 'apply requires stopped: true after all writers have stopped');
  if (!RECOVERABLE_OPERATION_LOCKS.includes(lockName)) lockFail('name', `Unsupported operation lock: ${String(lockName)}`);
  if (typeof planDigest !== 'string' || !/^[a-f0-9]{64}$/u.test(planDigest)
      || authorization !== `agentic-os:operation-lock-recovery:${lockName}:${planDigest}`) {
    lockFail('authorization', 'Exact planDigest and authorization token are required');
  }
  const repository = realpathSync(git(root, 'rev-parse', '--show-toplevel'));
  const common = realpathSync(git(repository, 'rev-parse', '--path-format=absolute', '--git-common-dir'));
  const archivePath = join(common, `.agentic-os-${lockName}-recovered-${planDigest}`);
  if (existsSync(archivePath)) {
    const markerStat = lstatSync(join(archivePath, 'recovery.json'), { bigint: true, throwIfNoEntry: false });
    if (!markerStat?.isFile() || markerStat.isSymbolicLink()) lockFail('archive', 'Recovery archive path is occupied without valid marker');
    return Object.freeze({
      schema: 'agentic-os/operation-lock-recovery-receipt/v1', lockName, status: 'already-recovered',
      planDigest, archivePath, processOwnershipVerified: false, authority: false,
    });
  }
  const current = inspectOperationLock(repository, lockName);
  if (current.planDigest !== planDigest) lockFail('stale-plan', 'Operation lock changed from the authorized plan');
  renameSync(current.lock.path, archivePath);
  const markerPath = join(archivePath, `recovery-${randomUUID()}.tmp`), finalMarker = join(archivePath, 'recovery.json');
  const fd = openSync(markerPath, 'wx', 0o600);
  try {
    writeFileSync(fd, JSON.stringify({ schema: 'agentic-os/operation-lock-recovery-marker/v1', lockName, planDigest, recoveredLockIdentity: current.lock.identity, archivePath }));
    fsyncSync(fd);
  } finally { closeSync(fd); }
  renameSync(markerPath, finalMarker);
  return Object.freeze({
    schema: 'agentic-os/operation-lock-recovery-receipt/v1', lockName, status: 'recovered',
    planDigest, recoveredLockIdentity: current.lock.identity, archivePath,
    processOwnershipVerified: false, operatorStoppedAcknowledgement: true, authority: false,
  });
}

function promotionFail(reason, message) {
  throw Object.assign(new Error(message), { reason: 'blocked-source-promotion-' + reason });
}

export function sourcePromotionChecks(checks, requiredChecks, { allowPending = false } = {}) {
  if (!Array.isArray(checks)) promotionFail('checks-unavailable', 'required check inventory is unavailable');
  const selected = [...requiredChecks].sort().map((name) => {
    const matches = checks.filter((check) => check.name === name && check.app?.slug === 'github-actions'
      && check.app?.id === 15368);
    const newest = matches.sort((a, b) => b.id - a.id)[0];
    if (!Number.isSafeInteger(newest?.id) || newest.id < 1)
      promotionFail('checks-incomplete', `required check ${name} is missing or has no exact run identity`);
    const pending = newest.conclusion === null && ['queued', 'in_progress'].includes(newest.status);
    if (newest.status !== 'completed' || newest.conclusion !== 'success') {
      if (!allowPending || !pending)
        promotionFail(pending ? 'checks-pending' : 'checks-failed',
          `required check ${name} is ${pending ? 'pending' : 'failed or missing'}`);
    }
    return { name, id: newest.id, status: newest.status, conclusion: newest.conclusion,
      startedAt: newest.started_at, completedAt: newest.completed_at ?? null };
  });
  return selected;
}

export function sourcePromotionCheckProgress(planned, observed) {
  const rank = { queued: 0, in_progress: 1, completed: 2 };
  if (!Array.isArray(planned) || !Array.isArray(observed) || planned.length !== observed.length)
    promotionFail('checks-changed', 'required check inventory changed; create a fresh plan');
  for (let index = 0; index < planned.length; index += 1) {
    const before = planned[index], after = observed[index];
    const queuedStart = before.status === 'queued' && before.startedAt === null
      && ['in_progress', 'completed'].includes(after.status) && Number.isFinite(Date.parse(after.startedAt));
    if (before.name !== after.name || before.id !== after.id
      || (before.startedAt !== after.startedAt && !queuedStart)
      || rank[before.status] === undefined || rank[after.status] === undefined
      || rank[after.status] < rank[before.status])
      promotionFail('checks-changed', 'required check run identity or progress changed; create a fresh plan');
    if (before.status === 'completed' && (before.conclusion !== after.conclusion
      || before.completedAt !== after.completedAt))
      promotionFail('checks-changed', 'completed required check evidence changed; create a fresh plan');
    if (after.status === 'completed' && after.conclusion !== 'success')
      promotionFail('checks-failed', `required check ${after.name} failed`);
  }
  return observed;
}
