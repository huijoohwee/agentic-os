import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { TextDecoder } from 'node:util';
import { createRequire } from 'node:module';
const sourceHarness = createRequire(import.meta.url)('../package.json').referenceImplementation?.harness;
import { readBoundedFile } from '../src/catalog-input.mjs';
import { currentBranch, git, headSha, worktrees } from '../src/git.mjs';
import { isLaneRef } from '../src/lane-id.mjs';
import * as laneRecords from '../src/lane-records.mjs';

const UTF8 = new TextDecoder('utf-8', { fatal: true });
// First protected runtime with mandatory exact-head review for source and Dev candidates.
const REVIEW_RUNTIME = Object.freeze({
  revision: '3f0529c0a5a9c4cae69974ba3d9c1e5590767f4c',
  integrity: 'sha512-+pwWARrFTFampoAu0ansRgEsYyd2HJsHXNAXYYdBLBCgmLLFWuSV2qp9pZBKE/GQl4eOaeEfnGGL+YYCgvTdMQ==',
});
const CONSUMER_RELEASE_SCRIPTS = Object.freeze({
  doctor: 'agentic-os doctor',
  lane: 'agentic-os start',
  land: 'agentic-os land',
  successor: 'agentic-os successor',
  'release:common': 'agentic-os release-common',
  'sync:canonical': 'agentic-os canonical-sync',
});

export function providerKind(profile) {
  const selected = profile?.adapters.provider;
  if (selected === null || selected === undefined) return 'none';
  return selected.version === '1' && ['local', 'github'].includes(selected.id) ? selected.id : 'unsupported';
}

function yamlScalar(raw) {
  const trimmed = raw.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))) return trimmed.slice(1, -1);
  return trimmed.replace(/\s+#.*$/u, '').trim();
}

function workflowJobNames(source) {
  const names = new Set();
  let inJobs = false, job = null;
  const finishJob = () => {
    if (job) names.add(job.name ?? job.id);
    job = null;
  };
  for (const line of source.split(/\r?\n/u)) {
    if (!inJobs) {
      if (/^jobs:\s*(?:#.*)?$/u.test(line)) inJobs = true;
      continue;
    }
    if (/^\S/u.test(line)) {
      finishJob();
      inJobs = false;
      continue;
    }
    const id = /^  ([A-Za-z0-9_-]+):\s*(?:#.*)?$/u.exec(line)?.[1];
    if (id) {
      finishJob();
      job = { id, name: null };
      continue;
    }
    const name = /^    name:\s*(.+?)\s*$/u.exec(line)?.[1];
    if (job && name) job.name = yamlScalar(name);
  }
  finishJob();
  return names;
}

function packageScriptMap(root) {
  const path = resolve(root, 'package.json');
  const metadata = lstatSync(path, { throwIfNoEntry: false });
  if (!metadata) return { state: 'missing', scripts: null };
  if (!metadata.isFile() || metadata.isSymbolicLink() || realpathSync(path) !== path)
    return { state: 'invalid-file', scripts: null };
  let manifest;
  try {
    manifest = JSON.parse(UTF8.decode(readBoundedFile(path, 256 * 1024, 'package manifest', {
      expectedIdentity: { dev: metadata.dev, ino: metadata.ino }, expectedPath: path,
    })));
  } catch {
    return { state: 'invalid-json', scripts: null };
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
    return { state: 'invalid-json', scripts: null };
  if (!manifest.scripts || typeof manifest.scripts !== 'object' || Array.isArray(manifest.scripts))
    return { state: 'missing-scripts', scripts: null, manifest };
  return { state: 'present', scripts: manifest.scripts, manifest };
}

function workflowCheckBindings(root) {
  const directory = resolve(root, '.github', 'workflows');
  const metadata = lstatSync(directory, { throwIfNoEntry: false });
  if (!metadata) return { state: 'missing-directory', jobNames: [], actionRevisions: [], actionRefs: [] };
  if (!metadata.isDirectory() || metadata.isSymbolicLink() || realpathSync(directory) !== directory)
    return { state: 'invalid-directory', jobNames: [], actionRevisions: [], actionRefs: [] };
  const entries = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.ya?ml$/u.test(entry.name))
    .sort((left, right) => left.name.localeCompare(right.name));
  if (entries.length === 0) return { state: 'missing-workflows', jobNames: [], actionRevisions: [], actionRefs: [] };
  const jobNames = new Set(), actionRefs = [];
  const actionRevisions = () => [...new Set(actionRefs.filter((revision) => /^[a-f\d]{40}$/u.test(revision)))];
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    const file = lstatSync(path, { throwIfNoEntry: false });
    if (!file || !file.isFile() || file.isSymbolicLink() || realpathSync(path) !== path)
      return { state: 'invalid-workflow', jobNames: [...jobNames].sort(), actionRevisions: actionRevisions(), actionRefs };
    let source;
    try {
      source = UTF8.decode(readBoundedFile(path, 256 * 1024, 'workflow file', {
        expectedIdentity: { dev: file.dev, ino: file.ino }, expectedPath: path,
      }));
    } catch {
      return { state: 'invalid-workflow', jobNames: [...jobNames].sort(), actionRevisions: actionRevisions(), actionRefs };
    }
    for (const name of workflowJobNames(source)) jobNames.add(name);
    for (const match of source.matchAll(/^[ \t]*(?:-[ \t]*)?uses:[ \t]*(?:(['"])([^'"\r\n]+)\1|([^ \t#\r\n]+))[ \t]*(?:#.*)?$/gmu)) {
      const value = match[2] ?? match[3];
      const action = value.match(/^([\w.-]+\/[\w.-]+)\/\.github\/actions\/owner-reuse@([^ \t#]+)$/u);
      if (action?.[1] === sourceHarness) actionRefs.push(action[2]);
    }
  }
  return { state: 'present', jobNames: [...jobNames].sort(), actionRevisions: actionRevisions(), actionRefs };
}

function packageAosRevision(spec) {
  const base = `https://codeload.github.com/${sourceHarness}/tar.gz/`;
  const prefix = [base, `github:${sourceHarness}#`]
    .find((item) => typeof spec === 'string' && spec.startsWith(item));
  const revision = prefix ? spec.slice(prefix.length) : null;
  return /^[a-f\d]{40}$/u.test(revision ?? '') ? revision : null;
}

export function consumerReleaseEnforcementFindings(root, profile, policy,
  { expectedAosRevision, requireAosRevision = false, protectedScripts = null } = {}) {
  if (!sourceHarness || !profile?.repository?.startsWith('github.com/')
    || profile.repository === `github.com/${sourceHarness}`) return [];
  const releaseWorkflows = workflowCheckBindings(root);
  const actionRefs = [...new Set(releaseWorkflows.actionRefs)];
  const actionRevisions = [...new Set(releaseWorkflows.actionRevisions)];
  const scripts = packageScriptMap(root);
  const spec = scripts.manifest?.devDependencies?.['agentic-os'] ?? null;
  const requiredAosRevision = expectedAosRevision
    ?? (actionRevisions.length === 1 ? actionRevisions[0] : packageAosRevision(spec));
  const enforceAosPin = expectedAosRevision !== undefined || requireAosRevision
    || actionRefs.length > 0 || Boolean(spec);
  const findings = [];
  const kind = providerKind(profile);
  findings.push({
    id: 'consumer-provider-adapter',
    ok: kind === 'github',
    detail: kind === 'github'
      ? 'GitHub consumer profile binds a supported provider adapter'
      : kind === 'none'
        ? 'GitHub consumer profile omits its provider adapter'
        : 'GitHub consumer profile selects an unsupported provider adapter',
    remedy: kind === 'github' ? null : 'set adapters.provider to github/1 in the committed repository profile',
  });
  findings.push({
    id: 'consumer-protected-integration',
    ok: policy.pullRequestRequired === true,
    detail: policy.pullRequestRequired === true
      ? 'protected pull-request integration is selected'
      : 'protected pull-request integration is not selected',
    remedy: policy.pullRequestRequired === true ? null
      : 'add protected-integration:pull-request to the committed profile capabilities',
  });
  findings.push({
    id: 'consumer-required-checks',
    ok: profile.requiredChecks.length > 0,
    detail: profile.requiredChecks.length > 0
      ? `required checks declared: ${profile.requiredChecks.join(', ')}`
      : 'no required checks are declared for this GitHub consumer profile',
    remedy: profile.requiredChecks.length > 0 ? null
      : 'declare at least one required check and bind it to a repository workflow job',
  });
  if (profile.requiredChecks.length > 0) {
    const workflows = workflowCheckBindings(root);
    const missingChecks = profile.requiredChecks.filter((check) => !workflows.jobNames.includes(check));
    findings.push({
      id: 'consumer-required-check-bindings',
      ok: workflows.state === 'present' && missingChecks.length === 0,
      detail: workflows.state !== 'present'
        ? workflows.state === 'missing-directory'
          ? '.github/workflows is missing'
          : workflows.state === 'missing-workflows'
            ? 'no workflow files declare required check jobs'
            : 'workflow files are unavailable or invalid'
        : missingChecks.length === 0
          ? `workflow jobs cover required checks: ${profile.requiredChecks.join(', ')}`
          : `workflow jobs do not declare: ${missingChecks.join(', ')}`,
      remedy: workflows.state === 'present' && missingChecks.length === 0 ? null
        : 'create repository workflow jobs whose exact job names match every declared required check',
    });
  }
  if (enforceAosPin) {
    const actionPinned = /^[a-f\d]{40}$/u.test(requiredAosRevision ?? '')
      && releaseWorkflows.state === 'present'
      && actionRefs.length > 0
      && actionRefs.every((revision) => revision === requiredAosRevision);
    findings.push({
      id: 'consumer-release-enforcement-action',
      ok: actionPinned,
      detail: actionPinned
        ? `shared release enforcement action is pinned to ${requiredAosRevision}`
        : actionRefs.length === 0
          ? 'no SHA-pinned shared release enforcement action is bound in consumer workflows'
          : actionRefs.some((revision) => !/^[a-f\d]{40}$/u.test(revision))
            ? `shared release enforcement actions are not full SHA pins: ${actionRefs.join(', ')}`
            : actionRevisions.length !== 1 && expectedAosRevision === undefined
              ? `shared release enforcement actions do not resolve to one revision: ${actionRevisions.join(', ')}`
              : `shared release enforcement actions use ${actionRefs.join(', ')}`,
      remedy: actionPinned ? null
        : requiredAosRevision
          ? `pin every owner-reuse action to ${requiredAosRevision} in a required workflow`
          : 'pin every owner-reuse action to one exact AOS commit in a required workflow',
    });
  }
  const worktreePolicy = profile.cleanup?.worktreeProjection;
  const cleanupCapability = worktreePolicy === 'remove-clean'
    ? 'remove-clean-worktree-cleanup-opt-in'
    : worktreePolicy === 'quarantine' ? 'quarantine-worktree-cleanup-opt-in' : null;
  const cleanupSelected = cleanupCapability !== null
    && profile.cleanup?.worktreeRegistration === worktreePolicy
    && profile.capabilities?.includes(cleanupCapability);
  findings.push({
    id: 'consumer-cleanup-policy',
    ok: cleanupSelected,
    detail: cleanupSelected
      ? worktreePolicy === 'quarantine'
        ? 'clean worktrees are quarantined on closeout'
        : 'clean worktrees are removed on closeout'
      : 'select a supported worktree cleanup policy and its matching opt-in',
    remedy: cleanupSelected ? null
      : 'set matching cleanup.worktreeProjection and cleanup.worktreeRegistration with the matching cleanup capability',
  });
  if (scripts.state !== 'present') {
    findings.push({
      id: 'consumer-release-scripts',
      ok: false,
      detail: scripts.state === 'missing'
        ? 'package.json is missing'
        : scripts.state === 'missing-scripts'
          ? 'package.json has no scripts section'
          : 'package.json is unavailable or invalid',
      remedy: 'add package.json scripts for doctor, lane, land, successor, release:common, and sync:canonical',
    });
    return findings;
  }
  for (const [name, expected] of Object.entries(CONSUMER_RELEASE_SCRIPTS)) {
    const actual = scripts.scripts[name] ?? null;
    findings.push({
      id: `consumer-script-${name}`,
      ok: actual === expected,
      detail: actual === expected
        ? `${name} maps to ${expected}`
        : actual === null
          ? `${name} is missing`
          : `${name} maps to ${actual}`,
      remedy: actual === expected ? null : `set ${name} to ${expected} in package.json`,
    });
  }
  if (protectedScripts && ['end', 'finish'].some(name => scripts.scripts[name] !== protectedScripts[name])) {
    const ok = scripts.scripts.end === 'agentic-os release-common complete-adlc --apply'
      && scripts.scripts.finish === undefined;
    findings.push({
      id: 'consumer-script-end',
      ok,
      detail: ok ? 'one canonical END script' : 'the END scripts diverge from the canonical command',
      remedy: ok ? null : 'set end to agentic-os release-common complete-adlc --apply and remove finish',
    });
  }
  if (enforceAosPin) {
    const base = `https://codeload.github.com/${sourceHarness}/tar.gz/`;
    const prefix = [base, `github:${sourceHarness}#`].find(item => typeof spec === 'string' && spec.startsWith(item));
    const revision = prefix ? spec.slice(prefix.length) : null;
    const pin = /^[a-f\d]{40}$/u.test(revision ?? '') ? revision : null;
    const archive = pin ? base + pin : null;
    let lock = null;
    const lockPath = resolve(root, 'package-lock.json'), lockFile = lstatSync(lockPath, { throwIfNoEntry: false });
    if (lockFile?.isFile() && !lockFile.isSymbolicLink() && realpathSync(lockPath) === lockPath) {
      try {
        lock = JSON.parse(UTF8.decode(readBoundedFile(lockPath, 2 * 1024 * 1024, 'package lock', {
          expectedIdentity: { dev: lockFile.dev, ino: lockFile.ino }, expectedPath: lockPath,
        })));
      } catch { lock = null; }
    }
    const lockedSpec = lock?.packages?.['']?.devDependencies?.['agentic-os'] ?? null;
    const resolved = lock?.packages?.['node_modules/agentic-os']?.resolved ?? null;
    const integrity = lock?.packages?.['node_modules/agentic-os']?.integrity ?? null;
    const resolvedPins = pin ? [archive,
      `git+ssh://git@github.com/${sourceHarness}.git#${pin}`,
      `git+https://github.com/${sourceHarness}.git#${pin}`] : [];
    const packagePinned = Boolean(pin && lockedSpec === spec && resolvedPins.includes(resolved)
      && /^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity ?? ''));
    findings.push({
      id: 'consumer-os-package-pin',
      ok: packagePinned,
      detail: packagePinned
        ? `agentic-os package and lockfile are pinned to ${pin}`
        : 'agentic-os devDependency or package-lock.json lacks a matching full commit pin and integrity',
      remedy: packagePinned ? null
        : 'pin devDependency agentic-os and its package-lock entry to the same full Git commit with SHA-512 integrity',
    });
    const supportsReview = packagePinned && (pin === requiredAosRevision
      || (pin === REVIEW_RUNTIME.revision && integrity === REVIEW_RUNTIME.integrity));
    findings.push({
      id: 'consumer-exact-head-review',
      ok: supportsReview,
      detail: supportsReview ? 'locked runtime supports exact-head review'
        : 'locked runtime has no verified exact-head review capability',
      remedy: supportsReview ? null : 'install the runtime from the executing owner-reuse revision or the qualified review runtime',
    });
  }
  return findings;
}

const CONSUMER_LIFECYCLE_EFFECTS = new Set(['start', 'land', 'finish', 'successor', 'canonical-sync', 'publish',
  'complete', 'complete-adlc', 'close', 'retire-empty-active', 'allocation-release', 'rebind',
  'promote', 'scope-release']);
const PIN_FINDINGS = new Set(['consumer-release-enforcement-action', 'consumer-os-package-pin',
  'consumer-exact-head-review']);
function refreshReservation(argv) {
  const write = argv.find((value) => value.startsWith('--write='))?.slice(8);
  if (!write) return false;
  const paths = write.split(',').map((path) => path.trim());
  return ['package.json', 'package-lock.json', '.github/workflows']
    .every((target) => paths.some((path) => path === target || target.startsWith(`${path}/`)));
}
export function exactConsumerCompatibilityCandidate(root, command, argv) {
  const action = command === 'release-common' ? argv[0] : command;
  if (command !== 'release-common' || !['complete', 'complete-adlc'].includes(action) || !argv.includes('--apply')) return null;
  const value = name => argv.find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
  const ref = value('ref'), head = value('expected-head'), authorityHead = value('authority-head');
  if (!isLaneRef(ref) || !/^[a-f\d]{40}$/u.test(head ?? '') || authorityHead !== head) return null;
  const record = laneRecords.get(ref, root), registration = worktrees(root).find(row => row.branch === ref
    && row.path === record?.worktree);
  if (record?.state !== 'published' || record.head !== head || !registration) return null;
  try {
    if (realpathSync(registration.path) !== registration.path || currentBranch(registration.path) !== ref
        || headSha('HEAD', registration.path) !== head
        || git(['status', '--porcelain', '--untracked-files=all'], { cwd: registration.path })) return null;
  } catch {
    return null;
  }
  return { ref, root: registration.path, head, expectedHead: head, authorityHead };
}
export function consumerReleaseCompatibilityGate(root, profile, policy, command, argv, emit = () => {},
  { exactCandidate = null } = {}) {
  const action = command === 'release-common' ? argv[0] : command;
  if (!CONSUMER_LIFECYCLE_EFFECTS.has(action)) return null;
  const optedIn = Boolean(packageScriptMap(root).manifest?.devDependencies?.['agentic-os'])
    || workflowCheckBindings(root).actionRefs.length > 0;
  if (!optedIn) return null;
  const refresh = action === 'start' && refreshReservation(argv);
  const findings = consumerReleaseEnforcementFindings(root, profile, policy, {
    requireAosRevision: !refresh,
  })
    .filter(({ id }) => PIN_FINDINGS.has(id));
  let failures = findings.filter(({ ok }) => !ok);
  const pinRefresh = refresh && failures.length > 0
    && failures.every(({ id }) => PIN_FINDINGS.has(id));
  if (pinRefresh) {
    emit('consumer compatibility refresh scope reserved; LAND and END remain blocked until the local contract passes');
    return { ok: true, pinRefresh: true };
  }
  exactCandidate ??= exactConsumerCompatibilityCandidate(root, command, argv);
  const exactApproval = /^[a-f\d]{40}$/u.test(exactCandidate?.head ?? '')
    && exactCandidate.head === exactCandidate.expectedHead
    && exactCandidate.head === exactCandidate.authorityHead
    && typeof exactCandidate.root === 'string' && exactCandidate.root !== root;
  if (exactApproval) {
    failures = consumerReleaseEnforcementFindings(exactCandidate.root, profile, policy, { requireAosRevision: true })
      .filter(({ id, ok }) => PIN_FINDINGS.has(id) && !ok);
    if (failures.length === 0) {
      emit(`consumer compatibility checked against exact approved candidate ${exactCandidate.ref} @ ${exactCandidate.head}`);
      return { ok: true, pinRefresh: false, candidateHead: exactCandidate.head };
    }
  }
  if (failures.length === 0) return { ok: true, pinRefresh: false };
  throw Object.assign(new Error(failures.map(({ id, detail, remedy }) =>
    `${id}: ${detail}${remedy ? `; fix: ${remedy}` : ''}`).join('\n')),
  { reason: 'blocked-consumer-release-compatibility' });
}
