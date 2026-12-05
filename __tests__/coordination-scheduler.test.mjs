import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCoordinationSchedule } from "../runtime/planning/coordination-scheduler-contract.mjs";
import {
  WRITE_SCOPE_SUGGESTION_SCHEMA,
  discoverStaticImportClosure,
  suggestWriteScope,
} from "../scripts/suggest-write-scope.mjs";
import {
  FLEET_SCHEMA,
  evaluateStagedReuseProof,
  planFleetPins,
  validateOwnershipPolicy,
} from "../bin/agentic-os-fleet.mjs";

const digest = character => character.repeat(64);
const task = (id, overrides = {}) => ({
  id,
  priority: 0,
  dependencies: [],
  declaredWriteSet: [`path:${id}.mjs`, `semantic:${id}`],
  authorityState: "current",
  findings: [],
  ...overrides,
});
const input = tasks => ({ schema: "agentic-coordination-scheduler-input/v1", capacity: 2, tasks });

test("schedules disjoint current claims in one bounded wave", () => {
  const report = buildCoordinationSchedule(input([task("alpha"), task("beta")]));
  assert.deepEqual(report.waves[0].taskIds, ["alpha", "beta"]);
  assert.equal(report.summary.ready, 2);
  assert.equal(report.mutation, false);
  assert.match(report.reportDigest, /^[0-9a-f]{64}$/u);
});

test("keeps a waiting successor non-writing without blocking a disjoint task", () => {
  const report = buildCoordinationSchedule(input([
    task("queued", { authorityState: "waiting-successor" }),
    task("runnable"),
  ]));
  assert.deepEqual(report.ready.map(item => item.taskId), ["runnable"]);
  assert.deepEqual(report.waiting.map(item => item.taskId), ["queued"]);
});

const externalWait = () => ({
  dependencyId: "ci:repository/revision/42/1",
  condition: "The exact published revision passes its required checks.",
  observationDigest: digest("c"),
  recheckTrigger: "Provider completion event or the next independent implementation milestone.",
});

test("a waiting owner's reservation excludes overlaps and their dependents, not independent work", () => {
  for (const owner of [
    { authorityState: "waiting-successor" },
    { externalWait: externalWait() },
  ]) {
    const report = buildCoordinationSchedule(input([
      task("owner", { ...owner, declaredWriteSet: ["path:src/shared/"] }),
      task("overlap", { declaredWriteSet: ["path:src/shared/child.mjs"] }),
      task("dependent", { dependencies: ["overlap"] }),
      task("independent"),
    ]));
    assert.deepEqual(report.ready.map(item => item.taskId), ["independent"]);
    assert.equal(report.waiting.find(item => item.taskId === "overlap").reason, "write-set-reserved");
    assert.deepEqual(report.waiting.find(item => item.taskId === "overlap").related, ["owner"]);
    assert.equal(report.waiting.find(item => item.taskId === "dependent").reason, "dependency-waiting");
  }
});

test("explicit waits preserve bounded evidence and cannot override admission", () => {
  const wait = externalWait(), source = input([
    task("ci", { externalWait: wait }),
    task("child", { dependencies: ["ci"] }),
    task("free"),
  ]);
  const before = structuredClone(source), report = buildCoordinationSchedule(source);
  assert.deepEqual(source, before);
  assert.deepEqual(report.ready.map(item => item.taskId), ["free"]);
  assert.deepEqual(report.waiting.find(item => item.taskId === "ci").externalWait, wait);
  assert.ok(Object.isFrozen(report.waiting[0].externalWait));
  assert.notEqual(report.reportDigest, buildCoordinationSchedule(input([
    ...source.tasks.slice(0, 1).map(item => ({ ...item, externalWait: { ...wait, observationDigest: digest("d") } })),
    ...source.tasks.slice(1),
  ])).reportDigest);
  const refused = buildCoordinationSchedule(input([task("ci", { authorityState: "retired", externalWait: wait })]));
  assert.equal(refused.blocked[0].reason, "write-authority-unavailable");
  assert.equal(refused.ready.length, 0);
});

test("malformed or oversized wait records fail closed", () => {
  for (const wait of [null, {}, { ...externalWait(), extra: true },
    { ...externalWait(), observationDigest: "bad" }, { ...externalWait(), condition: "" },
    { ...externalWait(), recheckTrigger: "x".repeat(1025) }]) {
    assert.throws(() => buildCoordinationSchedule(input([task("ci", { externalWait: wait })])), /external wait/);
  }
});

test("wait evidence conforms to the published closed disposition schema", () => {
  const schema = JSON.parse(readFileSync(new URL("../runtime/planning/coordination-scheduler-report.v1.schema.json", import.meta.url), "utf8"));
  const report = buildCoordinationSchedule(input([task("ci", { externalWait: externalWait() }), task("free")]));
  const disposition = schema.$defs.disposition, wait = schema.$defs.externalWait;
  assert.equal(disposition.additionalProperties, false);
  assert.equal(disposition.properties.externalWait.$ref, "#/$defs/externalWait");
  for (const item of [...report.ready, ...report.waiting]) {
    assert.ok(Object.keys(item).every(key => Object.hasOwn(disposition.properties, key)));
    if (!item.externalWait) continue;
    assert.deepEqual(Object.keys(item.externalWait).sort(), [...wait.required].sort());
    for (const [key, value] of Object.entries(item.externalWait)) {
      const rule = wait.properties[key].$ref ? schema.$defs.digest : wait.properties[key];
      assert.equal(typeof value, rule.type);
      if (rule.pattern) assert.match(value, new RegExp(rule.pattern));
      else assert.ok(value.length >= rule.minLength && value.length <= rule.maxLength);
    }
  }
});

test("records proven disjoint global attention without blocking", () => {
  const report = buildCoordinationSchedule(input([task("candidate", {
    findings: [{
      code: "foreign-attention-required",
      blockScope: "global",
      affectedWriteSet: ["path:foreign.mjs", "semantic:foreign"],
      evidenceDigest: digest("a"),
    }],
  })]));
  assert.equal(report.summary.ready, 1);
  assert.equal(report.nonBlockingAttention.length, 1);
});

test("fails closed when global attention has no disjoint scope proof", () => {
  const report = buildCoordinationSchedule(input([task("candidate", {
    findings: [{ code: "unknown-owner", blockScope: "global", affectedWriteSet: null,
      evidenceDigest: digest("b") }],
  })]));
  assert.equal(report.summary.blocked, 1);
  assert.equal(report.blocked[0].reason, "admission-finding");
});

test("serializes overlapping candidates and respects dependencies", () => {
  const shared = ["path:shared.mjs", "semantic:shared"];
  const report = buildCoordinationSchedule(input([
    task("first", { priority: 2, declaredWriteSet: shared }),
    task("second", { priority: 1, declaredWriteSet: shared }),
    task("child", { dependencies: ["first"] }),
  ]));
  assert.deepEqual(report.waves, [
    { index: 0, taskIds: ["first"] },
    { index: 1, taskIds: ["second", "child"] },
  ]);
});

test("rejects cyclic task graphs before scheduling", () => {
  assert.throws(() => buildCoordinationSchedule(input([
    task("alpha", { dependencies: ["beta"] }),
    task("beta", { dependencies: ["alpha"] }),
  ])), /dependency cycle/u);
});

test("repo-qualified write scopes run same-filename cross-repo tasks in parallel and serialize same-repo overlaps", () => {
  const report = buildCoordinationSchedule(input([
    task("gateway-pin", { priority: 3, declaredWriteSet: ["repo:github.com/example/gateway:package.json", "repo:github.com/example/gateway:src/x402.mjs"] }),
    task("commerce-pin", { priority: 2, declaredWriteSet: ["repo:github.com/example/commerce:package.json", "repo:github.com/example/commerce:src/edge/x402.ts"] }),
    task("gateway-second", { priority: 1, declaredWriteSet: ["repo:github.com/example/gateway:src"] }),
  ], 4));
  assert.deepEqual(report.waves, [
    { index: 0, taskIds: ["gateway-pin", "commerce-pin"] },
    { index: 1, taskIds: ["gateway-second"] },
  ]);
  assert.throws(() => buildCoordinationSchedule(input([
    task("repo-scoped", { declaredWriteSet: ["repo:github.com/example/gateway:src/a.mjs"] }),
    task("unqualified", { declaredWriteSet: ["path:src/b.mjs"] }),
  ])), /mixed repo and unqualified path/u);
});

function gitCmd(cwd, ...args) {
  return execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args], {
    cwd, encoding: "utf8",
  }).trim();
}

test("suggestWriteScope discovers static reverse-importer closure and accepts agent-graph impactClosure", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "suggest-scope-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "__tests__"), { recursive: true });
  gitCmd(dir, "init", "-q", "--initial-branch=main");
  gitCmd(dir, "config", "user.name", "Test");
  gitCmd(dir, "config", "user.email", "test@example.invalid");
  writeFileSync(join(dir, "src/wire.mjs"), "export const wire = 1;\n");
  writeFileSync(join(dir, "src/service.mjs"), "import { wire } from './wire.mjs';\nexport const run = () => wire;\n");
  writeFileSync(join(dir, "src/unrelated.mjs"), "export const other = 2;\n");
  writeFileSync(join(dir, "__tests__/service.test.mjs"), "import { run } from '../src/service.mjs';\n");
  gitCmd(dir, "add", ".");
  const baseSha = gitCmd(dir, "commit", "-qm", "init") || gitCmd(dir, "rev-parse", "HEAD");

  const localSuggestion = suggestWriteScope({ root: dir, seedPaths: ["src/wire.mjs"], maxHops: 1 });
  assert.equal(localSuggestion.schema, WRITE_SCOPE_SUGGESTION_SCHEMA);
  assert.equal(localSuggestion.authority, false);
  assert.equal(localSuggestion.disjointFromActiveWorktrees, true);
  assert.deepEqual(localSuggestion.editCandidates, ["src/service.mjs", "src/wire.mjs"]);
  assert.deepEqual(localSuggestion.affectedTests, ["__tests__/service.test.mjs"]);
  assert.equal(localSuggestion.writeFlag, "--write=__tests__/service.test.mjs,src/service.mjs,src/wire.mjs");
  assert.equal(localSuggestion.autonomyClass.class, "authority-controlling");
  assert.deepEqual(localSuggestion.autonomyClass.escalatingPaths, ["__tests__/service.test.mjs"]);

  const codeOnlySuggestion = suggestWriteScope({ root: dir, seedPaths: ["src/wire.mjs"], maxHops: 1, includeTests: false });
  assert.equal(codeOnlySuggestion.autonomyClass.class, "behavioral");
  assert.equal(codeOnlySuggestion.autonomyClass.escalates, false);

  const graphClosure = discoverStaticImportClosure({
    root: dir, seedPaths: ["src/wire.mjs"],
    impactClosure: { snapshotDigest: "a".repeat(64), editCandidates: ["src/wire.mjs", "src/service.mjs"], affectedTests: ["__tests__/service.test.mjs"] },
  });
  assert.equal(graphClosure.source, "agent-graph-impact-closure");
  assert.equal(graphClosure.snapshotDigest, "a".repeat(64));

  const withWaves = suggestWriteScope({
    root: dir, seedPaths: ["src/wire.mjs"], impactClosure: graphClosure,
    allocationInput: {
      schema: FLEET_SCHEMA,
      source: { repository: "github.com/example/owner", revision: baseSha, path: "docs/plan.md" },
      requirements: [{ id: "REQ-1", acceptance: "pass" }, { id: "REQ-2", acceptance: "pass" }],
      tasks: [
        { id: "wave-0-owner", owner: { subject: "u", device: "d" }, scope: "#owner", contextRef: "c1", requirements: ["REQ-1"], writes: [{ repository: "github.com/example/owner", paths: ["src/wire.mjs"] }], dependsOn: [] },
        { id: "wave-1-consumer", owner: { subject: "u", device: "d" }, scope: "#consumer", contextRef: "c2", requirements: ["REQ-2"], writes: [{ repository: "github.com/example/consumer", paths: ["src/client.mjs"] }], dependsOn: ["wave-0-owner"] },
      ],
    },
  });
  assert.equal(withWaves.fleetOk, true);
  assert.deepEqual(withWaves.fleetWaves, [["wave-0-owner"], ["wave-1-consumer"]]);
});

test("staged reuse proofs eliminate pre-cutover entry deadlocks while failing unpromoted releases and planning pins", (t) => {
  const workspace = mkdtempSync(join(tmpdir(), "fleet-plan-pins-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const ownerDir = join(workspace, "owner-repo"), consumerDir = join(workspace, "consumer-repo");
  mkdirSync(join(ownerDir, "src"), { recursive: true });
  mkdirSync(consumerDir, { recursive: true });
  for (const dir of [ownerDir, consumerDir]) {
    gitCmd(dir, "init", "-q", "--initial-branch=main");
    gitCmd(dir, "config", "user.name", "Test");
    gitCmd(dir, "config", "user.email", "test@example.invalid");
  }
  writeFileSync(join(ownerDir, "src/x402.mjs"), "export const v = 1;\n");
  gitCmd(ownerDir, "add", "."); gitCmd(ownerDir, "commit", "-qm", "v1");
  const v1 = gitCmd(ownerDir, "rev-parse", "HEAD");
  writeFileSync(join(ownerDir, "src/x402.mjs"), "export const v = 2;\n");
  gitCmd(ownerDir, "add", "."); gitCmd(ownerDir, "commit", "-qm", "v2");
  const v2 = gitCmd(ownerDir, "rev-parse", "HEAD");
  gitCmd(ownerDir, "update-ref", "refs/remotes/origin/main", v2);
  writeFileSync(join(consumerDir, "package.json"), JSON.stringify({
    dependencies: { "owner-pkg": `https://codeload.github.com/example/owner-repo/tar.gz/${v1}` },
  }));
  gitCmd(consumerDir, "add", "."); gitCmd(consumerDir, "commit", "-qm", "pin v1");

  const policy = validateOwnershipPolicy({
    schema: "agentic-os/fleet-ownership-policy/v1",
    repositories: [
      { id: "github.com/example/owner-repo", directory: "owner-repo", role: "source", planningRoots: ["docs"] },
      { id: "github.com/example/consumer-repo", directory: "consumer-repo", role: "source", planningRoots: ["docs"] },
    ],
    responsibilities: [{
      id: "x402-wire", owner: "github.com/example/owner-repo", source: "src/x402.mjs",
      consumers: ["github.com/example/consumer-repo"],
      discovery: { kinds: ["contract"], summary: "x402 wire", transport: "module" },
      reuse: [{
        consumer: "github.com/example/consumer-repo", manifest: "package.json", package: "owner-pkg",
        entry: "src/consume.mjs", specifier: "owner-pkg/x402", stage: "declared", continuityId: "X402-WAVE-001",
      }],
    }],
    historical: [],
  });
  const proof = policy.responsibilities[0].reuse[0];
  assert.deepEqual(evaluateStagedReuseProof(proof, { entryExists: false }), { ok: true, stage: "declared", entryDeferred: true });
  assert.equal(evaluateStagedReuseProof(proof, { entryExists: true, imports: [] }).ok, false);
  assert.equal(evaluateStagedReuseProof(proof, { entryExists: true, imports: ["owner-pkg/x402"] }).ok, true);
  assert.equal(evaluateStagedReuseProof(proof, { entryExists: true, imports: ["owner-pkg/x402"], requireReleasePins: true }).code, "unpromoted-declared-reuse-proof");

  const pinPlan = planFleetPins({ policyValue: policy, workspaceRoot: workspace });
  assert.equal(pinPlan.schema, "agentic-os/fleet-pin-plan/v1");
  assert.equal(pinPlan.staleBindings.length, 1);
  assert.equal(pinPlan.staleBindings[0].currentRevision, v1);
  assert.equal(pinPlan.staleBindings[0].targetMainRevision, v2);
  assert.equal(pinPlan.staleBindings[0].fastForward, true);
});
