import { protectedPushEvidence, verifyCloseoutPrd, verifyDevRelease, verifySkillsRefresh } from '../lib/dev-release.mjs';
import { runAuthorizedCloseout } from '../bin/agentic-os-completion-close.mjs';
import { verifySharedSkillsCloseout } from '../lib/shared-skills-closeout.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AUTHORITY_TRANSITION_RECEIPT_SCHEMA,
  COORDINATION_REQUEST_SCHEMA,
  CONSUMER_AUTHORITY,
  DEFAULT_CLEANUP,
  REPOSITORY_PROFILE_SCHEMA,
  RETAIN_ALL_CLEANUP,
  canonicalJson,
  claim,
  continue as continueRequest,
  createAuthorityTransitionReceiptEnvelope,
  createRepositoryProfile,
  findExactReplay,
  governance,
  governanceDigest,
  integrate,
  isExactReplay,
  retire,
  validateAuthorityTransitionReceiptEnvelope,
  validateCoordinationRequest,
  validateRepositoryProfile,
} from '../src/governance.mjs';
import {
  consumerReleaseCompatibilityGate,
  consumerReleaseEnforcementFindings,
} from '../lib/consumer-release-enforcement.mjs';
import { providerPolicy } from '../src/lane-state.mjs';

const FENCE = 'f'.repeat(64);
const NEXT_FENCE = 'e'.repeat(64);
const OPERATION_RECEIPT = 'd'.repeat(64);
const EFFECT_PLAN = `effect-plan:sha256:${'c'.repeat(64)}`;
const base = (overrides = {}) => ({
  repository: 'repo:fixture',
  authoritySubject: 'feature:checkout',
  ownerSubject: 'actor:fixture',
  scope: ['src/z.mjs', 'src/a.mjs'],
  immutableRevision: 'a'.repeat(40),
  observedAt: '2026-09-01T00:00:00.000Z',
  expiresAt: '2026-09-01T01:00:00.000Z',
  ...overrides,
});
const outcome = (request, overrides = {}) => ({
  resultClaimId: request.claimId,
  resultLeaseEpoch: request.requestedTransition === 'claim'
    ? request.leaseEpoch : request.leaseEpoch + 1,
  resultFenceRevision: NEXT_FENCE,
  resultState: request.requestedTransition === 'integrate' ? 'integrated'
    : request.requestedTransition === 'retire' ? 'retired' : 'current',
  operationReceiptDigest: OPERATION_RECEIPT,
  transitionedAt: '2026-09-01T00:30:00.000Z',
  ...overrides,
});

test('canonical JSON and digests are deterministic, bounded JSON data', () => {
  assert.equal(canonicalJson({ z: 1, a: { y: true, x: null } }),
    canonicalJson({ a: { x: null, y: true }, z: 1 }));
  assert.equal(governanceDigest({ z: 1, a: 2 }), governanceDigest({ a: 2, z: 1 }));
  assert.throws(() => canonicalJson({ value: Number.NaN }), /finite/);
  assert.throws(() => canonicalJson(new Proxy({}, {})), /JSON data/);
});

test('canonical JSON bounds sparse shape, raw strings, and keys without invoking accessors', () => {
  const sparse = [];
  sparse.length = 1_000_000_000;
  assert.throws(() => canonicalJson(sparse), /node budget/);

  let getterCalled = false;
  const accessor = [];
  Object.defineProperty(accessor, '0', { enumerable: true, get() {
    getterCalled = true;
    throw new Error('must not execute');
  } });
  assert.throws(() => canonicalJson(accessor), /accessors/);
  assert.equal(getterCalled, false);

  assert.throws(() => canonicalJson('x'.repeat(500_001)), /byte budget/);
  assert.throws(() => canonicalJson({ ['x'.repeat(500_001)]: true }), /byte budget/);
  assert.throws(() => canonicalJson(new Array(5_000).fill('x'.repeat(101))), /byte budget/);

  const aggregateKeys = Object.create(null);
  for (let index = 0; index < 6_000; index += 1)
    aggregateKeys[`k${String(index).padStart(4, '0')}${'x'.repeat(90)}`] = true;
  assert.throws(() => canonicalJson(aggregateKeys), /byte budget/);

  const excessiveKeys = Object.create(null);
  for (let index = 0; index < 10_001; index += 1) excessiveKeys[`k${index}`] = true;
  assert.throws(() => canonicalJson(excessiveKeys), /node budget/);
});

test('four root operations create exact canonical Coordination Requests', () => {
  const initial = claim(base());
  assert.equal(initial.schema, COORDINATION_REQUEST_SCHEMA);
  assert.deepEqual(initial.scope, ['src/a.mjs', 'src/z.mjs']);
  assert.equal(initial.fenceRevision, null);
  assert.equal(Object.hasOwn(initial, 'cleanup'), false);
  assert.deepEqual(Object.keys(governance), ['claim', 'continue', 'integrate', 'retire']);
  assert.equal(governance.claim, claim);
  assert.deepEqual(validateCoordinationRequest(initial), initial);
  assert.equal(continueRequest(base({ fenceRevision: FENCE })).requestedTransition, 'continue');
  assert.equal(integrate(base({ fenceRevision: FENCE })).requestedTransition, 'integrate');
  assert.throws(() => claim(base({ fenceRevision: FENCE })), /source fence/);
  assert.equal(retire(base({ fenceRevision: FENCE, dependentWork: [EFFECT_PLAN] }))
    .requestedTransition, 'retire');
  assert.throws(() => retire(base({ fenceRevision: FENCE })), /effect-plan/);
  assert.throws(() => retire(base({
    fenceRevision: FENCE,
    dependentWork: [`effect-plan:sha256:${'A'.repeat(64)}`],
  })), /effect-plan/);
});

test('validators reject repaired schemas and noncanonical wire shapes', () => {
  const request = claim(base());
  assert.throws(() => validateCoordinationRequest({ ...request, schema: 'evil' }), /schema/);
  assert.throws(() => validateCoordinationRequest({
    ...request,
    scope: [...request.scope].reverse(),
  }), /not canonical/);

  const profile = createRepositoryProfile({
    repository: 'repo:fixture',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: null },
    cleanup: RETAIN_ALL_CLEANUP,
    capabilities: ['deep-byte-audit-opt-in', 'retain-all-cleanup'],
  });
  assert.throws(() => validateRepositoryProfile({ ...profile, schema: 'evil' }), /schema/);
  assert.throws(() => validateRepositoryProfile({
    ...profile,
    capabilities: ['retain-all-cleanup', 'deep-byte-audit-opt-in'],
  }), /not canonical/);
  assert.throws(() => createRepositoryProfile({
    repository: 'repo:fixture',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: null },
    capabilities: ['future-capability'],
  }), /unsupported repository profile capabilities/u);
  for (const selected of [
    { capabilities: ['read-only-review-observation'] },
    { requiredChecks: ['test'] },
  ]) assert.throws(() => createRepositoryProfile({
    repository: 'repo:fixture',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: null },
    ...selected,
  }), /require a provider adapter/u);
});

test('repository profiles preserve consumer authority and truthful cleanup capabilities', () => {
  const profile = createRepositoryProfile({
    schema: REPOSITORY_PROFILE_SCHEMA,
    repository: 'repo:fixture',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: {
      repository: { id: 'git', version: '1' },
      provider: { id: 'github', version: '1' },
    },
    capabilities: ['read-only-review-observation', 'read-only-repository-observation'],
    requiredChecks: ['test'],
  });
  assert.deepEqual(profile.authority, CONSUMER_AUTHORITY);
  assert.deepEqual(profile.cleanup, DEFAULT_CLEANUP);
  assert.deepEqual(validateRepositoryProfile(profile), profile);
  const { profileDigest, ...profilePayload } = profile;
  assert.throws(() => createRepositoryProfile({
    ...profilePayload,
    authority: { runtime: 'adapter', release: 'consumer' },
  }), /consumer-owned/);
  assert.throws(() => createRepositoryProfile({
    ...profilePayload,
    cleanup: { ...RETAIN_ALL_CLEANUP, localBranch: 'delete' },
  }), /unsupported effect/);
  const quarantine = createRepositoryProfile({ ...profilePayload,
    capabilities: profilePayload.capabilities.filter((entry) =>
      !['retain-all-cleanup', 'remove-clean-worktree-cleanup-opt-in', 'quarantine-worktree-cleanup-opt-in'].includes(entry)),
    cleanup: { ...RETAIN_ALL_CLEANUP, worktreeProjection: 'quarantine',
      worktreeRegistration: 'quarantine' } });
  assert.equal(quarantine.capabilities.includes('retain-all-cleanup'), false);
  assert.equal(quarantine.capabilities.includes('quarantine-worktree-cleanup-opt-in'), true);
  assert.equal(quarantine.cleanup.worktreeProjection, 'quarantine');
  const retained = createRepositoryProfile({ ...profilePayload,
    capabilities: profilePayload.capabilities.filter(entry => entry !== 'remove-clean-worktree-cleanup-opt-in'),
    cleanup: RETAIN_ALL_CLEANUP });
  assert.deepEqual(retained.cleanup, RETAIN_ALL_CLEANUP);
  assert.throws(() => createRepositoryProfile({ ...profilePayload,
    cleanup: { ...RETAIN_ALL_CLEANUP, worktreeProjection: 'quarantine' } }),
  /exact projection and registration/u);
  assert.throws(() => createRepositoryProfile({ ...profilePayload,
    cleanup: { ...RETAIN_ALL_CLEANUP, worktreeProjection: 'quarantine',
      worktreeRegistration: 'quarantine' } }), /capability conflicts/u);
  assert.throws(() => createRepositoryProfile({ ...profilePayload,
    capabilities: [...profilePayload.capabilities, 'quarantine-worktree-cleanup-opt-in'] }),
  /capability conflicts/u);
});

test('repository profiles reject malformed canonical Git refs before adapter access', () => {
  const baseProfile = {
    repository: 'local:fixture',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: null },
  };
  for (const branch of ['main..other', 'main@{1}', 'release.lock', '.hidden', 'bad?name']) {
    assert.throws(() => createRepositoryProfile({
      ...baseProfile,
      canonical: {
        localRef: `refs/heads/${branch}`,
        remoteRef: `refs/remotes/origin/${branch}`,
      },
    }), /portable direct Git ref/u);
  }
  for (const remote of ['bad remote', 'a..b', 'a.', 'a.lock']) {
    assert.throws(() => createRepositoryProfile({
      ...baseProfile,
      canonical: { localRef: 'refs/heads/main', remoteRef: `refs/remotes/${remote}/main` },
    }), /portable configured remote/u);
  }
});

test('receipts bind exact requests, time windows, identities, and monotonic transitions', () => {
  const request = claim(base());
  const receipt = createAuthorityTransitionReceiptEnvelope(request, outcome(request));
  assert.equal(receipt.schema, AUTHORITY_TRANSITION_RECEIPT_SCHEMA);
  assert.deepEqual(validateAuthorityTransitionReceiptEnvelope(receipt), receipt);
  assert.equal(isExactReplay(request, receipt), true);
  assert.deepEqual(findExactReplay(request, [receipt, receipt]), receipt);
  assert.throws(() => createAuthorityTransitionReceiptEnvelope(request, outcome(request, {
    resultClaimId: '0'.repeat(64),
  })), /claim identity/);
  assert.throws(() => createAuthorityTransitionReceiptEnvelope(request, outcome(request, {
    resultLeaseEpoch: request.leaseEpoch + 1,
  })), /does not advance/);
  assert.throws(() => createAuthorityTransitionReceiptEnvelope(request, outcome(request, {
    transitionedAt: request.expiresAt.replace('01:00', '02:00'),
  })), /validity window/);

  const continued = continueRequest(base({ fenceRevision: FENCE, leaseEpoch: 4 }));
  const continuedReceipt = createAuthorityTransitionReceiptEnvelope(continued, outcome(continued));
  assert.equal(isExactReplay(continued, continuedReceipt), true);
  assert.throws(() => createAuthorityTransitionReceiptEnvelope(continued, outcome(continued, {
    resultFenceRevision: FENCE,
  })), /must advance/);
});

test('exact replay bounds its dense aggregate without rejecting identical duplicates', () => {
  const request = claim(base());
  const receipt = createAuthorityTransitionReceiptEnvelope(request, outcome(request));
  assert.deepEqual(findExactReplay(request, [receipt, receipt]), receipt);

  const sparse = [];
  sparse.length = 1_000_000_000;
  assert.throws(() => findExactReplay(request, sparse), /node budget/);

  let getterCalled = false;
  const accessor = [];
  Object.defineProperty(accessor, '0', { enumerable: true, get() {
    getterCalled = true;
    return receipt;
  } });
  assert.throws(() => findExactReplay(request, accessor), /accessors/);
  assert.equal(getterCalled, false);
  assert.throws(() => findExactReplay(request, new Array(600).fill(receipt)), /node budget/);

  const largeRequest = claim(base({ repository: 'r'.repeat(4_096) }));
  const largeReceipt = createAuthorityTransitionReceiptEnvelope(largeRequest, outcome(largeRequest));
  assert.throws(() => findExactReplay(
    largeRequest,
    new Array(126).fill(largeReceipt),
  ), /byte budget/);
});

function consumerFixture(t, scripts) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-consumer-enforcement-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, 'package.json'),
    `${JSON.stringify({ name: 'fixture', private: true, scripts }, null, 2)}\n`);
  return root;
}

const BASE_RELEASE_REVISION = '1'.repeat(40);
const CANDIDATE_RELEASE_REVISION = '2'.repeat(40);
const CANDIDATE_RELEASE_HEAD = 'a'.repeat(40);
const RELEASE_COMMAND = ['complete-adlc', '--apply'];
const releaseCandidateAuthority = root => ({
  ref: 'agent/device-fixture/exact-candidate',
  root,
  head: CANDIDATE_RELEASE_HEAD,
  expectedHead: CANDIDATE_RELEASE_HEAD,
  authorityHead: CANDIDATE_RELEASE_HEAD,
});

function releaseCandidateFixture(t, revision, actionRevision = revision) {
  const root = consumerFixture(t, {});
  const archive = `https://codeload.github.com/huijoohwee/agentic-os/tar.gz/${revision}`;
  const integrity = `sha512-${createHash('sha512').update(archive).digest('base64')}`;
  const devDependencies = { 'agentic-os': archive };
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'fixture', scripts: {}, devDependencies }, null, 2)}\n`);
  writeFileSync(join(root, 'package-lock.json'), `${JSON.stringify({ packages: {
    '': { devDependencies }, 'node_modules/agentic-os': { resolved: archive, integrity },
  } }, null, 2)}\n`);
  mkdirSync(join(root, '.github', 'workflows'), { recursive: true });
  writeFileSync(join(root, '.github', 'workflows', 'validate.yml'), `name: Validate\njobs:\n  check:\n    name: Check\n    runs-on: ubuntu-latest\n    steps:\n      - uses: huijoohwee/agentic-os/.github/actions/owner-reuse@${actionRevision}\n`);
  return root;
}

function protectedReleaseFixture(t) {
  const root = consumerFixture(t, {});
  const devDependencies = { 'agentic-os': `https://codeload.github.com/huijoohwee/agentic-os/tar.gz/${BASE_RELEASE_REVISION}` };
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'fixture', scripts: {}, devDependencies }, null, 2)}\n`);
  return root;
}

const RELEASE_CANDIDATE_PROFILE = createRepositoryProfile({
  repository: 'github.com/example/consumer',
  canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
  adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
  requiredChecks: [],
  capabilities: ['protected-integration:pull-request'],
});

test('END checks the exact approved candidate when its protected bootstrap has not merged yet', (t) => {
  const root = protectedReleaseFixture(t), candidate = releaseCandidateFixture(t, CANDIDATE_RELEASE_REVISION);
  const policy = providerPolicy(RELEASE_CANDIDATE_PROFILE);
  assert.throws(() => consumerReleaseCompatibilityGate(root, RELEASE_CANDIDATE_PROFILE, policy,
    'release-common', RELEASE_COMMAND), error => error.reason === 'blocked-consumer-release-compatibility');
  const messages = [];
  const result = consumerReleaseCompatibilityGate(root, RELEASE_CANDIDATE_PROFILE, policy,
    'release-common', RELEASE_COMMAND, message => messages.push(message), {
      exactCandidate: releaseCandidateAuthority(candidate),
    });
  assert.deepEqual(result, { ok: true, pinRefresh: false, candidateHead: CANDIDATE_RELEASE_HEAD });
  assert.match(messages[0], new RegExp(CANDIDATE_RELEASE_HEAD));
});

test('candidate compatibility requires matching explicit expected and authority heads', (t) => {
  const root = protectedReleaseFixture(t), candidate = releaseCandidateFixture(t, CANDIDATE_RELEASE_REVISION);
  assert.throws(() => consumerReleaseCompatibilityGate(root, RELEASE_CANDIDATE_PROFILE,
    providerPolicy(RELEASE_CANDIDATE_PROFILE), 'release-common', RELEASE_COMMAND, () => {}, {
      exactCandidate: { ...releaseCandidateAuthority(candidate), authorityHead: 'b'.repeat(40) },
    }), error => error.reason === 'blocked-consumer-release-compatibility');
});

test('candidate compatibility still rejects mismatched package and workflow pins', (t) => {
  const root = protectedReleaseFixture(t);
  const candidate = releaseCandidateFixture(t, CANDIDATE_RELEASE_REVISION, '3'.repeat(40));
  assert.throws(() => consumerReleaseCompatibilityGate(root, RELEASE_CANDIDATE_PROFILE,
    providerPolicy(RELEASE_CANDIDATE_PROFILE), 'release-common', RELEASE_COMMAND, () => {},
    { exactCandidate: releaseCandidateAuthority(candidate) }),
    error => error.reason === 'blocked-consumer-release-compatibility');
});

test('candidate compatibility is checked even when canonical pins already pass', (t) => {
  const root = releaseCandidateFixture(t, BASE_RELEASE_REVISION);
  const candidate = releaseCandidateFixture(t, CANDIDATE_RELEASE_REVISION, '3'.repeat(40));
  assert.throws(() => consumerReleaseCompatibilityGate(root, RELEASE_CANDIDATE_PROFILE,
    providerPolicy(RELEASE_CANDIDATE_PROFILE), 'release-common', RELEASE_COMMAND, () => {},
    { exactCandidate: releaseCandidateAuthority(candidate) }),
    error => error.reason === 'blocked-consumer-release-compatibility');
});

test('pin refresh is reported only while compatibility pins fail', (t) => {
  const argv = ['--write=package.json,package-lock.json,.github/workflows'];
  const policy = providerPolicy(RELEASE_CANDIDATE_PROFILE);
  const compatible = releaseCandidateFixture(t, BASE_RELEASE_REVISION);
  const refreshNeeded = protectedReleaseFixture(t);
  assert.deepEqual(consumerReleaseCompatibilityGate(compatible, RELEASE_CANDIDATE_PROFILE,
    policy, 'start', argv), { ok: true, pinRefresh: false });
  assert.deepEqual(consumerReleaseCompatibilityGate(refreshNeeded, RELEASE_CANDIDATE_PROFILE,
    policy, 'start', argv), { ok: true, pinRefresh: true });
});

test('consumer release enforcement flags weak GitHub consumer profiles', (t) => {
  const root = consumerFixture(t, {
    doctor: 'agentic-os doctor',
    lane: 'agentic-os start',
    land: 'agentic-os land',
  });
  const profile = createRepositoryProfile({
    repository: 'github.com/example/weak-consumer',
    canonical: {
      localRef: 'refs/heads/main',
      remoteRef: 'refs/remotes/origin/main',
    },
    adapters: {
      repository: { id: 'git', version: '1' },
      provider: null,
    },
    requiredChecks: [],
    capabilities: [],
  });
  const findings = consumerReleaseEnforcementFindings(root, profile, providerPolicy(profile));
  const failed = findings.filter((entry) => !entry.ok).map((entry) => entry.id);
  assert.deepEqual(failed, [
    'consumer-provider-adapter',
    'consumer-protected-integration',
    'consumer-required-checks',
    'consumer-script-successor',
    'consumer-script-release:common',
    'consumer-script-sync:canonical',
  ]);
});

test('consumer release enforcement accepts opted-in cleanup policies and requires one', (t) => {
  const root = consumerFixture(t, {
    doctor: 'agentic-os doctor',
    lane: 'agentic-os start',
    land: 'agentic-os land',
    successor: 'agentic-os successor',
    'release:common': 'agentic-os release-common',
    'sync:canonical': 'agentic-os canonical-sync',
  });
  mkdirSync(join(root, '.github/workflows'), { recursive: true });
  writeFileSync(join(root, '.github/workflows/integration.yml'), `name: CI
on: [push]
jobs:
  integration:
    name: Integration Gate
    runs-on: ubuntu-latest
    steps:
      - run: true
`);
  for (const [worktreePolicy, accepted] of [
    ['remove-clean', true], ['quarantine', true], ['retain', false],
  ]) {
    const profile = createRepositoryProfile({
      repository: 'github.com/example/strong-consumer',
      canonical: {
        localRef: 'refs/heads/main',
        remoteRef: 'refs/remotes/origin/main',
      },
      adapters: {
        repository: { id: 'git', version: '1' },
        provider: { id: 'github', version: '1' },
      },
      requiredChecks: ['Integration Gate'],
      capabilities: ['protected-integration:pull-request'],
      cleanup: {
        localBranch: 'retain',
        remoteBranch: 'retain',
        remoteTrackingRef: 'retain',
        unreachableObjects: 'retain',
        worktreeProjection: worktreePolicy,
        worktreeRegistration: worktreePolicy,
      },
    });
    const findings = consumerReleaseEnforcementFindings(root, profile, providerPolicy(profile));
    const cleanupFinding = findings.find((entry) => entry.id === 'consumer-cleanup-policy');
    assert.equal(cleanupFinding.ok, accepted);
    if (accepted) assert.equal(cleanupFinding.detail, worktreePolicy === 'quarantine'
      ? 'clean worktrees are quarantined on closeout'
      : 'clean worktrees are removed on closeout');
    assert.equal(findings.filter((entry) => !entry.ok).length, accepted ? 0 : 1);
  }
});

test('consumer release enforcement requires workflow jobs to match required checks', (t) => {
  const root = consumerFixture(t, {
    doctor: 'agentic-os doctor',
    lane: 'agentic-os start',
    land: 'agentic-os land',
    successor: 'agentic-os successor',
    'release:common': 'agentic-os release-common',
    'sync:canonical': 'agentic-os canonical-sync',
  });
  const profile = createRepositoryProfile({
    repository: 'github.com/example/misaligned-consumer',
    canonical: {
      localRef: 'refs/heads/main',
      remoteRef: 'refs/remotes/origin/main',
    },
    adapters: {
      repository: { id: 'git', version: '1' },
      provider: { id: 'github', version: '1' },
    },
    requiredChecks: ['Integration Gate'],
    capabilities: ['protected-integration:pull-request'],
    cleanup: {
      localBranch: 'retain',
      remoteBranch: 'retain',
      remoteTrackingRef: 'retain',
      unreachableObjects: 'retain',
      worktreeProjection: 'remove-clean',
      worktreeRegistration: 'remove-clean',
    },
  });
  mkdirSync(join(root, '.github/workflows'), { recursive: true });
  writeFileSync(join(root, '.github/workflows/integration.yml'), `name: CI
on: [push]
jobs:
  smoke:
    name: Smoke Gate
    runs-on: ubuntu-latest
    steps:
      - run: true
`);
  const findings = consumerReleaseEnforcementFindings(root, profile, providerPolicy(profile));
  const jobFinding = findings.find((entry) => entry.id === 'consumer-required-check-bindings');
  assert.equal(jobFinding.ok, false);
  assert.match(jobFinding.detail, /do not declare/i);
});

test('a consistent lock alone cannot qualify an old review runtime', (t) => {
  const root = consumerFixture(t, {});
  const profile = createRepositoryProfile({
    repository: 'github.com/example/docs',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
  });
  const action = 'a'.repeat(40);
  const qualified = '3f0529c0a5a9c4cae69974ba3d9c1e5590767f4c';
  const integrity = 'sha512-+pwWARrFTFampoAu0ansRgEsYyd2HJsHXNAXYYdBLBCgmLLFWuSV2qp9pZBKE/GQl4eOaeEfnGGL+YYCgvTdMQ==';
  function check(revision, hash) {
    const resolved = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + revision;
    const devDependencies = { 'agentic-os': resolved };
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: {}, devDependencies }));
    writeFileSync(join(root, 'package-lock.json'), JSON.stringify({ packages: {
      '': { devDependencies }, 'node_modules/agentic-os': { resolved, integrity: hash },
    } }));
    return consumerReleaseEnforcementFindings(root, profile, providerPolicy(profile), { expectedAosRevision: action })
      .find(finding => finding.id === 'consumer-exact-head-review').ok;
  }
  assert.equal(check('b'.repeat(40), integrity), false);
  assert.equal(check(qualified, 'sha512-' + 'A'.repeat(86) + '=='), false);
  assert.equal(check(qualified, integrity), true);
  assert.equal(check(action, integrity), true);
  assert.equal(check(action, ''), false);
});

test('exact replay rejects structurally valid but request-inapplicable receipts', () => {
  const request = claim(base());
  const receipt = createAuthorityTransitionReceiptEnvelope(request, outcome(request));
  const { receiptDigest: ignored, ...latePayload } = {
    ...receipt,
    transitionedAt: '2026-09-01T02:00:00.000Z',
  };
  const late = { ...latePayload, receiptDigest: governanceDigest(latePayload) };
  assert.doesNotThrow(() => validateAuthorityTransitionReceiptEnvelope(late));
  assert.equal(isExactReplay(request, late), false);
  assert.throws(() => findExactReplay(request, [late]), /conflicting receipts/);

  const evil = { ...receipt, schema: 'evil' };
  const { receiptDigest: prior, ...evilPayload } = evil;
  evil.receiptDigest = governanceDigest(evilPayload);
  assert.throws(() => validateAuthorityTransitionReceiptEnvelope(evil), /semantics/);
});


const repository = 'huijoohwee/agentic-os';
const revision = 'c'.repeat(40), expectedHead = 'b'.repeat(40);
const args = { repository, revision, pr: 14, expectedHead, requiredChecks: ['test'], cwd: '.' };
const url = 'https://github.com/' + repository + '/actions/runs/71';
const skillsRevision = 'f'.repeat(40);
function skillsProvider(change = () => {}) {
  return (path) => {
    let result;
    if (path.includes('/branches/main')) result = { commit: { sha: skillsRevision } };
    else if (path.includes('/workflows/validate.yml/runs?')) {
      result = { workflow_runs: [{ event: 'push', head_branch: 'main', head_sha: skillsRevision,
        repository: { full_name: 'huijoohwee/agentic-skills' }, path: '.github/workflows/validate.yml',
        id: 83, run_attempt: 1, html_url: 'https://github.com/huijoohwee/agentic-skills/actions/runs/83',
        status: 'completed', conclusion: 'success' }] };
    } else if (path.includes('/attempts/1/jobs')) {
      result = { total_count: 3, jobs: ['check', 'test', 'gateway-refresh'].map(name => ({
        name, status: 'completed', conclusion: 'success', head_sha: skillsRevision, run_id: 83,
      })) };
    } else assert.fail('Unexpected Skills route ' + path);
    change(result, path);
    return result;
  };
}
function provider(change = () => {}, merge = revision) {
  return path => {
    let result;
    if (path.includes('/pulls/')) result = { merged: true, number: 14, head: { sha: expectedHead },
      base: { ref: 'main', repo: { full_name: repository } }, merge_commit_sha: merge };
    else if (path.includes('/branches/')) result = { commit: { sha: revision } };
    else if (path.includes('/workflows/')) result = { workflow_runs: [{ event: 'push', head_branch: 'main',
      head_sha: new URLSearchParams(path.split('?')[1]).get('head_sha'), repository: { full_name: repository },
      path: '.github/workflows/ci.yml', id: 71, run_attempt: 2, html_url: url, status: 'completed', conclusion: 'success' }] };
    else if (path.includes('/attempts/2/jobs')) result = { total_count: 1, jobs: [
      { name: 'test', status: 'completed', conclusion: 'success', head_sha: revision, run_id: 71 }] };
    else assert.fail('Unexpected route ' + path);
    change(result, path);
    return result;
  };
}
const readGit = (_cwd, command) => ({ branch: 'main', 'rev-parse': revision, 'merge-base': '', status: '' })[command];

test('END accepts one exact changed PRD with a reusable skill disposition', () => {
  const baseRevision = 'a'.repeat(40), head = 'b'.repeat(40);
  const result = verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => args[0] === 'diff'
    ? 'guides/prd-tad-adr-mvp-gtm-closeout.md\0'
    : 'Shared-skill disposition: updated — agentic-skills/skills/adlc-closeout/SKILL.md\n');
  assert.deepEqual(result, { path: 'guides/prd-tad-adr-mvp-gtm-closeout.md',
    disposition: 'updated', detail: 'agentic-skills/skills/adlc-closeout/SKILL.md',
    skillPath: 'skills/adlc-closeout/SKILL.md' });
  const noChange = verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => args[0] === 'diff'
    ? 'docs/prd-tad-adr-mvp-gtm-task.md\0'
    : 'Shared-skill disposition: no-change — no reusable skill changed in this task\n');
  assert.equal(noChange.disposition, 'no-change');
  const derivedNoChange = verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => args[0] === 'diff'
    ? 'src/feature.mjs\0' : '');
  assert.deepEqual(derivedNoChange, { path: null, disposition: 'no-change',
    detail: 'No portable skill source changed in this candidate' });
  assert.throws(() => verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => args[0] === 'diff'
    ? 'skills/adlc-closeout/SKILL.md\0' : ''), /changed applicable prd-tad-adr-mvp-gtm/);
  assert.throws(() => verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => args[0] === 'diff'
    ? 'guides/prd-tad-adr-mvp-gtm-task.md\0skills/adlc-closeout/SKILL.md\0'
    : 'Shared-skill disposition: no-change — no reusable skill changed in this task\n'),
  /requires an updated disposition/);
  assert.throws(() => verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => args[0] === 'diff'
    ? 'guides/prd-tad-adr-mvp-gtm-task.md\0skills/adlc-closeout/SKILL.md\0'
    : 'Shared-skill disposition: updated — skills/other-skill/SKILL.md\n'),
  /must name the changed portable Skills file/);
  const corePrdNoChange = verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => args[0] === 'diff'
    ? 'guides/PRD-TAD-ADR-MVP-GTM.md\0' : '');
  assert.equal(corePrdNoChange.disposition, 'no-change');
  assert.throws(() => verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => args[0] === 'diff'
    ? 'docs/prd-tad-adr-mvp-gtm-task.md\0' : 'Shared-skill disposition: updated — no path named\n'),
  /must name its portable Skills file/);
});

test('END verifies check, test, and gateway-refresh for the same protected Skills SHA', async () => {
  const proof = await verifySkillsRefresh(skillsProvider(), '.', {});
  assert.deepEqual(proof, { revision: skillsRevision, evidence: {
    revision: skillsRevision, url: 'https://github.com/huijoohwee/agentic-skills/actions/runs/83',
    attempt: 1, jobs: ['check', 'test', 'gateway-refresh'],
  } });
  await assert.rejects(verifySkillsRefresh(skillsProvider(result => {
    if (result.jobs) result.jobs[2].conclusion = 'skipped';
  }), '.', {}), /Required job gateway-refresh did not pass/);
  let branchReads = 0;
  await assert.rejects(verifySkillsRefresh(skillsProvider((result, path) => {
    if (path.includes('/branches/main') && ++branchReads === 2) result.commit.sha = 'e'.repeat(40);
  }), '.', {}), /changed during refresh verification/);
});

test('accepts a completed protected push with exact required jobs', async () => {
  const result = await verifyDevRelease(args, { read: provider(), readGit });
  assert.equal(result.port, null);
  assert.deepEqual(result.evidence, [{ revision, url, attempt: 2, jobs: ['test'] }]);
});
test('an updated disposition binds the named portable skill at the protected Skills SHA', async () => {
  const path = 'skills/adlc-closeout/SKILL.md';
  const read = route => route.includes('/contents/') ? { path, sha: 'a'.repeat(40) }
    : route.includes('/agentic-skills/') ? skillsProvider()(route) : provider()(route);
  const proof = await verifySharedSkillsCloseout({ cwd: '.', closeoutPrd: { disposition: 'updated', skillPath: path,
    detail: 'agentic-skills/skills/adlc-closeout/SKILL.md' } }, { read });
  assert.deepEqual(proof.sharedSkill, { path, sourceRevision: skillsRevision, blob: 'a'.repeat(40) });
  assert.equal(proof.skillsRefresh.revision, skillsRevision);
  const unchanged = await verifySharedSkillsCloseout({ cwd: '.', closeoutPrd: { disposition: 'no-change',
    detail: 'no reusable skill changed in this task' } }, { read: () => assert.fail('no-change must not wait on Skills or Gateway') });
  assert.deepEqual(unchanged.skillsRefresh, { status: 'not-required', reason: 'no reusable skill changed' });
  await assert.rejects(verifySharedSkillsCloseout({ cwd: '.', closeoutPrd: { disposition: 'updated',
    skillPath: '../unbound.md', detail: 'agentic-skills/../unbound.md' } }, { read }),
  /not bound to a portable Skills file/);
});
test('END observes pending pushes only, then brackets jobs with two exact successful reads', async () => {
  const calls = [];
  const read = provider(r => {
    if (r.jobs) calls.push('jobs');
    if (!r.workflow_runs) return;
    if (!calls.length) Object.assign(r.workflow_runs[0], { status: 'queued', conclusion: null });
    calls.push(r.workflow_runs[0].status);
  });
  let time = 0;
  const wait = { readGit, timeoutMs: 10000, now: () => time, sleep: ms => { time += ms; } };
  await verifyDevRelease(args, { read, ...wait });
  assert.deepEqual(calls, ['queued', 'completed', 'jobs', 'completed']);
  let count = 0;
  await assert.rejects(verifyDevRelease(args, { ...wait, read: provider(r => {
    if (r.workflow_runs && ++count === 2) r.workflow_runs[0].run_attempt++;
  }) }), /changed during verification/);
  await assert.rejects(verifyDevRelease(args, { ...wait, read: provider(r => {
    if (r.workflow_runs) r.workflow_runs[0].conclusion = 'failure';
  }) }), /CI failed/);
  assert.equal(time, 5000);
});
test('the additional owners require their own protected push workflows', () => {
  for (const [workflow, names] of [
    ['ci.yml', ['agentic-base', 'agentic-canvas-os', 'agentic-commerce-os', 'agentic-geo', 'joohwee']],
    ['integration.yml', ['agentic-trading-platform']], ['check.yml', ['agentic-sheets']],
    ['guideline-contract.yml', ['huijoohwee.github.io']],
  ]) {
    for (const name of names) {
      const repository = 'huijoohwee/' + name;
      const proof = protectedPushEvidence({ ...args, repository }, provider((response, path) => {
        const run = response.workflow_runs?.[0];
        if (!run) return;
        assert.ok(path.includes('/workflows/' + workflow + '/runs?'));
        Object.assign(run, { path: '.github/workflows/' + workflow, repository: { full_name: repository },
          html_url: 'https://github.com/' + repository + '/actions/runs/71' });
      }));
      assert.equal(proof.revision, revision);
    }
  }
});
test('rejects other workflows, PR runs, failing or missing jobs and superseded attempts', () => {
  for (const mutation of [{ event: 'pull_request' }, { head_sha: expectedHead }, { status: 'queued' },
    { path: '.github/workflows/other.yml' }, { conclusion: 'failure' }]) {
    assert.throws(() => protectedPushEvidence(args, provider(r => r.workflow_runs && Object.assign(r.workflow_runs[0], mutation))));
  }
  for (const mutation of [{ name: 'other' }, { head_sha: expectedHead }, { conclusion: 'skipped' }, { run_id: 72 }]) {
    assert.throws(() => protectedPushEvidence(args, provider(r => r.jobs && Object.assign(r.jobs[0], mutation))));
  }
  let reads = 0;
  assert.throws(() => protectedPushEvidence(args, provider(r => {
    if (r.workflow_runs && ++reads === 2) r.workflow_runs[0].run_attempt++;
  })), /changed/);
});
test('checks both the merge and advanced tip and rechecks canonical state after the preview', async () => {
  const merge = 'a'.repeat(40);
  let sha;
  const read = provider(r => {
    if (r.workflow_runs) sha = r.workflow_runs[0].head_sha;
    if (r.jobs) r.jobs[0].head_sha = sha;
  }, merge);
  const proof = await verifyDevRelease(args, { read, readGit });
  assert.deepEqual(proof.evidence.map(item => item.revision), [merge, revision]);
  let dirty = false;
  await assert.rejects(verifyDevRelease(args, { read,
    readGit: (cwd, command) => dirty && command === 'status' ? ' M file' : readGit(cwd, command),
    preview: async () => { dirty = true; } }), /canonical/);
});
test('an unavailable preview or an unexpected merged head blocks Dev readiness', async () => {
  await assert.rejects(verifyDevRelease(args, { read: provider(), readGit,
    preview: async () => { throw Error('stale preview'); } }), /stale preview/);
  await assert.rejects(verifyDevRelease(args, { read: provider(r => { if (r.merged) r.head.sha = revision; }), readGit }), /identity/);
});
test('default closeout waits on post-merge CI before any cleanup', async () => {
  const ref = 'agent/device-0232231d4a19/dev-release-ci-proof';
  let result;
  const code = await runAuthorizedCloseout({ ref, expectedHead, effects: ['sync', 'cleanup'], stopped: true,
    observe: () => ({ ref, head: expectedHead, reviewHead: expectedHead, reviewState: 'MERGED',
      canonicalCurrent: true, sourceComplete: true, mounted: true }),
    integrate() {}, verifyDev: () => { throw Error('CI pending'); }, cleanup: () => assert.fail('unexpected cleanup'),
    out: line => { result = JSON.parse(line); } });
  assert.equal(code, 2);
  assert.equal(result.nextAction, 'verify-dev-release');
  assert.deepEqual(result.devRelease, { ready: false, reason: 'CI pending' });
});

test('merge queue and strict checks conflict, and either needs a required check', () => {
  const policyProfile = (capabilities, requiredChecks) => createRepositoryProfile({
    repository: 'github.com/example/repo',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'github', version: '1' } },
    capabilities, requiredChecks });
  const pr = 'protected-integration:pull-request';
  const queue = 'tested-protected-ordering:merge-queue';
  const strict = 'required-check-policy:strict';
  assert.throws(() => providerPolicy(policyProfile([pr, queue, strict], ['test'])),
    /conflicts with strict checks/u);
  assert.throws(() => providerPolicy(policyProfile([pr, queue], [])), /at least one required check/u);
  assert.throws(() => providerPolicy(policyProfile([pr, strict], [])), /at least one required check/u);
  assert.doesNotThrow(() => providerPolicy(policyProfile([pr, queue], ['test'])));
  assert.doesNotThrow(() => providerPolicy(policyProfile([pr, strict], ['test'])));
});
