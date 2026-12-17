/** Local-only bootstrap, check execution and operator handoff for the existing lane commands. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { decodeNulFields, withFileTransport } from '../src/git-tracked.mjs';
import { currentBranch, fetch as gitFetch, git, headSha, isAncestor, observeGit, publishExactRef, worktrees } from '../src/git.mjs';
import { committedLanePaths, pathsOverlap } from '../src/worktree.mjs';
import { get as getLane, putExact } from '../src/lane-records.mjs';
import { loadRepositoryTrust, REPOSITORY_PROFILE_FILENAME } from '../src/git-repository.mjs';
import { approveOrIntegrate, bindLocalRemote, candidateBinding, recordChecks } from '../src/local-provider.mjs';
import { providerPolicy } from '../src/lane-state.mjs';
import { firstProfile } from './agentic-os-profile.mjs';
import { runHookSetup } from './agentic-os-hooks.mjs';
import { flag, option } from './agentic-os-argv.mjs';

function fail(code, detail) { throw Object.assign(new Error(detail), { reason: 'blocked-local-' + code }); }

export function adopt(root, out) {
  return withFileTransport(async () => {
    const path = join(root, REPOSITORY_PROFILE_FILENAME);
    if (existsSync(path) || loadRepositoryTrust(root, { required: false })) fail('already-enrolled', 'use setup for an existing profile');
    const profile = firstProfile(root);
    if (profile.adapters.provider.id !== 'local') fail('bootstrap-provider', 'interactive adoption requires a local bare remote');
    const { directory, transport } = bindLocalRemote(root, profile);
    const base = headSha('HEAD', root), canonical = profile.canonical.localRef;
    const ready = () => base === headSha(canonical, directory) && base === headSha('HEAD', root)
      && currentBranch(root) === canonical.slice(11) && observeGit(['status', '--porcelain', '-z', '--untracked-files=normal'],
        { cwd: root, raw: true }).split('\0').every(row => !row || row === '?? node_modules/');
    if (!ready()) fail('bootstrap-base', 'start from a clean checkout at the exact remote base');
    out(JSON.stringify(profile, null, 2));
    const terminal = createInterface({ input: process.stdin, output: process.stderr });
    let answer;
    try { answer = await terminal.question('Review the profile. Enter its full profileDigest to commit it and set up this checkout: '); }
    finally { terminal.close(); }
    if (answer !== profile.profileDigest || !ready() || firstProfile(root).profileDigest !== profile.profileDigest)
      fail('bootstrap-review', 'reviewed profile or base differs');
    writeFileSync(path, JSON.stringify(profile, null, 2) + '\n', { flag: 'wx' });
    git(['add', '--', REPOSITORY_PROFILE_FILENAME], { cwd: root });
    git(['commit', '--only', '-m', 'Review and adopt the repository profile', '--', REPOSITORY_PROFILE_FILENAME], { cwd: root });
    const head = headSha('HEAD', root);
    if (headSha(head + '^', root) !== base || observeGit(['diff', '--name-only', base, head], { cwd: root }) !== REPOSITORY_PROFILE_FILENAME
      || JSON.stringify(JSON.parse(observeGit(['show', head + ':' + REPOSITORY_PROFILE_FILENAME], { cwd: root }))) !== JSON.stringify(profile))
      fail('bootstrap-drift', 'inspect retained profile commit before setup');
    publishExactRef(transport.name, canonical.slice(11), head, root, transport.fetchUrl, base);
    gitFetch(transport.name, root, transport.fetchUrl);
    return runHookSetup(root, providerPolicy(profile), profile, out, { allowTrustCreation: true });
  });
}

function offlineCheck(script, directory) {
  const args = ['--offline', '--ignore-scripts', 'run', script];
  const options = { cwd: directory, timeout: 60_000, maxBuffer: 500_000, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: directory, TMPDIR: directory, npm_config_cache: join(directory, '.npm'),
      npm_config_offline: 'true', npm_config_update_notifier: 'false', GIT_ALLOW_PROTOCOL: 'file' } };
  if (process.platform === 'darwin') {
    const policy = '(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (subpath '
      + JSON.stringify(directory) + ') (literal "/dev/null"))';
    return execFileSync('/usr/bin/sandbox-exec', ['-p', policy, '/usr/bin/env', 'npm', ...args], options);
  }
  if (process.platform === 'linux')
    return execFileSync('bwrap', ['--unshare-all', '--die-with-parent', '--ro-bind', '/', '/', '--dev', '/dev',
      '--proc', '/proc', '--bind', directory, directory, '--chdir', directory, '--', 'npm', ...args], options);
  fail('check-sandbox', 'an offline check sandbox is required to execute repository scripts');
}

function exactCheckFiles(root, head) {
  const tree = observeGit(['ls-tree', '-rlz', '--full-tree', head], { cwd: root, binary: true, maxBuffer: 256_000 });
  const rows = decodeNulFields(tree);
  if (!rows || rows.length > 512) fail('check-size', 'check snapshot exceeds 512 regular files');
  let total = 0;
  return rows.map(row => {
    const match = /^(100644|100755) blob ([a-f0-9]{40})\s+(\d+)\t([^\x00-\x1f]+)$/u.exec(row);
    if (!match || match[4].split('/').some(part => ['', '.', '..', '.git'].includes(part.toLowerCase())))
      fail('check-tree', 'check snapshot requires regular tracked files and safe paths');
    total += Number(match[3]);
    if (total > 8_000_000) fail('check-size', 'check snapshot exceeds 8 MB');
    const bytes = observeGit(['cat-file', 'blob', match[2]], { cwd: root, binary: true, maxBuffer: 8_000_000 });
    return { path: match[4], mode: match[1] === '100755' ? 0o755 : 0o644, bytes };
  });
}

export function checkCandidate(root, profile, ref, paths, base, head) {
  const { directory } = bindLocalRemote(root, profile);
  const binding = candidateBinding(profile, ref, base, head, paths);
  const lane = getLane(ref, root);
  if (lane?.baseSha !== base || committedLanePaths(head, base, root).some(file => !paths.some(path => file === path || file.startsWith(path + '/'))))
    fail('check-scope', 'candidate base or committed paths differ from the admission');
  if (profile.requiredChecks.length) {
    const snapshot = realpathSync(mkdtempSync(join(tmpdir(), 'local-check-')));
    try {
      const manifest = revision => JSON.parse(observeGit(['show', revision + ':package.json'], { cwd: root, maxBuffer: 256_000 }));
      const approved = manifest(base).scripts, candidate = manifest(head).scripts;
      const files = exactCheckFiles(root, head);
      for (const name of profile.requiredChecks) {
        if (!/^[a-zA-Z0-9][\w:.-]{0,99}$/u.test(name) || typeof approved?.[name] !== 'string'
          || !approved[name].trim() || candidate?.[name] !== approved[name]) fail('check-binding', 'unbound or changed check: ' + name);
        const work = realpathSync(mkdtempSync(join(snapshot, 'source-')));
        for (const file of files) {
          const target = join(work, file.path);
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, file.bytes, { flag: 'wx', mode: file.mode });
        }
        offlineCheck(name, work);
      }
    } catch (cause) { fail('check-failed', String(cause.message).slice(0, 2048)); }
    finally { rmSync(snapshot, { recursive: true, force: true }); }
  }
  recordChecks(directory, profile, binding);
}

/** Rebind an unpublished stopped lane or refresh a published local lane onto a disjoint current base. */
export function readmitLocalLane({ root, directory, profile, ref, head, base }) {
  const sha = value => /^[0-9a-f]{40}$/.test(value ?? '')
  if (!sha(head) || !sha(base) || !/^agent\/[a-zA-Z0-9._/-]+$/.test(ref ?? '') || observeGit(['check-ref-format', 'refs/heads/' + ref], { cwd: root, allowFail: true }) === null)
    fail('readmit-identity', 'exact lane, head and base required')
  const old = getLane(ref, root), published = old?.state === 'published', branch = profile.canonical.localRef, remoteRef = profile.canonical.remoteRef;
  const worktree = worktrees(root).find(row => row.branch === ref), remoteHead = () => headSha('refs/heads/' + ref, directory);
  const canonicalExact = () => branch === 'refs/heads/' + currentBranch(root)
    && [headSha(branch, root), headSha(remoteRef, root), headSha(branch, directory)].every(value => value === base);
  const clean = () => observeGit(['status', '--porcelain', '--untracked-files=all'], { cwd: worktree.path }) === '';
  const remoteValid = () => published ? remoteHead() === old?.head : remoteHead() === null;
  if (published && profile.adapters?.provider?.id !== 'local' || !canonicalExact() || !old || !['active', 'published'].includes(old.state)
    || old.pr !== null || old.base !== remoteRef || !sha(old.baseSha) || !old.writePaths?.length || old.handoff
    || published && !sha(old.head) || !published && old.head != null && old.head !== old.baseSha
    || !worktree || worktree.path !== old.worktree || worktree.locked || worktree.prunable
    || currentBranch(worktree.path) !== ref || headSha('HEAD', worktree.path) !== head || !remoteValid() || !clean())
    fail('readmit-state', 'canonical, published head or stopped lane identity differs');
  if (base === old.baseSha || !isAncestor(old.baseSha, base, root) || !isAncestor(base, head, root)
    || published && !isAncestor(old.head, head, root)) fail('readmit-ancestry', 'candidate lost a prior or current protected ancestor');
  const covers = path => old.writePaths.some(scope => path === scope || path.startsWith(scope + '/'));
  const advanced = committedLanePaths(base, old.baseSha, root), candidate = committedLanePaths(head, base, root);
  if (!candidate.length || candidate.some(path => !covers(path))
    || advanced.some(path => old.writePaths.some(scope => pathsOverlap(path, scope))))
    fail('readmit-scope', 'candidate paths must stay reserved and disjoint from the protected advance');
  if (!canonicalExact() || currentBranch(worktree.path) !== ref || headSha('HEAD', worktree.path) !== head
    || !remoteValid() || !clean() || JSON.stringify(getLane(ref, root)) !== JSON.stringify(old))
    fail('readmit-drift', 'source, published head or lane record changed before base refresh');
  putExact(published ? { ...old, baseSha: base } : { ...old, baseSha: base, ...(old.head == null ? {} : { head: base }) }, old, root);
  return { state: published ? 'refreshed' : 'readmitted', ref, priorBase: old.baseSha,
    ...(published ? { publishedHead: old.head } : {}), base, head, paths: candidate, authority: false };
}

export function runLocal({ root, command, argv, profile, out, projectCache }, dispatch) {
  const { directory, transport } = bindLocalRemote(root, profile);
  return withFileTransport(async () => {
    if (command === 'local-readmit') {
      if (!flag(argv, 'stopped')) fail('readmit-stop', 'stop writers before readmission')
      out(JSON.stringify(readmitLocalLane({ root, directory, profile, ref: option(argv, 'ref'),
        head: option(argv, 'expected-head'), base: option(argv, 'expected-base') })))
      return 0
    }
    const complete = command === 'release-common' && argv[0] === 'complete' && argv.length === 2;
    const localEnd = command === 'release-common' && argv[0] === 'complete-adlc' && flag(argv, 'apply');
    if (['approve', 'integrate'].includes(command) || complete) {
      const ref = option(argv, 'ref'), lane = getLane(ref, root), head = complete ? lane?.head : option(argv, 'expected-head');
      const receipt = await approveOrIntegrate({ root, profile, ref, lane, head, approval: command === 'approve',
        integrate: command !== 'approve' || flag(argv, 'integrate') });
      if (receipt.state === 'integrated') projectCache({ ref, head, state: 'integrated' }, root);
      out(JSON.stringify(receipt));
      return 0;
    }
    if (localEnd) return dispatch();
    if (command === 'start' || command === 'release-common' && argv[0] === 'start') {
      if (worktrees(root)[0]?.path !== root || !option(argv, 'write')) fail('admission', 'start in the primary checkout with declared write paths');
    }
    if (command === 'completion' && argv[0] === 'status'
      || ['setup', 'guard-install', 'git-configure', 'start', 'land', 'status', 'doctor', 'finish', 'reap', 'canonical-sync'].includes(command)
      || command === 'release-common' && ['start', 'publish', 'finish'].includes(argv[0])) return dispatch();
    fail('operation', 'unsupported operation for the local provider: ' + command);
  }, { url: transport.fetchUrl, directory });
}
