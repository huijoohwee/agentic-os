/** CLI invocation policy and digest-fenced lifecycle catalog; pure grammar lives in src/invocation.mjs. */

import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBoundedFile, snapshotCatalogInput } from '../src/catalog-input.mjs';
import { PREFIX_KINDS, parseInvocationToken } from '../src/invocation.mjs';
import { readPackagedSkill, readSharedSkillPin, skillDescriptors, validateSharedSkillDescriptors } from '../lib/portable-skill.mjs';
import { agentDescriptors, readPackagedAgent, readSharedAgentPin, validateSharedAgentDescriptors } from '../lib/portable-agent.mjs';
import { memoryArguments, portableQueryTerms } from './agentic-os-argv.mjs';

export { PREFIX_KINDS } from '../src/invocation.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const ROOT = join(HERE, '..');
export const CATALOG_PATH = join(ROOT, 'catalog', 'invocation.json');
export const CATALOG_SCHEMA = 'agentic-os-invocation-catalog/v1';
export const RESOLUTION_SCHEMA = 'agentic-os-invocation-resolution/v1';
const MAX_INVOCATION_CATALOG_BYTES = 64 * 1024;
const UTF8 = new TextDecoder('utf-8', { fatal: true });

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export const ENTRY_CONTRACTS = deepFreeze({
  ...Object.fromEntries(['skill', 'agent'].flatMap(kind => ['discover', 'load'].map(operation => [`/${kind}.${operation}`, { kind: 'command', action: kind, argv: [operation], semantic: 'read-only', accepts: operation === 'discover' ? [kind, 'query'] : [kind], requires: operation === 'load' ? [kind] : [] }]))),
  '/design.check': { kind: 'command', action: 'design-check', argv: [], semantic: 'read-only', accepts: ['input'], requires: ['input'] },
  '/setup': { kind: 'command', action: 'setup', argv: [], semantic: 'mutating', accepts: [], requires: [] },
  '/doctor': { kind: 'command', action: 'doctor', argv: [], semantic: 'read-only', accepts: [], requires: [] },
  '/lane': { kind: 'command', action: 'start', argv: [], semantic: 'mutating', accepts: ['scope'], requires: ['scope'] },
  '/land': { kind: 'command', action: 'land', argv: [], semantic: 'mutating', accepts: [], requires: [] },
  '/status': { kind: 'command', action: 'status', argv: [], semantic: 'read-only', accepts: ['device'], requires: [] },
  '/workflow.trace': { kind: 'command', action: 'workflow', argv: ['trace'], semantic: 'read-only', accepts: ['input'], requires: ['input'] },
  '/workflow.targets': { kind: 'command', action: 'workflow', argv: ['targets'], semantic: 'read-only', accepts: [], requires: [] },
  '/workflow.collect': { kind: 'command', action: 'workflow', argv: ['collect'], semantic: 'mutating', accepts: ['input'], requires: ['input'] },
  '/workflow.recommend': { kind: 'command', action: 'workflow', argv: ['recommend'], semantic: 'read-only', accepts: ['input'], requires: ['input'] },
  '/workflow.export': { kind: 'command', action: 'workflow', argv: ['export'], semantic: 'read-only', accepts: ['input'], requires: ['input'] },
  '/checks': { kind: 'command', action: 'observe', argv: ['--checks'], semantic: 'read-only', accepts: ['input'], requires: ['input'] },
  '/reap': { kind: 'command', action: 'reap', argv: [], semantic: 'mutating', accepts: [], requires: [] },
  '/reconcile': { kind: 'command', action: 'reconcile', argv: [], semantic: 'mutating', accepts: [], requires: [] },
  '/queue.show': { kind: 'command', action: 'queue', argv: ['show'], semantic: 'read-only', accepts: [], requires: [] },
  '/help': { kind: 'command', action: 'help', argv: [], semantic: 'read-only', accepts: [], requires: [] },
  ...Object.fromEntries(['start', 'status', 'cancel', 'retry', 'query', 'trace', 'evaluate', 'compare'].map(operation =>
    [`/run.${operation}`, { kind: 'command', action: 'run', argv: [operation], semantic: ['status', 'query', 'trace', 'compare'].includes(operation) ? 'read-only' : 'mutating', accepts: ['input'], requires: ['input'] }])),
  '/memory.search': { kind: 'command', action: 'memory', argv: ['search'], semantic: 'read-only', accepts: ['agent', 'memory-store', 'operator', 'input'], requires: ['agent', 'memory-store', 'operator', 'input'] },
  ...Object.fromEntries(['memory-search', 'truth', 'vcc'].map(name => [`#${name}`, { kind: 'semantic', value: 'read-only' }])),
  ...Object.fromEntries(['agent', 'memory-store', 'operator', 'device', 'input', 'skill', 'query'].map(name => [`@${name}:`, { kind: 'binding', name, mode: 'option' }])),
  '#read-only': { kind: 'semantic', value: 'read-only' },
  '#mutating': { kind: 'semantic', value: 'mutating' },
  '@scope:': { kind: 'binding', name: 'scope', mode: 'positional' },
});
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
}

export function catalogDigest(input) {
  const snapshot = snapshotCatalogInput(input);
  if (!snapshot.ok) throw new TypeError('invocation catalog entries are invalid');
  const ordered = snapshot.value.sort((left, right) => String(left?.token ?? '').localeCompare(String(right?.token ?? '')));
  return `sha256:${createHash('sha256').update(JSON.stringify(canonical(ordered))).digest('hex')}`;
}

export function loadCatalog(path = CATALOG_PATH) {
  const bytes = readBoundedFile(path, MAX_INVOCATION_CATALOG_BYTES, 'invocation catalog');
  let text;
  try { text = UTF8.decode(bytes); } catch { throw new TypeError('invocation catalog must be UTF-8'); }
  return JSON.parse(text);
}
function portableEntries(catalog) {
  const entry = catalog.entries.find(value => value.token === '@skill:');
  const skills = [...skillDescriptors(entry), ...(entry.localDescriptors ?? [])];
  return {
    skill: skills.sort((a, b) => a.id.localeCompare(b.id)),
    agent: agentDescriptors(catalog.entries.find(value => value.token === '@agent:')),
  };
}

// Match all terms against the packaged metadata only. Exact ID wins, then matches in the ID.
function searchPortable(descriptors, terms) {
  const ranked = [];
  for (const descriptor of descriptors) {
    const { id, description } = descriptor;
    const fields = [id, description.toLowerCase()];
    if (!terms.every(term => fields.some(field => field.includes(term)))) continue;
    const score = id === terms.join('-') ? Infinity : terms.filter(term => id.includes(term)).length;
    ranked.push({ descriptor, score });
  }
  return ranked.sort((a, b) => b.score - a.score).map(row => row.descriptor);
}

function readPortable(kind, operation, id, query) {
  if (!['discover', 'load'].includes(operation)) return { ok: false, code: kind + '-operation-unsupported' };
  const terms = query === null ? null : portableQueryTerms(query);
  if (query !== null && (!terms || id !== null || operation !== 'discover'))
    return { ok: false, code: 'portable-query-invalid' };
  const catalog = loadCatalog();
  if (!validateCatalog(catalog).ok) return { ok: false, code: 'catalog-invalid' };
  const entries = portableEntries(catalog);
  const matches = terms ? searchPortable(entries[kind], terms)
    : id === null ? entries[kind] : entries[kind].filter(item => item.id === id);
  const common = { ok: true, authority: false, costRecords: [zeroCost('/' + kind + '.' + operation)] };
  if (id !== null && !matches.length) return { ok: false, code: kind + '-unavailable' };
  if (operation === 'discover') {
    const selected = new Set(matches.map(item => item.id));
    const dependencies = entries.agent.flatMap(agent => agent.skills
      .filter(skill => selected.has(kind === 'skill' ? skill : agent.id))
      .map(skill => ({ agent: agent.id, skill })));
    return { ...common, scope: 'packaged', grants: [], dependencies,
      ...(id === null ? { descriptors: matches } : { descriptor: matches[0] }) };
  }
  if (id === null) return { ok: false, code: kind + '-unavailable' };
  const descriptor = matches[0];
  const pin = kind === 'agent' ? readSharedAgentPin : readSharedSkillPin;
  if (descriptor.owner !== 'agentic-os' && !pin(descriptor)) return { ok: false, code: kind + '-pin-mismatch' };
  try {
    const bytes = kind === 'agent' ? readPackagedAgent(descriptor) : readPackagedSkill(descriptor);
    if ('sha256:' + createHash('sha256').update(bytes).digest('hex') !== descriptor.digest)
      return { ok: false, code: kind + '-digest-mismatch' };
    return { ...common, descriptor, content: UTF8.decode(bytes) };
  } catch { return { ok: false, code: kind + '-source-unavailable' }; }
}

export const readPortableSkill = (operation, id = null, query = null) => readPortable('skill', operation, id, query);
export const readPortableAgent = (operation, id = null, query = null) => readPortable('agent', operation, id, query);

function parseToken(token, declaration = false) {
  const parsed = parseInvocationToken(token);
  if (parsed.error) return parsed;
  if (!declaration && parsed.argument === '') return { error: 'argument-empty' };
  if (declaration && parsed.argument !== null && parsed.argument !== '') return { error: 'catalog-argument' };
  return parsed;
}

export function validateCatalog(input) {
  const snapshot = snapshotCatalogInput(input);
  if (!snapshot.ok) return { ok: false, findings: snapshot.findings };
  const catalog = snapshot.value;
  const findings = [];
  if (catalog?.schema !== CATALOG_SCHEMA) findings.push({ code: 'schema-drift' });
  if (!Array.isArray(catalog?.entries)) return { ok: false, findings: [...findings, { code: 'entries-missing' }] };
  if (catalog.entryCount !== catalog.entries.length) {
    findings.push({ code: 'count-drift', expected: catalog.entries.length, actual: catalog.entryCount });
  }
  const expectedDigest = catalogDigest(catalog.entries);
  if (catalog.digest !== expectedDigest) findings.push({ code: 'digest-drift', expected: expectedDigest });

  const seen = new Map();
  for (const entry of catalog.entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      findings.push({ code: 'malformed-entry', token: null, reason: 'entry-object-required' });
      continue;
    }
    const parsed = parseToken(entry?.token, true);
    if (parsed.error) findings.push({ code: 'malformed-entry', token: entry?.token, reason: parsed.error });
    else if (entry?.kind !== parsed.kind) findings.push({ code: 'kind-drift', token: entry.token });
    if (typeof entry?.summary !== 'string' || entry.summary.length === 0) {
      findings.push({ code: 'summary-missing', token: entry?.token });
    }
    if (entry?.kind === 'command') {
      if (!/^[a-z][a-z-]*$/.test(entry.action ?? '')) findings.push({ code: 'action-invalid', token: entry.token });
      if (!['read-only', 'mutating'].includes(entry.semantic)) {
        findings.push({ code: 'semantic-invalid', token: entry.token });
      }
      for (const field of ['accepts', 'requires', 'argv']) {
        if (entry[field] !== undefined && !Array.isArray(entry[field])) {
          findings.push({ code: `${field}-invalid`, token: entry.token });
        } else if (entry[field]?.some((value) => typeof value !== 'string' || value.length === 0)) {
          findings.push({ code: `${field}-element-invalid`, token: entry.token });
        } else if (new Set(entry[field] ?? []).size !== (entry[field] ?? []).length) {
          findings.push({ code: `${field}-duplicate`, token: entry.token });
        }
      }
      if (Array.isArray(entry.requires)
        && Array.isArray(entry.accepts)
        && entry.requires.some((name) => !entry.accepts.includes(name))) {
        findings.push({ code: 'requirement-not-accepted', token: entry.token });
      }
    }
    if (entry?.kind === 'semantic' && !['read-only', 'mutating'].includes(entry.value)) {
      findings.push({ code: 'semantic-value-invalid', token: entry.token });
    }
    if (entry?.kind === 'binding') {
      if (entry.token !== `@${entry.name}:`) findings.push({ code: 'binding-name-drift', token: entry.token });
      if (!['positional', 'option'].includes(entry.mode)) findings.push({ code: 'binding-mode-invalid', token: entry.token });
    }
    if (entry.token === '@skill:') {
      const skill = entry.descriptor, local = Array.isArray(entry.localDescriptors) ? entry.localDescriptors : [], shared = Array.isArray(entry.sharedDescriptors) ? entry.sharedDescriptors : [], ids = [skill?.id, ...local.map(item => item?.id), ...shared.map(item => item?.id)];
      if (!skill || skill.id !== 'trading' || skill.name !== skill.id || skill.owner !== 'agentic-os' || typeof skill.description !== 'string' || !skill.description.trim() || skill.source !== `skill/${skill.id}` || !/^sha256:[a-f0-9]{64}$/u.test(skill.digest ?? '')) findings.push({ code: 'skill-descriptor-invalid' });
      if (!Array.isArray(entry.localDescriptors ?? []) || local.length > 32 || new Set(ids).size !== ids.length || local.some(item => !item || !/^[a-z][a-z0-9-]*$/u.test(item.id ?? '') || item.name !== item.id || item.owner !== 'agentic-os' || typeof item.description !== 'string' || !item.description.trim() || item.source !== `skill/${item.id}` || !/^sha256:[a-f0-9]{64}$/u.test(item.digest ?? ''))) findings.push({ code: 'local-skill-descriptors-invalid' });
      if (!validateSharedSkillDescriptors(skill, entry.sharedDescriptors)) findings.push({ code: 'shared-skill-descriptors-invalid' });
    }
    if (entry.token === '@agent:' && !validateSharedAgentDescriptors(entry.descriptor, entry.sharedDescriptors)) findings.push({ code: 'shared-agent-descriptors-invalid' });
    seen.set(entry.token, (seen.get(entry.token) ?? 0) + 1);

    const expected = ENTRY_CONTRACTS[entry.token];
    if (!expected) findings.push({ code: 'unsupported-entry', token: entry.token });
    else {
      const actual = Object.fromEntries(Object.keys(expected).map(key =>
        [key, entry[key] ?? (['argv', 'accepts', 'requires'].includes(key) ? [] : undefined)]));
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        findings.push({ code: 'dispatch-contract-drift', token: entry.token });
      }
    }
  }
  for (const [token, count] of seen) {
    if (count > 1) findings.push({ code: 'ambiguous-entry', token, count });
  }
  for (const token of Object.keys(ENTRY_CONTRACTS)) {
    if (!seen.has(token)) findings.push({ code: 'entry-missing', token });
  }
  if (!findings.length) {
    const entries = portableEntries(catalog);
    const owners = new Map(entries.skill.map(skill => [skill.id, skill.owner]));
    for (const agent of entries.agent) {
      for (const skill of agent.skills) {
        if (owners.get(skill) !== agent.owner)
          findings.push({ code: 'agent-skill-unavailable', agent: agent.id, skill });
      }
    }
  }
  return { ok: findings.length === 0, findings };
}

function normalize(input) {
  if (Array.isArray(input)) return input.map((token) => String(token));
  if (typeof input !== 'string') return [String(input ?? '')];
  return input.trim() ? input.trim().split(/\s+/) : [];
}

const zeroCost = token => ({ token, modelIdentity: null, promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0 });

function resolutionRecord(tokens, outcome) {
  return { schema: RESOLUTION_SCHEMA, tokens, costRecords: tokens.map(zeroCost), ...outcome };
}
const rejected = (tokens, code, detail = {}) => resolutionRecord(tokens, { ok: false, status: 'rejected', code, detail });

export function resolveInvocation(input, { catalog = loadCatalog() } = {}) {
  const tokens = normalize(input);
  const validation = validateCatalog(catalog);
  const ambiguous = validation.findings.find((finding) => finding.code === 'ambiguous-entry');
  if (ambiguous) return rejected(tokens, 'ambiguous-entry', ambiguous);
  if (!validation.ok) return rejected(tokens, 'catalog-invalid', { findings: validation.findings });
  const memory = tokens.includes('/memory.search');
  if (tokens.length === 0 || tokens.length > (memory ? 8 : 3)) return rejected(tokens, 'token-count');

  const parsed = tokens.map((token) => ({ token, ...parseToken(token) }));
  const malformed = parsed.find((token) => token.error);
  if (malformed) return rejected(tokens, 'malformed-token', malformed);
  const duplicated = Object.keys(PREFIX_KINDS).find(
    (prefix) => parsed.filter((token) => token.prefix === prefix).length > 1,
  );
  if (duplicated && !memory) return rejected(tokens, 'duplicate-prefix', { prefix: duplicated });
  if (memory && new Set(parsed.map(token => token.canonical)).size !== parsed.length)
    return rejected(tokens, 'duplicate-token');

  // validateCatalog has already fenced duplicate tokens.
  const entries = parsed.map(token => ({ ...token, entry: catalog.entries.find(entry => entry.token === token.canonical) }));
  const missing = entries.find(token => !token.entry);
  if (missing) return { ...rejected(tokens, 'unresolved', { token: missing.token }), status: 'unresolved' };
  if (memory) {
    const expected = ['/memory.search', '#memory-search', '#truth', '#vcc', '@agent:', '@memory-store:', '@operator:', '@input:'];
    if (entries.length !== expected.length || entries.some(entry => !expected.includes(entry.canonical)))
      return rejected(tokens, 'memory-tuple-required');
    const value = name => entries.find(entry => entry.canonical === name)?.argument;
    if (value('@memory-store:') !== 'workspace') return rejected(tokens, 'memory-store-not-enrolled');
    if (['@agent:', '@operator:'].some(name => !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(value(name))))
      return rejected(tokens, 'memory-context-invalid');
  }
  const command = entries.find((entry) => entry.kind === 'command')?.entry;
  if (!command) return rejected(tokens, 'command-missing');
  const semantic = entries.find((entry) => entry.kind === 'semantic')?.entry;
  if (semantic && semantic.value !== command.semantic) {
    return rejected(tokens, 'semantic-mismatch', { expected: command.semantic, actual: semantic.value });
  }
  const binding = entries.find((entry) => entry.kind === 'binding');
  if (binding && !(command.accepts ?? []).includes(binding.entry.name)) {
    return rejected(tokens, 'binding-not-accepted', { binding: binding.entry.name });
  }
  const supplied = memory ? entries.filter(entry => entry.kind === 'binding').map(entry => entry.entry.name)
    : binding ? [binding.entry.name] : [];
  const required = (command.requires ?? []).find((name) => !supplied.includes(name));
  if (required) return rejected(tokens, 'binding-required', { binding: required });

  return resolutionRecord(tokens, { ok: true, status: 'resolved', entries });
}

export function isInvocationTuple(input) {
  const tokens = normalize(input);
  return tokens.length > 0 && tokens.every((token) => PREFIX_KINDS[token[0]]);
}

export function dispatchInvocation(resolution) {
  if (!resolution?.ok) return { ok: false, code: resolution?.code ?? 'unresolved' };
  if (resolution.schema !== RESOLUTION_SCHEMA || !Array.isArray(resolution.tokens)) {
    return { ok: false, code: 'resolution-invalid' };
  }
  const current = resolveInvocation(resolution.tokens);
  if (!current.ok) return { ok: false, code: current.code };
  try {
    if (JSON.stringify(canonical(resolution.entries)) !== JSON.stringify(canonical(current.entries))) {
      return { ok: false, code: 'resolution-invalid' };
    }
  } catch {
    return { ok: false, code: 'resolution-invalid' };
  }
  const selected = current.entries.find((entry) => entry.kind === 'command');
  const command = ENTRY_CONTRACTS[selected?.canonical];
  if (command?.kind !== 'command') return { ok: false, code: 'dispatch-contract-missing' };
  if (selected.canonical === '/memory.search') {
    try {
      const path = current.entries.find(entry => entry.canonical === '@input:').argument;
      const input = JSON.parse(UTF8.decode(readBoundedFile(path, 4096, 'memory search request')));
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.hasOwn(input, 'operation'))
        return { ok: false, code: 'memory-input-invalid' };
      const [action, ...args] = memoryArguments({ ...input, operation: 'search' }, selected.entry.inputSchema);
      return { ok: true, command: action, argv: args, semantic: 'read-only' };
    } catch { return { ok: false, code: 'memory-input-invalid' }; }
  }
  const binding = current.entries.find((entry) => entry.kind === 'binding');
  const bindingContract = binding ? ENTRY_CONTRACTS[binding.canonical] : null;
  if (binding && bindingContract?.kind !== 'binding') return { ok: false, code: 'dispatch-contract-missing' };
  const argv = [...command.argv];
  if (bindingContract?.mode === 'positional') argv.push(binding.argument);
  if (bindingContract?.mode === 'option') argv.push(`--${bindingContract.name}=${binding.argument}`);
  return { ok: true, command: command.action, argv, semantic: command.semantic };
}
export async function runAgentCommand(argv, out = console.log, environment = process.env) {
  try {
    const [{ createAgentRunClient, RUN_INPUT_BYTES }, { option }] = await Promise.all([
      import('../runtime/agents/invocation.js'), import('./agentic-os-argv.mjs'),
    ]);
    const target = option(argv, 'input');
    let bytes;
    if (target !== '-') bytes = readBoundedFile(target, RUN_INPUT_BYTES, 'run input');
    else {
      const chunks = []; let size = 0;
      const timeout = setTimeout(() => process.stdin.destroy(new Error('Run input timed out.')), 5_000);
      try {
        for await (const chunk of process.stdin) {
          size += chunk.length; if (size > RUN_INPUT_BYTES) throw new RangeError('Run input exceeds its byte bound.');
          chunks.push(chunk);
        }
        bytes = Buffer.concat(chunks);
      } finally { clearTimeout(timeout); }
    }
    const input = JSON.parse(UTF8.decode(bytes));
    if (!environment.AGENTIC_OS_RUN_ENDPOINT) throw Object.assign(new Error('Configure an authenticated run endpoint.'), { reasonCode: 'run_endpoint_missing' });
    const client = createAgentRunClient({ endpoint: environment.AGENTIC_OS_RUN_ENDPOINT,
      getHeaders: () => environment.AGENTIC_OS_RUN_TOKEN ? { authorization: `Bearer ${environment.AGENTIC_OS_RUN_TOKEN}` } : {} });
    const result = await client.invoke(argv[0], input); out(JSON.stringify(result));
    return result.status === 'blocked' ? 1 : 0;
  } catch (error) {
    out(JSON.stringify({ status: 'blocked', reasonCode: error.reasonCode ?? 'invalid_run_request',
      ...(error.writeResultUnknown ? { writeResultUnknown: true } : {}) }));
    return 1;
  }
}
