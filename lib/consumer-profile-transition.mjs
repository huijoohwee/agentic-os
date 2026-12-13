import { readFileSync } from 'node:fs';

export const CONSUMER_PROFILE_TRANSITIONS_SCHEMA = 'agentic-os/consumer-profile-transitions/v1';
// This catalog is compiled into the pinned AOS action; every transition is a separate source review.
const HASH = /^[a-f0-9]{40}$/u;
const DIGEST = /^[a-f0-9]{64}$/u;
const REPOSITORY = /^[a-z0-9.-]+\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;
const ENTRY_KEYS = ['baseProfileDigest', 'baseRevision', 'candidateProfileDigest', 'reason', 'repository'];
const CATALOG_BYTE_LIMIT = 128_000;

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype;
}

export function validateConsumerProfileTransitions(value) {
  if (!record(value) || value.schema !== CONSUMER_PROFILE_TRANSITIONS_SCHEMA
    || !Array.isArray(value.transitions) || value.transitions.length > 128
    || Object.keys(value).some(key => !['schema', 'transitions'].includes(key)))
    throw new TypeError('consumer profile transition catalog is invalid');
  const seen = new Set();
  const transitions = value.transitions.map(entry => {
    if (!record(entry) || Object.keys(entry).sort().join('\0') !== [...ENTRY_KEYS].sort().join('\0')
      || typeof entry.repository !== 'string' || !REPOSITORY.test(entry.repository)
      || typeof entry.baseRevision !== 'string' || !HASH.test(entry.baseRevision)
      || typeof entry.baseProfileDigest !== 'string' || !DIGEST.test(entry.baseProfileDigest)
      || typeof entry.candidateProfileDigest !== 'string' || !DIGEST.test(entry.candidateProfileDigest)
      || entry.baseProfileDigest === entry.candidateProfileDigest
      || typeof entry.reason !== 'string' || entry.reason.trim() !== entry.reason
      || entry.reason.length < 16 || entry.reason.length > 512)
      throw new TypeError('consumer profile transition entry is invalid');
    const key = [entry.repository, entry.baseRevision, entry.baseProfileDigest, entry.candidateProfileDigest].join('\0');
    if (seen.has(key)) throw new TypeError('consumer profile transition entry is duplicated');
    seen.add(key);
    return Object.freeze({ ...entry });
  });
  return Object.freeze({ schema: value.schema, transitions: Object.freeze(transitions) });
}

export function loadConsumerProfileTransitions() {
  const url = new URL('../catalog/consumer-profile-transitions.json', import.meta.url);
  return parseConsumerProfileTransitions(readFileSync(url, 'utf8'));
}

export function parseConsumerProfileTransitions(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > CATALOG_BYTE_LIMIT)
    throw new TypeError('consumer profile transition catalog exceeds its byte limit');
  const value = JSON.parse(text);
  if (`${JSON.stringify(value, null, 2)}\n` !== text)
    throw new TypeError('consumer profile transition catalog must use canonical JSON; duplicate keys are not allowed');
  return validateConsumerProfileTransitions(value);
}

export function matchesConsumerProfileTransition(policy, candidate) {
  const checked = validateConsumerProfileTransitions(policy);
  if (!record(candidate) || typeof candidate.repository !== 'string'
    || typeof candidate.baseRevision !== 'string' || typeof candidate.baseProfileDigest !== 'string'
    || typeof candidate.candidateProfileDigest !== 'string') return false;
  return checked.transitions.some(entry => entry.repository === candidate.repository
    && entry.baseRevision === candidate.baseRevision
    && entry.baseProfileDigest === candidate.baseProfileDigest
    && entry.candidateProfileDigest === candidate.candidateProfileDigest);
}
