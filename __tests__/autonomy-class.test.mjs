import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  AGENTIC_OS_AUTHORITY_PATHS,
  AUTONOMY_CLASS_SCHEMA,
  CLASS_ADDITIVE_CONTRACT,
  CLASS_AUTHORITY_CONTROLLING,
  CLASS_BEHAVIORAL,
  CLASS_DOCS_ONLY,
  CLASS_ORDER,
  CLASS_TEST_ONLY,
  classifyCandidateWriteSet,
  classifyPath,
  classifyWriteSet,
  collectWriteSet,
  coversClass,
  parseNameStatusZ,
  verifyEnrolledFleetPinDiff,
} from '../src/autonomy-class.mjs';
import {
  DEFAULT_CAPABILITY_BUDGET_ATOMIC,
  createInMemoryCapabilityBudgetLedger,
  evaluateApprovalPolicy,
  executeWithCapabilityPolicy,
  signOwnerCapabilityGrant,
  verifyOwnerCapabilityGrant,
} from '../lib/capability-grants.mjs';
import {
  createGuardrailsHumanReviewRuntime,
  createMemoryHumanReviewStore,
} from '../runtime/adapters/guardrails-human-review.js';
import { mintReviewerToken, verifyReviewerToken } from '../runtime/adapters/auth.js';
import { createMemoryFunctionExecutionReceiptStore } from '../runtime/adapters/function-execution-receipts.js';
import { createRepositoryProfile } from '../src/governance.mjs';
import { ensureRepositoryTrust } from '../src/git-repository.mjs';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

function put(root, path, text) {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'agentic-os-autonomy-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'config', 'user.name', 'Autonomy Fixture');
  git(root, 'config', 'user.email', 'autonomy@example.invalid');
  put(root, 'docs/old name.md', 'rename me\n');
  put(root, '.github/workflows/ci.yml', 'name: CI\n');
  const profile = createRepositoryProfile({
    repository: 'example.invalid/owner/repository',
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: null },
  });
  put(root, '.agentic-os.json', `${JSON.stringify(profile, null, 2)}\n`);
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');
  ensureRepositoryTrust(root, profile, { allowCreate: true });
  const base = git(root, 'rev-parse', 'HEAD');

  renameSync(join(root, 'docs/old name.md'), join(root, 'docs/new name.md'));
  renameSync(join(root, '.github/workflows/ci.yml'), join(root, 'docs/retired gate.yml'));
  put(root, 'src/new module.mjs', 'export const added = true;\n');
  put(root, 'docs/tab\tname.md', 'tab path\n');
  put(root, 'docs/line\nbreak.md', 'newline path\n');
  git(root, 'add', '-A');
  git(root, 'commit', '--quiet', '-m', 'candidate');
  return { root, base, head: git(root, 'rev-parse', 'HEAD') };
}

test('paths derive documentation, test, additive, and behavioral classes', () => {
  assert.equal(classifyPath('docs/guide.md'), CLASS_DOCS_ONLY);
  assert.equal(classifyPath('README.md'), CLASS_DOCS_ONLY);
  assert.equal(classifyWriteSet(['docs/build.mjs']).class, CLASS_BEHAVIORAL);
  assert.equal(classifyPath('__tests__/feature.test.mjs'), CLASS_TEST_ONLY);
  assert.equal(classifyWriteSet([{ path: 'src/new-feature.mjs', added: true }]).class,
    CLASS_ADDITIVE_CONTRACT);
  assert.equal(classifyWriteSet([{ path: 'src/feature.mjs', added: false }]).class,
    CLASS_BEHAVIORAL);
});

test('only additive tests are test-only; weakening existing tests controls authority', () => {
  assert.equal(classifyWriteSet([
    { path: '__tests__/new.test.mjs', status: 'A', added: true },
  ]).class, CLASS_TEST_ONLY);
  for (const entry of [
    { path: '__tests__/guard.test.mjs', status: 'M', added: false },
    { path: '__tests__/guard.test.mjs', status: 'D', added: false },
    {
      previousPath: '__tests__/guard.test.mjs', path: 'docs/retired-test.md',
      status: 'R100', added: false,
    },
  ]) {
    const report = classifyWriteSet([entry]);
    assert.equal(report.class, CLASS_AUTHORITY_CONTROLLING);
    assert.equal(report.escalates, true);
    assert.ok(report.escalatingPaths.includes('__tests__/guard.test.mjs'));
  }
});

test('the classifier and every agentic-os authority surface control authority', () => {
  assert.ok(AGENTIC_OS_AUTHORITY_PATHS.includes('src/autonomy-class.mjs'));
  assert.ok(AGENTIC_OS_AUTHORITY_PATHS.includes('src/mcp-stdio.mjs'));
  for (const path of [
    'src/authority-record.mjs',
    'src/recovery-candidate.mjs',
    'src/recovery-inventory.mjs',
    'src/completion.mjs',
    'src/github-authority-client.mjs',
    'src/github-transition-client.mjs',
    'src/cleanup.mjs',
    'src/cleanup-quarantine.mjs',
    'src/cleanup-records.mjs',
    'src/github-authority.mjs',
    'src/github-authority-issuer.mjs',
    'src/github-authority-operation.mjs',
    'bin/agentic-os-authority.mjs',
  ]) assert.ok(AGENTIC_OS_AUTHORITY_PATHS.includes(path), path);
  assert.equal(classifyPath('src/canonical-sync.mjs'), CLASS_AUTHORITY_CONTROLLING);
  for (const path of AGENTIC_OS_AUTHORITY_PATHS) {
    assert.equal(classifyPath(path), CLASS_AUTHORITY_CONTROLLING, path);
  }
  for (const path of [
    '.githooks/pre-push',
    '.github/workflows/ci.yml',
    '.circleci/config.yml',
    '.gitlab-ci.yml',
    'CODEOWNERS',
    'config/secrets.json',
    'scripts/writer-lease.mjs',
    'src/admission-policy.ts',
    'tools/release.sh',
    'lib/provider-queue.go',
    'bin/publish.py',
  ]) {
    assert.equal(classifyPath(path), CLASS_AUTHORITY_CONTROLLING, path);
  }
  assert.equal(classifyPath('src/feature.mjs'), null);
});

test('mixed changes resolve upward and authority is outside every standing grant', () => {
  const report = classifyWriteSet([
    'docs/notes.md',
    { path: '__tests__/feature.test.mjs', added: true },
    { path: 'src/feature.mjs', added: true },
    { path: 'src/queue.mjs', added: false },
  ]);
  assert.equal(report.schema, AUTONOMY_CLASS_SCHEMA);
  assert.equal(report.class, CLASS_AUTHORITY_CONTROLLING);
  assert.equal(report.escalates, true);
  assert.deepEqual(report.escalatingPaths, ['src/queue.mjs']);
  for (const grantCeiling of CLASS_ORDER) {
    assert.equal(coversClass({ grantCeiling, derivedClass: report.class }), false);
  }
  assert.equal(coversClass({
    grantCeiling: CLASS_BEHAVIORAL,
    derivedClass: CLASS_ADDITIVE_CONTRACT,
  }), true);
  assert.deepEqual(classifyWriteSet([]), {
    schema: AUTONOMY_CLASS_SCHEMA,
    class: CLASS_DOCS_ONLY,
    escalates: false,
    paths: [],
    escalatingPaths: [],
  });
});

test('NUL name-status parsing preserves whitespace and both rename endpoints', () => {
  const parsed = parseNameStatusZ(Buffer.from([
    'A',
    'src/new module.mjs',
    'M',
    'docs/tab\tand\nnewline.md',
    'R075',
    '.github/workflows/ci.yml',
    'docs/retired gate.yml',
    '',
  ].join('\0')));
  assert.deepEqual(parsed, [
    { path: 'src/new module.mjs', status: 'A', added: true },
    { path: 'docs/tab\tand\nnewline.md', status: 'M', added: false },
    {
      path: 'docs/retired gate.yml',
      previousPath: '.github/workflows/ci.yml',
      status: 'R075',
      added: false,
    },
  ]);
  const report = classifyWriteSet(parsed);
  assert.equal(report.class, CLASS_AUTHORITY_CONTROLLING);
  assert.deepEqual(report.escalatingPaths, ['.github/workflows/ci.yml']);
});

test('the NUL parser fails closed on truncated, invalid, and escaping records', () => {
  assert.throws(() => parseNameStatusZ('M\0docs/file.md'), /NUL-terminated/u);
  assert.throws(() => parseNameStatusZ('Q\0docs/file.md\0'), /invalid git name-status/u);
  assert.throws(() => parseNameStatusZ('R100\0docs/old.md\0'), /incomplete git name-status/u);
  assert.throws(() => parseNameStatusZ('M\0../outside\0'), /repository-relative/u);
});

test('write-set collection binds an argv-only merge-base diff with rename detection', () => {
  let observed;
  const entries = collectWriteSet({
    repository: '/repo with spaces',
    base: 'origin/main',
    head: 'HEAD',
    runGit: (args, options) => {
      observed = { args, options };
      return Buffer.from('A\0src/new module.mjs\0');
    },
  });
  assert.deepEqual(observed, {
    args: [
      'diff',
      '--name-status',
      '-z',
      '--find-renames',
      'origin/main...HEAD',
      '--',
    ],
    options: { cwd: '/repo with spaces' },
  });
  assert.deepEqual(entries, [{ path: 'src/new module.mjs', status: 'A', added: true }]);
  assert.throws(() => collectWriteSet({
    repository: '/repo',
    base: '--output=/tmp/unsafe',
    head: 'HEAD',
    runGit: () => { throw new Error('must not execute'); },
  }), /not a Git option/u);
});

test('a moving base does not add unrelated upstream paths to the lane write set', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'agentic-os-autonomy-diverged-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'config', 'user.name', 'Autonomy Fixture');
  git(root, 'config', 'user.email', 'autonomy@example.invalid');
  put(root, 'README.md', 'base\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');
  git(root, 'switch', '--quiet', '-c', 'candidate');
  put(root, 'docs/feature-notes.md', 'lane change\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'lane');
  const head = git(root, 'rev-parse', 'HEAD');
  git(root, 'switch', '--quiet', 'main');
  put(root, '.github/workflows/upstream.yml', 'name: unrelated upstream\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'upstream');
  const movingBase = git(root, 'rev-parse', 'HEAD');

  const entries = collectWriteSet({ repository: root, base: movingBase, head });
  assert.deepEqual(entries, [{ path: 'docs/feature-notes.md', status: 'A', added: true }]);
  assert.equal(classifyWriteSet(entries).class, CLASS_DOCS_ONLY);
});

test('real git diff and CLI preserve spaces, tabs, newlines, and authority renames', (t) => {
  const { root, base, head } = fixture(t);
  const entries = collectWriteSet({ repository: root, base, head });
  const names = entries.map((entry) => entry.path);
  assert.ok(names.includes('docs/new name.md'));
  assert.ok(names.includes('docs/tab\tname.md'));
  assert.ok(names.includes('docs/line\nbreak.md'));
  assert.ok(entries.some((entry) => (
    entry.previousPath === '.github/workflows/ci.yml'
    && entry.path === 'docs/retired gate.yml'
  )));
  assert.equal(classifyWriteSet(entries).class, CLASS_AUTHORITY_CONTROLLING);

  const run = spawnSync(process.execPath, [
    join(projectRoot, 'bin/agentic-os.mjs'),
    'autonomy-class',
    `--base=${base}`,
    `--head=${head}`,
    '--json',
  ], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 2, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.schema, AUTONOMY_CLASS_SCHEMA);
  assert.equal(report.class, CLASS_AUTHORITY_CONTROLLING);
  assert.deepEqual(report.escalatingPaths, ['.github/workflows/ci.yml']);
});

test('the package exposes the concise classifier command', () => {
  const pkg = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['autonomy:class'], 'node bin/agentic-os.mjs autonomy-class');
  assert.equal(pkg.scripts.authority, 'node bin/agentic-os-authority.mjs');
});

test('verifyEnrolledFleetPinDiff demotes only strict fast-forward enrolled consumer fleet pin bumps', () => {
  const oldSha = '1'.repeat(40), newSha = '2'.repeat(40);
  const oldUrl = `https://codeload.github.com/example/gateway/tar.gz/${oldSha}`;
  const newUrl = `https://codeload.github.com/example/gateway/tar.gz/${newSha}`;
  const integrity = `sha512-${'A'.repeat(86)}==`, newIntegrity = `sha512-${'B'.repeat(86)}==`;
  const baseManifest = { name: 'consumer-app', version: '0.1.0', scripts: { test: 'node --test' }, dependencies: { 'example-gateway': oldUrl } };
  const headManifest = { ...baseManifest, dependencies: { 'example-gateway': newUrl } };
  const baseLock = {
    name: 'consumer-app', lockfileVersion: 3,
    packages: {
      '': { name: 'consumer-app', version: '0.1.0', dependencies: { 'example-gateway': oldUrl } },
      'node_modules/example-gateway': { version: '0.1.0', resolved: oldUrl, integrity },
    },
  };
  const headLock = {
    name: 'consumer-app', lockfileVersion: 3,
    packages: {
      '': { name: 'consumer-app', version: '0.1.0', dependencies: { 'example-gateway': newUrl } },
      'node_modules/example-gateway': { version: '0.1.0', resolved: newUrl, integrity: newIntegrity },
    },
  };
  const enrolledPackages = new Map([['example-gateway', 'github.com/example/gateway']]);
  const baseInput = {
    repository: 'github.com/example/consumer', selfRepository: 'github.com/example/agentic-os',
    baseManifest, headManifest, baseLock, headLock, enrolledPackages,
    isProtectedMainFastForward: ({ oldPin, newPin }) => oldPin === oldSha && newPin === newSha,
  };

  const proof = verifyEnrolledFleetPinDiff(baseInput);
  assert.equal(proof.verified, true);
  const classified = classifyCandidateWriteSet(['package.json', 'package-lock.json'], { fleetPinProof: proof });
  assert.equal(classified.class, CLASS_BEHAVIORAL);
  assert.equal(classified.escalates, false);
  assert.equal(coversClass({ grantCeiling: CLASS_BEHAVIORAL, derivedClass: classified.class }), true);
  assert.equal(classifyWriteSet(['package.json', 'package-lock.json']).class, CLASS_AUTHORITY_CONTROLLING);

  for (const invalid of [
    { ...baseInput, repository: 'github.com/example/agentic-os' },
    { ...baseInput, headManifest: { ...headManifest, name: 'agentic-os' } },
    { ...baseInput, headManifest: { ...headManifest, scripts: { test: 'evil' } } },
    { ...baseInput, headManifest: { ...headManifest, dependencies: { ...headManifest.dependencies, lodash: '4.17.21' } } },
    { ...baseInput, headManifest: { ...headManifest, overrides: { 'example-gateway': 'file:local' } } },
    { ...baseInput, headLock: { ...headLock, packages: { ...headLock.packages, 'node_modules/extra': { version: '1.0.0' } } } },
    { ...baseInput, headLock: { ...headLock, packages: { ...headLock.packages, 'node_modules/example-gateway': { version: '0.1.0', resolved: newUrl, integrity: 'bad' } } } },
    { ...baseInput, isProtectedMainFastForward: () => false },
  ]) {
    const denied = verifyEnrolledFleetPinDiff(invalid);
    assert.equal(denied.verified, false);
    const escalated = classifyCandidateWriteSet(['package.json', 'package-lock.json'], { fleetPinProof: denied });
    assert.equal(escalated.class, CLASS_AUTHORITY_CONTROLLING);
    assert.equal(escalated.escalates, true);
  }
});

const ED25519_VECTOR = Object.freeze({
  publicJwk: { kty: 'OKP', crv: 'Ed25519', x: 'ebVWLo_mVPlAeLES6KmLp5AfhTrmlb7X4OORC60ElmQ' },
  grant: {
    schema: 'agentic-x402-spend-grant/v1',
    grantId: 'spg_det_0001',
    ownerSubjectId: 'usr_owner_01',
    delegateKeyId: 'del_agent_01',
    userCartConfirmationRequired: false,
    allowedNetworks: ['eip155:8453', 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'],
    allowedAssets: ['0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'],
    allowedPayees: ['0x209693Bc6afc0C5328bA36FaF03C514EF312287C', '2wKupLR9q6wXYppw8Gr2NvWxKBUqm4PPJKkQfoxHDBg4'],
    maxPerCallAtomic: '2000000',
    maxWindowAtomic: '10000000',
    allowUpfrontFlow: false,
    issuedAt: 1765000000000,
    expiresAt: 1765086400000,
  },
  expectedSignatureHex: '7ad079ddbdb95ce989c7d6b4a0947874d1f05eb1b34cb2b2b5bd580a50b9fcac07ec8a2f524ea69f767a4a3be014b38574db0712bf9a8cad79d6b92c6024e409',
});

test('verifies RFC 8410 Ed25519 deterministic vector and WebCrypto ECDSA P-256 owner capability grants', async () => {
  assert.equal(DEFAULT_CAPABILITY_BUDGET_ATOMIC, 0n);
  const verified = await verifyOwnerCapabilityGrant(
    ED25519_VECTOR.grant, ED25519_VECTOR.expectedSignatureHex, ED25519_VECTOR.publicJwk, { nowMs: 1765000001000 },
  );
  assert.equal(verified.ok, true);
  assert.match(verified.grantDigest, /^[0-9a-f]{64}$/u);

  const expired = await verifyOwnerCapabilityGrant(
    ED25519_VECTOR.grant, ED25519_VECTOR.expectedSignatureHex, ED25519_VECTOR.publicJwk, { nowMs: 1765086400000 },
  );
  assert.equal(expired.ok, false);
  assert.equal(expired.code, 'GRANT_EXPIRED');

  const tampered = await verifyOwnerCapabilityGrant(
    { ...ED25519_VECTOR.grant, maxPerCallAtomic: '9000000' },
    ED25519_VECTOR.expectedSignatureHex, ED25519_VECTOR.publicJwk, { nowMs: 1765000001000 },
  );
  assert.equal(tampered.ok, false);
  assert.equal(tampered.code, 'INVALID_GRANT_SIGNATURE');

  const p256 = await globalThis.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const neutralGrant = { ...ED25519_VECTOR.grant, schema: 'agentic-os/capability-grant/v1', grantId: 'cap_p256_1' };
  const sigHex = await signOwnerCapabilityGrant(neutralGrant, p256.privateKey);
  const pubJwk = await globalThis.crypto.subtle.exportKey('jwk', p256.publicKey);
  const okP256 = await verifyOwnerCapabilityGrant(neutralGrant, sigHex, pubJwk, { nowMs: 1765000001000 });
  assert.equal(okP256.ok, true);
});

test('enforces Tier 0 0n fail-closed default, sandbox block, Tier 1 fenced autonomy, and Tier 2 human review', async () => {
  const baseReq = {
    scheme: 'exact', network: 'eip155:8453', amount: '1000000',
    asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    payTo: '0x209693Bc6afc0C5328bA36FaF03C514EF312287C',
    extra: { paymentFlow: 'authorization' },
  };
  const nowMs = 1765000010000;

  const tier0 = await evaluateApprovalPolicy({ caller: { type: 'direct' }, requirement: baseReq, intentKey: 'intent-0', nowMs });
  assert.equal(tier0.tier, 0);
  assert.equal(tier0.decision, 'deny');
  assert.equal(tier0.code, 'OUTBOUND_SPEND_DISABLED');
  assert.equal(tier0.effectiveCapAtomic, '0');

  const sandboxBlocked = await evaluateApprovalPolicy({
    caller: { type: 'code_execution' }, requirement: baseReq,
    grant: ED25519_VECTOR.grant, grantSignatureHex: ED25519_VECTOR.expectedSignatureHex,
    ownerPublicKey: ED25519_VECTOR.publicJwk, intentKey: 'intent-sandbox', nowMs,
  });
  assert.equal(sandboxBlocked.tier, 0);
  assert.equal(sandboxBlocked.code, 'SANDBOX_CALLER_FORBIDDEN');

  const budgetLedger = createInMemoryCapabilityBudgetLedger();
  const receiptStore = createMemoryFunctionExecutionReceiptStore();
  let calls = 0;
  const policyInput = {
    caller: { type: 'direct' }, requirement: baseReq,
    grant: ED25519_VECTOR.grant, grantSignatureHex: ED25519_VECTOR.expectedSignatureHex,
    ownerPublicKey: ED25519_VECTOR.publicJwk, intentKey: 'intent-1', nowMs, quoteExpiresAtMs: nowMs + 60_000, budgetLedger,
  };
  const firstExec = await executeWithCapabilityPolicy({
    policyInput, executionReceiptStore: receiptStore, runId: 'run-1', callId: 'call-1',
    execute: async () => { calls += 1; return { output: { settled: true, tx: '0xabc' } }; },
  });
  assert.equal(firstExec.status, 'completed');
  assert.equal(firstExec.verdict.tier, 1);
  assert.equal(firstExec.verdict.decision, 'allow_autonomous');
  assert.equal(calls, 1);
  assert.equal(budgetLedger.snapshot('spg_det_0001').spentAtomic, '1000000');

  const replayExec = await executeWithCapabilityPolicy({
    policyInput, executionReceiptStore: receiptStore, runId: 'run-1', callId: 'call-1',
    execute: async () => { calls += 1; return { output: { settled: true, tx: '0xdef' } }; },
  });
  assert.equal(replayExec.status, 'completed');
  assert.equal(replayExec.replayed, true);
  assert.equal(calls, 1);
  assert.deepEqual(replayExec.output, { settled: true, tx: '0xabc' });

  const reviewSecret = 'review-secret-distinct-from-api-session-secret';
  const reviewCoordinator = createGuardrailsHumanReviewRuntime({
    reviewStore: createMemoryHumanReviewStore(), now: () => nowMs,
    authenticateReviewer: async ({ state, evidence }) => {
      const check = verifyReviewerToken(evidence?.token, reviewSecret, state, { now: nowMs });
      return check.valid
        ? { authenticated: true, subjectId: check.claims.sub, evidenceId: check.claims.jti, assurance: 'signed-review-jwt' }
        : { authenticated: false };
    },
  });

  const overPerCallReq = { ...baseReq, amount: '2500000' };
  const paused = await executeWithCapabilityPolicy({
    policyInput: { ...policyInput, requirement: overPerCallReq, intentKey: 'intent-tier2' },
    reviewCoordinator, runId: 'run-2',
    execute: async () => { throw new Error('must pause before execution'); },
  });
  assert.equal(paused.status, 'paused');
  assert.equal(paused.verdict.tier, 2);
  assert.equal(paused.verdict.decision, 'require_human_review');
  assert.match(paused.verdict.reason, /amount_exceeds_per_call_cap/u);

  const resumeState = paused.review.resumeState;
  const reviewerJwt = mintReviewerToken({
    secret: reviewSecret, subject: 'owner_reviewer_1',
    reviewId: resumeState.reviewId, runId: resumeState.runId,
    conversationId: resumeState.conversationId, actionDigest: resumeState.actionDigest, now: nowMs,
  });
  const resolved = await reviewCoordinator.resolveReview({
    state: resumeState,
    resolution: { reviewId: resumeState.reviewId, decision: 'approve', reviewerEvidence: { token: reviewerJwt } },
  });
  assert.equal(resolved.status, 'approved');
  assert.equal(resolved.action.payload.intentKey, 'intent-tier2');

  const replayResolve = await reviewCoordinator.resolveReview({
    state: resumeState,
    resolution: { reviewId: resumeState.reviewId, decision: 'approve', reviewerEvidence: { token: reviewerJwt } },
  });
  assert.equal(replayResolve.status, 'blocked');
  assert.equal(replayResolve.reasonCode, 'review_missing_or_consumed');

  const upfrontVerdict = await evaluateApprovalPolicy({
    ...policyInput, requirement: { ...baseReq, extra: { paymentFlow: 'upfront' } }, intentKey: 'intent-upfront',
  });
  assert.equal(upfrontVerdict.tier, 2);
  assert.match(upfrontVerdict.reason, /unapproved_payment_flow:upfront/u);
});
