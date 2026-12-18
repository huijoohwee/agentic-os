import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PassThrough } from "node:stream";
import { execFileSync, spawnSync } from "node:child_process";
import { fingerprintDirectory, parseLocalReviewProfile, reviewLocalDiff } from "../src/local-review.mjs";
import { createMlxVlmAdapter } from "../src/local-review-mlx.mjs";

import { resolveModelProviderEnvironment } from "../runtime/adapters/model-config.js";
import {
  ModelProviderBlock,
  createModelProviderRuntime,
} from "../runtime/adapters/model-providers.js";

function provider(overrides = {}) {
  return {
    id: "primary-provider",
    revision: "provider-v1",
    adapterId: "primary-adapter",
    models: [
      { id: "balanced-model", features: ["tools", "structured-output"] },
      { id: "fast-model", features: ["tools"] },
    ],
    transports: [
      { id: "request", delivery: "complete", connection: "per-run" },
      { id: "socket", delivery: "incremental", connection: "reusable" },
    ],
    defaultModelId: "balanced-model",
    defaultTransportId: "request",
    ...overrides,
  };
}

test("resolves a revision-fenced process default without executing a provider", () => {
  const runtime = createModelProviderRuntime({
    processDefault: { providerId: "primary-provider" },
  });
  assert.equal(runtime.registerProvider(provider()).status, "registered");
  assert.equal(runtime.registerProvider(provider()).status, "already_registered");

  const result = runtime.resolve({ requirements: { features: ["tools"] } });
  assert.equal(result.status, "ready");
  assert.deepEqual(result.provider, {
    id: "primary-provider",
    revision: "provider-v1",
    adapterId: "primary-adapter",
  });
  assert.deepEqual(result.model, {
    id: "balanced-model",
    features: ["tools", "structured-output"],
    source: "provider-default",
  });
  assert.deepEqual(result.transport, {
    id: "request",
    delivery: "complete",
    connection: "per-run",
    source: "provider-default",
  });
  assert.equal(result.evidence.providerExecutionStatus, "unverified");
  assert.equal(Object.isFrozen(result), true);
});

test("uses agent selection before run and process defaults", () => {
  const runtime = createModelProviderRuntime({
    processDefault: { providerId: "primary-provider", modelId: "balanced-model" },
  });
  runtime.registerProvider(provider());

  const agent = runtime.resolve({
    agentModel: { providerId: "primary-provider", modelId: "fast-model" },
    runDefault: { providerId: "primary-provider", modelId: "balanced-model" },
  });
  assert.equal(agent.model.id, "fast-model");
  assert.equal(agent.model.source, "agent");
  assert.equal(agent.evidence.providerSelectionSource, "agent");

  const run = runtime.resolve({
    runDefault: { providerId: "primary-provider", modelId: "fast-model" },
  });
  assert.equal(run.model.id, "fast-model");
  assert.equal(run.model.source, "run-default");
});

test("selects transport independently and enforces delivery and connection requirements", () => {
  const runtime = createModelProviderRuntime({
    processDefault: { providerId: "primary-provider", transportId: "request" },
  });
  runtime.registerProvider(provider());

  const result = runtime.resolve({
    agentModel: { providerId: "primary-provider", modelId: "fast-model" },
    runDefault: { providerId: "primary-provider", transportId: "socket" },
    requirements: { delivery: "incremental", connection: "reusable" },
  });
  assert.equal(result.status, "ready");
  assert.equal(result.transport.id, "socket");
  assert.equal(result.transport.source, "run-default");

  const mismatch = runtime.resolve({
    agentModel: { providerId: "primary-provider", modelId: "fast-model", transportId: "request" },
    requirements: { delivery: "incremental" },
  });
  assert.equal(mismatch.status, "blocked");
  assert.equal(mismatch.reasonCode, "transport_delivery_mismatch");
});

test("blocks missing providers, models, defaults, and required model features", () => {
  const runtime = createModelProviderRuntime();
  assert.equal(runtime.resolve().reasonCode, "model_default_missing");
  runtime.registerProvider(provider());
  assert.equal(
    runtime.resolve({ agentModel: { providerId: "missing-provider", modelId: "fast-model" } }).reasonCode,
    "provider_missing",
  );
  assert.equal(
    runtime.resolve({ agentModel: { providerId: "primary-provider", modelId: "missing-model" } }).reasonCode,
    "model_missing",
  );
  assert.equal(runtime.resolve({
    agentModel: { providerId: "primary-provider", modelId: "fast-model" },
    requirements: { features: ["structured-output"] },
  }).reasonCode, "model_features_missing");
});

test("provider revisions, capacity, bounds, and removal fail closed", () => {
  const runtime = createModelProviderRuntime({ maxProviders: 1, maxModelsPerProvider: 2 });
  runtime.registerProvider(provider());
  assert.throws(
    () => runtime.registerProvider(provider({ adapterId: "changed-without-revision" })),
    (error) => error instanceof ModelProviderBlock && error.reasonCode === "provider_revision_conflict",
  );
  assert.throws(
    () => runtime.registerProvider(provider({ id: "second-provider", revision: "second-v1" })),
    (error) => error instanceof ModelProviderBlock && error.reasonCode === "provider_capacity",
  );
  assert.throws(
    () => runtime.registerProvider(provider({
      revision: "provider-v2",
      models: [
        { id: "one", features: [] },
        { id: "two", features: [] },
        { id: "three", features: [] },
      ],
      defaultModelId: "one",
    })),
    /at most 2 entries/,
  );
  assert.equal(runtime.registerProvider(provider({ revision: "provider-v2" })).status, "replaced");
  assert.throws(
    () => runtime.removeProvider({ providerId: "primary-provider", revision: "provider-v1" }),
    (error) => error instanceof ModelProviderBlock && error.reasonCode === "provider_revision_stale",
  );
  assert.equal(runtime.removeProvider({ providerId: "primary-provider", revision: "provider-v2" }), true);
  assert.equal(runtime.stats().processDefaultConfigured, false);
});

test("environment configuration requires neutral explicit fields and never returns credentials", () => {
  const empty = resolveModelProviderEnvironment({
    SEA_LION_MODEL: "legacy-alias-must-not-configure",
    UNSUPPORTED_LEGACY_MODEL_PROVIDER: "legacy-alias-must-not-configure",
  });
  assert.equal(empty.ready, false);
  assert.equal(empty.providerId, "");
  assert.ok(empty.issues.includes("providerId_missing"));

  const configured = resolveModelProviderEnvironment({
    AGENT_MODEL_PROVIDER: "primary-provider",
    AGENT_MODEL_PROVIDER_REVISION: "provider-v1",
    AGENT_MODEL_ADAPTER: "primary-adapter",
    AGENT_MODEL_ENDPOINT: "https://models.example/v1/run",
    AGENT_MODEL_ID: "balanced-model",
    AGENT_MODEL_API_KEY_ENV: "PRIMARY_PROVIDER_KEY",
    AGENT_MODEL_TRANSPORT: "request",
    AGENT_MODEL_TRANSPORT_DELIVERY: "complete",
    AGENT_MODEL_TRANSPORT_CONNECTION: "per-run",
    AGENT_MODEL_FEATURES: "tools, structured-output,tools",
    PRIMARY_PROVIDER_KEY: "server-side-secret",
  });
  assert.equal(configured.ready, true);
  assert.equal(configured.apiKeyPresent, true);
  assert.deepEqual(configured.features, ["tools", "structured-output"]);
  assert.equal(configured.providerDefinition.defaultModelId, "balanced-model");
  assert.equal(JSON.stringify(configured).includes("server-side-secret"), false);
});

test("environment endpoint and transport metadata reject unsafe or unsupported values", () => {
  const invalid = resolveModelProviderEnvironment({
    AGENT_MODEL_PROVIDER: "primary-provider",
    AGENT_MODEL_PROVIDER_REVISION: "provider-v1",
    AGENT_MODEL_ADAPTER: "primary-adapter",
    AGENT_MODEL_ENDPOINT: "http://models.example/v1/run",
    AGENT_MODEL_ID: "balanced-model",
    AGENT_MODEL_API_KEY_ENV: "PRIMARY_PROVIDER_KEY",
    AGENT_MODEL_TRANSPORT: "request",
    AGENT_MODEL_TRANSPORT_DELIVERY: "chunks",
    AGENT_MODEL_TRANSPORT_CONNECTION: "forever",
  });
  assert.equal(invalid.ready, false);
  assert.ok(invalid.issues.includes("endpoint_missing"));
  assert.ok(invalid.issues.includes("delivery_unsupported"));
  assert.ok(invalid.issues.includes("connection_unsupported"));

  const local = resolveModelProviderEnvironment({
    AGENT_MODEL_PROVIDER: "local-provider",
    AGENT_MODEL_PROVIDER_REVISION: "local-v1",
    AGENT_MODEL_ADAPTER: "local-adapter",
    AGENT_MODEL_ENDPOINT: "http://127.0.0.1:4040/run",
    AGENT_MODEL_ID: "local-model",
    AGENT_MODEL_API_KEY_ENV: "LOCAL_MODEL_KEY",
    AGENT_MODEL_TRANSPORT: "local-request",
    AGENT_MODEL_TRANSPORT_DELIVERY: "complete",
    AGENT_MODEL_TRANSPORT_CONNECTION: "per-run",
  });
  assert.equal(local.ready, true);
});

const sha = value => createHash('sha256').update(value).digest('hex');
const run = (cwd, ...args) => execFileSync(args[0], args.slice(1), { cwd, stdio: 'pipe' }).toString().trim();
const mit = 'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy.\n';
const apache = 'Apache License\nVersion 2.0, January 2004\nhttp://www.apache.org/licenses/\n';

async function fixture(t, changedSource = 'export function add(a,b){return a+b;}\n') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-local-review-test-')));
  t.after(() => {
    execFileSync('/bin/chmod', ['-R', 'u+w', root]);
    rmSync(root, { recursive: true, force: true });
  });
  const repo = join(root, 'repo'); mkdirSync(repo);
  run(repo, 'git', 'init', '-q'); run(repo, 'git', 'config', 'user.email', 'review@example.test');
  run(repo, 'git', 'config', 'user.name', 'Review Fixture');
  mkdirSync(join(repo, 'docs')); mkdirSync(join(repo, 'src'));
  writeFileSync(join(repo, 'docs/accepted-plan.md'), '---\ndoc_type: PRD-TAD-ADR-MVP-GTM\n---\n\n## Criteria\n\n| LAR-01 | Bind exact review inputs. |\n| LAR-04 | Preserve shared findings. |\n');
  writeFileSync(join(repo, 'src/calc.mjs'), 'export function add(a,b){return a-b;}\n');
  run(repo, 'git', 'add', '.'); run(repo, 'git', 'commit', '-qm', 'accepted baseline');
  const base = run(repo, 'git', 'rev-parse', 'HEAD');
  writeFileSync(join(repo, 'src/calc.mjs'), changedSource);
  run(repo, 'git', 'add', 'src/calc.mjs'); run(repo, 'git', 'commit', '-qm', 'candidate');
  const head = run(repo, 'git', 'rev-parse', 'HEAD');

  const modelDirectory = join(root, 'model'), runtimeDirectory = join(root, 'site-packages'), pythonPath = join(root, 'python');
  mkdirSync(modelDirectory); mkdirSync(runtimeDirectory);
  writeFileSync(join(modelDirectory, 'LICENSE'), apache);
  writeFileSync(join(modelDirectory, 'weights.safetensors'), 'verified fixture model bytes');
  writeFileSync(join(runtimeDirectory, 'LICENSE'), mit);
  writeFileSync(join(runtimeDirectory, 'mlx_vlm.py'), 'verified fixture runtime bytes');
  writeFileSync(pythonPath, 'fixture-python');
  for (const file of [join(modelDirectory, 'LICENSE'), join(modelDirectory, 'weights.safetensors'),
    join(runtimeDirectory, 'LICENSE'), join(runtimeDirectory, 'mlx_vlm.py'), pythonPath]) chmodSync(file, 0o444);
  chmodSync(modelDirectory, 0o555); chmodSync(runtimeDirectory, 0o555);
  const modelTree = await fingerprintDirectory(modelDirectory, 10_000);
  const runtimeTree = await fingerprintDirectory(runtimeDirectory, 10_000);
  const profile = {
    schema: 'agentic-os/local-review-profile/v1',
    model: { sourceUrl: 'https://huggingface.co/test/model', revision: 'a'.repeat(40), directory: modelDirectory,
      sha256: modelTree.digest, bytes: modelTree.bytes, license: 'Apache-2.0', licenseFile: 'LICENSE', licenseSha256: sha(apache) },
    runtime: { id: 'fake-adapter', sourceUrl: 'https://github.com/example/fake-adapter', revision: 'b'.repeat(40), version: '1.0.0',
      environmentDirectory: runtimeDirectory, environmentSha256: runtimeTree.digest, pythonPath, pythonSha256: sha('fixture-python'),
      license: 'MIT', licenseFile: 'LICENSE', licenseSha256: sha(mit) },
    platforms: [`${process.platform}-${process.arch}`],
    limits: { maxInputTokens: 8000, maxOutputTokens: 2000, timeoutMs: 180000,
      minimumAvailableBytes: 1, maxResidentBytes: 1_000_000 },
    evaluation: null,
  };
  const profilePath = join(root, 'profile.json');
  writeFileSync(profilePath, `${JSON.stringify(profile, null, 2)}\n`);
  return { root, repo, base, head, profile, profilePath };
}

function request(f, extra = {}) {
  return { repo: f.repo, repository: 'example.test/team/repository', plan: 'docs/accepted-plan.md',
    criteria: ['LAR-01', 'LAR-04'], base: f.base, head: f.head, profilePath: f.profilePath, ...extra };
}
function fakeAdapter({ response, onCall = () => {}, availableBeforeRunBytes = 8_000_000_000 } = {}) {
  return async input => {
    onCall(input);
    const value = response ?? { summary: 'One exact candidate pass.', findings: [{
      severity: 'major', file: 'src/calc.mjs', side: 'head', line: 1, criterion: 'LAR-01',
      evidence: 'export function add(a,b){return a+b;}', impact: 'The operation no longer follows its declared arithmetic behavior.',
      remedy: 'Restore addition and verify the expected result with a focused case.',
    }] };
    return { status: 'completed', text: typeof value === 'string' ? value : JSON.stringify(value),
      usage: { inputTokens: 128, outputTokens: 90 }, elapsedMs: 500, peakResidentBytes: 700_000,
      availableBeforeRunBytes, modelDigest: input.verified.modelDigest,
      runtimeDigest: input.verified.runtimeDigest };
  };
}

test('local review consumes the pinned skill and binds plan, candidate, artifact, and advisory output', async t => {
  const f = await fixture(t); let calls = 0, observed;
  const before = run(f.repo, 'git', 'status', '--porcelain');
  const result = await reviewLocalDiff({ ...request(f), adapter: fakeAdapter({ onCall: value => { calls++; observed = value; } }) });
  assert.equal(result.status, 'advisory'); assert.equal(result.authorizesEffects, false);
  assert.equal(result.independentReview, false); assert.equal(result.repository, 'example.test/team/repository');
  assert.equal(result.plan.revision, f.base); assert.deepEqual(result.plan.criteria, ['LAR-01', 'LAR-04']);
  assert.equal(result.base, f.base); assert.equal(result.head, f.head); assert.equal(result.findings[0].severity, 'major');
  assert.equal(result.findings[0].evidence, 'export function add(a,b){return a+b;}');
  assert.equal(result.evaluation.status, 'unvalidated'); assert.equal(calls, 1);
  assert.equal(result.schema, 'agentic-os/local-review/v3');
  assert.equal(result.agent.id, 'code-reviewer');
  assert.equal(result.independentReview, false);
  assert.match(observed.request.agent, /^---\nname: "code-reviewer"/u);
  assert.match(observed.request.procedure, /^---\nname: "code-review"/u);
  assert.equal(observed.request.diff.includes('return a+b'), true);
  assert.equal(run(f.repo, 'git', 'status', '--porcelain'), before);
  assert.equal(Buffer.byteLength(observed.systemPrompt) <= 1_000, true);
  assert.equal(observed.systemPrompt.endsWith('\n'), true);
});

test('a passed adapter reviews without loading the hardware-specific adapter module', async t => {
  const f = await fixture(t); const source = readFileSync(new URL('../src/local-review.mjs', import.meta.url), 'utf8');
  assert.equal(/^import .*local-review-mlx/mu.test(source), false);
  assert.equal(source.match(/local-review-mlx/gu).length, 1);
  const result = await reviewLocalDiff({ ...request(f), adapter: fakeAdapter() });
  assert.equal(result.status, 'advisory'); assert.equal(result.independentReview, false);
});

test('missing plan criteria, stale commits, and non-ancestor candidates refuse before adapter calls', async t => {
  const f = await fixture(t); let calls = 0; const adapter = fakeAdapter({ onCall: () => calls++ });
  for (const invalid of [request(f, { plan: 'docs/missing.md' }), request(f, { criteria: [] }),
    request(f, { head: 'f'.repeat(40) }), request(f, { repository: '' })]) {
    const result = await reviewLocalDiff({ ...invalid, adapter });
    assert.equal(result.status, 'refused');
  }
  assert.equal(calls, 0);
});

test('unknown severities and evidence that is not an exact changed line are refused', async t => {
  const f = await fixture(t);
  for (const finding of [
    { severity: 'P1', file: 'src/calc.mjs', side: 'head', line: 1, criterion: 'LAR-01', evidence: 'export function add(a,b){return a+b;}', impact: 'A specific impact.', remedy: 'A focused remedy.' },
    { severity: 'major', file: 'src/calc.mjs', side: 'head', line: 1, criterion: 'LAR-01', evidence: 'return a+b', impact: 'A specific impact.', remedy: 'A focused remedy.' },
  ]) {
    const result = await reviewLocalDiff({ ...request(f), adapter: fakeAdapter({ response: { summary: 'Review.', findings: [finding] } }) });
    assert.equal(result.status, 'refused');
  }
  for (const response of ['{"summary":"a","summary":"b","findings":[]}',
    '{"summary":"a","findings":[{"severity":"major","severity":"minor"}]}']) {
    const duplicate = await reviewLocalDiff({ ...request(f), adapter: fakeAdapter({ response }) });
    assert.equal(duplicate.status, 'refused'); assert.equal(duplicate.refusal.code, 'model-output-duplicate-key');
  }
});

test('adapter output and resource measurements remain bounded', async t => {
  const f = await fixture(t);
  const lowMemory = await reviewLocalDiff({ ...request(f),
    adapter: fakeAdapter({ availableBeforeRunBytes: f.profile.limits.minimumAvailableBytes - 1 }) });
  assert.equal(lowMemory.status, 'refused'); assert.equal(lowMemory.refusal.code, 'adapter-response-invalid');
  const oversized = await reviewLocalDiff({ ...request(f), adapter: fakeAdapter({ response: 'x'.repeat(64_001) }) });
  assert.equal(oversized.status, 'refused'); assert.equal(oversized.refusal.code, 'model-output-byte-limit-exceeded');
});

test('noncanonical profile JSON rejects duplicate keys and artifact drift refuses', async t => {
  assert.throws(() => parseLocalReviewProfile('{"schema":"a","schema":"b"}\n'), /profile-json-noncanonical/u);
  const f = await fixture(t); const file = join(f.profile.model.directory, 'weights.safetensors');
  chmodSync(file, 0o644); writeFileSync(file, 'drifted model'); chmodSync(file, 0o444);
  const result = await reviewLocalDiff({ ...request(f), adapter: fakeAdapter() });
  assert.equal(result.status, 'refused'); assert.equal(result.refusal.code, 'profile-artifact-digest-mismatch');
});

test('MLX-VLM adapter refuses unsupported platforms before starting a process', async () => {
  let starts = 0;
  const runMlx = createMlxVlmAdapter({ platform: 'linux', architecture: 'x64', spawnImpl: () => { starts++; } });
  await assert.rejects(runMlx({ profile: { runtime: { id: 'mlx-vlm', sourceUrl: 'https://github.com/Blaizzy/mlx-vlm' },
    platforms: ['darwin-arm64'] }, signal: null }), error => error.code === 'mlx-platform-unsupported');
  assert.equal(starts, 0);
});

test('MLX-VLM adapter and fake adapter share the host advisory contract on Apple Silicon', async t => {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') { t.skip('reference adapter requires Apple Silicon'); return; }
  const f = await fixture(t);
  f.profile.runtime.id = 'mlx-vlm'; f.profile.runtime.sourceUrl = 'https://github.com/Blaizzy/mlx-vlm';
  f.profile.platforms = ['darwin-arm64'];
  writeFileSync(f.profilePath, `${JSON.stringify(f.profile, null, 2)}\n`);
  const sandbox = join(f.root, 'sandbox-exec'); writeFileSync(sandbox, '#!/bin/sh\nexit 0\n'); chmodSync(sandbox, 0o755);
  const spawnImpl = () => {
    const child = new EventEmitter(); child.pid = 99_999_999; child.stdin = new PassThrough();
    child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.kill = () => true;
    setImmediate(() => {
      child.stdout.end(JSON.stringify({ text: '{"summary":"No finding.","findings":[]}', inputTokens: 128,
        outputTokens: 90, elapsedMs: 4, peakResidentBytes: 512 }));
      child.emit('close', 0, null);
    });
    return child;
  };
  const adapter = createMlxVlmAdapter({ sandboxExecPath: sandbox, spawnImpl, availableMemory: () => 8_000_000_000 });
  const result = await reviewLocalDiff({ ...request(f), adapter });
  assert.equal(result.status, 'advisory'); assert.equal(result.independentReview, false);
  assert.equal(result.authorizesEffects, false); assert.equal(result.runtime.id, 'mlx-vlm');
  assert.equal(result.base, f.base); assert.equal(result.head, f.head); assert.deepEqual(result.findings, []);
});

test('MLX-VLM adapter denies network and external writes, then returns bounded local output', async t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-mlx-adapter-test-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sandbox = join(root, 'sandbox-exec'); writeFileSync(sandbox, '#!/bin/sh\nexit 0\n'); chmodSync(sandbox, 0o755);
  const profile = { runtime: { id: 'mlx-vlm', sourceUrl: 'https://github.com/Blaizzy/mlx-vlm',
    version: '1.0.0', pythonPath: join(root, 'python') }, model: { directory: join(root, 'model') },
  platforms: ['darwin-arm64'], limits: { minimumAvailableBytes: 64, maxResidentBytes: 1_000_000,
    timeoutMs: 5_000, maxInputTokens: 100, maxOutputTokens: 100 } };
  let observed;
  const spawnImpl = (command, args, options) => {
    observed = { command, args, options };
    const child = new EventEmitter(); child.pid = 99_999_999; child.stdin = new PassThrough();
    child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.kill = () => true;
    setImmediate(() => {
      child.stdout.end(JSON.stringify({ text: '{"summary":"No finding.","findings":[]}', inputTokens: 2,
        outputTokens: 3, elapsedMs: 4, peakResidentBytes: 512 }));
      child.emit('close', 0, null);
    });
    return child;
  };
  const run = createMlxVlmAdapter({ platform: 'darwin', architecture: 'arm64', sandboxExecPath: sandbox,
    spawnImpl, availableMemory: () => 128 });
  const result = await run({ profile, verified: { modelDigest: 'a'.repeat(64), runtimeDigest: 'b'.repeat(64) },
    systemPrompt: 'bounded', request: { diff: 'local source only' }, signal: null, maxElapsedMs: 4_000 });
  assert.equal(result.status, 'completed'); assert.equal(result.usage.inputTokens, 2);
  assert.equal(observed.command, realpathSync(sandbox)); assert.equal(observed.args[0], '-p');
  assert.match(observed.args[1], /\(deny network-outbound\)/u); assert.match(observed.args[1], /\(deny network-inbound\)/u);
  assert.match(observed.args[1], /\(deny file-write\*\)/u); assert.match(observed.args[1], /\(allow file-write\* \(subpath /u);
  assert.equal(observed.args[2], '--'); assert.equal(observed.args[3], profile.runtime.pythonPath);
  assert.equal(observed.options.env.HF_HUB_OFFLINE, '1'); assert.equal(observed.options.env.TRANSFORMERS_OFFLINE, '1');
});

test('MLX-VLM adapter kills its owned process on cancellation', async t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-mlx-cancel-test-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sandbox = join(root, 'sandbox-exec'); writeFileSync(sandbox, '#!/bin/sh\nexit 0\n'); chmodSync(sandbox, 0o755);
  const profile = { runtime: { id: 'mlx-vlm', sourceUrl: 'https://github.com/Blaizzy/mlx-vlm',
    version: '1.0.0', pythonPath: join(root, 'python') }, model: { directory: join(root, 'model') },
  platforms: ['darwin-arm64'], limits: { minimumAvailableBytes: 64, maxResidentBytes: 1_000_000,
    timeoutMs: 5_000, maxInputTokens: 100, maxOutputTokens: 100 } };
  const controller = new AbortController(); let killed = false;
  const spawnImpl = () => {
    const child = new EventEmitter(); child.pid = 99_999_999; child.stdin = new PassThrough();
    child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.kill = () => { killed = true; setImmediate(() => child.emit('close', null, 'SIGKILL')); return true; };
    return child;
  };
  const run = createMlxVlmAdapter({ platform: 'darwin', architecture: 'arm64', sandboxExecPath: sandbox,
    spawnImpl, availableMemory: () => 128 });
  const review = run({ profile, verified: { modelDigest: 'a'.repeat(64), runtimeDigest: 'b'.repeat(64) },
    systemPrompt: 'bounded', request: { diff: 'local source only' }, signal: controller.signal, maxElapsedMs: 4_000 });
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(review, error => error.code === 'cancelled'); assert.equal(killed, true);
});

test('local review evaluation CLI refuses an under-balanced dataset with a privacy-safe receipt', t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-local-review-evaluation-test-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const datasetPath = join(root, 'dataset.json'), profilePath = join(root, 'profile.json');
  const datasetText = `${JSON.stringify({ schema: 'agentic-os/local-review-dataset/v1', cases: [] }, null, 2)}\n`;
  const profileText = '{}\n';
  writeFileSync(datasetPath, datasetText, { mode: 0o600 });
  writeFileSync(profilePath, profileText, { mode: 0o600 });
  const cli = fileURLToPath(new URL('../scripts/agentic-os-review-evaluate.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [cli, `--dataset=${datasetPath}`, `--profile=${profilePath}`], { encoding: 'utf8' });
  assert.equal(result.status, 2, result.stderr);
  const receipt = JSON.parse(result.stdout);
  assert.equal(receipt.status, 'blocked');
  assert.equal(receipt.refusal.code, 'dataset-schema-invalid');
  assert.equal(receipt.authority, false);
  assert.equal(receipt.authorizesEffects, false);
  assert.equal(receipt.independentReview, false);
  assert.equal(receipt.datasetSha256, sha(datasetText));
  assert.equal(receipt.profileSha256, sha(profileText));
  assert.equal(JSON.stringify(receipt).includes(root), false);
});

test('local review evaluation CLI rejects deadlines above the fixed maximum', () => {
  const cli = fileURLToPath(new URL('../scripts/agentic-os-review-evaluate.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [cli, '--timeout-ms=7200001'], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  const receipt = JSON.parse(result.stdout);
  assert.equal(receipt.status, 'blocked');
  assert.equal(receipt.refusal.code, 'cli-arguments-invalid');
  assert.equal(receipt.authorizesEffects, false);
});

test('local review CLI exposes explicit inputs and refuses an unbound request', () => {
  const cli = fileURLToPath(new URL('../bin/agentic-os-review.mjs', import.meta.url));
  const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--profile=/u);
  const missing = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  assert.equal(missing.status, 2);
  const report = JSON.parse(missing.stdout);
  assert.equal(report.status, 'refused');
  assert.equal(report.authorizesEffects, false);
  assert.equal(report.refusal.code, 'request-input-missing');
  const evaluator = fileURLToPath(new URL('../scripts/agentic-os-review-evaluate.mjs', import.meta.url));
  const evaluatorHelp = spawnSync(process.execPath, [evaluator, '--help'], { encoding: 'utf8' });
  assert.equal(evaluatorHelp.status, 0, evaluatorHelp.stderr);
  assert.match(evaluatorHelp.stdout, /--dataset=/u);
  assert.match(evaluatorHelp.stdout, /--profile=/u);
});
