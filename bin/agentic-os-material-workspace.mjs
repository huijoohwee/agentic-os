/** Material START consumes the workspace contract shipped by the pinned OS runtime. */
import { createHash } from 'node:crypto';
import { observeGit } from '../src/git.mjs';
import { hydrateWorkspace, packagedWorkspaceConfiguration, workspaceConfiguration } from './agentic-os-workspace.mjs';

const OWNER = 'github.com/huijoohwee/agentic-os';
const SHA = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u;
const fail = reason => { throw Object.assign(new Error(
  `Material START requires an enrolled, current shared workspace (${reason}). Run workspace and resolve the blocker before retrying.`
), { reason: `blocked-material-workspace-${reason}` }); };

export function assertMaterialObservation(receipt) {
  if (receipt?.schema !== 'agentic-os/workspace-observation/v1' || receipt.status !== 'observed'
    || receipt.grantsAuthority !== false || !SHA.test(receipt.configRevision ?? '')
    || !SHA.test(receipt.sourceRevision ?? '') || receipt.sources?.memory?.status !== 'ready'
    || receipt.sources.memory.refreshError !== null) fail('not-current');
  for (const role of ['memory', 'todo', 'artifacts']) {
    const source = receipt.sources?.[role];
    if (source?.sourceRevision !== receipt.sourceRevision
      || role !== 'memory' && (source.status !== 'current' || source.remoteRevision !== receipt.sourceRevision))
      fail('revision-mismatch');
  }
  return receipt;
}

export function requireMaterialWorkspace(root, policy, repository) {
  const selected = observeGit(['config', '--local', '--get-all', 'agentic-os.workspaceRoot'],
    { cwd: root, allowFail: true });
  if (!selected) fail('enrollment-required');
  const revision = observeGit(['rev-parse', '--verify', `${policy.protectedRef}^{commit}`], { cwd: root });
  if (!SHA.test(revision)) fail('config-revision');
  const contract = repository === OWNER ? workspaceConfiguration(root, revision, { allowPackaged: false })
    : packagedWorkspaceConfiguration(root);
  if (contract.schema !== 'agentic-os/workspace/v2') fail('contract-version');
  const receipt = assertMaterialObservation(hydrateWorkspace(root, policy, { revision, contract }));
  return { schema: 'agentic-os/material-workspace/v1', configRevision: receipt.configRevision,
    contractDigest: createHash('sha256').update(JSON.stringify(contract)).digest('hex'),
    sourceRevision: receipt.sourceRevision, grantsAuthority: false };
}
