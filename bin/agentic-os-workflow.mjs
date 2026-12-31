import { traceWorkflow } from './agentic-os-workflow-trace.mjs';
import { createRequire } from 'node:module';
const indexBinding = createRequire(import.meta.url)('../package.json').referenceImplementation?.codebaseIndex;
import { lstatSync, mkdirSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { commonDir, observeGit, git, worktreeInventory, acquireOperationLock, finishOperationLock, assertDirectoryAncestors } from '../src/git.mjs';
import { hash, readRegular } from './agentic-os-test-inputs.mjs';
import { isLaneRef } from '../src/lane-id.mjs';
import { readWorkflowObservation, workflowObservation } from './agentic-os-workflow-observation.mjs';
import { buildArchive, readArchive, receiptClock, traceReferences, workflowGroup, WORKFLOW_GROUP,
  validateWorkflowExecution, workflowEligibility } from './agentic-os-workflow-archive.mjs';
import { verifySelectedSourceTransplantRecovery } from '../src/lane-selected-source-transplant.mjs';
export const WORKFLOW_PHASES = Object.freeze(['preparation', 'checks', 'ci', 'integration', 'cleanup', 'synchronization', 'runtime']);
const fail = reason => { throw Error(`blocked-workflow-${reason}`); };
const inside = (root, path) => { const p = relative(root, path); return p !== '' && !p.startsWith(`..${sep}`) && p !== '..' && !isAbsolute(p); };
const read = (path, budget) => { assertDirectoryAncestors(path, sep); return readRegular(dirname(path), basename(path), budget).text; };
const PHASE_SCHEMAS = Object.freeze({ preparation: 'agentic-os/flight-observation/v1', checks: 'agentic-os/validation-observation/v1',
  ci: 'agentic-os/pipeline-observation/v1', integration: 'agentic-os/sprint-finish/v1', cleanup: 'agentic-os/user-cleanup-receipt/v1',
  synchronization: 'agentic-os-canonical-sync-receipt/v2', runtime: 'agentic-local-runtime-readiness/v1' });
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const selectionKey = (repository, kind, id) => `agentic-os.workflow-${kind}-${hash(json([repository, id]))}`;
/** The workflow settings of a clone from one Git read. A key without exactly one plain value is refused when it is used. */
function selections(root) {
  const found = new Map(), rows = observeGit(['config', '--local', '--null', '--get-regexp', '^agentic-os\\.(workflow|workspaceroot$)'], { cwd: root, allowFail: true, raw: true });
  for (const row of rows?.split('\0').slice(0, -1) ?? []) {
    const [key, value = ''] = row.split(/\n([\s\S]*)/u);
    found.set(key, found.has(key) ? '' : value.trim());
  }
  return (key, reason = 'selection-locator') => { const value = found.get(key.toLowerCase()) ?? null;
    if (value !== null && (!value || /[\r\n\x00]/u.test(value))) fail(reason); return value; };
}
const selection = (root, key) => selections(root)(key);
function retainSelection(root, repository, selected) {
  const { manifest, path, members } = selected;
  git(['config', '--local', selectionKey(repository, 'owner', manifest.id), path], { cwd: root });
  for (const member of members.filter(row => row.child.source.repository === repository)) git(['config', '--local', selectionKey(repository, 'member', member.child.context.worktreeId), path], { cwd: root });
  for (const row of manifest.allocations ?? []) git(['config', '--local', selectionKey(repository, 'ref', row.ref), path], { cwd: root });
}
export function workflowPaths(root, repository, settings = selections(root)) {
  const common = commonDir(root);
  if (basename(common) !== '.git') fail('canonical-layout');
  const parent = dirname(dirname(common)), configured = settings('agentic-os.workspaceRoot', 'workspace-root');
  const workspace = configured === null ? join(parent, '.workspace') : resolve(dirname(common), configured);
  assertDirectoryAncestors(join(workspace, 'entry'), sep, { allowMissing: true });
  return { workspace, targets: join(parent, '.worktrees'), storage: join(workspace, '.artifacts', 'workflows', hash(repository).slice(0, 24)) };
}
function lifecycleMetadata() {
  return { start: 'agentic-os/docs/START-WORKFLOW.md', release: 'agentic-os/docs/RELEASE-WORKFLOW.md', phases: WORKFLOW_PHASES, storage: '.workspace/.artifacts/workflows/<repository-digest>/<manifest-digest>/manifest.json', targetRoot: '.worktrees', reader: 'agentic-os', authority: false,
    invocation: { mcp: ['workflow.targets','workflow.collect','workflow.export','workflow.recommend'],
      inspect: '/workflow.export #read-only @input:<manifest>', recommend: '/workflow.recommend #read-only @input:<manifest>',
      formats: ['json','sse'] } };
}
function decorate(observation) {
  const workflow = observation.profile.workflow;
  workflow.lifecycle = lifecycleMetadata();
  workflow.optimization ??= { authority: false, strategy: 'observe-rank-execute-reevaluate',
    ranking: workflow.phases.flatMap(phase => (phase.feedback ?? []).map(row => ({ ...row, phase: phase.id,
      evidenceDigest: phase.digest, revision: phase.revision }))).sort((a, b) => b.meanMs - a.meanMs || a.id.localeCompare(b.id)).slice(0, 5),
    policy: 'Reuse the validation economy scheduler and exact-input cache; preserve mandatory checks and dependency order. Re-measure the same cohort before claiming savings.' };
  return observation;
}
export function discoverWorkflowTargets(root, repository) {
  const paths = workflowPaths(root, repository), inventory = worktreeInventory(root);
  if (inventory.length > 64) fail('target-budget');
  return { schema: 'agentic-os/workflow-targets/v1', authority: false, repository, ...paths,
    expected: WORKFLOW_PHASES, targetsScope: 'registered lanes and worktrees under the default target root',
    observations: inventory.filter(row => isLaneRef(row.branch) || inside(paths.targets, row.path)).map(row => ({
      path: row.path, branch: row.branch, revision: row.head, detached: row.detached,
      locked: row.locked, prunable: row.prunable, contentLoaded: false,
    })), next: 'Collect an exact workflow manifest, then use Canvas Import local file with the returned manifest path; retain its referenced files.' };
}
export function collectWorkflow(root, repository, input) {
  const inputPath = resolve(input), manifest = JSON.parse(read(inputPath, 32000));
  return collectManifest(root, repository, manifest, inputPath);
}
export function collectWorkflowValue(root, repository, value, inputPath = join(root, 'workflow-input.json')) {
  if (Buffer.byteLength(json(value)) > 32000) fail('manifest-budget');
  return collectManifest(root, repository, value, resolve(inputPath));
}
function collectManifest(root, repository, manifest, inputPath, draftText = null) {
  if (manifest.source?.repository !== repository) fail('repository-binding');
  if (!/^[a-f0-9]{40}$/u.test(manifest.source?.revision ?? '') || !/^[a-f0-9]{40}$/u.test(manifest.source?.tree ?? '')) fail('source-binding');
  if (observeGit(['cat-file', '-t', manifest.source.revision], { cwd: root }) !== 'commit') fail('source-binding');
  if (observeGit(['rev-parse', '--verify', `${manifest.source.revision}^{tree}`], { cwd: root }) !== manifest.source.tree) fail('tree-binding');
  if (manifest.schema === WORKFLOW_GROUP) return collectGroup(root, repository, manifest, inputPath, draftText);
  if (JSON.stringify(manifest.expected) !== JSON.stringify(WORKFLOW_PHASES)) fail('phase-coverage');
  const receipts = new Map();
  workflowObservation(manifest, file => {
    const text = read(resolve(dirname(inputPath), file), 128000);
    const phase = manifest.phases.find(row => row.file === file);
    let receipt; try { receipt = JSON.parse(text); } catch { receipt = JSON.parse(text.split('\n')[0]); }
    if (receipt.schema !== PHASE_SCHEMAS[phase.id]) fail('phase-schema');
    receipts.set(file, text); return text;
  });
  const traces = traceReferences(manifest);
  for (const ref of traces) {
    const bytes = read(resolve(dirname(inputPath), ref.file), 128000);
    if (hash(bytes) !== ref.digest) fail('trace-digest');
    if (receipts.has(ref.file)) fail('duplicate-file');
    receipts.set(ref.file, bytes);
  }
  const captured = buildArchive(manifest, file => receipts.get(file), receiptClock(receipts));
  const stored = { ...manifest, lifecycle: lifecycleMetadata(), phases: manifest.phases.map(phase => ({ ...phase, file: `${phase.id}.json` })),
    traces: traces.map((ref, index) => ({ ...ref, file: `trace-${index}.json` })), archive: captured.archive };
  const files = new Map(stored.phases.map((ref,index) => [ref.file,receipts.get(manifest.phases[index].file)]));
  stored.traces.forEach((ref,index) => files.set(ref.file,receipts.get(traces[index].file)));
  for (const [file, content] of captured.files) files.set(file, content);
  const bytes = json(stored), digest = hash(bytes), paths = workflowPaths(root, repository);
  const directory = join(paths.storage, digest), manifestPath = join(directory, 'manifest.json');
  if (Buffer.byteLength(bytes) > 32000) fail('manifest-budget');
  const lock = acquireOperationLock('agentic-os-workflow', root);
  if (!lock) fail('busy');
  let error, result;
  try {
    assertDirectoryAncestors(join(paths.storage, 'entry'), sep, { allowMissing: true });
    mkdirSync(paths.storage, { recursive: true, mode: 0o700 });
    assertDirectoryAncestors(join(directory, 'entry'), sep, { allowMissing: true });
    if (lstatSync(directory, { throwIfNoEntry: false })) {
      if (read(manifestPath, 32000) !== bytes) fail('storage-drift');
      for (const [file, content] of files) if (read(join(directory, file), 128000) !== content) fail('storage-drift');
      result = { reused: true };
    } else {
      const staging = mkdtempSync(join(paths.storage, '.collect-'));
      for (const [file, content] of files) writeFileSync(join(staging, file), content, { flag: 'wx', mode: 0o600 });
      writeFileSync(join(staging, 'manifest.json'), bytes, { flag: 'wx', mode: 0o600 });
      if (lstatSync(directory, { throwIfNoEntry: false })) fail('storage-race');
      renameSync(staging, directory);
      result = { reused: false };
    }
    result = { schema: 'agentic-os/workflow-collection/v1', authority: false, ...result,
      source: manifest.source, digest, manifest: manifestPath, bytes: Buffer.byteLength(bytes)
        + [...files.values()].reduce((sum, text) => sum + Buffer.byteLength(text), 0),
      storage: paths.storage, targetRoot: paths.targets, expected: WORKFLOW_PHASES };
  } catch (caught) { error = caught; }
  return finishOperationLock(lock, { label: 'workflow collection', result, error });
}
export function startWorkflow(root, repository, { revision, planningPath, worktreeId, execution, releaseTargets = [], planSnapshot, allocation }) {
  if (!/^[a-f0-9]{40}$/u.test(revision) || !/^[a-zA-Z0-9:._-]{1,128}$/u.test(worktreeId)) fail('start-binding');
  const { planning, content } = planSnapshot ? validatePlanning(root, repository, planSnapshot.planning, true, planSnapshot.content) : validatePlanning(root, repository, { repository, revision, path: planningPath }, false);
  const source = { repository, revision, tree: observeGit(['rev-parse', `${revision}^{tree}`], { cwd: root }) };
  const id = `workflow-${hash(json({ source, planning, worktreeId })).slice(0, 32)}`;
  const inputPath = join(root, 'workflow-input.json'); // Resolution base only; never written.
  const child = collectManifest(root, repository, { schema: 'agentic-os/workflow-observation-input/v1',
    id, source, context: { workflowId: id, worktreeId }, expected: WORKFLOW_PHASES, phases: [] }, inputPath);
  return collectManifest(root, repository, { schema: WORKFLOW_GROUP, id, source, planning,
    ...(execution === undefined ? {} : { execution }),
    ...(allocation === undefined ? {} : { allocations: [allocation] }),
    boundary: 'start', members: [{ id: worktreeId, file: child.manifest, digest: child.digest }], releaseTargets }, inputPath, content);
}
export function readSelectedWorkflow(root, repository, { input = null, required = false, worktreeId = null, ref = null, navigation = true } = {}) {
  const chosen = selections(root), key = [ref && selectionKey(repository, 'ref', ref), worktreeId && selectionKey(repository, 'member', worktreeId)]
    .find(key => key && chosen(key)) ?? (navigation ? 'agentic-os.workflowManifest' : null);
  const selected = key && chosen(key);
  if (!input && !selected) { if (required && navigation) fail('selection-required'); return null; }
  let path = resolve(input ?? selected), bytes = read(path, 32000), manifest = JSON.parse(bytes);
  const ownerKey = selectionKey(repository, 'owner', manifest.id), owner = chosen(ownerKey);
  if (owner && resolve(owner) !== path) {
    if (input) fail('selection-stale');
    const latest = JSON.parse(read(resolve(owner), 32000));
    if (latest.id !== manifest.id) fail('selection-binding');
    path = resolve(owner); bytes = read(path, 32000); manifest = latest;
  }
  const digest = hash(bytes);
  const paths = workflowPaths(root, repository, chosen);
  if (!inside(join(paths.workspace, '.artifacts', 'workflows'), path)
    || basename(path) !== 'manifest.json' || basename(dirname(path)) !== digest) fail('selection-digest');
  if (manifest.schema !== WORKFLOW_GROUP || manifest.source?.repository !== repository) {
    if (manifest.execution !== undefined) fail('foreign-declared-owner');
    if (required || input) fail('selection-binding'); return null;
  }
  if (!owner && input && selected && resolve(selected) !== path) {
    const current = JSON.parse(read(resolve(selected), 32000));
    if (current.id === manifest.id) fail('selection-stale');
  }
  if (!/^[a-f0-9]{40}$/u.test(manifest.source.revision ?? '')
    || observeGit(['rev-parse', `${manifest.source.revision}^{tree}`], { cwd: root }) !== manifest.source.tree) fail('source-binding');
  validatePlanning(root, repository, manifest.planning, true, manifest.planning?.source === 'working-tree' ? read(join(dirname(path), 'planning.md'), 128000) : null, true); verifyGroupRelease(manifest, path);
  const load = groupLoader(paths);
  workflowGroup(manifest, load, { adviceOnly: true });
  const members = manifest.members.map(ref => {
    const loaded = load(ref), child = loaded.manifest;
    const receipts = new Map(), receiptBytes = file => {
      if (!receipts.has(file)) receipts.set(file, loaded.read(file)); return receipts.get(file);
    };
    const observation = workflowObservation(child, receiptBytes, Date.now(), { all: true });
    const advice = readArchive(child, loaded.read, { adviceOnly: true });
    advice.progress = observation.spans.filter(row => row.parentSpanId === 'root').map(row => {
      const phase = child.phases.find(value => value.id === row.spanId), text = receiptBytes(phase.file);
      let receipt; try { receipt = JSON.parse(text); } catch { receipt = null; }
      return { id: row.spanId, digest: row.subjectDigest, revision: row.component.revision, status: row.status,
        partial: receipt?.coverage?.partial === true || (receipt?.coverage?.totalStages ?? 0) > (receipt?.stages?.length ?? 0) };
    });
    return { ref, child, path: loaded.path, read: loaded.read, advice };
  });
  const older = manifest.previous ? load(manifest.previous).manifest : null;
  if (older) assertGroupSuccessor(root, manifest, older, manifest.members, load, true);
  else validateAllocations(manifest.allocations, members, [], root);
  if (key !== 'agentic-os.workflowManifest' && !members.some(row => row.child.context.worktreeId === worktreeId)
    && !manifest.allocations?.some(row => row.ref === ref)) fail('selection-member-binding');
  const latest = selections(root);
  if ((!owner || key !== 'agentic-os.workflowManifest') && latest(key) !== selected || latest(ownerKey) !== owner)
    fail('selection-drift');
  return { manifest, path, digest, members };
}
export function assertWorkflowEffect({ root, repository, phase, worktreeId, revision, dirty = false, ref = null, mode = 'effect' }) {
  if (!WORKFLOW_PHASES.includes(phase) || !/^[a-f0-9]{40}$/u.test(revision ?? '')
    || !['effect', 'dependencies'].includes(mode)) fail('effect-binding');
  const selected = readSelectedWorkflow(root, repository, { worktreeId, ref }),
    standalone = { status: 'standalone', authority: false, dependencyCoverage: 'undeclared' };
  if (!selected || selected.manifest.execution === undefined) return standalone;
  const worktreeAllocations = selected.manifest.allocations?.filter(row => row.worktreeId === worktreeId) ?? [];
  const allocation = ref && selected.manifest.allocations?.find(row => row.ref === ref);
  if (allocation?.state === 'released') fail('allocation-released');
  if (!allocation && worktreeAllocations.length > 0 && worktreeAllocations.every(row => row.state === 'released')) return standalone;
  const member = selected.members.find(row => row.child.source.repository === repository
    && row.child.context.worktreeId === (allocation?.worktreeId ?? worktreeId));
  if (allocation && !member) fail('allocation-member-binding');
  if (!member) return standalone;
  const { manifest, digest } = selected;
  const decision = workflowEligibility(manifest, selected.members).actions.find(row => row.memberId === member.ref.id && row.phase === phase);
  if (!decision) fail('effect-phase');
  const blockers = [...decision.blockers];
  if (dirty && manifest.execution.readiness && ['checks', 'ci'].includes(phase))
    blockers.push({ memberId: member.ref.id, phase, reason: 'dirty-handoff-candidate' });
  if (member.child.source.revision !== revision) blockers.push({ memberId: member.ref.id, phase,
    reason: 'candidate-revision-drift', requiredRevision: member.child.source.revision, revision });
  if (mode === 'effect' && dirty && !['checks', 'preparation'].includes(phase)) blockers.push({ memberId: member.ref.id, phase, reason: 'dirty-candidate' });
  const binding = { workflowId: manifest.id, manifestDigest: digest, memberId: member.ref.id, phase, revision,
    dependencyCoverage: 'declared', authority: false, mode, blockers };
  const fingerprint = hash(json(binding));
  if (blockers.length) throw Object.assign(Error(`blocked-workflow-dependencies: ${json({ ...binding, fingerprint }).trim()}`), {
    reason: 'blocked-workflow-dependencies', ...binding, fingerprint,
    recheck: { condition: 'candidate or prerequisite receipt changes', manifestDigest: digest,
      prerequisites: blockers.map(({ memberId, phase, requiredRevision, evidenceDigest }) => ({ memberId, phase, requiredRevision, evidenceDigest })) },
  });
  return { ...binding, status: 'eligible', fingerprint };
}
export function createWorkflowEffectGuard(context) {
  let bound = null;
  return (mode = 'effect') => {
    const input = context();
    let result, error;
    try { result = input === null ? { status: 'standalone', authority: false, dependencyCoverage: 'undeclared' }
      : assertWorkflowEffect({ ...input, mode }); }
    catch (caught) { result = caught; error = caught; }
    const identity = result.workflowId && result.memberId ? JSON.stringify([result.workflowId, result.memberId]) : null;
    if (bound && (result.status === 'standalone' || identity && identity !== bound)) fail('effect-identity-drift');
    if (identity) bound ??= identity;
    if (error) throw error;
    return result;
  };
}
export function rebindWorkflowCandidate({ root, repository, ref, worktreeId, previousRevision, revision, expectedDecision }) {
  const declared = expectedDecision?.status === 'eligible';
  if (!declared && expectedDecision?.status !== 'standalone' || declared && (expectedDecision.phase !== 'ci'
    || expectedDecision.mode !== 'dependencies' || expectedDecision.revision !== previousRevision)) fail('candidate-rebind-decision');
  const selected = readSelectedWorkflow(root, repository, { worktreeId, ref });
  if (!selected || selected.manifest.execution === undefined) {
    if (declared) fail('effect-identity-drift');
    return { status: 'standalone', authority: false };
  }
  const allocation = selected.manifest.allocations?.find(row => row.ref === ref);
  const member = selected.members.find(row => row.child.source.repository === repository
    && row.child.context.worktreeId === (allocation?.worktreeId ?? worktreeId));
  if (!member) {
    if (allocation) fail('allocation-member-binding');
    if (declared) fail('effect-identity-drift');
    return { status: 'standalone', authority: false };
  }
  if (!declared || expectedDecision.workflowId !== selected.manifest.id || expectedDecision.memberId !== member.ref.id) fail('effect-identity-drift');
  if (![previousRevision, revision].every(value => /^[a-f0-9]{40}$/u.test(value ?? ''))
    || !isLaneRef(ref) || allocation && allocation.state !== 'active') fail('candidate-rebind-binding');
  const registration = worktreeInventory(root).find(row => row.branch === ref && resolve(row.path) === resolve(root));
  if (!registration || registration.head !== revision || registration.detached
    || observeGit(['rev-parse', '--path-format=absolute', '--git-dir'], { cwd: root }) === commonDir(root)
    || observeGit(['rev-parse', 'HEAD'], { cwd: root }) !== revision
    || observeGit(['merge-base', '--is-ancestor', previousRevision, revision], { cwd: root, allowFail: true }) === null)
    fail('candidate-rebind-source');
  if (member.child.source.revision !== previousRevision) fail('candidate-rebind-drift');
  if (previousRevision === revision) return { status: 'unchanged', authority: false, manifest: selected.path, digest: selected.digest };
  const child = collectWorkflowValue(root, repository, { ...member.child,
    source: { repository, revision, tree: observeGit(['rev-parse', `${revision}^{tree}`], { cwd: root }) },
    phases: member.child.phases.map(phase => ({ ...phase, revision: phase.revision ?? previousRevision,
      file: join(dirname(member.path), phase.file) })),
    traces: [],
  });
  const paths = workflowPaths(root, repository), manifest = selected.manifest;
  const result = collectWorkflowValue(root, repository, { ...manifest,
    previous: { file: selected.path, digest: selected.digest },
    members: manifest.members.map(row => row.id === member.ref.id ? { ...row, file: child.manifest, digest: child.digest }
      : { ...row, file: resolve(paths.workspace, row.file) }),
    releaseEvidence: (manifest.releaseEvidence ?? []).map(row => ({ ...row, file: join(dirname(selected.path), row.file) })),
    ...(manifest.allocations === undefined ? {} : { allocations: manifest.allocations.map(row => row.ref === ref
      ? { ...row, headRevision: revision } : row) }),
  }, join(paths.workspace, 'workflow-input.json'));
  return { ...result, status: 'rebound', previousRevision, revision };
}
export function runWorkflow(root, argv, profile, out = console.log) {
  const operation = argv[0], input = argv.find(value => value.startsWith('--input='))?.slice(8);
  const offsetText = argv.find(value => value.startsWith('--offset='))?.slice(9);
  const format = argv.find(value => value.startsWith('--format='))?.slice(9) ?? 'json';
  if (!['json','sse'].includes(format) || format === 'sse' && operation !== 'export') fail('format');
  if (offsetText !== undefined && !/^(0|[1-9][0-9]*)$/u.test(offsetText)) fail('offset');
  const result = operation === 'targets' ? discoverWorkflowTargets(root, profile.repository)
    : operation === 'trace' ? traceWorkflow(root, input)
    : operation === 'collect' ? collectWorkflow(root, profile.repository, input)
      : ['export', 'recommend'].includes(operation) ? exportWorkflow(root, profile.repository, input, operation, Number(offsetText ?? 0)) : fail('operation');
  const output = json(result);
  if (Buffer.byteLength(output) > 256000) fail('output-budget');
  const streamed = result.status === 'blocked' ? {...result,status:'failed',capturedStatus:'blocked'} : result;
  out(format === 'sse' ? `data: ${JSON.stringify(streamed)}\n\ndata: [DONE]\n` : output.trimEnd()); return 0;
}
export function exportWorkflow(root, repository, input, operation, offset) {
  const path = resolve(input), manifestBytes = read(path, 32000), manifest = JSON.parse(manifestBytes);
  if (manifest.source?.repository !== repository) fail('repository-binding');
  if (manifest.schema === WORKFLOW_GROUP) {
    if (basename(dirname(path)) !== hash(manifestBytes)) fail('archive-manifest-digest');
    verifyGroupRelease(manifest, path);
    const result = workflowGroup(manifest, groupLoader(workflowPaths(root, repository)), {offset, adviceOnly:operation==='recommend'});
    return operation === 'recommend' ? {...result,currentRevision:observeGit(['rev-parse','HEAD'],{cwd:root}),
      sourceMatches:observeGit(['rev-parse','HEAD'],{cwd:root})===manifest.source.revision,manifestDigest:hash(manifestBytes)} : decorate(result);
  }
  if (!manifest.archive) {
    if (operation === 'recommend' || offset !== 0) fail('archive-required-recollect');
    return decorate(readWorkflowObservation(path));
  }
  if (basename(dirname(path)) !== hash(manifestBytes)) fail('archive-manifest-digest');
  const result = readArchive(manifest, file => {
    if (basename(file) !== file) fail('archive-path');
    return read(join(dirname(path),file),128000);
  }, {offset, adviceOnly: operation === 'recommend'});
  if (operation === 'recommend') {
    const currentRevision = observeGit(['rev-parse','HEAD'],{cwd:root});
    return {...result, currentRevision, sourceMatches:currentRevision===manifest.source.revision,
      disposition:'recommendations-only-revalidate-before-change', manifestDigest:hash(manifestBytes)};
  }
  return decorate(result);
}
function groupLoader(paths) {
  const archiveRoot=join(paths.workspace,'.artifacts','workflows');
  return ref=>{
    const path=resolve(paths.workspace,ref.file);
    if(!inside(archiveRoot,path) || basename(path)!=='manifest.json')fail('member-path');
    const bytes=read(path,32000);
    if(hash(bytes)!==ref.digest || basename(dirname(path))!==ref.digest)fail('member-digest');
    return {manifest:JSON.parse(bytes),path,read:file=>{
      if(basename(file)!==file)fail('member-file');
      return read(join(dirname(path),file),128000);
    }};
  };
}
function verifyGroupRelease(manifest, path) {
  for(const ref of manifest.releaseEvidence??[]){
    if(!/^release-\d+\.json$/u.test(ref.file))fail('release-file');
    const bytes=read(join(dirname(path),ref.file),128000);
    if(hash(bytes)!==ref.digest)fail('release-digest');
  }
}
function planningDocument(path, text) {
  if (/prd-tad-adr-mvp-gtm\.md$/iu.test(path)) return true;
  if (!path.endsWith('.md') || !text.startsWith('---\n')) return false;
  const end = text.indexOf('\n---\n', 4);
  if (end < 4) return false;
  const frontmatter = text.slice(4, end);
  return /^doc_type:[\t ]*(?:"PRD-TAD-ADR-MVP-GTM"|'PRD-TAD-ADR-MVP-GTM'|PRD-TAD-ADR-MVP-GTM)[\t ]*$/mu.test(frontmatter);
}
// A full commit ID and a path always name the same bytes, so entries cannot go stale. Process memory only, 16 plans.
const COMMITTED_PLANS = new Map();
function committedPlan(root, revision, path) {
  const key = JSON.stringify([root, revision, path]), kept = COMMITTED_PLANS.get(key);
  if (kept) return kept;
  const tracked = observeGit(['ls-tree', revision, '--', path], { cwd: root }), regular = /^100644 blob [a-f0-9]{40}\t/u.test(tracked);
  const plan = { tracked, text: regular ? observeGit(['cat-file', 'blob', `${revision}:${path}`], { cwd: root }) : null };
  if (COMMITTED_PLANS.size >= 16) COMMITTED_PLANS.clear();
  if (regular && Buffer.byteLength(plan.text) <= 128000) COMMITTED_PLANS.set(key, plan);
  return plan;
}
function validatePlanning(root, repository, planning, checkDigest = true, snapshotContent = null, allowLegacyDraft = false) {
  const path = planning?.path;
  if (!planning || planning.repository !== repository || !/^[a-f0-9]{40}$/u.test(planning.revision ?? '')
    || typeof path !== 'string' || /[\\\x00-\x1f]/u.test(path) || path.startsWith('/')
    || path.split('/').some(part => !part || part === '..' || part === '.')) fail('planning-binding');
  const workspaceDraft = path.startsWith('.workspace/.artifacts/plans/'), workspacePath = workspaceDraft ? path.slice('.workspace/'.length) : null, planningRoot = workspaceDraft ? workflowPaths(root, repository).workspace : root, committed = workspaceDraft ? { tracked: '' } : committedPlan(root, planning.revision, path), { tracked } = committed, draft = planning?.source === 'working-tree' || planning?.source === undefined && tracked === '';
  if (checkDigest && !/^[a-f0-9]{64}$/u.test(planning.digest ?? '') || planning.source !== undefined && planning.source !== 'working-tree'
    || draft && (planning.source === 'working-tree' ? planning.snapshotFile !== 'planning.md' : planning.snapshotFile !== undefined)
    || !draft && planning.snapshotFile !== undefined) fail('planning-binding');
  if (draft && (!workspaceDraft || !path.endsWith('.md')) && !allowLegacyDraft) fail('planning-location');
  if (draft ? tracked !== '' : committed.text === null) fail('planning-file');
  let file; try { file = draft && snapshotContent === null ? readRegular(planningRoot, workspacePath, 128000) : null; } catch { fail('planning-file'); }
  const content = draft ? snapshotContent ?? file.text : null, planned = draft ? content : committed.text;
  if (Buffer.byteLength(planned) > 128000 || !planningDocument(path, planned)) fail('planning-binding');
  if (file && hash(content) !== file.digest) fail('planning-encoding'); if (checkDigest && hash(planned) !== planning.digest) fail('planning-digest');
  return { planning: { repository, revision: planning.revision, path, digest: hash(planned), ...(draft ? { source: 'working-tree', snapshotFile: 'planning.md' } : {}) }, content };
}
export const validateWorkflowPlanning = (root, repository, { revision, planningPath, digest } = {}) => validatePlanning(root, repository, { repository, revision, path: planningPath, ...(digest === undefined ? {} : { digest }) }, digest !== undefined);
function validateAllocations(allocations = [], members, previous = [], root) {
  if (!Array.isArray(allocations) || allocations.length > 32) fail('allocation-budget');
  const keys = ['worktreeId', 'ref', 'path', 'baseRevision', 'headRevision', 'writeDigest', 'state', 'operation'];
  const recoveryKeys = ['planDigest', 'priorAllocationHead', 'schema', 'selectedPaths', 'sourceBase', 'sourceHead', 'targetHead'];
  const allocationExtraKeys = ['previousWriteDigest', 'predecessorRef', 'recoveredFromHead', 'selectedSourceRecovery', 'headReconciliation'];
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const reconciliationValid = (v, b, r, m) => {
    if (!v || !b || !r || !m || !root || Object.keys(v).sort().join(',') !== 'base,baseSha,planDigest,pr,preservedRef,priorAllocationHead,priorMemberRevision,priorWriteDigest,schema,selectedPaths,targetHead,writeDigest' || v.schema !== 'agentic-os/workflow-published-head-reconciliation/v1' || !/^[a-f0-9]{64}$/u.test(v.planDigest ?? '') || ![v.priorWriteDigest, v.writeDigest].every(x => /^[a-f0-9]{64}$/u.test(x ?? '')) || ![v.priorAllocationHead, v.priorMemberRevision, v.targetHead, v.baseSha].every(x => /^[a-f0-9]{40}$/u.test(x ?? '')) || !Number.isSafeInteger(v.pr) || v.pr < 1 || !/^refs[/]remotes[/][A-Za-z0-9][A-Za-z0-9._-]{0,127}[/]main$/u.test(v.base ?? '') || !/^refs[/]agentic-os[/]recovery[/]published-head[/][a-f0-9]{24}$/u.test(v.preservedRef ?? '') || !Array.isArray(v.selectedPaths) || v.selectedPaths.length < 1 || v.selectedPaths.length > 1024 || v.selectedPaths.some(p => typeof p !== 'string' || p.length < 1 || p.length > 4096 || p.includes(',') || /[\x00-\x1f\x7f]/u.test(p)) || !same(v.selectedPaths, [...new Set(v.selectedPaths)].sort()) || Buffer.byteLength(v.selectedPaths.join(',')) > 64000 || hash(JSON.stringify(v.selectedPaths)) !== v.writeDigest) return false;
    const successorPending = b.state === 'active' && r.state === 'pending' && b.operation === 'readmit' && r.operation === 'readmit' && b.ref !== r.ref && r.predecessorRef === b.ref && b.previousWriteDigest === undefined && r.previousWriteDigest === b.writeDigest && same(b.headReconciliation, v), alignmentPending = b.state === 'active' && r.state === 'pending' && b.operation === 'readmit' && r.operation === 'readmit' && b.ref === r.ref && b.predecessorRef === r.predecessorRef && b.headRevision !== r.headRevision && b.previousWriteDigest === undefined && r.previousWriteDigest === b.writeDigest && same(b.headReconciliation, v), successorActivated = b.state === 'pending' && r.state === 'active' && b.operation === 'readmit' && r.operation === 'readmit' && b.ref === r.ref && b.predecessorRef === r.predecessorRef && /^[a-f0-9]{64}$/u.test(b.previousWriteDigest ?? '') && r.previousWriteDigest === undefined && same(b.headReconciliation, v), first = b.headReconciliation === undefined, lineage = first ? b.headRevision === v.priorAllocationHead && r.headRevision === v.targetHead : same(b.headReconciliation, v) && observeGit(['merge-base', '--is-ancestor', v.targetHead, b.headRevision], { cwd: root, allowFail: true }) !== null && observeGit(['merge-base', '--is-ancestor', b.headRevision, r.headRevision], { cwd: root, allowFail: true }) !== null, scopeLineage = first ? b.writeDigest === v.priorWriteDigest && r.writeDigest === v.writeDigest : successorPending || alignmentPending ? r.previousWriteDigest === b.writeDigest : r.writeDigest === b.writeDigest;
    return lineage && scopeLineage && (b.state === r.state && ['active', 'released'].includes(b.state) || b.state === 'active' && r.state === 'released' || successorPending || alignmentPending || successorActivated) && (b.ref === r.ref || successorPending) && b.worktreeId === r.worktreeId && b.path === r.path && b.baseRevision === v.baseSha && r.baseRevision === v.baseSha && b.operation === r.operation && (b.previousWriteDigest === r.previousWriteDigest || successorPending || alignmentPending || successorActivated) && m.child.context.worktreeId === r.worktreeId && m.child.source.revision === r.headRevision && observeGit(['rev-parse', '--verify', v.preservedRef], { cwd: root }) === v.priorAllocationHead && observeGit(['cat-file', '-t', v.priorMemberRevision], { cwd: root }) === 'commit' && observeGit(['merge-base', '--is-ancestor', v.priorAllocationHead, v.priorMemberRevision], { cwd: root, allowFail: true }) !== null && observeGit(['cat-file', '-t', v.targetHead], { cwd: root }) === 'commit' && observeGit(['merge-base', '--is-ancestor', v.targetHead, v.priorAllocationHead], { cwd: root, allowFail: true }) !== null;
  };
  const recoveryValid = value => value && Object.keys(value).sort().join(',') === recoveryKeys.join(',')
    && value.schema === 'agentic-os/workflow-selected-source-recovery/v1'
    && /^[a-f0-9]{64}$/u.test(value.planDigest ?? '')
    && [value.priorAllocationHead, value.sourceBase, value.sourceHead, value.targetHead].every(item => /^[a-f0-9]{40}$/u.test(item ?? ''))
    && Array.isArray(value.selectedPaths) && value.selectedPaths.length > 0 && value.selectedPaths.length <= 32
    && value.selectedPaths.every(item => typeof item === 'string' && item.length > 0 && Buffer.byteLength(item) <= 4096)
    && same(value.selectedPaths, [...new Set(value.selectedPaths)].sort());
  const identities = ['worktreeId', 'ref', 'path'], seen = identities.map(() => new Set());
  for (const row of allocations) {
    if (!row || !keys.every(key => Object.hasOwn(row, key)) || Object.keys(row).some(key => !keys.includes(key) && !allocationExtraKeys.includes(key))
      || !/^[a-zA-Z0-9:._-]{1,128}$/u.test(row.worktreeId ?? '') || !isLaneRef(row.ref) || typeof row.path !== 'string' || row.path.length > 4096 || /[\x00-\x1f]/u.test(row.path)
      || !isAbsolute(row.path) || resolve(row.path) !== row.path || ![row.baseRevision, row.headRevision].every(value => /^[a-f0-9]{40}$/u.test(value ?? ''))
      || !/^[a-f0-9]{64}$/u.test(row.writeDigest ?? '') || !['pending', 'active', 'released'].includes(row.state) || !['create', 'readmit'].includes(row.operation)
      || Object.hasOwn(row, 'previousWriteDigest') && (row.operation !== 'readmit' || !/^[a-f0-9]{64}$/u.test(row.previousWriteDigest ?? ''))
      || Object.hasOwn(row, 'predecessorRef') && (row.operation !== 'readmit' || !isLaneRef(row.predecessorRef) || row.predecessorRef === row.ref)
      || Object.hasOwn(row, 'recoveredFromHead') && (row.operation !== 'readmit' || !/^[a-f0-9]{40}$/u.test(row.recoveredFromHead ?? ''))
      || Object.hasOwn(row, 'selectedSourceRecovery') && (row.operation !== 'readmit' || Object.hasOwn(row, 'recoveredFromHead') || !recoveryValid(row.selectedSourceRecovery))
      || row.state === 'released' && !previous.some(before => before.worktreeId === row.worktreeId)) fail('allocation-binding');
    identities.forEach((key, index) => { if (seen[index].has(row[key])) fail('allocation-duplicate'); seen[index].add(row[key]); }); const before = previous.find(item => item.worktreeId === row.worktreeId);
    const member = members.find(item => item.child.context.worktreeId === row.worktreeId);
    if (row.headReconciliation !== undefined && !reconciliationValid(row.headReconciliation, before, row, member)) fail('allocation-head-reconciliation');
    if (before?.headReconciliation !== undefined && !same(before.headReconciliation, row.headReconciliation)) fail('allocation-head-reconciliation-lineage');
    if (row.recoveredFromHead !== undefined) {
      if (!root || !before || !member || member.child.source.revision !== row.headRevision || observeGit(['cat-file', '-t', row.recoveredFromHead], { cwd: root }) !== 'commit' || observeGit(['merge-base', '--is-ancestor', row.recoveredFromHead, row.headRevision], { cwd: root, allowFail: true }) === null) fail('allocation-recovery-source');
      if ((before.recoveredFromHead === undefined || before.recoveredFromHead !== row.recoveredFromHead) && !(before.state === 'pending' && before.operation === 'readmit' && row.state === 'active' && row.operation === 'readmit' && before.headRevision === row.recoveredFromHead && before.headRevision !== row.headRevision && before.writeDigest === row.writeDigest && before.previousWriteDigest !== undefined && row.previousWriteDigest === undefined)) fail('allocation-recovery-lineage');
    } else if (before?.recoveredFromHead !== undefined && !(before.state === 'pending' && before.operation === 'readmit' && row.state === 'active' && row.operation === 'readmit' && row.selectedSourceRecovery !== undefined)) fail('allocation-recovery-lineage');
    if (row.selectedSourceRecovery !== undefined && (!before || before.selectedSourceRecovery !== undefined && !same(before.selectedSourceRecovery, row.selectedSourceRecovery))) fail('allocation-selected-source-lineage');
  }
  for (const before of previous) {
    const after = allocations.find(row => row.worktreeId === before.worktreeId);
    if (!after || ['worktreeId', 'path', 'baseRevision'].some(key => after[key] !== before[key]) || before.state === 'active' && after.state === 'pending' && after.operation !== 'readmit') fail('allocation-lineage');
    const unchanged = ['worktreeId', 'ref', 'path', 'baseRevision', 'headRevision', 'writeDigest', 'operation', 'previousWriteDigest', 'predecessorRef', 'recoveredFromHead'].every(key => before[key] === after[key]) && same(before.selectedSourceRecovery, after.selectedSourceRecovery);
    if (before.state === 'released' || after.state === 'released') {
      if (!unchanged || before.state !== after.state && (before.state !== 'active' || after.state !== 'released')) fail('allocation-release-lineage');
      continue;
    }
    if (before.ref !== after.ref && (before.state !== 'active' || after.state !== 'pending' || after.operation !== 'readmit' || after.predecessorRef !== before.ref)
      || before.ref === after.ref && after.predecessorRef !== before.predecessorRef) fail('allocation-predecessor');
    const selectedSourceRecovery = before.selectedSourceRecovery === undefined && after.selectedSourceRecovery !== undefined;
    if (selectedSourceRecovery) {
      const recovery = after.selectedSourceRecovery, member = members.find(item => item.child.context.worktreeId === after.worktreeId);
      if (!recoveryValid(recovery) || !root || before.state !== 'pending' || before.operation !== 'readmit' || after.state !== 'active' || after.operation !== 'readmit'
        || before.ref !== after.ref || before.headRevision !== recovery.priorAllocationHead || before.writeDigest !== after.writeDigest || !before.previousWriteDigest
        || after.previousWriteDigest !== undefined || before.headRevision === after.headRevision || !member || member.child.source.revision !== after.headRevision
        || hash(JSON.stringify(recovery.selectedPaths)) !== after.writeDigest) fail('allocation-selected-source-binding');
      try {
        if (!verifySelectedSourceTransplantRecovery(root, { candidateHead: after.headRevision, ...recovery, ref: after.ref })) fail('allocation-selected-source-proof');
      } catch (error) { fail(`allocation-selected-source-proof-${error.reason?.split('-').at(-1) ?? 'invalid'}`); }
    } else if (before.selectedSourceRecovery !== undefined && !same(before.selectedSourceRecovery, after.selectedSourceRecovery)) fail('allocation-selected-source-lineage');
    if (before.state === 'active' && after.state === 'pending' ? after.previousWriteDigest !== before.writeDigest
      : before.writeDigest !== after.writeDigest && !(before.headReconciliation === undefined && after.headReconciliation !== undefined)
        || before.operation !== after.operation || before.state === 'pending' && before.headRevision !== after.headRevision && after.recoveredFromHead !== before.headRevision && !selectedSourceRecovery
        || before.state === 'pending' && before.operation === 'readmit' && (before.previousWriteDigest === undefined || after.state === 'pending' && after.previousWriteDigest !== before.previousWriteDigest
          || after.previousWriteDigest !== undefined && after.previousWriteDigest !== before.previousWriteDigest)) fail('allocation-scope-proof');
  }
}
export function releaseWorkflowAllocation(root, repository, ref) {
  if (!isLaneRef(ref)) fail('allocation-release-ref'); const selected = readSelectedWorkflow(root, repository, { ref, navigation: false });
  if (!selected) return { schema: 'agentic-os/workflow-allocation-release/v1', authority: false, status: 'standalone', ref, worktreeId: null, allocationHead: null,
    workflow: null, workflowDigest: null, released: false };
  if (!selected?.manifest.execution) fail('allocation-release-selection');
  const allocation = selected.manifest.allocations?.find(row => row.ref === ref); if (!allocation || !['active', 'released'].includes(allocation.state)) fail('allocation-release-state');
  if (worktreeInventory(root).some(row => row.branch === ref || row.path === allocation.path)) fail('allocation-release-mounted');
  if (readSelectedWorkflow(root, repository, { input: selected.path, required: true }).digest !== selected.digest) fail('selection-drift');
  if (allocation.state === 'released') return { schema: 'agentic-os/workflow-allocation-release/v1', authority: false, ref,
    worktreeId: allocation.worktreeId, allocationHead: allocation.headRevision, workflow: selected.path, workflowDigest: selected.digest, released: true, alreadyReleased: true };
  const released = collectManifest(root, repository, { ...selected.manifest,
    allocations: selected.manifest.allocations.map(row => row.ref === ref ? { ...row, state: 'released' } : row),
    members: selected.members.map(row => ({ ...row.ref, file: row.path })), previous: { file: selected.path, digest: selected.digest },
  }, join(workflowPaths(root, repository).workspace, 'next-workflow.json'));
  return { schema: 'agentic-os/workflow-allocation-release/v1', authority: false, ref, worktreeId: allocation.worktreeId, allocationHead: allocation.headRevision, workflow: released.manifest, workflowDigest: released.digest, released: true };
}
function assertGroupSuccessor(root, manifest, older, members, load, checkSequence = false) {
  if (older.schema !== WORKFLOW_GROUP || older.id !== manifest.id || older.source.repository !== manifest.source.repository
    || JSON.stringify(older.planning) !== JSON.stringify(manifest.planning) || !Number.isSafeInteger(older.sequence)
    || checkSequence && manifest.sequence !== older.sequence + 1
    || older.members.some(ref => !members.some(next => next.id === ref.id))
    || older.releaseTargets.some(id => !manifest.releaseTargets?.includes(id))) fail('previous-binding');
  for (const ref of older.members) {
    const before = load(ref).manifest, next = members.find(value => value.id === ref.id), after = load(next).manifest;
    if (before.source.repository !== after.source.repository || before.context.worktreeId !== after.context.worktreeId) fail('previous-member-binding');
    const row = (manifest.allocations ?? []).find(value => value.worktreeId === before.context.worktreeId), prior = older.allocations?.find(value => value.worktreeId === before.context.worktreeId);
    if (row?.headReconciliation && !prior?.headReconciliation && (before.source.revision !== row.headReconciliation.priorMemberRevision || after.source.revision !== row.headRevision)) fail('allocation-head-reconciliation-source');
  }
  const resolvedMembers = members.map(ref => ({ ref, child: load(ref).manifest })); validateWorkflowExecution(manifest.execution, resolvedMembers, older.execution); validateAllocations(manifest.allocations, resolvedMembers, older.allocations, root);
}
function collectGroup(root, repository, manifest, inputPath, draftText = null) {
  const paths=workflowPaths(root,repository),load=groupLoader(paths),files=new Map(),previous=manifest.previous&&{...manifest.previous,file:relative(paths.workspace,resolve(dirname(inputPath),manifest.previous.file))},
    older=previous&&load(previous).manifest,sequence=older?older.sequence+1:1,originalPlanning=manifest.planning,draft=originalPlanning?.source==='working-tree';
  if(draft&&draftText===null&&older)draftText=older.planning?.snapshotFile==='planning.md'?load(previous).read('planning.md'):fail('planning-binding'); const resolved=validatePlanning(root,repository,originalPlanning,true,draftText,Boolean(older)),planning=resolved.planning;if(resolved.content!==null)files.set(planning.snapshotFile,resolved.content);
  if(!Array.isArray(manifest.members))fail('members'); const members=manifest.members.map(ref=>{
    const normalized={...ref,file:relative(paths.workspace,resolve(dirname(inputPath),ref.file))};
    load(normalized); return normalized;
  });
  const releaseEvidence=(manifest.releaseEvidence??[]).map((ref,index)=>{
    const bytes=read(resolve(dirname(inputPath),ref.file),128000), value=JSON.parse(bytes);
    const member=members.find(row=>row.id===ref.memberId), source=member&&load(member).manifest.source;
    if(hash(bytes)!==ref.digest || !value || typeof value.schema!=='string' || value.schema.length>128
      || ref.repository!==source?.repository || !/^[a-f0-9]{40}$/u.test(ref.revision??''))fail('release-binding');
    if(value.schema==='agentic-local-runtime-readiness/v1' || value.environment && value.environment!=='production')fail('release-environment');
    const revision=value.sourceRevision??value.source?.revision;
    const repo=value.repository??value.source?.repository;
    if(revision && revision!==ref.revision || repo && (repo.startsWith('github.com/')?repo:`github.com/${repo}`)!==ref.repository)fail('release-source');
    const file=`release-${index}.json`;files.set(file,bytes);
    const observedStatus=['deployed','runtime-ready','passed','completed','production-complete'].includes(value.status)?'completed'
      : ['failed','blocked'].includes(value.status)?'failed':'queued';
    return {...ref,file,schema:value.schema,observedStatus,authorityVerified:false};
  });
  const execution = manifest.execution === undefined ? older?.execution : manifest.execution;
  const allocations = manifest.allocations === undefined ? older?.allocations : manifest.allocations;
  if (older) assertGroupSuccessor(root, { ...manifest, execution, allocations }, older, members, load);
  else { const resolvedMembers = members.map(ref => ({ ref, child: load(ref).manifest })); validateWorkflowExecution(execution, resolvedMembers); validateAllocations(allocations, resolvedMembers, [], root); }
  const boundary=manifest.boundary??older?.boundary;
  if(boundary!==undefined && !['start','end'].includes(boundary)
    || boundary==='end' && !older?.boundary || older?.boundary==='end' && boundary!=='end')fail('boundary-transition');
  const indexRef=manifest.codebaseIndex?.snapshot??older?.codebaseIndex?.snapshot;
  let snapshot;
  if(indexRef){
    const file=isAbsolute(indexRef.file)?indexRef.file:resolve(paths.workspace,indexRef.file);
    const locator=relative(paths.workspace,file).split(sep).join('/');
    if(!locator.startsWith('.artifacts/codebase-index/') || !inside(paths.workspace,file))fail('codebase-location');
    const content=read(file,512000),value=JSON.parse(content);
    if(!indexBinding || hash(content)!==indexRef.digest || value.schema!==indexBinding.schema
      || value.ok!==true || value.complete!==true || !/^kg:graph:[a-f0-9]{32}$/u.test(value.graphId??'')
      || !/^[a-f0-9]{64}$/u.test(value.snapshotDigest??''))fail('codebase-binding');
    snapshot={file:locator,digest:indexRef.digest,graphId:value.graphId,snapshotDigest:value.snapshotDigest};
  }
  const stored={schema:WORKFLOW_GROUP,id:manifest.id,source:manifest.source,lifecycle:lifecycleMetadata(),planning,members,
    ...(execution === undefined ? {} : { execution }), ...(allocations === undefined ? {} : { allocations }),
    codebaseIndex:{owner:indexBinding?.owner ?? null,storage:'browser-workspace',authority:false,
      path:`/.workspace/${encodeURIComponent(manifest.id)}/codebase-index.ref.json`,...(snapshot?{snapshot}:{})},
    releaseTargets:manifest.releaseTargets,releaseEvidence,sequence,...(previous?{previous}:{}),...(boundary?{boundary}:{})};
  workflowGroup(stored,load,{adviceOnly:true});
  for(const ref of members){const child=load(ref);for(let offset=0;offset<child.manifest.archive.total;offset+=32)
    readArchive(child.manifest,child.read,{offset});}
  const bytes=json(stored), digest=hash(bytes), directory=join(paths.storage,digest), manifestPath=join(directory,'manifest.json');
  if(Buffer.byteLength(bytes)>32000)fail('manifest-budget');
  const lock=acquireOperationLock('agentic-os-workflow',root);if(!lock)fail('busy');
  let error,result;
  try{
    const navigation = boundary ? readSelectedWorkflow(root, repository) : null;
    if(boundary){
      const selected=selection(root,selectionKey(repository,'owner',stored.id)) ?? navigation?.path;
      if(selected && selected!==manifestPath){
        const selectedBytes=read(selected,32000), current=JSON.parse(selectedBytes);
        if(current.id!==stored.id && (boundary!=='start' || sequence!==1))fail('selection-workflow');
        if(current.id===stored.id && (current.sequence>=sequence || previous?.digest!==hash(selectedBytes)))fail('selection-stale');
      }
    }
    assertDirectoryAncestors(join(directory,'entry'),sep,{allowMissing:true});
    mkdirSync(paths.storage,{recursive:true,mode:0o700});
    const reused=Boolean(lstatSync(directory,{throwIfNoEntry:false}));
    if(reused){if(read(manifestPath,32000)!==bytes)fail('storage-drift');for(const [file,content] of files)if(read(join(directory,file),128000)!==content)fail('storage-drift');verifyGroupRelease(stored,manifestPath);}
    else{
      const staging=mkdtempSync(join(paths.storage,'.collect-'));
      for(const [file,content] of files)writeFileSync(join(staging,file),content,{flag:'wx',mode:0o600});
      writeFileSync(join(staging,'manifest.json'),bytes,{flag:'wx',mode:0o600});
      if(lstatSync(directory,{throwIfNoEntry:false}))fail('storage-race');renameSync(staging,directory);
    }
    if(boundary){
      if(navigation && !selection(root,selectionKey(repository,'owner',navigation.manifest.id)))
        retainSelection(root,repository,navigation);
      retainSelection(root,repository,{manifest:stored,path:manifestPath,
        members:members.map(ref=>({child:load(ref).manifest}))});
      git(['config','--local','agentic-os.workflowManifest',manifestPath],{cwd:root});
    }
    result={schema:'agentic-os/workflow-collection/v1',authority:false,reused,source:manifest.source,digest,manifest:manifestPath,
      ...(boundary?{boundary,selected:true}:{}),
      sequence,members:members.length,storage:paths.storage,targetRoot:paths.targets,bytes:Buffer.byteLength(bytes)};
  }catch(caught){error=caught;}
  return finishOperationLock(lock,{label:'workflow collection',result,error});
}
export function readWorkflowManifestPage(root, manifestText, offset = 0) {
  if (typeof manifestText !== 'string' || Buffer.byteLength(manifestText) > 32000) fail('manifest-budget');
  const manifest = JSON.parse(manifestText), repository = manifest.source?.repository;
  if (!/^github\.com\/[a-z0-9._-]+\/[a-z0-9._-]+$/iu.test(repository ?? '')
    || repository.split('/').some(part => part === '.' || part === '..')
    || ![WORKFLOW_GROUP, 'agentic-os/workflow-observation-input/v1'].includes(manifest.schema)) fail('manifest');
  const digest = hash(manifestText), paths = workflowPaths(root, repository);
  const path = join(paths.storage, digest, 'manifest.json');
  if (read(path, 32000) !== manifestText) fail('manifest-digest');
  const observation = exportWorkflow(root, repository, path, 'export', offset);
  return { ...observation, manifestDigest: digest };
}
