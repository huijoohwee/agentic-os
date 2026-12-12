/** Clone-common non-authoritative lane cache; safety comes from live Git/provider facts. */
import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { TextDecoder } from 'node:util';
import { readBoundedFile } from './catalog-input.mjs';
import { acquireDirectoryLock, finishOperationLock } from './file-integrity.mjs';
import { commonDir, git } from './git.mjs';
import { projectLegacyLaneCache, WORKSPACE_CACHE_SCHEMA, encodeWorkspaceLaneCache, decodeWorkspaceLaneCache } from './start-lock-recovery.mjs';
import { isLaneRef } from './lane-id.mjs';
export const SCHEMA = 'agentic-os/lanes/v1';
export const CACHE_REF = 'refs/agentic-os/cache/lanes-v1';
export const CACHE_LIMITS = Object.freeze({
  bytes: 500_000,
  lanes: 1_024,
  recordFields: 32,
  objectFields: 64,
  arrayEntries: 1_024,
  depth: 20,
  nodes: 100_000,
  stringBytes: 16_384,
  aggregateStringBytes: 8_000_000, // The workspace cache already caps aggregate record payload at 8 MB.
});
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const CACHE_LOCK_WAIT_MS = 30_000;
const CACHE_LOCK_PAUSE = new Int32Array(new SharedArrayBuffer(4));
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const RECORD_FIELDS = new Set(['ref', 'device', 'scope', 'state', 'base', 'baseSha',
  'worktree', 'pr', 'createdAt', 'head', 'handoff', 'mode', 'writePaths', 'recovery', 'reconciliation']);
const RECORD_STATES = new Set(['planned', 'active', 'published', 'queued', 'integrated']);
const STRING_FIELDS = new Set(['device', 'scope', 'base', 'baseSha', 'worktree',
  'createdAt', 'head', 'mode']);
function invalid(message, cause) {
  return Object.assign(new Error(`lane cache ${message}`, cause ? { cause } : undefined), {
    reason: 'blocked-lane-cache-invalid',
  });
}
function publication(message, cause, detail = {}) {
  return Object.assign(new Error(`lane cache publication ${message}`, cause ? { cause } : undefined), {
    reason: 'blocked-lane-cache-publication', ...detail,
  });
}
function empty() {
  return { schema: SCHEMA, lanes: Object.create(null) };
}
function plainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function accountString(value, state) {
  if (state.strings.has(value)) return state.strings.get(value);
  const bytes = Buffer.byteLength(value, 'utf8');
  if (bytes > CACHE_LIMITS.stringBytes) throw invalid('string byte budget exceeded');
  state.stringBytes += bytes;
  if (state.stringBytes > CACHE_LIMITS.aggregateStringBytes)
    throw invalid('aggregate string byte budget exceeded');
  state.strings.set(value, value);
  return value;
}
function cloneJson(value, state, depth = 0) {
  state.nodes += 1;
  if (state.nodes > CACHE_LIMITS.nodes) throw invalid('node budget exceeded');
  if (depth > CACHE_LIMITS.depth) throw invalid('depth budget exceeded');
  if (typeof value === 'string') return accountString(value, state);
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    if (value.length > CACHE_LIMITS.arrayEntries) throw invalid('array entry budget exceeded');
    const keys = Reflect.ownKeys(value);
    const expected = new Set(['length']);
    for (let index = 0; index < value.length; index += 1) expected.add(String(index));
    if (keys.length !== expected.size || keys.some((key) => !expected.has(key)))
      throw invalid('arrays must be dense data-only values');
    const cloned = new Array(value.length);
    for (let index = 0; index < value.length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value'))
        throw invalid('arrays must be dense data-only values');
      cloned[index] = cloneJson(descriptor.value, state, depth + 1);
    }
    return cloned;
  }
  if (!plainObject(value)) throw invalid('records must contain plain JSON values');
  const keys = Reflect.ownKeys(value);
  if (keys.length > CACHE_LIMITS.objectFields) throw invalid('object field budget exceeded');
  if (keys.some((key) => typeof key !== 'string' || DANGEROUS_KEYS.has(key)))
    throw invalid('object key is unsafe');
  const cloned = Object.create(null);
  for (const key of keys) {
    accountString(key, state);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value'))
      throw invalid('objects must contain enumerable data properties');
    cloned[key] = cloneJson(descriptor.value, state, depth + 1);
  }
  return cloned;
}
function normalizeStore(value) {
  if (!plainObject(value)) throw invalid('root must be a plain object');
  const rootKeys = Reflect.ownKeys(value);
  if (rootKeys.length !== 2 || !rootKeys.includes('schema') || !rootKeys.includes('lanes'))
    throw invalid('root shape is invalid');
  const schema = Object.getOwnPropertyDescriptor(value, 'schema');
  const lanesProperty = Object.getOwnPropertyDescriptor(value, 'lanes');
  if (!schema?.enumerable || !Object.hasOwn(schema, 'value') || schema.value !== SCHEMA
    || !lanesProperty?.enumerable || !Object.hasOwn(lanesProperty, 'value')
    || !plainObject(lanesProperty.value)) throw invalid('schema is invalid');
  const lanes = lanesProperty.value;
  const refs = Reflect.ownKeys(lanes);
  if (refs.length > CACHE_LIMITS.lanes) throw invalid('lane count budget exceeded');
  if (refs.some((ref) => typeof ref !== 'string' || !isLaneRef(ref)))
    throw invalid('lane key is invalid');
  const state = { nodes: 0, stringBytes: 0, strings: new Map() };
  const normalized = empty();
  for (const ref of refs) {
    accountString(ref, state);
    const descriptor = Object.getOwnPropertyDescriptor(lanes, ref);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value'))
      throw invalid('lane records must be enumerable data properties');
    const record = descriptor.value;
    const recordKeys = plainObject(record) ? Reflect.ownKeys(record) : [];
    if (!plainObject(record) || recordKeys.length > CACHE_LIMITS.recordFields
      || recordKeys.some((key) => typeof key !== 'string' || !RECORD_FIELDS.has(key)))
      throw invalid(`record shape is invalid for ${ref}`);
    const recordRef = Object.getOwnPropertyDescriptor(record, 'ref');
    if (!recordRef?.enumerable || !Object.hasOwn(recordRef, 'value') || recordRef.value !== ref)
      throw invalid(`record ref does not match ${ref}`);
    const stateProperty = Object.getOwnPropertyDescriptor(record, 'state');
    if (!stateProperty?.enumerable || !Object.hasOwn(stateProperty, 'value')
      || !RECORD_STATES.has(stateProperty.value)) throw invalid(`record state is invalid for ${ref}`);
    for (const field of STRING_FIELDS) {
      const property = Object.getOwnPropertyDescriptor(record, field);
      if (property && (!property.enumerable || !Object.hasOwn(property, 'value')
        || typeof property.value !== 'string')) throw invalid(`record ${field} is invalid for ${ref}`);
    }
    const pr = Object.getOwnPropertyDescriptor(record, 'pr');
    if (pr && (!pr.enumerable || !Object.hasOwn(pr, 'value')
      || pr.value !== null && (!Number.isSafeInteger(pr.value) || pr.value < 1)))
      throw invalid(`record pr is invalid for ${ref}`);
    const handoff = Object.getOwnPropertyDescriptor(record, 'handoff');
    if (handoff && (!handoff.enumerable || !Object.hasOwn(handoff, 'value')
      || handoff.value !== null && !plainObject(handoff.value)))
      throw invalid(`record handoff is invalid for ${ref}`);
    const writePaths = Object.getOwnPropertyDescriptor(record, 'writePaths');
    if (writePaths && (!writePaths.enumerable || !Object.hasOwn(writePaths, 'value')
      || !Array.isArray(writePaths.value) || writePaths.value.some((path) =>
        typeof path !== 'string' || path.length === 0)))
      throw invalid(`record writePaths is invalid for ${ref}`);
    const recovery = Object.getOwnPropertyDescriptor(record, 'recovery'), value = recovery?.value, recoverySchema = plainObject(value) && Object.getOwnPropertyDescriptor(value, 'schema'), dirtyState = plainObject(value) && Object.getOwnPropertyDescriptor(value, 'dirtyState'), disposition = plainObject(value) && Object.getOwnPropertyDescriptor(value, 'disposition'), d = disposition?.value, dKeys = plainObject(d) ? Reflect.ownKeys(d) : [];
    const validDisposition = plainObject(d) && dKeys.length === 11 && dKeys.every(key => ['schema', 'outcome', 'ref', 'head', 'worktree', 'decision', 'recordedAt', 'preserveCheckout', 'preserveRef', 'cleanupAuthorized', 'deploymentAuthorized'].includes(key))
      && d.schema === 'agentic-os/lane-recovery-disposition/v1' && d.outcome === 'unrecoverable-accepted' && d.ref === ref && d.head === record.head && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(d.head) && d.worktree === record.worktree && d.decision === 'accept-missing-checkout-bytes-as-unrecoverable' && typeof d.recordedAt === 'string' && Number.isFinite(Date.parse(d.recordedAt)) && d.preserveCheckout === true && d.preserveRef === true && d.cleanupAuthorized === false && d.deploymentAuthorized === false;
    if (recovery && (!recovery.enumerable || !Object.hasOwn(recovery, 'value') || !plainObject(value)
      || Reflect.ownKeys(value).length !== (disposition ? 3 : 2) || Reflect.ownKeys(value).some(key => !['schema', 'dirtyState', 'disposition'].includes(key)) || !recoverySchema?.enumerable || !Object.hasOwn(recoverySchema, 'value') || !['agentic-os/lane-recovery/v1', 'agentic-os/lane-recertification/v1'].includes(recoverySchema.value)
      || !dirtyState?.enumerable || !Object.hasOwn(dirtyState, 'value') || dirtyState.value !== 'unobservable-at-missing-path' || disposition && !validDisposition || !['active', 'published', 'integrated'].includes(stateProperty.value))) throw invalid(`record recovery is invalid for ${ref}`);
    normalized.lanes[ref] = cloneJson(record, state);
  }
  return normalized;
}
export function validateLaneRecord(record) {
  if (!plainObject(record)) throw invalid('record must be a plain JSON object');
  const ref = Object.getOwnPropertyDescriptor(record, 'ref');
  if (!ref?.enumerable || !Object.hasOwn(ref, 'value') || typeof ref.value !== 'string')
    throw invalid('record ref is invalid');
  const lanes = Object.create(null);
  Object.defineProperty(lanes, ref.value, { configurable: true, enumerable: true, value: record, writable: true });
  return normalizeStore({ schema: SCHEMA, lanes }).lanes[ref.value];
}
export const storePath = (cwd = process.cwd()) => join(commonDir(cwd), 'agentic-os', 'lanes.json');
function sameIdentity(left, right) { return Boolean(left && right) && left.dev === right.dev && left.ino === right.ino
    && left.mode === right.mode && left.uid === right.uid && left.nlink === right.nlink
    && left.size === right.size && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
}
function fileIdentity(path, label) {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1n)
    throw invalid(`must be a regular file with one direct link (${label})`);
  if (typeof process.getuid === 'function' && stat.uid !== BigInt(process.getuid()))
    throw invalid(`${label} must be owned by the current user`);
  return stat;
}
function parentIdentity(path) {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw invalid(`directory is unsafe: ${path}`);
  if (typeof process.getuid === 'function' && stat.uid !== BigInt(process.getuid()))
    throw invalid(`directory must be owned by the current user: ${path}`);
  return stat;
}
function parseBytes(bytes, cwd) {
  let text;
  try { text = UTF8.decode(bytes); } catch (error) {
    throw invalid('must be UTF-8', error);
  }
  let parsed, missingRefs = [];
  try { parsed = JSON.parse(text); } catch (error) {
    throw invalid('must be JSON', error);
  }
  if (parsed?.schema === WORKSPACE_CACHE_SCHEMA) {
    const decoded = decodeWorkspaceLaneCache(parsed, cwd, SCHEMA, CACHE_LIMITS, { includeMissing: true });
    parsed = decoded.store;
    missingRefs = decoded.missingRefs;
  }
  try { return { store: normalizeStore(parsed), missingRefs }; } catch (error) {
    const projected = projectLegacyLaneCache(parsed, SCHEMA); if (!projected) throw error;
    return { store: normalizeStore(projected), missingRefs };
  }
}
function directRefOidFor(ref, cwd) {
  const symbolic = git(['symbolic-ref', '--quiet', ref], { cwd, allowFail: true });
  if (symbolic !== null) throw invalid(`ref must be direct: ${ref}`);
  const oid = git(['rev-parse', '--verify', '--end-of-options', ref], {
    cwd, allowFail: true,
  });
  if (oid !== null && !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(oid))
    throw invalid(`ref target is malformed: ${ref}`);
  if (git(['symbolic-ref', '--quiet', ref], { cwd, allowFail: true }) !== null)
    throw invalid(`ref changed to symbolic during observation: ${ref}`);
  return oid;
}
const directRefOid = cwd => directRefOidFor(CACHE_REF, cwd);
function preserveMissingCacheIndex(oid, cwd, format) {
  if (!oid) return;
  const ref = `refs/agentic-os/cache/recovery/${oid}`;
  const current = directRefOidFor(ref, cwd);
  if (current === oid) return;
  if (current !== null) throw invalid(`recovery ref is occupied: ${ref}`);
  const zero = '0'.repeat(format === 'sha256' ? 64 : 40);
  try { git(['update-ref', '--no-deref', ref, oid, zero], { cwd }); }
  catch (error) {
    const observed = directRefOidFor(ref, cwd);
    if (observed !== oid) throw publication('could not preserve the prior missing-record index', error, {
      recoveryRef: ref, recoveryOid: oid, recoveryRefCurrentOid: observed,
    });
  }
  if (directRefOidFor(ref, cwd) !== oid)
    throw publication('prior missing-record index was not retained', null, { recoveryRef: ref, recoveryOid: oid });
}
function legacySnapshot(cwd) {
  const file = storePath(cwd);
  const directory = dirname(file);
  const parent = parentIdentity(directory);
  const before = fileIdentity(file, 'legacy cache');
  if (!before) return Object.freeze({ file, directory, parent, identity: null, digest: null });
  let bytes;
  try {
    bytes = readBoundedFile(file, CACHE_LIMITS.bytes, 'lane cache', {
      expectedIdentity: before,
    });
  } catch (error) { throw invalid(error.message, error); }
  const after = fileIdentity(file, 'legacy cache');
  if (!sameIdentity(before, after)) throw invalid('legacy cache changed during observation');
  const parentAfter = parentIdentity(directory);
  if (parent && !sameIdentity(parent, parentAfter))
    throw invalid('legacy cache directory identity changed during observation');
  return Object.freeze({
    file, directory, parent, identity: before,
    digest: createHash('sha256').update(bytes).digest('hex'), bytes,
  });
}
function assertLegacySnapshot(expected, cwd) {
  const actual = legacySnapshot(cwd);
  const parentMatches = expected.parent === null ? actual.parent === null
    : sameIdentity(expected.parent, actual.parent);
  const fileMatches = expected.identity === null ? actual.identity === null
    : sameIdentity(expected.identity, actual.identity) && expected.digest === actual.digest;
  if (!parentMatches || !fileMatches) throw publication('legacy state drifted', null, {
    legacyPath: expected.file, legacyExpectedDigest: expected.digest,
    legacyCurrentDigest: actual.digest,
  });
}
function loadSnapshot(cwd) {
  const before = directRefOid(cwd);
  if (before === null) {
    const legacy = legacySnapshot(cwd);
    const after = directRefOid(cwd);
    if (after !== null) throw invalid(`ref appeared during legacy observation: ${CACHE_REF}`);
    const parsed = legacy.bytes ? parseBytes(legacy.bytes, cwd) : { store: empty(), missingRefs: [] };
    return Object.freeze({ store: parsed.store,
      cursor: Object.freeze({ oid: null, legacy, recoveryIndexOid: null }) });
  }
  let bytes;
  try {
    if (git(['cat-file', '-t', before], { cwd }) !== 'blob')
      throw new Error('target is not a blob');
    bytes = git(['cat-file', 'blob', before], {
      cwd, binary: true, maxBuffer: CACHE_LIMITS.bytes + 1,
    });
  } catch (error) { throw invalid(`ref target is unreadable: ${CACHE_REF}`, error); }
  if (bytes.length > CACHE_LIMITS.bytes) throw invalid('byte budget exceeded');
  const computed = git(['hash-object', '--stdin'], { cwd, input: bytes });
  if (computed !== before) throw invalid(`ref blob identity mismatch: ${CACHE_REF}`);
  const after = directRefOid(cwd);
  if (after !== before) throw invalid(`ref changed during observation: ${CACHE_REF}`);
  const parsed = parseBytes(bytes, cwd);
  if (directRefOid(cwd) !== before) throw invalid(`ref changed during hydration: ${CACHE_REF}`);
  return Object.freeze({
    store: parsed.store, cursor: Object.freeze({ oid: before, legacy: null,
      recoveryIndexOid: parsed.missingRefs.length > 0 ? before : null }),
  });
}
export function load(cwd = process.cwd()) {
  return loadSnapshot(cwd).store;
}
function publish(value, cwd, expected, artifacts = null) {
  const store = normalizeStore(value);
  const bytes = Buffer.from(`${JSON.stringify(encodeWorkspaceLaneCache(store, cwd, CACHE_LIMITS))}\n`);
  if (bytes.length > CACHE_LIMITS.bytes) throw invalid('write byte budget exceeded');
  const candidateOid = git(['hash-object', '-w', '--stdin'], { cwd, input: bytes });
  if (artifacts) Object.assign(artifacts, {
    candidateOid, candidateObjectWritten: true, effectsRetained: true,
  });
  const detail = {
    cacheRef: CACHE_REF, expectedOid: expected.oid, candidateOid,
    retainedLegacyPath: expected.legacy?.file ?? null,
  };
  let observed;
  try { observed = directRefOid(cwd); } catch (error) {
    throw publication('ref became unreadable before compare-and-swap', error, detail);
  }
  if (observed !== expected.oid) throw publication('ref drifted before compare-and-swap', null, {
    ...detail, currentOid: observed,
  });
  if (expected.legacy) try { assertLegacySnapshot(expected.legacy, cwd); } catch (error) {
    throw publication('legacy state drifted before compare-and-swap', error, detail);
  }
  const format = git(['rev-parse', '--show-object-format'], { cwd });
  if (format !== 'sha1' && format !== 'sha256')
    throw publication(`unsupported object format: ${format}`, null, detail);
  if (expected.recoveryIndexOid) {
    if (expected.recoveryIndexOid !== expected.oid)
      throw publication('missing-record index identity changed before preservation', null, detail);
    preserveMissingCacheIndex(expected.recoveryIndexOid, cwd, format);
  }
  const zero = '0'.repeat(format === 'sha256' ? 64 : 40);
  try {
    git(['update-ref', '--no-deref', CACHE_REF, candidateOid, expected.oid ?? zero], { cwd });
  } catch (error) {
    let currentOid = null;
    try { currentOid = directRefOid(cwd); } catch { currentOid = 'unreadable'; }
    throw publication('compare-and-swap failed; candidate blob retained', error, {
      ...detail, currentOid, published: currentOid === candidateOid,
      publicationAttempted: true,
    });
  }
  if (artifacts) artifacts.refPublished = true;
  let currentOid;
  try { currentOid = directRefOid(cwd); } catch (error) {
    throw publication('ref became unreadable after compare-and-swap', error, {
      ...detail, currentOid: 'unreadable', published: true,
    });
  }
  if (currentOid !== candidateOid) throw publication('ref drifted after compare-and-swap', null, {
    ...detail, currentOid, published: true,
  });
  if (expected.legacy) try { assertLegacySnapshot(expected.legacy, cwd); } catch (error) {
    throw publication('legacy state drifted after compare-and-swap', error, {
      ...detail, currentOid, published: true,
    });
  }
  return Object.freeze({ ref: CACHE_REF, oid: candidateOid });
}
export function save(value, cwd = process.cwd()) { return publish(value, cwd, loadSnapshot(cwd).cursor); }
export function get(ref, cwd = process.cwd()) {
  return load(cwd).lanes[ref] ?? null;
}
/** Serialize cache read-modify-write across every worktree and cooperating device. */
function mutate(cwd, operation) {
  const artifacts = {
    effectsRetained: false, cacheRef: CACHE_REF,
    legacyCachePath: storePath(cwd), candidateOid: null,
    candidateObjectWritten: false, refPublished: false,
  };
  const lockPath = join(commonDir(cwd), 'agentic-os-lane-cache.lock');
  const deadline = Date.now() + CACHE_LOCK_WAIT_MS;
  let lock = acquireDirectoryLock(lockPath);
  while (!lock && Date.now() < deadline) {
    Atomics.wait(CACHE_LOCK_PAUSE, 0, 0, 20);
    lock = acquireDirectoryLock(lockPath);
  }
  if (!lock) {
    throw Object.assign(new Error('lane cache update lock remained busy'), {
      reason: 'blocked-concurrent-lane-cache',
    });
  }
  let result;
  let error = null;
  try { result = operation(artifacts); } catch (caught) { error = caught; }
  return finishOperationLock(lock, {
    label: 'lane-cache', result, error, artifacts,
  });
}
export function put(record, cwd = process.cwd()) {
  return mutate(cwd, (artifacts) => {
    const { store, cursor } = loadSnapshot(cwd);
    store.lanes[record.ref] = { ...store.lanes[record.ref], ...record };
    publish(store, cwd, cursor, artifacts); return store.lanes[record.ref];
  });
}
export function putExact(record, expected, cwd = process.cwd()) {
  return mutate(cwd, (artifacts) => {
    const { store, cursor } = loadSnapshot(cwd), current = store.lanes[record.ref] ?? null;
    if (JSON.stringify(current) !== JSON.stringify(expected))
      throw publication('record drifted before exact update', null, { ref: record.ref });
    store.lanes[record.ref] = record; publish(store, cwd, cursor, artifacts); return record;
  });
}
/** Best-effort projection after authoritative Git/provider effects have completed. */
export function project(record, cwd = process.cwd()) {
  try {
    // Provider review prose is evidence at the provider, not coordination state.
    // Keep a content fingerprint without mutating the caller's full receipt.
    const handoff = record?.handoff;
    if (handoff?.schema === 'agentic-os-provider-handoff/v1' && handoff.provider === 'github-gh'
      && typeof handoff.pr?.body === 'string') {
      const { body, ...pr } = handoff.pr;
      record = { ...record, handoff: { ...handoff,
        pr: { ...pr, bodySha256: createHash('sha256').update(body).digest('hex') } } };
    }
    return Object.freeze({ ok: true, record: put(record, cwd) });
  } catch (error) {
    return Object.freeze({ ok: false, error });
  }
}
export const remove = (ref, cwd = process.cwd()) => mutate(cwd, (artifacts) => {
  const { store, cursor } = loadSnapshot(cwd); delete store.lanes[ref];
  publish(store, cwd, cursor, artifacts);
});
export const list = (cwd = process.cwd()) => Object.values(load(cwd).lanes);
export const newRecord = ({ ref, device, scope, base, baseSha, worktree, writePaths = [] }) => ({
  ref, device, scope, state: 'planned', base, baseSha, worktree, pr: null, createdAt: new Date().toISOString(), writePaths });
