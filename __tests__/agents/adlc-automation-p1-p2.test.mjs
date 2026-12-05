import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

import {
  RECOVERABLE_OPERATION_LOCKS,
  applyOperationLockRecovery,
  planOperationLockRecovery,
  runAuthorizedCloseout,
  verifyDevRelease,
} from '../../lib/dev-release.mjs';
import { audit as auditOwnerReuse, checkOwnerPinCoherence } from '../../scripts/check-owner-reuse.mjs';
import {
  ZERO_EVAL_COST_LOG,
  evaluateToolTrajectory,
  evaluateVerbatimGrounding,
  toToolkitEvaluationOutcome,
} from '../../lib/deterministic-eval.mjs';
import { WRITE_SCOPE_SUGGESTION_SCHEMA, suggestWriteScope } from '../../lib/suggest-write-scope.mjs';
import { ADLC_HOST_TOOLS, handleAdlcHostRequest } from '../../lib/adlc-host-mcp.mjs';
import { createToolSearchRuntime } from '../../runtime/adapters/tool-search.js';
import { GAP_SIGNAL_SCHEMA, gapSignalFromToolSearchDenial } from '../../runtime/adapters/skill-proposer.js';
import { acquireOperationLock, finishOperationLock } from '../../src/git.mjs';
import { TRACE_FIXTURE_SCHEMA, convertTraceToFixture, scrubTraceSecrets } from '../../scripts/trace-to-fixture.mjs';
import { BASELINE, CANDIDATE, PROFILE, createHarness, evidence, observedRun, request } from './agent-toolkit.mjs';

function makeTempGitRepo(t, prefix = 'adlc-p1-p2-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runGit = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  runGit('init', '-q', '-b', 'main');
  runGit('config', 'user.name', 'fixture');
  runGit('config', 'user.email', 'fixture@example.invalid');
  runGit('config', 'commit.gpgsign', 'false');
  return { dir, runGit };
}

test('2a: dev-release configures port 4182 for commerce preview, unwinds locks on SIGTERM, and recovers stranded locks', async t => {
  const { dir, runGit } = makeTempGitRepo(t, 'dev-release-');
  mkdirSync(join(dir, 'public/local-first'), { recursive: true });
  const assetBytes = 'export const draft = 1;\n';
  writeFileSync(join(dir, 'public/local-first/drafts.js'), assetBytes);
  runGit('add', '-A');
  runGit('commit', '-qm', 'init');
  const rev = runGit('rev-parse', 'HEAD');

  const priorPort = process.env.PORT;
  delete process.env.PORT;
  const originalFetch = globalThis.fetch;
  const fetchedUrls = [];
  globalThis.fetch = async url => {
    fetchedUrls.push(String(url));
    return new Response(assetBytes, { status: 200, headers: { 'x-agentic-dev-revision': rev } });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (priorPort !== undefined) process.env.PORT = priorPort;
  });

  const devProof = await verifyDevRelease(
    { repository: 'huijoohwee/agentic-commerce-os', revision: rev, pr: 42, expectedHead: rev, requiredChecks: ['test'], cwd: dir },
    {
      read: path => {
        if (path.endsWith('/pulls/42')) {
          return { merged: true, number: 42, head: { sha: rev }, base: { ref: 'main', repo: { full_name: 'huijoohwee/agentic-commerce-os' } }, merge_commit_sha: rev };
        }
        if (path.endsWith('/branches/main')) return { commit: { sha: rev } };
        if (path.includes('/workflows/ci.yml/runs')) {
          return { workflow_runs: [{ id: 101, run_attempt: 1, event: 'push', head_branch: 'main', head_sha: rev, repository: { full_name: 'huijoohwee/agentic-commerce-os' }, path: '.github/workflows/ci.yml', html_url: 'https://github.com/huijoohwee/agentic-commerce-os/actions/runs/101', status: 'completed', conclusion: 'success' }] };
        }
        return { total_count: 1, jobs: [{ name: 'test', status: 'completed', conclusion: 'success', head_sha: rev, run_id: 101 }] };
      },
    },
  );
  assert.equal(devProof.port, 'http://127.0.0.1:4182/');
  assert.deepEqual(fetchedUrls, ['http://127.0.0.1:4182/agentic-commerce-os/drafts.js']);

  // Verify SIGTERM during runAuthorizedCloseout releases acquireOperationLock via finishOperationLock
  const fakeProcess = new EventEmitter();
  const lock = acquireOperationLock('agentic-os-closeout', dir);
  assert.ok(lock, 'expected closeout lock to be acquired');
  let caughtError = null;
  try {
    let result, error;
    try {
      result = await runAuthorizedCloseout({
        ref: 'agent/device-0232231d4a19/demo-lane',
        expectedHead: rev,
        effects: ['merge'],
        timeoutMs: 30_000,
        processTarget: fakeProcess,
        observe: async () => ({ ref: 'agent/device-0232231d4a19/demo-lane', head: rev, reviewHead: rev, reviewState: 'OPEN', canonicalCurrent: false, mounted: true, clean: true, cleanupSatisfied: false, sourceComplete: false }),
        promote: async () => ({ code: 2 }),
        saveReceipt: async () => {},
        sleep: () => new Promise(resolveSleep => {
          setImmediate(() => fakeProcess.emit('SIGTERM'));
          setTimeout(resolveSleep, 10_000).unref();
        }),
      });
    } catch (err) { error = err; }
    finishOperationLock(lock, { label: 'closeout', result, error });
  } catch (err) {
    caughtError = err;
  }
  assert.equal(caughtError?.reason, 'blocked-closeout-interrupted');
  assert.equal(fakeProcess.listenerCount('SIGTERM'), 0);
  assert.equal(fakeProcess.listenerCount('SIGINT'), 0);
  assert.equal(existsSync(join(dir, '.git/agentic-os-closeout.lock')), false);

  // Verify planOperationLockRecovery & applyOperationLockRecovery for stranded locks
  assert.deepEqual(RECOVERABLE_OPERATION_LOCKS, ['start', 'closeout', 'worktree-cleanup', 'canonical-sync']);
  mkdirSync(join(dir, '.git/agentic-os-closeout.lock'), { mode: 0o700 });
  const plan = planOperationLockRecovery(dir, { lockName: 'closeout' });
  assert.equal(plan.schema, 'agentic-os/operation-lock-recovery-plan/v1');
  assert.throws(() => applyOperationLockRecovery(dir, { lockName: 'closeout', planDigest: plan.planDigest, authorization: plan.authorization, stopped: false }), /stopped: true/);
  const recovered = applyOperationLockRecovery(dir, { lockName: 'closeout', planDigest: plan.planDigest, authorization: plan.authorization, stopped: true });
  assert.equal(recovered.status, 'recovered');
  assert.equal(existsSync(join(dir, '.git/agentic-os-closeout.lock')), false);
  assert.equal(existsSync(join(recovered.archivePath, 'recovery.json')), true);
  const replayed = applyOperationLockRecovery(dir, { lockName: 'closeout', planDigest: plan.planDigest, authorization: plan.authorization, stopped: true });
  assert.equal(replayed.status, 'already-recovered');
});

test('2b: check-owner-reuse detects intra-repo single-owner SHA splits while avoiding legacy baseline false positives', t => {
  const { dir, runGit } = makeTempGitRepo(t, 'owner-coherence-');
  const shaA = '1111111111111111111111111111111111111111';
  const shaB = '2222222222222222222222222222222222222222';
  const shaC = '3333333333333333333333333333333333333333';
  const write = (rel, content) => {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), content);
  };
  const commit = msg => { runGit('add', '-A'); runGit('commit', '-qm', msg); return runGit('rev-parse', 'HEAD'); };

  write('package.json', JSON.stringify({ devDependencies: { airvio: `https://codeload.github.com/huijoohwee/agentic-os/tar.gz/${shaA}` } }));
  write('.github/workflows/ci.yml', `uses: huijoohwee/agentic-os/.github/workflows/reusable.yml@${shaA}\n`);
  write('scripts/owner-revisions.json', JSON.stringify({ 'agentic-os': shaA }));
  write('docs/runtime-readiness-contract.md', `repository: "https://github.com/huijoohwee/agentic-os"\n  ref: "${shaA}"\n`);
  const unifiedBase = commit('unified');
  const policy = { pins: {}, references: [], assets: [] };

  assert.equal(checkOwnerPinCoherence(dir, unifiedBase, undefined, 'consumer-app').discrepancies.length, 0);
  assert.deepEqual(auditOwnerReuse(dir, 'consumer-app', unifiedBase, unifiedBase, policy).errors, []);

  // Introduce split on workflow surface -> audit fails closed
  write('.github/workflows/ci.yml', `uses: huijoohwee/agentic-os/.github/workflows/reusable.yml@${shaB}\n`);
  const splitCandidate = commit('split-workflow');
  const splitAudit = auditOwnerReuse(dir, 'consumer-app', unifiedBase, splitCandidate, policy);
  assert.equal(splitAudit.pinDiscrepancies.length, 1);
  assert.match(splitAudit.errors.join('\n'), /owner-pin-coherence: agentic-os has split intra-repo pins/);

  // Legacy split baseline with unrelated file change -> 0 false-positive errors unless strictCoherence=true
  write('src/unrelated.js', 'export const ok = true;\n');
  const unrelatedOnSplit = commit('unrelated-change');
  assert.deepEqual(auditOwnerReuse(dir, 'consumer-app', splitCandidate, unrelatedOnSplit, policy).errors, []);
  assert.equal(auditOwnerReuse(dir, 'consumer-app', splitCandidate, unrelatedOnSplit, policy, { strictCoherence: true }).errors.length, 1);

  // Partial bump from legacy split {shaA, shaB} to {shaC, shaB} -> caught and rejected!
  write('package.json', JSON.stringify({ devDependencies: { airvio: `https://codeload.github.com/huijoohwee/agentic-os/tar.gz/${shaC}` } }));
  const partialBump = commit('partial-bump');
  assert.match(auditOwnerReuse(dir, 'consumer-app', splitCandidate, partialBump, policy).errors.join('\n'), /owner-pin-coherence/);

  // Full unification to shaC across all surfaces -> accepted with 0 discrepancies even when owner-projections.json pins policy.pins[owner]
  write('.github/workflows/ci.yml', `uses: huijoohwee/agentic-os/.github/workflows/reusable.yml@${shaC}\n`);
  write('scripts/owner-revisions.json', JSON.stringify({ 'agentic-os': shaC }));
  write('docs/runtime-readiness-contract.md', `repository: "https://github.com/huijoohwee/agentic-os"\n  ref: "${shaC}"\n`);
  write('projected.txt', 'projected\n');
  const healedPre = commit('healed-pre');
  const projHash = runGit('rev-parse', `${healedPre}:projected.txt`);
  write('.agentic-os/owner-projections.json', JSON.stringify({ 'projected.txt': { owner: 'agentic-os', source: 'DOCUMENTS.md', pin: shaA } }));
  const healed = commit('healed');
  const projPolicy = { pins: { 'agentic-os': shaA }, references: [], assets: [['agentic-os', 'DOCUMENTS.md', projHash]] };
  const healedAudit = auditOwnerReuse(dir, 'consumer-app', splitCandidate, healed, projPolicy);
  assert.deepEqual(healedAudit.errors, []);
  assert.deepEqual(healedAudit.pinDiscrepancies, []);

  // Ancient AUDITED_BASE (unifiedBase) + refs/remotes/origin/main (splitCandidate) -> 0 false positives on unrelated PR, blocks partial bump
  runGit('update-ref', 'refs/remotes/origin/main', splitCandidate);
  assert.deepEqual(auditOwnerReuse(dir, 'consumer-app', unifiedBase, unrelatedOnSplit, policy).errors, []);
  assert.match(auditOwnerReuse(dir, 'consumer-app', unifiedBase, partialBump, policy).errors.join('\n'), /owner-pin-coherence/);
  const eventPath = join(dir, 'gh-event.json');
  writeFileSync(eventPath, JSON.stringify({ pull_request: { base: { sha: splitCandidate } } }));
  runGit('update-ref', '-d', 'refs/remotes/origin/main');
  assert.deepEqual(auditOwnerReuse(dir, 'consumer-app', unifiedBase, unrelatedOnSplit, policy, { env: { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: eventPath } }).errors, []);
  assert.match(auditOwnerReuse(dir, 'consumer-app', unifiedBase, partialBump, policy, { env: { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: eventPath } }).errors.join('\n'), /owner-pin-coherence/);
  rmSync(eventPath, { force: true });
});

test('2c: deterministic-eval scores trajectories and verbatim grounding at USD 0 and plugs into agent-toolkit', async () => {
  const passTraj = evaluateToolTrajectory(
    [
      { name: 'adlc_doctor', arguments: { repo: 'demo' } },
      { name: 'adlc_suggest_scope', arguments: { repo: 'demo', seedPaths: ['src/index.mjs'] } },
      { name: 'adlc_lane', arguments: { repo: 'demo', scope: 'fix-a', writePaths: ['src/index.mjs'] } },
    ],
    {
      expectedSequence: ['adlc_doctor', 'adlc_lane'],
      requiredSubset: ['adlc_suggest_scope'],
      forbiddenTools: ['adlc_complete'],
      argumentPredicates: { adlc_lane: args => Array.isArray(args.writePaths) && args.writePaths.length === 1 },
    },
  );
  assert.equal(passTraj.passed, true);
  assert.equal(passTraj.score, 1);
  assert.deepEqual(passTraj.costLog, ZERO_EVAL_COST_LOG);

  const failTraj = evaluateToolTrajectory(
    [{ name: 'adlc_complete', arguments: {} }],
    { expectedSequence: ['adlc_doctor'], forbiddenTools: ['adlc_complete'] },
  );
  assert.equal(failTraj.passed, false);
  assert.equal(failTraj.score, 0);
  assert.ok(failTraj.violations.includes('forbidden_tool_called:adlc_complete'));

  const grounded = evaluateVerbatimGrounding(
    'Merged PR #814 at commit 9da29577f0309096e85144126e282dface0611a4 touching `skills/customizations/SKILL.md`.',
    ['{"pr": "#814", "mergeCommit": "9da29577f0309096e85144126e282dface0611a4", "files": ["skills/customizations/SKILL.md"]}'],
  );
  assert.equal(grounded.passed, true);
  assert.equal(grounded.score, 1);

  const hallucinated = evaluateVerbatimGrounding(
    'Verified commit deadbeefcafebabe1234 on PR #999.',
    ['{"pr": "#814", "mergeCommit": "9da29577f0309096e85144126e282dface0611a4"}'],
  );
  assert.equal(hallucinated.passed, false);
  assert.deepEqual([...hallucinated.ungrounded].sort(), ['#999', 'deadbeefcafebabe1234']);

  // Plug toToolkitEvaluationOutcome directly into createAgentToolkitRuntime
  let clockMs = 1_000;
  const clock = { advance: d => { clockMs += d; } };
  const { runtime } = createHarness({
    now: () => clockMs,
    evaluate: async call => {
      const traj = call.candidate.id === 'candidate' ? passTraj : evaluateToolTrajectory([], { requiredSubset: ['adlc_doctor', 'adlc_lane'] });
      return toToolkitEvaluationOutcome(traj, PROFILE.metric, evidence(call.evidence.id));
    },
  });
  await observedRun(runtime, request('base-1', BASELINE), { durationMs: 10 }, clock);
  await observedRun(runtime, request('base-2', BASELINE), { durationMs: 10 }, clock);
  await observedRun(runtime, request('cand-1', CANDIDATE), { durationMs: 10 }, clock);
  await observedRun(runtime, request('cand-2', CANDIDATE), { durationMs: 10 }, clock);
  const cmp = await runtime.compare({ cohortId: 'support-cohort', baseline: BASELINE, candidate: CANDIDATE }, { principalId: 'owner' });
  assert.equal(cmp.recommendation, 'propose');
});

test('2d: suggest-write-scope and adlc-host-mcp expose adlc_suggest_scope and MCP annotations', async t => {
  for (const toolDef of ADLC_HOST_TOOLS) {
    assert.equal(typeof toolDef.annotations?.readOnlyHint, 'boolean', toolDef.name);
    assert.equal(toolDef.annotations?.destructiveHint, false, toolDef.name);
    assert.equal(typeof toolDef.annotations?.idempotentHint, 'boolean', toolDef.name);
  }
  const readOnlyNames = ADLC_HOST_TOOLS.filter(d => d.annotations.readOnlyHint).map(d => d.name).sort();
  assert.deepEqual(readOnlyNames, ['adlc_doctor', 'adlc_status', 'adlc_suggest_scope']);

  const wsRoot = mkdtempSync(join(tmpdir(), 'mcp-ws-'));
  t.after(() => rmSync(wsRoot, { recursive: true, force: true }));
  const repoDir = join(wsRoot, 'sample-repo');
  mkdirSync(join(repoDir, 'src'), { recursive: true });
  mkdirSync(join(repoDir, '__tests__'), { recursive: true });
  mkdirSync(join(repoDir, 'test'), { recursive: true });
  writeFileSync(join(repoDir, '.agentic-os.json'), JSON.stringify({ repository: 'github.com/example/sample-repo' }));
  writeFileSync(join(repoDir, 'src/core.mjs'), 'export const x = 1;\n');
  writeFileSync(join(repoDir, 'src/consumer.mjs'), `${['import', '{ x }', 'from'].join(' ')} './core.mjs';\nexport const y = x + 1;\n`);
  writeFileSync(join(repoDir, '__tests__/consumer.test.mjs'), `${['import', '{ y }', 'from'].join(' ')} '../src/consumer.mjs';\n`);
  writeFileSync(join(repoDir, 'test/impact-contracts.json'), JSON.stringify({
    rules: [{ id: 'core-rule', inputs: ['src/core.mjs'], tests: ['extra.test.mjs'] }],
  }));
  writeFileSync(join(repoDir, '__tests__/extra.test.mjs'), '// contract test\n');
  const runGit = (...args) => execFileSync('git', args, { cwd: repoDir, encoding: 'utf8' }).trim();
  runGit('init', '-q', '-b', 'main');
  runGit('config', 'user.name', 'fixture');
  runGit('config', 'user.email', 'fixture@example.invalid');
  runGit('config', 'commit.gpgsign', 'false');
  runGit('add', '-A');
  runGit('commit', '-qm', 'seed');

  const direct = suggestWriteScope({ root: repoDir, seedPaths: ['src/core.mjs'], maxHops: 1 });
  assert.equal(direct.schema, WRITE_SCOPE_SUGGESTION_SCHEMA);
  assert.equal(direct.authority, false);
  assert.deepEqual(direct.editCandidates, ['src/consumer.mjs', 'src/core.mjs']);
  assert.deepEqual(direct.affectedTests, ['__tests__/consumer.test.mjs', '__tests__/extra.test.mjs']);
  assert.equal(direct.disjointFromActiveWorktrees, true);

  const rpcRes = await handleAdlcHostRequest(
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'adlc_suggest_scope', arguments: { repo: 'sample-repo', seedPaths: ['src/new-feature.mjs'], maxHops: 1 } } },
    { workspaceRoot: wsRoot },
  );
  assert.equal(rpcRes.result.isError, false);
  const parsed = JSON.parse(rpcRes.result.structuredContent.stdout);
  assert.equal(parsed.autonomyClass.class, 'additive-contract');
  assert.deepEqual(parsed.writePaths, ['src/new-feature.mjs']);

  // Active lane worktree overlap detection
  const busyWt = join(wsRoot, 'busy-wt');
  runGit('worktree', 'add', '-q', '-b', 'agent/device-0232231d4a19/busy-lane', busyWt, 'main');
  writeFileSync(join(busyWt, 'src/consumer.mjs'), '// dirty in active lane\n');
  const overlapCheck = suggestWriteScope({ root: repoDir, seedPaths: ['src/core.mjs'], maxHops: 1 });
  assert.equal(overlapCheck.disjointFromActiveWorktrees, false);
  assert.ok(overlapCheck.overlappingLanes.some(o => o.lane === 'agent/device-0232231d4a19/busy-lane' && o.occupied === 'src/consumer.mjs'));
});

test('2e: tool-search onAuthorizeDenial bridges to skill-proposer gap signals and trace-to-fixture scrubs secrets', t => {
  const observedSignals = [];
  const runtime = createToolSearchRuntime({
    searchDeferredTools: async () => ({ toolNames: [], costLog: { model: 'none', prompt_tokens: 0, completion_tokens: 0, cache_hits: 0, estimated_cost_usd: 0 } }),
    onAuthorizeDenial: (denial, meta) => {
      observedSignals.push(gapSignalFromToolSearchDenial(denial, {
        signal_id: `sig-${observedSignals.length + 1}`,
        adapter_id: 'local-tool-search',
        capability: meta.mode,
        missing_tool_names: meta.missing_tool_names,
        observed_at_ms: 1_700_000_000_000,
      }));
    },
  });
  runtime.open({
    sessionId: 'sess-1', catalogRevision: 'cat-1', mode: 'client',
    capabilities: { toolSearch: true, clientSearch: true, hostedSearch: false, namespaces: false },
    tools: [{ type: 'function', name: 'deferred_tool', description: 'Deferred.', deferLoading: true, parameters: { type: 'object', properties: {} }, strict: true, allowedCallers: ['direct'] }],
  });
  const ungranted = runtime.authorize({ sessionId: 'sess-1', toolName: 'missing_tool', caller: 'direct' });
  const unloaded = runtime.authorize({ sessionId: 'sess-1', toolName: 'deferred_tool', caller: 'direct' });
  assert.deepEqual(ungranted, { authorized: false, reasonCode: 'tool_not_granted' });
  assert.deepEqual(unloaded, { authorized: false, reasonCode: 'tool_not_loaded' });
  assert.equal(observedSignals.length, 2);
  assert.equal(observedSignals[0].schema, GAP_SIGNAL_SCHEMA);
  assert.deepEqual(observedSignals[0].missing_tool_names, ['missing_tool']);
  assert.equal(observedSignals[1].denial_reason_code, 'tool_not_loaded');

  // Verify trace-to-fixture secret/PII scrubbing and CLI round-trip
  const tmp = mkdtempSync(join(tmpdir(), 'trace-fix-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const rawTrace = {
    schema: 'agent-toolkit-run/v1',
    runId: 'run-fail-42',
    status: 'failed',
    reasonCode: 'tool_failed',
    costLog: { model: 'local', prompt_tokens: 12, completion_tokens: 4, cache_hits: 2, estimated_cost_usd: 0 },
    spans: [
      { kind: 'tool', toolName: 'fetch_profile', status: 'completed', arguments: { path: '/Users/alice/project/config.json', email: 'alice@example.com' } },
      { kind: 'tool', toolName: 'push_update', status: 'failed', reasonCode: 'tool_failed', arguments: { authorization: 'Bearer secret-jwt-value', note: 'key sk-1234567890abcdef and ghp_1234567890abcdefghij' } },
    ],
  };
  const scrubbed = scrubTraceSecrets(rawTrace);
  assert.equal(scrubbed.costLog.prompt_tokens, 12);
  const inFile = join(tmp, 'trace.json'), outFile = join(tmp, 'fixture.json');
  writeFileSync(inFile, JSON.stringify(rawTrace));
  execFileSync(process.execPath, [resolve(import.meta.dirname, '../../scripts/trace-to-fixture.mjs'), `--input=${inFile}`, `--output=${outFile}`, '--id=reg-42']);
  const fixture = JSON.parse(readFileSync(outFile, 'utf8'));
  assert.equal(fixture.schema, TRACE_FIXTURE_SCHEMA);
  assert.equal(fixture.fixtureId, 'reg-42');
  assert.equal(fixture.defaultEgress, false);
  assert.equal(fixture.estimatedCostUsd, 0);
  assert.deepEqual(fixture.expectedAssertions.expectedToolSequence, ['fetch_profile']);
  assert.deepEqual(fixture.expectedAssertions.forbidReasonCodes, ['tool_failed']);
  const dumped = JSON.stringify(fixture);
  for (const secret of ['alice@example.com', '/Users/alice', 'secret-jwt-value', 'sk-1234567890abcdef', 'ghp_1234567890abcdefghij']) {
    assert.equal(dumped.includes(secret), false, `leaked: ${secret}`);
  }
  assert.equal(fixture.fixtureDigest, convertTraceToFixture(rawTrace, { fixtureId: 'reg-42' }).fixtureDigest);
});
