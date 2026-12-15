import { createHash } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBoundedFile } from '../src/catalog-input.mjs';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const pinRoot = join(root, 'catalog/portable-agent-pins');
const maxBytes = 8_191;
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const safePath = value => typeof value === 'string' && value.length <= 256 && !value.startsWith('/')
  && !value.split('/').some(part => !part || part === '.' || part === '..')
  && /^[A-Za-z0-9._/-]+$/u.test(value);
const canonicalJson = value => JSON.stringify(value, null, 2) + '\n';

function pinPath(id) {
  if (!/^[a-z][a-z0-9-]*$/u.test(id ?? '')) return null;
  return join(pinRoot, id + '.json');
}

function validPin(value, id) {
  const keys = ['compatibilityPath', 'id', 'loadPolicy', 'path', 'repository', 'revision', 'schema', 'sha256', 'skills'];
  return value && Object.keys(value).sort().join('\0') === keys.sort().join('\0')
    && value.schema === 'agentic-os/portable-agent-pin/v1' && value.id === id
    && /^github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(value.repository ?? '')
    && safePath(value.path) && value.path === `agents/${id}/AGENT.md`
    && /^[a-f0-9]{40}$/u.test(value.revision ?? '') && /^[a-f0-9]{64}$/u.test(value.sha256 ?? '')
    && safePath(value.compatibilityPath) && value.compatibilityPath === `skills/${id}/AGENT.md`
    && value.loadPolicy === 'on-demand' && Array.isArray(value.skills) && value.skills.length <= 32
    && value.skills.length > 0 && value.skills.every(skill => /^[a-z][a-z0-9-]*$/u.test(skill))
    && new Set(value.skills).size === value.skills.length;
}

export function agentDescriptors(entry) {
  return [entry?.descriptor, ...(entry?.sharedDescriptors ?? [])]
    .filter(Boolean).sort((left, right) => left.id.localeCompare(right.id));
}

export function validateSharedAgentDescriptors(descriptor, shared = []) {
  if (!Array.isArray(shared) || shared.length > 32) return false;
  const ids = new Set();
  for (const agent of [descriptor, ...shared]) {
    const keys = ['description', 'digest', 'id', 'name', 'owner', 'packagePath', 'revision', 'skills', 'source'];
    if (!agent || Object.keys(agent).sort().join('\0') !== keys.sort().join('\0')
      || !/^[a-z][a-z0-9-]*$/u.test(agent.id ?? '') || ids.has(agent.id)
      || agent.name !== agent.id || !/^github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(agent.owner ?? '')
      || typeof agent.description !== 'string' || !agent.description.trim() || !safePath(agent.source)
      || agent.source !== `agents/${agent.id}/AGENT.md` || !safePath(agent.packagePath)
      || agent.packagePath !== `skills/${agent.id}/AGENT.md` || !/^[a-f0-9]{40}$/u.test(agent.revision ?? '')
      || !/^sha256:[a-f0-9]{64}$/u.test(agent.digest ?? '') || !Array.isArray(agent.skills)
      || agent.skills.length === 0 || agent.skills.length > 32
      || agent.skills.some(skill => !/^[a-z][a-z0-9-]*$/u.test(skill))
      || new Set(agent.skills).size !== agent.skills.length) return false;
    ids.add(agent.id);
  }
  return true;
}

export function readSharedAgentPin(descriptor) {
  try {
    const path = pinPath(descriptor?.id);
    if (!path) return null;
    const bytes = readBoundedFile(path, 4_096, 'portable agent pin', { expectedPath: path });
    const pin = JSON.parse(UTF8.decode(bytes));
    if (!validPin(pin, descriptor.id) || !bytes.equals(Buffer.from(canonicalJson(pin)))
      || pin.repository !== descriptor.owner || pin.path !== descriptor.source
      || pin.revision !== descriptor.revision || pin.sha256 !== descriptor.digest.slice('sha256:'.length)
      || pin.compatibilityPath !== descriptor.packagePath || pin.loadPolicy !== 'on-demand'
      || JSON.stringify(pin.skills) !== JSON.stringify(descriptor.skills)) return null;
    return pin;
  } catch { return null; }
}

export function readPortableAgent(operation, id, catalog, validateCatalog) {
  if (!['discover', 'load'].includes(operation)) return { ok: false, code: 'agent-operation-unsupported' };
  if (!validateCatalog(catalog).ok) return { ok: false, code: 'catalog-invalid' };
  const descriptors = agentDescriptors(catalog.entries.find(value => value.token === '@agent:'));
  const common = { ok: true, authority: false, costRecords: [{ token: '/agent.' + operation,
    modelIdentity: null, promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0 }] };
  if (operation === 'discover' && id === null) return { ...common, descriptors };
  const descriptor = descriptors.find(agent => id === agent.id);
  if (!descriptor) return { ok: false, code: 'agent-unavailable' };
  const result = { ...common, descriptor };
  if (operation === 'discover') return result;
  if (!readSharedAgentPin(descriptor)) return { ok: false, code: 'agent-pin-mismatch' };
  try {
    const bytes = readPackagedAgent(descriptor);
    if ('sha256:' + digest(bytes) !== descriptor.digest) return { ok: false, code: 'agent-digest-mismatch' };
    return { ...result, content: UTF8.decode(bytes) };
  } catch { return { ok: false, code: 'agent-source-unavailable' }; }
}

export function readPackagedAgent(descriptor) {
  const path = descriptor?.packagePath;
  if (!safePath(path) || relative(root, resolve(root, path)).startsWith('..'))
    throw new TypeError('portable agent path escapes the package');
  const absolute = join(root, path);
  const stat = lstatSync(absolute, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.isSymbolicLink() || realpathSync(absolute) !== absolute)
    throw new TypeError('portable agent must be a regular local file');
  return readBoundedFile(absolute, maxBytes, 'portable agent definition', { expectedPath: absolute });
}

