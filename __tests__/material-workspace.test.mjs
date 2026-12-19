import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertMaterialObservation, requireMaterialWorkspace } from '../bin/agentic-os-material-workspace.mjs';
import { fixture, consolidate, policy } from './helpers/workspace.mjs';

const OWNER = 'github.com/huijoohwee/agentic-os';
test('material admission requires enrollment and a current coherent shared revision', t => {
  const s = consolidate(fixture(t, false));
  assert.throws(() => requireMaterialWorkspace(s.root, policy, OWNER), /enrollment-required/u);
  s.run(s.root, ['config', '--local', 'agentic-os.workspaceRoot', '../.workspace']);
  const receipt = requireMaterialWorkspace(s.root, policy, OWNER);
  assert.match(receipt.sourceRevision, /^[a-f0-9]{40}$/u);
  assert.match(receipt.contractDigest, /^[a-f0-9]{64}$/u);
  assert.equal(receipt.grantsAuthority, false);
  s.run(s.container, ['remote', 'set-url', 'origin', '/wrong-source']);
  assert.throws(() => requireMaterialWorkspace(s.root, policy, OWNER), /remote-identity/u);
});
test('offline, incomplete and mixed observations cannot admit material work', () => {
  const sha = 'a'.repeat(40);
  const current = { schema: 'agentic-os/workspace-observation/v1', status: 'observed',
    grantsAuthority: false, configRevision: sha, sourceRevision: sha, sources: {
      memory: { status: 'ready', refreshError: null, sourceRevision: sha },
      todo: { status: 'current', sourceRevision: sha, remoteRevision: sha },
      artifacts: { status: 'current', sourceRevision: sha, remoteRevision: sha } } };
  assert.equal(assertMaterialObservation(current), current);
  for (const alter of [
    x => { x.sources.memory.status = 'offline-cache'; x.sources.memory.refreshError = 'fetch-failed'; },
    x => { delete x.sources.todo; },
    x => { x.sources.artifacts.sourceRevision = 'b'.repeat(40); },
    x => { x.sources.todo.remoteRevision = null; },
    x => { x.grantsAuthority = true; },
  ]) {
    const changed = structuredClone(current); alter(changed);
    assert.throws(() => assertMaterialObservation(changed), /Material START/u);
  }
});
test('material START blocks before provisioning while routine START stays available', t => {
  const s = fixture(t, false);
  writeFileSync(join(s.root, '.gitignore'), '.DS_Store\n');
  s.commit(s.root); s.run(s.root, ['push', '--quiet', 'origin', 'main']);
  const blocked = s.invoke('start', 'material', '--device=device-a', '--checkout-limit=1', '--write=change.txt');
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /blocked-material-workspace-enrollment-required/u);
  assert.equal(s.run(s.root, ['branch', '--list', 'agent/device-a/material']), '');
  assert.equal(existsSync(join(s.parent, '.worktrees/repo/device-a--material')), false);
  const routine = s.invoke('start', 'routine', '--device=device-a', '--write=change.txt');
  assert.equal(routine.status, 0, routine.stderr);
});
