/**
 * Compute a candidate's autonomy class from its write set.
 *
 * The candidate never declares its own class. Mixed changes resolve upward,
 * and authority-controlling changes always require promotion outside a
 * standing grant. No clock, network, provider, repository name, or model call
 * participates in the decision.
 */

import { observeGit } from './git.mjs';
import { canonicalJson } from './governance.mjs';

export const AUTONOMY_CLASS_SCHEMA = 'agentic-os/autonomy-class/v1';
export const CLASS_DOCS_ONLY = 'docs-only';
export const CLASS_TEST_ONLY = 'test-only';
export const CLASS_ADDITIVE_CONTRACT = 'additive-contract';
export const CLASS_BEHAVIORAL = 'behavioral';
export const CLASS_AUTHORITY_CONTROLLING = 'authority-controlling';

export const CLASS_ORDER = Object.freeze([
  CLASS_DOCS_ONLY, CLASS_TEST_ONLY, CLASS_ADDITIVE_CONTRACT, CLASS_BEHAVIORAL, CLASS_AUTHORITY_CONTROLLING,
]);
export const ESCALATING_CLASSES = Object.freeze([CLASS_AUTHORITY_CONTROLLING]);
/** Executable agentic-os surfaces that can widen who may write, land, or retire. */
export const AGENTIC_OS_AUTHORITY_PATHS = Object.freeze([
  '.agentic-os.json', '.agentic-os-flight.json', '.gitattributes', '.gitignore', 'AGENTS.md', 'package.json',
  'bin/agentic-os-auxiliary.mjs', 'bin/agentic-os-authority.mjs', 'bin/agentic-os-transition.mjs',
  'bin/agentic-os-argv.mjs', 'bin/agentic-os-config.mjs', 'bin/agentic-os-completion-close.mjs',
  'bin/agentic-os-doc-budget.mjs', 'bin/agentic-os-filter-compare.mjs', 'bin/agentic-os-filter-materialize.mjs',
  'bin/agentic-os-hooks.mjs', 'bin/agentic-os-report.mjs', 'bin/agentic-os.mjs', 'bin/agentic-os-mcp.mjs',
  'bin/agentic-os-module-budget.mjs', 'catalog/invocation.json', 'src/autonomy-class.mjs', 'src/authority-record.mjs',
  'src/canonical-recovery.mjs', 'src/canonical-staging.mjs', 'src/canonical-sync.mjs', 'src/canonical-resources.mjs',
  'src/catalog-input.mjs', 'src/cleanup.mjs', 'src/cleanup-manifest.mjs', 'src/cleanup-quarantine.mjs',
  'src/cleanup-records.mjs', 'src/completion.mjs', 'src/file-integrity.mjs', 'src/git.mjs', 'src/git-repository.mjs',
  'src/git-tracked.mjs', 'src/governance.mjs', 'src/guard-main.mjs', 'bin/agentic-os-hook-runtime.mjs',
  'bin/agentic-os-invocation.mjs', 'src/invocation.mjs', 'src/lane-id.mjs', 'src/lane-records.mjs',
  'src/lane-state.mjs', 'src/mcp-server.mjs', 'src/mcp-stdio.mjs', 'src/patch-identity.mjs',
  'src/protected-workflows.mjs', 'src/queue.mjs', 'src/quarantine.mjs', 'src/readiness-proof.mjs',
  'src/github-provider.mjs', 'src/github-authority.mjs', 'src/github-authority-issuer.mjs',
  'src/github-authority-operation.mjs', 'src/github-authority-client.mjs', 'src/github-transition-client.mjs',
  'src/github-transition-authority.mjs', 'src/github-transition-policy.mjs', 'src/github-transition-proof.mjs',
  'src/github-transition-provider.mjs', 'src/recovery-candidate.mjs', 'src/recovery-inventory.mjs', 'src/worktree.mjs',
]);

/** Common authority surfaces; embeddings may add code-owned patterns. */
export const AUTHORITY_PATTERNS = Object.freeze([
  /^docs\/(?:adlc-runtime-rules|budgets|collaboration-runtime-contract|conflict-resolution|deploy|governance|lane|lifecycle-completion|merge-queue|production-core-runtime-release|release-workflow|rollback|start-workflow)\.md$/iu,
  /^guides\/(?:AUTONOMOUS-GOAL-PURSUIT|CONSUMER-RELEASE-ENFORCEMENT|DEPLOY-WORKFLOW|REVIEW-PREVIEW|SYSTEM-PROMPT-RUNTIME)\.md$/u,
  /^\.githooks\//u,
  /^\.github\/(?:actions|workflows)\//u,
  /^\.circleci\//u,
  /^\.buildkite\//u,
  /^\.gitlab-ci\.ya?ml$/u,
  /^azure-pipelines\.ya?ml$/u,
  /^(?:(?:\.github\/)?CODEOWNERS|(?:.*\/)?AGENTS\.md|\.agentic-os\/autonomous-merge)$/u,
  /^(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock)$/u,
  /^(?:bin|lib|scripts|src|tools)\/.*(?:guard|authority|authorization|lease|admission|queue|release|publish|deploy|policy).*$/u,
  /(?:^|\/)(?:credentials|secrets)(?:\.|\/|$)/u,
]);

const DOCS_PATTERNS = Object.freeze([/\.md$/u, /^llms\.txt$/u]);
const TEST_PATTERNS = Object.freeze([/(?:^|\/)__tests__\//u, /\.(?:test|spec)\.[cm]?[jt]sx?$/u, /^fixtures\//u]);
const STATUS_PATTERN = /^(?:[AMDTUXB]|[RC](?:100|0[0-9]{2}))$/u;

function normalizePath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\0')) {
    throw new TypeError('write-set path must be a non-empty NUL-free string');
  }
  const candidate = value.startsWith('./') ? value.slice(2) : value;
  if (!candidate || candidate.startsWith('/') || candidate.split('/').includes('..')) {
    throw new TypeError('write-set path must be repository-relative');
  }
  return candidate;
}

function authorityPatterns(options) {
  const additional = options.additionalAuthorityPatterns ?? [];
  if (
    !Array.isArray(additional)
    || additional.some((pattern) => !(pattern instanceof RegExp) || pattern.global || pattern.sticky)
  ) {
    throw new TypeError('additional authority patterns must be regular expressions');
  }
  return [...AUTHORITY_PATTERNS, ...additional];
}

export function classifyPath(relativePath, options = {}) {
  const candidate = normalizePath(relativePath);
  if (
    AGENTIC_OS_AUTHORITY_PATHS.includes(candidate)
    || authorityPatterns(options).some((pattern) => pattern.test(candidate))
  ) {
    return CLASS_AUTHORITY_CONTROLLING;
  }
  if (TEST_PATTERNS.some((pattern) => pattern.test(candidate))) return CLASS_TEST_ONLY;
  if (DOCS_PATTERNS.some((pattern) => pattern.test(candidate))) return CLASS_DOCS_ONLY;
  return null;
}

function classForEndpoint(path, added, options) {
  const classified = classifyPath(path, options);
  if (classified === CLASS_TEST_ONLY && !added) return CLASS_AUTHORITY_CONTROLLING;
  return classified ?? (added ? CLASS_ADDITIVE_CONTRACT : CLASS_BEHAVIORAL);
}

function strongerClass(left, right) {
  return CLASS_ORDER.indexOf(left) >= CLASS_ORDER.indexOf(right) ? left : right;
}

function normalizeEntry(entry, options) {
  const value = typeof entry === 'string' ? { path: entry, added: false } : entry;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('write-set entry must be a path string or object');
  }
  const path = normalizePath(value.path);
  const previousPath = value.previousPath === undefined
    ? null
    : normalizePath(value.previousPath);
  const added = value.added === true;
  let derived = classForEndpoint(path, added, options);
  if (previousPath !== null) {
    derived = strongerClass(derived, classForEndpoint(previousPath, false, options));
  }
  return Object.freeze({
    path,
    ...(previousPath === null ? {} : { previousPath }),
    ...(value.status === undefined ? {} : { status: value.status }),
    added,
    class: derived,
  });
}

export function classifyWriteSet(entries, options = {}) {
  if (!Array.isArray(entries)) throw new TypeError('write set must be an array');
  const paths = Object.freeze(entries.map((entry) => normalizeEntry(entry, options)));
  const highest = paths.reduce(
    (rank, entry) => Math.max(rank, CLASS_ORDER.indexOf(entry.class)),
    -1,
  );
  const derived = highest < 0 ? CLASS_DOCS_ONLY : CLASS_ORDER[highest];
  const escalatingPaths = [];
  for (const entry of paths) {
    const candidates = [
      ...(entry.previousPath ? [{ path: entry.previousPath, added: false }] : []),
      { path: entry.path, added: entry.added },
    ];
    for (const candidate of candidates) {
      if (classForEndpoint(candidate.path, candidate.added, options) === CLASS_AUTHORITY_CONTROLLING)
        escalatingPaths.push(candidate.path);
    }
  }
  return Object.freeze({
    schema: AUTONOMY_CLASS_SCHEMA,
    class: derived,
    escalates: ESCALATING_CLASSES.includes(derived),
    paths,
    escalatingPaths: Object.freeze([...new Set(escalatingPaths)]),
  });
}

export function coversClass({ grantCeiling, derivedClass }) {
  const ceiling = CLASS_ORDER.indexOf(grantCeiling);
  const derived = CLASS_ORDER.indexOf(derivedClass);
  if (ceiling < 0 || derived < 0 || ESCALATING_CLASSES.includes(derivedClass)) return false;
  return derived <= ceiling;
}

function textOf(raw) {
  if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) return Buffer.from(raw).toString('utf8');
  if (typeof raw === 'string') return raw;
  throw new TypeError('git name-status output must be bytes or text');
}

/** Parse `git diff --name-status -z` without splitting paths on whitespace. */
export function parseNameStatusZ(raw) {
  const text = textOf(raw);
  if (text === '') return Object.freeze([]);
  if (!text.endsWith('\0')) throw new Error('git name-status output is not NUL-terminated');
  const fields = text.split('\0');
  fields.pop();
  const entries = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++];
    if (!STATUS_PATTERN.test(status)) throw new Error(`invalid git name-status code: ${status}`);
    const paired = status.startsWith('R') || status.startsWith('C');
    const previousPath = paired ? fields[index++] : null;
    const path = fields[index++];
    if (path === undefined || (paired && previousPath === undefined)) {
      throw new Error(`incomplete git name-status record: ${status}`);
    }
    const normalizedPrevious = paired ? normalizePath(previousPath) : null;
    entries.push(Object.freeze({
      path: normalizePath(path),
      ...(status.startsWith('R') ? { previousPath: normalizedPrevious } : {}),
      status,
      added: status === 'A' || status.startsWith('C'),
    }));
  }
  return Object.freeze(entries);
}

function executeGitRaw(args, { cwd }) {
  return observeGit(args, { cwd, binary: true, maxBuffer: 64 * 1024 * 1024 });
}

function revision(value, label) {
  if (
    typeof value !== 'string'
    || value.length === 0
    || value.length > 512
    || value.startsWith('-')
    || /[\u0000-\u001f\u007f]/u.test(value)
  ) {
    throw new TypeError(`${label} must be a bounded revision, not a Git option`);
  }
  return value;
}

export function collectWriteSet({ repository, base, head, runGit = executeGitRaw }) {
  if (typeof repository !== 'string' || repository.length === 0) {
    throw new TypeError('repository must be a path');
  }
  const baseRevision = revision(base, 'base');
  const headRevision = revision(head, 'head');
  const output = runGit(
    ['diff', '--name-status', '-z', '--find-renames', `${baseRevision}...${headRevision}`, '--'],
    { cwd: repository },
  );
  return parseNameStatusZ(output);
}

const OID_40 = /^[0-9a-f]{40}$/u;
const INTEGRITY_SHA512 = /^sha512-[A-Za-z0-9+/]{86}==$/u;
const DEP_SECTIONS = Object.freeze(['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']);

function overridesTouchPackage(overrides, name) {
  if (!overrides || typeof overrides !== 'object') return false;
  return Object.entries(overrides).some(([k, v]) => k === name || k.startsWith(`${name}@`)
    || k.endsWith(`/${name}`) || overridesTouchPackage(v, name));
}

function extractPinnedRevision(spec, ownerRepo) {
  if (typeof spec !== 'string') return null;
  const slug = ownerRepo.replace(/^github\.com\//u, '');
  for (const prefix of [`https://codeload.github.com/${slug}/tar.gz/`, `github:${slug}#`,
    `git+https://github.com/${slug}.git#`, `git+ssh://git@github.com/${slug}.git#`]) {
    if (spec.startsWith(prefix)) {
      const sha = spec.slice(prefix.length);
      return OID_40.test(sha) ? sha : null;
    }
  }
  return null;
}

/** Verify consumer-only fast-forward pin bumps of enrolled fleet packages with zero authority widening. */
export function verifyEnrolledFleetPinDiff({
  repository, selfRepository = null, baseManifest, headManifest, baseLock, headLock, enrolledPackages, isProtectedMainFastForward,
} = {}) {
  const deny = (reason) => Object.freeze({ verified: false, reason, updatedPins: Object.freeze([]) });
  if (typeof repository !== 'string' || !repository || (selfRepository && repository === selfRepository))
    return deny('self-or-missing-repository');
  if (!baseManifest || !headManifest || typeof baseManifest !== 'object' || typeof headManifest !== 'object')
    return deny('invalid-manifest');
  if (baseManifest.name === 'agentic-os' || headManifest.name === 'agentic-os')
    return deny('self-or-missing-repository');
  if (!baseLock || !headLock || typeof baseLock !== 'object' || typeof headLock !== 'object')
    return deny('invalid-lockfile');
  if (!(enrolledPackages instanceof Map) || enrolledPackages.size === 0 || typeof isProtectedMainFastForward !== 'function')
    return deny('missing-fleet-bindings');
  const stripDeps = ({ dependencies: _d, devDependencies: _dv, ...rest }) => rest;
  if (canonicalJson(stripDeps(baseManifest)) !== canonicalJson(stripDeps(headManifest)))
    return deny('non-dependency-manifest-field-changed');
  for (const key of ['optionalDependencies', 'peerDependencies']) {
    if (canonicalJson(baseManifest[key] ?? {}) !== canonicalJson(headManifest[key] ?? {}))
      return deny('unsupported-dependency-section-changed');
  }
  const changed = new Map();
  for (const section of ['dependencies', 'devDependencies']) {
    const before = baseManifest[section] ?? {}, after = headManifest[section] ?? {};
    const beforeKeys = Object.keys(before).sort(), afterKeys = Object.keys(after).sort();
    if (beforeKeys.join('\0') !== afterKeys.join('\0')) return deny('dependency-keys-added-or-removed');
    for (const name of afterKeys) {
      if (before[name] === after[name]) continue;
      const owner = enrolledPackages.get(name);
      if (!owner) return deny(`unenrolled-package-changed:${name}`);
      if ([baseManifest, headManifest].some(m => overridesTouchPackage(m.overrides, name) || overridesTouchPackage(m.resolutions, name)))
        return deny(`package-override-present:${name}`);
      const oldPin = extractPinnedRevision(before[name], owner), newPin = extractPinnedRevision(after[name], owner);
      if (!oldPin || !newPin || oldPin === newPin) return deny(`non-canonical-pin:${name}`);
      if (changed.has(name)) return deny(`duplicate-section-pin:${name}`);
      changed.set(name, { package: name, owner, section, oldPin, newPin, spec: after[name] });
    }
  }
  if (changed.size === 0) return deny('no-fleet-pin-changes');
  const stripPackages = ({ packages: _p, ...rest }) => rest;
  if (canonicalJson(stripPackages(baseLock)) !== canonicalJson(stripPackages(headLock)))
    return deny('lockfile-top-level-changed');
  const basePkgs = baseLock.packages ?? {}, headPkgs = headLock.packages ?? {};
  const pkgKeys = Object.keys(headPkgs).sort();
  if (Object.keys(basePkgs).sort().join('\0') !== pkgKeys.join('\0')) return deny('lockfile-package-set-changed');
  for (const key of pkgKeys) {
    if (key === '') {
      const bRoot = basePkgs[''] ?? {}, hRoot = headPkgs[''] ?? {};
      if (canonicalJson(stripDeps(bRoot)) !== canonicalJson(stripDeps(hRoot))) return deny('lockfile-root-metadata-changed');
      for (const section of DEP_SECTIONS) {
        const bSec = bRoot[section] ?? {}, hSec = hRoot[section] ?? {};
        if (Object.keys(bSec).sort().join('\0') !== Object.keys(hSec).sort().join('\0')) return deny('lockfile-root-deps-changed');
        for (const dep of Object.keys(hSec)) {
          if (bSec[dep] !== hSec[dep] && hSec[dep] !== changed.get(dep)?.spec) return deny(`lockfile-root-mismatch:${dep}`);
        }
      }
      continue;
    }
    const prefix = 'node_modules/';
    const pkgName = key.startsWith(prefix) ? key.slice(prefix.length) : null;
    if (!pkgName || !changed.has(pkgName)) {
      if (canonicalJson(basePkgs[key]) !== canonicalJson(headPkgs[key])) return deny(`transitive-lockfile-change:${key}`);
      continue;
    }
    const entry = headPkgs[key], pin = changed.get(pkgName), slug = pin.owner.replace(/^github\.com\//u, '');
    const allowedOrigins = [`https://codeload.github.com/${slug}/tar.gz/${pin.newPin}`,
      `git+ssh://git@github.com/${slug}.git#${pin.newPin}`, `git+https://github.com/${slug}.git#${pin.newPin}`];
    if (!allowedOrigins.includes(entry?.resolved) || !INTEGRITY_SHA512.test(entry?.integrity ?? ''))
      return deny(`unverified-lockfile-entry:${pkgName}`);
    const stripVolatile = ({ resolved: _r, integrity: _i, version: _v, ...rest }) => rest;
    if (canonicalJson(stripVolatile(basePkgs[key] ?? {})) !== canonicalJson(stripVolatile(entry)))
      return deny(`lockfile-entry-metadata-changed:${pkgName}`);
  }
  const updatedPins = [];
  for (const item of changed.values()) {
    if (isProtectedMainFastForward({ owner: item.owner, oldPin: item.oldPin, newPin: item.newPin }) !== true)
      return deny(`not-protected-fast-forward:${item.package}`);
    updatedPins.push(Object.freeze({ package: item.package, owner: item.owner, oldPin: item.oldPin, newPin: item.newPin }));
  }
  return Object.freeze({ verified: true, reason: null, updatedPins: Object.freeze(updatedPins) });
}

export function classifyCandidateWriteSet(entries, options = {}) {
  const baseResult = classifyWriteSet(entries, options);
  const proof = options.fleetPinProof;
  if (!proof?.verified || !baseResult.escalates) return baseResult;
  const manifestPair = new Set(['package.json', 'package-lock.json']);
  const demotedPaths = Object.freeze(baseResult.paths.map((entry) => {
    if (!manifestPair.has(entry.path) || entry.previousPath || entry.added) return entry;
    return Object.freeze({ ...entry, class: CLASS_BEHAVIORAL });
  }));
  const escalatingPaths = demotedPaths.filter((e) => e.class === CLASS_AUTHORITY_CONTROLLING).map((e) => e.path);
  const highest = demotedPaths.reduce((r, e) => Math.max(r, CLASS_ORDER.indexOf(e.class)), -1);
  const derived = highest < 0 ? CLASS_DOCS_ONLY : CLASS_ORDER[highest];
  return Object.freeze({
    schema: AUTONOMY_CLASS_SCHEMA, class: derived, escalates: ESCALATING_CLASSES.includes(derived),
    paths: demotedPaths, escalatingPaths: Object.freeze([...new Set(escalatingPaths)]),
    verifiedFleetPins: proof.updatedPins,
  });
}
