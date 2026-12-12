import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { workflowObservation } from '../bin/agentic-os-workflow-observation.mjs';
import { validationArguments } from '../bin/agentic-os-validation.mjs';
const sha = 'a'.repeat(40), tree = 'b'.repeat(40);
const source = { repository: 'github.com/example/project', revision: sha, tree };
const digest = value => createHash('sha256').update(value).digest('hex');
const finish = { schema: 'agentic-os/sprint-finish/v1', laneHead: sha, integratedRevision: tree, grantsAuthority: false };
function setup(receipts = { integration: finish }, expected = Object.keys(receipts)) {
  const files = Object.fromEntries(Object.entries(receipts).map(([key, value]) => [key, typeof value === 'string' ? value : JSON.stringify(value)]));
  return { manifest: { schema: 'agentic-os/workflow-observation-input/v1', id: 'test-loop', source, expected,
    phases: Object.entries(files).map(([id, bytes]) => ({ id, file: id, digest: digest(bytes) })) }, read: file => files[file] };
}
test('workflow receipt coverage never becomes release authority or invented duration', () => {
  const { manifest, read } = setup({ integration: { ...finish, secret: 'do-not-export', worktree: '/private/path' } });
  const result = workflowObservation(manifest, read, 1000);
  assert.equal(result.status, 'completed'); assert.equal(result.authority, false);
  assert.equal(result.spans[0].timing.inclusiveMs, null);
  assert.equal(result.spans[1].resources.cpuMs, null);
  assert.equal(result.profile.workflow.receiptAuthorityVerified, false);
  assert(!JSON.stringify(result).includes('do-not-export')); assert(!JSON.stringify(result).includes('/private/path'));
});
test('canonical local repository identities export only a stable digest', () => {
  const localRepository = 'file:///Users/huijoohwee/agentic-os%20repo';
  const { manifest, read } = setup(); manifest.source = { ...source, repository: localRepository };
  const result = workflowObservation(manifest, read, 1000);
  assert.equal(result.profile.workflow.source.repository, 'local:sha256:' + digest(localRepository));
  assert(!JSON.stringify(result).includes(localRepository));
});
test('local repository identities reject noncanonical and unsafe file URLs', () => {
  for (const repository of ['file://host/tmp/repo', 'file:///tmp/../repo', 'file:///tmp/%2e%2e/repo',
    'file:///tmp//repo', 'file:///tmp/repo/', 'file:///tmp/repo?query', 'file:///tmp/repo#fragment']) {
    const { manifest, read } = setup(); manifest.source = { ...source, repository };
    assert.throws(() => workflowObservation(manifest, read, 1000), /blocked-workflow-observation-source/);
  }
});
test('missing phases remain visible and prevent complete workflow status', () => {
  const { manifest, read } = setup(undefined, ['preparation', 'integration', 'runtime']);
  const result = workflowObservation(manifest, read, 1000);
  assert.equal(result.status, 'running'); assert.deepEqual(result.profile.workflow.missing, ['preparation', 'runtime']);
  assert.equal(result.evaluation.score, 1 / 3); assert.equal(result.coverage.partial, true);
});
test('validation resources are preserved once per phase; reused children have unknown current consumption', () => {
  const validation = { schema: 'agentic-os/validation-observation/v1', authority: false, source, status: 'passed',
    startedAt: 100, finishedAt: 200, elapsedMs: 100, resources: { cpuMs: 50, peakMemoryBytes: 200, tokens: 0, costUsd: 0 },
    stages: [{ id: 'unit', status: 'reused', startedAt: 100, finishedAt: 100, elapsedMs: 0, resources: { cpuMs: 99 } }] };
  const { manifest, read } = setup({ checks: validation, integration: finish });
  const result = workflowObservation(manifest, read, 1000);
  assert.equal(result.spans[1].resources.cpuMs, 50); assert.equal(result.spans[1].resources.tokens, 0);
  assert.equal(result.spans.find(row => row.spanId === 'checks/unit').resources.cpuMs, null);
  assert.equal(result.spans[0].resources.cpuMs, null);
});
test('CI steps are tied to the same repository, revision, run and attempt', () => {
  const base = { schema: 'agentic-os/pipeline-observation/v1', authority: false, repo: 'example/project', head: sha, run: 1, attempt: 1 };
  const bytes = [ { ...base, event: 'job_completed', job: { id: 2, steps: [{ number: 1, name: 'Integration', status: 'completed', conclusion: 'success', startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:02Z' }] } },
    { ...base, event: 'completed', conclusion: 'success' } ].map(JSON.stringify).join('\n');
  const { manifest, read } = setup({ ci: bytes });
  const result = workflowObservation(manifest, read, Date.parse('2026-01-01T00:00:03Z'));
  assert.equal(result.spans[2].operation, 'Integration'); assert.equal(result.spans[2].timing.inclusiveMs, 2000);
  const mismatched = bytes.replace('"attempt":1', '"attempt":2');
  manifest.phases[0].digest = digest(mismatched);
  assert.throws(() => workflowObservation(manifest, () => mismatched), /pipeline-binding/);
});
test('digest, source, duplicate evidence and unknown schemas fail closed', () => {
  const { manifest, read } = setup();
  assert.throws(() => workflowObservation(manifest, () => '{}'), /receipt-digest/);
  manifest.source = { ...source, revision: tree };
  assert.throws(() => workflowObservation(manifest, read), /finish-binding/);
  const duplicate = setup({ first: finish, second: finish });
  assert.throws(() => workflowObservation(duplicate.manifest, duplicate.read), /phase/);
  const unknown = setup({ first: { schema: 'unrecognized', ready: true } });
  assert.throws(() => workflowObservation(unknown.manifest, unknown.read), /unsupported-receipt/);
});
test('observation CLI stays read-only and rejects mixed input modes', () => {
  assert.equal(validationArguments(['observe', '--workflow=local.json']).workflow, 'local.json');
  assert.throws(() => validationArguments(['run', '--workflow=local.json']));
  assert.throws(() => validationArguments(['observe', '--workflow=local.json', '--ci-run=1']));
  assert.throws(() => validationArguments(['observe', '--workflow=local.json', '--input=other.json']));
});

test('bounded detail retains all phases and does not call projection omission dropped telemetry', () => {
  const data = { schema: 'agentic-os/validation-observation/v1', authority: false, source, status: 'passed',
    startedAt: 100, finishedAt: 200, elapsedMs: 100, stages: Array.from({ length: 40 }, (_, n) => ({ id: `check-${n}`, status: 'passed', elapsedMs: 1 })) };
  const { manifest, read } = setup({ checks: data, integration: finish });
  const result = workflowObservation(manifest, read, 1000);
  assert.equal(result.spans.length, 32); assert(result.spans.some(row => row.spanId === 'integration'));
  assert.equal(result.coverage.partial, true); assert.equal(result.coverage.droppedEvents, null);
  assert.equal(result.coverage.projectedSpansOmitted, 11);
});

// Native lifecycle collection reuses the projector; no subprocess or provider is invoked by exports.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync, symlinkSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { WORKFLOW_PHASES, collectWorkflow, discoverWorkflowTargets, runWorkflow, readWorkflowManifestPage } from '../bin/agentic-os-workflow.mjs';
import { dispatchInvocation, resolveInvocation } from '../bin/agentic-os-invocation.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { toolArguments, TOOLS } from '../src/mcp-server.mjs';
function localWorkflow(t) {
  const base = mkdtempSync(join(realpathSync(tmpdir()), 'workflow-')), root = join(base, 'project');
  t.after(() => rmSync(base, { recursive: true, force: true })); mkdirSync(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  git('init', '-b', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
  writeFileSync(join(root, 'owned'), 'source'); writeFileSync(join(root,'PRD-TAD-ADR-MVP-GTM.md'),'planning'); git('add', 'owned','PRD-TAD-ADR-MVP-GTM.md'); git('-c', 'commit.gpgsign=false', 'commit', '-m', 'source');
  const revision = git('rev-parse', 'HEAD'), tree = git('rev-parse', 'HEAD^{tree}');
  const receipt = JSON.stringify({ ...finish, laneHead: revision });
  const file = join(base, 'manifest.json'); writeFileSync(join(base, 'finish.json'), receipt);
  const manifest = { schema: 'agentic-os/workflow-observation-input/v1', id: 'local-loop',
    source: { repository: source.repository, revision, tree }, expected: [...WORKFLOW_PHASES],
    phases: [{ id: 'integration', file: 'finish.json', digest: digest(receipt) }] };
  writeFileSync(file, JSON.stringify(manifest)); return { base, root, git, file, manifest };
}
test('collection retains exact receipts privately and survives source removal with explicit missing phases', t => {
  const { base, root, file, manifest } = localWorkflow(t);
  const first = collectWorkflow(root, source.repository, file);
  assert.equal(first.reused, false); assert(first.manifest.startsWith(join(base, '.workspace', '.artifacts', 'workflows')));
  assert.equal(statSync(first.manifest).mode & 0o777, 0o600);
  assert.equal(collectWorkflow(root, source.repository, file).reused, true);
  rmSync(join(base, 'finish.json')); rmSync(file);
  let output; runWorkflow(root, ['export', `--input=${first.manifest}`], { repository: source.repository }, value => { output = JSON.parse(value); });
  assert.equal(output.status, 'running'); assert.equal(output.profile.workflow.missing.length, 6);
  assert.equal(output.profile.workflow.source.revision, manifest.source.revision);
  assert.equal(output.profile.workflow.optimization.authority, false);
  assert.equal(output.spans[0].resources.cpuMs, null);
  writeFileSync(join(dirname(first.manifest), 'integration.json'), '{}');
  assert.throws(() => runWorkflow(root, ['export', `--input=${first.manifest}`], { repository: source.repository }, () => {}), /digest/);
});
test('collection refuses mismatched repository, tree, reduced lifecycle coverage, and corrupt existing storage', t => {
  const { root, file, manifest } = localWorkflow(t);
  assert.throws(() => collectWorkflow(root, 'github.com/other/repo', file), /repository-binding/);
  writeFileSync(file, JSON.stringify({ ...manifest, source: { ...manifest.source, revision: manifest.source.tree } }));
  assert.throws(() => collectWorkflow(root, source.repository, file), /source-binding/);
  writeFileSync(file, JSON.stringify({ ...manifest, source: { ...manifest.source, tree: sha } }));
  assert.throws(() => collectWorkflow(root, source.repository, file), /tree-binding/);
  writeFileSync(file, JSON.stringify({ ...manifest, expected: ['integration'] }));
  assert.throws(() => collectWorkflow(root, source.repository, file), /phase-coverage/);
  writeFileSync(file, JSON.stringify({ ...manifest, phases: [{ ...manifest.phases[0], id: 'runtime' }] }));
  assert.throws(() => collectWorkflow(root, source.repository, file), /phase-schema/);
  writeFileSync(file, JSON.stringify(manifest)); const stored = collectWorkflow(root, source.repository, file);
  writeFileSync(join(dirname(stored.manifest), 'integration.json'), '{}');
  assert.throws(() => collectWorkflow(root, source.repository, file), /storage-drift/);
  assert.throws(() => collectWorkflow(root, source.repository, file), /storage-drift/); // Failed attempts release the lock.
});
test('default target discovery is registered-only, bounded, and metadata-only; configured workspace is respected', t => {
  const { base, root, git } = localWorkflow(t), lane = join(base, '.worktrees', 'project', 'active');
  mkdirSync(dirname(lane), { recursive: true }); git('worktree', 'add', '-b', 'lane', lane);
  mkdirSync(join(base, '.worktrees', 'unregistered'));
  const discovery = discoverWorkflowTargets(root, source.repository);
  assert.equal(discovery.observations.length, 1); assert.equal(discovery.observations[0].path, lane);
  assert.equal(discovery.observations[0].contentLoaded, false);
  const external = join(base, 'another-registry', 'device--scope', 'project');
  git('worktree', 'add', '-b', 'agent/device/scope', external);
  assert.deepEqual(discoverWorkflowTargets(root, source.repository).observations.map(row => row.path).sort(), [lane, external].sort());
  const selected = join(base, 'private-workspace'); git('config', 'agentic-os.workspaceRoot', selected);
  assert.equal(discoverWorkflowTargets(root, source.repository).workspace, selected);
  git('config', 'agentic-os.workspaceRoot', '../private-workspace');
  assert.equal(discoverWorkflowTargets(lane, source.repository).workspace, selected);
  git('config', '--unset', 'agentic-os.workspaceRoot');
  symlinkSync(root, join(base, '.workspace'));
  assert.throws(() => discoverWorkflowTargets(root, source.repository), /directory ancestor/);
});
test('CLI, MCP and slash bindings share one workflow owner and exact effect semantics', () => {
  for (const operation of ['targets', 'collect', 'export', 'recommend']) {
    const args = operation === 'targets' ? {} : { input: './receipt manifest.json' };
    const argv = toolArguments(`workflow.${operation}`, args);
    assert.equal(validateCommandArguments(argv[0], argv.slice(1)), null);
    const semantic = operation === 'collect' ? 'mutating' : 'read-only';
    const tuple = [`/workflow.${operation}`, `#${semantic}`, ...(args.input ? [`@input:${args.input}`] : [])];
    assert.deepEqual(dispatchInvocation(resolveInvocation(tuple)).argv, argv.slice(1));
    assert.equal(TOOLS.find(tool => tool.name === `workflow.${operation}`).annotations.readOnlyHint, operation !== 'collect');
  }
  assert.throws(() => toolArguments('workflow.export', { input: 'x', authority: true }));
  assert.notEqual(validateCommandArguments('workflow', ['collect']), null);
  assert.equal(resolveInvocation(['/workflow.collect', '#read-only', '@input:x']).ok, false);
});

test('immutable multi-worktree root binds planning, survives pagination, and streams the existing JSON/SSE envelope',t=>{
 const {root,base,file,manifest}=localWorkflow(t),members=[];
 for(const worktreeId of ['source','deployment']){
  writeFileSync(file,JSON.stringify({...manifest,id:worktreeId,context:{workflowId:'whole-adlc',worktreeId}}));
  const child=collectWorkflow(root,source.repository,file);members.push({id:worktreeId,file:child.manifest,digest:child.digest});
 }
 const group={schema:'agentic-os/workflow-group/v1',id:'whole-adlc',source:manifest.source,members,releaseTargets:['deployment'],
  planning:{repository:source.repository,revision:manifest.source.revision,path:'PRD-TAD-ADR-MVP-GTM.md',digest:digest('planning')}};
 writeFileSync(file,JSON.stringify(group));const saved=collectWorkflow(root,source.repository,file);
 assert.equal(saved.members,2);assert.equal(saved.sequence,1);assert.equal(collectWorkflow(root,source.repository,file).reused,true);
 let stream;runWorkflow(root,['export',`--input=${saved.manifest}`,'--format=sse'],{repository:source.repository},text=>stream=text);
 assert(stream.endsWith('data: [DONE]\n'));const snapshot=JSON.parse(stream.split('\n')[0].slice(6));
 assert.equal(snapshot.schema,'agent-toolkit-run/v1');assert.equal(snapshot.spans.length,5);
 assert.equal(snapshot.profile.workflow.members.length,2);assert.equal(snapshot.profile.workflow.release.authorityVerified,false);
 const prior=readFileSync(saved.manifest,'utf8');
 group.previous={file:saved.manifest,digest:saved.digest};writeFileSync(file,JSON.stringify(group));
 const updated=collectWorkflow(root,source.repository,file);assert.equal(updated.sequence,2);assert.equal(readFileSync(saved.manifest,'utf8'),prior);
 group.members.pop();writeFileSync(file,JSON.stringify(group));assert.throws(()=>collectWorkflow(root,source.repository,file),/previous-binding/);
 group.members=members;group.previous=undefined;group.planning.digest='0'.repeat(64);writeFileSync(file,JSON.stringify(group));
 assert.throws(()=>collectWorkflow(root,source.repository,file),/planning-digest/);
 writeFileSync(members[0].file,'{}');assert.throws(()=>runWorkflow(root,['export',`--input=${saved.manifest}`],{repository:source.repository},()=>{}),/member-digest/);
});

test('selected manifest resolves by exact digest without accepting an arbitrary path', t => {
  const { root, file } = localWorkflow(t);
  const stored = collectWorkflow(root, source.repository, file), bytes = readFileSync(stored.manifest, 'utf8');
  const view = readWorkflowManifestPage(root, bytes);
  assert.equal(view.manifestDigest, digest(bytes)); assert.equal(view.page.offset, 0);
  assert.throws(() => readWorkflowManifestPage(root, bytes + ' '));
  assert.throws(() => readWorkflowManifestPage(root, bytes, 1));
  assert.throws(() => readWorkflowManifestPage(root, JSON.stringify({schema:'agentic-os/workflow-group/v1',source:{repository:'github.com/../private'}})));
});
test('reused historical resources and per-worktree clocks survive verified reprojection', () => {
  const validation = { schema:'agentic-os/validation-observation/v1',authority:false,source,status:'passed',
    startedAt:200,finishedAt:300,elapsedMs:100,stages:[{id:'unit',status:'reused',startedAt:100,finishedAt:150,elapsedMs:50,
      resources:{cpuMs:30,peakMemoryBytes:1024,tokens:0,costUsd:0},model:'reported-model',modelIdentityBasis:'reported-cost-log'}] };
  const {manifest,read}=setup({checks:validation}); const view=workflowObservation(manifest,read,1000);
  const row=view.spans.find(row=>row.spanId==='checks/unit');
  assert.equal(row.resources.cpuMs,null); assert.equal(row.historicalResources.cpuMs,30);
  assert.equal(row.timing.startOffsetMs,0); assert.equal(view.spans[1].timing.startOffsetMs,100);
  assert.equal(view.spans[0].timing.inclusiveMs,200); assert.equal(row.model,'reported-model');
});
