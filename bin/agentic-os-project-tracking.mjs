import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { acquireOperationLock, commonDir, finishOperationLock } from '../src/git.mjs';
import { assertDevice, deviceSegment, laneRef } from '../src/lane-id.mjs';
import { option, positional } from './agentic-os-argv.mjs';
import { assertPrivateDirectoryIdentity, privateDirectoryIdentity, readPrivateFile, writePrivateFileExclusive } from '../src/file-integrity.mjs';

const SCHEMA = 'agentic-os/adlc-project-event/v1';
const LIMIT = 16_384;
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;
const validProjectId = value => typeof value === 'string' && PROJECT_ID.test(value);
const digest = value => createHash('sha256').update(value).digest('hex');
const fail = (reason, message) => Object.assign(new Error(message), { reason: `blocked-project-tracking-${reason}` });

function directory(path) {
  try { mkdirSync(path, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  return privateDirectoryIdentity(path);
}

export async function trackProjectLifecycle({ root, repository, ref, phase, projectId = null, head = null, out }, run) {
  if (projectId !== null && !validProjectId(projectId)) throw fail('project', 'Invalid project ID');
  const key = digest(ref);
  const lock = acquireOperationLock(`agentic-os-project-${key}`, root);
  if (!lock) throw fail('busy', 'Another START or END is recording this lane');
  let result, error;
  try {
    const journal = join(commonDir(root), 'agentic-os-project-events');
    directory(journal);
    const path = join(journal, key);
    const parent = directory(path);
    const binding = join(path, 'binding.json');
    let project;
    try { project = JSON.parse(readPrivateFile(binding, LIMIT, 'project binding', parent)); }
    catch (caught) { if (caught.code !== 'ENOENT') throw caught; }
    if (project && (project.repository !== repository || project.ref !== ref
      || !['named', 'repository'].includes(project.kind)
      || (project.kind === 'named' ? !validProjectId(project.id) : project.id !== repository))) {
      throw fail('binding', 'Retained project binding disagrees with the selected lane');
    }
    const retained = Boolean(project);
    project ??= { repository, ref, kind: projectId ? 'named' : 'repository', id: projectId ?? repository };
    const attemptId = randomUUID(), startedAt = new Date().toISOString();
    const save = (name, value) => {
      assertPrivateDirectoryIdentity(parent);
      writePrivateFileExclusive(join(path, name), Buffer.from(JSON.stringify(value) + '\n'), { maxBytes: LIMIT });
      assertPrivateDirectoryIdentity(parent);
    };
    const emit = (state, facts = {}) => {
      const event = { schema: SCHEMA, authority: false, repository, ref, project: { kind: project.kind, id: project.id },
        phase, attemptId, startedAt, observedAt: new Date().toISOString(), state, head, ...facts };
      save(`${attemptId}-${state}.json`, event);
      return event;
    };
    if (phase === 'start' && !retained) save('binding.json', project);
    emit('attempted');
    let summary;
    let runError;
    try {
      if (retained && projectId !== null && (project.kind !== 'named' || project.id !== projectId))
        throw fail('project-drift', 'Resume the lane with its original project ID');
      result = await run(value => {
        let record;
        try { record = JSON.parse(value); } catch {}
        if (record?.ref === ref && (record.schema === 'agentic-os/start-admission/v1'
          || (record.schema === 'agentic-os/progressive-completion/v2' && record.event === 'summary'))) summary = record;
        else out(value);
      });
    } catch (caught) { runError = caught; }
    const state = result === 0 ? 'succeeded' : result === 2 ? 'pending' : 'blocked';
    const event = emit(state, {
      head: summary?.head ?? head,
      ...(summary?.status ? { admission: summary.status } : {}),
      ...(summary?.sourceComplete !== undefined ? { sourceComplete: summary.sourceComplete } : {}),
      ...(summary?.workspaceClosed !== undefined ? { workspaceClosed: summary.workspaceClosed } : {}),
      ...(summary?.deliveryState ? { deliveryState: summary.deliveryState } : {}),
      ...(summary?.nextAction ? { nextAction: summary.nextAction } : {}),
      ...(runError?.reason ? { reason: runError.reason } : {}),
    });
    if (summary) out(JSON.stringify({ ...summary, projectTracking: event }));
    else out(JSON.stringify(event));
    if (runError) throw runError;
  } catch (caught) { error = caught; }
  return finishOperationLock(lock, { label: 'project tracking', result, error });
}

export async function trackStart(runStart, root, argv, policy, profile, services) {
  const [scope] = positional(argv), device = assertDevice(option(argv, 'device') ?? deviceSegment());
  if (!scope) { services.err('usage: start <scope> --write=<paths>'); return 1; }
  const ref = laneRef(scope, device);
  return trackProjectLifecycle({ root, repository: profile.repository, ref, phase: 'start',
    projectId: option(argv, 'project'), out: services.out },
  out => runStart(root, argv, policy, profile, { ...services, out }, { scope, device, ref }));
}
