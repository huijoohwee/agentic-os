import { assertEvidenceAllowances, costEvidenceKeys } from '../runtime/json-contract.mjs';
/** Provider-neutral, externally authenticated authority evidence record. No I/O or clock. */
import {
  canonicalJson,
  governanceDigest,
  validateCoordinationRequest,
} from './governance.mjs';

export const EXTERNAL_AUTHORITY_EVIDENCE_SCHEMA = 'agentic-os/external-authority-evidence/v1';
export const EXTERNAL_AUTHORITY_REPLAY_KEY_SCHEMA = 'agentic-os/external-authority-replay-key/v1';

const DIGEST = /^[0-9a-f]{64}$/u;
const EVIDENCE_KEYS = Object.freeze([
  'schema', 'requestDigest', 'adapter', 'authenticatedSubject', 'providerRecordLocator',
  'providerRecordDigest', 'challengeDigest', 'responseDigest', 'candidateInventoryDigest',
  'issuedAt', 'expiresAt', 'replayKey', 'evidenceDigest',
]);
const CREATION_REQUIRED_KEYS = Object.freeze([
  'adapter', 'authenticatedSubject', 'providerRecordLocator', 'providerRecordDigest',
  'challengeDigest', 'responseDigest', 'candidateInventoryDigest', 'issuedAt', 'expiresAt',
]);
const REPLAY_KEYS = Object.freeze(['adapter', 'providerRecordLocator', 'challengeDigest']);

function fail(message) { throw new TypeError(message); }

function snapshot(value) {
  return JSON.parse(canonicalJson(value));
}

function exactKeys(value, keys, label, required = true) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  const actual = Object.keys(value);
  if (actual.some((key) => !keys.includes(key))
    || (required && keys.some((key) => !Object.hasOwn(value, key)))) {
    fail(`${label} fields are invalid`);
  }
}

function requiredKeys(value, keys, label) {
  if (keys.some((key) => !Object.hasOwn(value, key))) fail(`${label} fields are invalid`);
}

function text(value, label) {
  if (typeof value !== 'string' || value.length === 0 || Buffer.byteLength(value, 'utf8') > 4096)
    fail(`${label} must be a bounded non-empty string`);
  return value;
}

function digest(value, label) {
  if (typeof value !== 'string' || !DIGEST.test(value)) fail(`${label} must be a sha256 digest`);
  return value;
}

function instant(value, label) {
  text(value, label);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== value)
    fail(`${label} must be an exact UTC instant`);
  return value;
}

function adapter(value) {
  exactKeys(value, ['id', 'version'], 'adapter');
  return { id: text(value.id, 'adapter.id'), version: text(value.version, 'adapter.version') };
}

function frozen(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.values(value).forEach(frozen);
  return Object.freeze(value);
}

function replayKeyFor(request, source) {
  const replay = snapshot({
    adapter: source.adapter,
    providerRecordLocator: source.providerRecordLocator,
    challengeDigest: source.challengeDigest,
  });
  exactKeys(replay, REPLAY_KEYS, 'External Authority replay input');
  return governanceDigest({
    schema: EXTERNAL_AUTHORITY_REPLAY_KEY_SCHEMA,
    requestDigest: request.requestDigest,
    adapter: adapter(replay.adapter),
    providerRecordLocator: text(replay.providerRecordLocator, 'providerRecordLocator'),
    challengeDigest: digest(replay.challengeDigest, 'challengeDigest'),
  });
}

/** Derive a replay fence from the immutable request and provider challenge coordinates. */
export function deriveExternalAuthorityReplayKey(requestValue, input) {
  return replayKeyFor(validateCoordinationRequest(requestValue), input);
}

export const createExternalAuthorityReplayKey = deriveExternalAuthorityReplayKey;

function normalizedEvidence(request, input, { complete } = {}) {
  const source = snapshot(input);
  exactKeys(source, EVIDENCE_KEYS, 'External Authority Evidence', complete === true);
  requiredKeys(source, CREATION_REQUIRED_KEYS, 'External Authority Evidence');
  if (source.schema !== undefined && source.schema !== EXTERNAL_AUTHORITY_EVIDENCE_SCHEMA)
    fail('External Authority Evidence schema is invalid');
  if (source.requestDigest !== undefined && source.requestDigest !== request.requestDigest)
    fail('requestDigest does not match the Coordination Request');

  const issuedAt = instant(source.issuedAt, 'issuedAt');
  const expiresAt = instant(source.expiresAt, 'expiresAt');
  const issued = Date.parse(issuedAt), expires = Date.parse(expiresAt);
  if (expires <= issued) fail('expiresAt must be after issuedAt');
  if (issued < Date.parse(request.observedAt) || expires > Date.parse(request.expiresAt))
    fail('External Authority Evidence validity must be nested in the Coordination Request window');

  const result = {
    schema: EXTERNAL_AUTHORITY_EVIDENCE_SCHEMA,
    requestDigest: request.requestDigest,
    adapter: adapter(source.adapter),
    authenticatedSubject: text(source.authenticatedSubject, 'authenticatedSubject'),
    providerRecordLocator: text(source.providerRecordLocator, 'providerRecordLocator'),
    providerRecordDigest: digest(source.providerRecordDigest, 'providerRecordDigest'),
    challengeDigest: digest(source.challengeDigest, 'challengeDigest'),
    responseDigest: digest(source.responseDigest, 'responseDigest'),
    candidateInventoryDigest: digest(source.candidateInventoryDigest, 'candidateInventoryDigest'),
    issuedAt,
    expiresAt,
    replayKey: replayKeyFor(request, source),
  };
  if (result.authenticatedSubject !== request.authoritySubject)
    fail('authenticatedSubject must match the Coordination Request authoritySubject');
  if (source.replayKey !== undefined && digest(source.replayKey, 'replayKey') !== result.replayKey)
    fail('replayKey does not match the immutable replay coordinates');
  return { source, result };
}

/** Construct a deterministic record; external authentication is verified by the embedding. */
export function createExternalAuthorityEvidence(requestValue, input) {
  const request = validateCoordinationRequest(requestValue);
  const { source, result } = normalizedEvidence(request, input);
  const evidenceDigest = governanceDigest(result);
  if (source.evidenceDigest !== undefined && digest(source.evidenceDigest, 'evidenceDigest') !== evidenceDigest)
    fail('evidenceDigest does not match External Authority Evidence');
  return frozen({ ...result, evidenceDigest });
}

/** Validate one exact evidence record against one exact Coordination Request. */
export function validateExternalAuthorityEvidence(requestValue, value) {
  const request = validateCoordinationRequest(requestValue);
  const { source, result } = normalizedEvidence(request, value, { complete: true });
  const evidenceDigest = digest(source.evidenceDigest, 'evidenceDigest');
  if (evidenceDigest !== governanceDigest(result))
    fail('evidenceDigest does not match External Authority Evidence');
  const normalized = { ...result, evidenceDigest };
  if (canonicalJson(source) !== canonicalJson(normalized))
    fail('External Authority Evidence is not canonical');
  return frozen(normalized);
}

/** Return false, rather than granting by exception, when evidence is not bound to this request. */
export function isEvidenceBoundToRequest(requestValue, value) {
  try {
    const request = validateCoordinationRequest(requestValue);
    const evidence = validateExternalAuthorityEvidence(request, value);
    return evidence.requestDigest === request.requestDigest
      && evidence.authenticatedSubject === request.authoritySubject
      && Date.parse(evidence.issuedAt) >= Date.parse(request.observedAt)
      && Date.parse(evidence.expiresAt) <= Date.parse(request.expiresAt);
  } catch {
    return false;
  }
}

export const EFFECT_COST_POLICY = Object.freeze({ schema: 'agentic-os/effect-cost-policy/v2',
  currency: 'USD', maxIncrementalSpendUsd: 0, billableUsageRequiresProviderHardCap: true,
  providerHardCapUsd: 0, freeQuotaOnlyEvidenceSufficient: false, paidPlansAllowed: false,
  addOnsAllowed: false, overagesAllowed: false, unknownCostDisposition: 'block',
  unknownQuotaHeadroomDisposition: 'block' });
// Plans that use the free allowance of a metered plan. Usage past the allowance stays forbidden; the owner margin replaces a provider cap.
export const FREE_ALLOWANCE_COST_POLICY = Object.freeze({ ...EFFECT_COST_POLICY, schema: 'agentic-os/effect-cost-policy/v3',
  billableUsageRequiresProviderHardCap: false, providerHardCapUsd: null, freeAllowanceMaxSharePercent: 50 });
export const effectCostPolicyFor = (evidence) => evidence?.mode === 'free-allowance' ? FREE_ALLOWANCE_COST_POLICY : EFFECT_COST_POLICY;
export const VERIFIED_EFFECT_COST_EVIDENCE_SCHEMA = 'agentic-os/verified-effect-cost-evidence/v1';
const COST_EVIDENCE_KEYS = ['schema', 'mode', 'provider', 'billingPlan', 'providerHardCapUsd',
  'quotaExhaustion', 'paidPlanActive', 'addOnsActive', 'overagesEnabled', 'autoUpgradeEnabled',
  'evidenceRef', 'evidenceDigest', 'scopeDigest', 'verifiedAt', 'expiresAt'];
const VERIFIED_COST_KEYS = ['schema', 'status', 'provider', 'mode', 'billingPlan', 'providerHardCapUsd',
  'quotaExhaustion', 'paidPlanActive', 'addOnsActive', 'overagesEnabled', 'autoUpgradeEnabled',
  'evidenceDigest', 'scopeDigest', 'verifiedAt', 'expiresAt'];
const COST_MODES = ['non-billable', 'free-fail-closed', 'free-allowance', 'provider-hard-cap'];
// Only a metered plan may report overages, and it must report them: the provider bills past the allowance.
const meteredShapeIsValid = (source) => {
  const metered = source.mode === 'free-allowance';
  return metered === (source.billingPlan === 'metered') && metered === (source.quotaExhaustion === 'bill')
    && source.overagesEnabled === metered;
};
const EFFECT = /^[a-z][a-z0-9-]{0,127}$/u;
const costText = (value, label) => {
  if (/[\u0000-\u001f\u007f]/u.test(text(value, label))) fail(`${label} must be a bounded non-empty string`);
  return value;
};
const costStrings = (value, label, nonempty = false) => {
  if (!Array.isArray(value) || nonempty && value.length === 0) fail(`${label} must be an array`);
  const result = value.map((entry) => costText(entry, label)).sort();
  if (new Set(result).size !== result.length || result.some((entry) => !EFFECT.test(entry)))
    fail(`${label} must be canonical, duplicate-free effect names`);
  return result;
};
export function effectCostScopeDigest(value) {
  const source = snapshot(value);
  exactKeys(source.target, ['repository', 'resource', 'immutableRevision'], 'effect plan target');
  return governanceDigest({ target: { repository: costText(source.target.repository, 'effect plan target repository'),
    resource: costText(source.target.resource, 'effect plan target resource'),
    immutableRevision: costText(source.target.immutableRevision, 'effect plan immutable revision') },
    candidateDigest: digest(source.candidateDigest, 'cost scope candidateDigest'),
    effectClass: costText(source.effectClass, 'cost scope effectClass'),
    allowedEffects: costStrings(source.allowedEffects, 'cost scope allowedEffects', true),
    forbiddenEffects: costStrings(source.forbiddenEffects, 'cost scope forbiddenEffects'),
    parametersDigest: digest(source.parametersDigest, 'cost scope parametersDigest') });
}
export function normalizeEffectCostEvidence(value, scopeDigest) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('effect cost evidence is required');
  const source = snapshot(value);
  exactKeys(source, costEvidenceKeys(source.billingPlan, COST_EVIDENCE_KEYS), 'effect cost evidence');
  if (source.schema !== 'agentic-os/effect-cost-evidence/v1'
    || !COST_MODES.includes(source.mode))
    fail('effect cost evidence schema or mode is invalid');
  const verifiedAt = instant(costText(source.verifiedAt, 'effect cost evidence verifiedAt'), 'effect cost evidence verifiedAt');
  const expiresAt = instant(costText(source.expiresAt, 'effect cost evidence expiresAt'), 'effect cost evidence expiresAt');
  const cap = source.providerHardCapUsd;
  if (Date.parse(expiresAt) <= Date.parse(verifiedAt) || cap !== null && cap !== 0
    || (source.mode === 'provider-hard-cap') !== (cap === 0)
    || source.mode === 'free-fail-closed' && (source.billingPlan !== 'free' || source.quotaExhaustion !== 'deny')
    || !meteredShapeIsValid(source)
    || source.mode === 'non-billable' && (source.billingPlan !== 'none' || source.quotaExhaustion !== 'not-applicable')
    || source.mode === 'provider-hard-cap' && (!['free', 'none'].includes(source.billingPlan) || source.quotaExhaustion !== 'not-applicable')
    || source.paidPlanActive !== false || source.addOnsActive !== false || source.autoUpgradeEnabled !== false)
    fail('effect cost evidence does not prove a zero-cost, no-overage disposition');
  const proofScope = digest(source.scopeDigest, 'effect cost evidence scopeDigest');
  if (proofScope !== scopeDigest) fail('effect cost evidence does not bind the exact effect scope');
  return frozen({ schema: source.schema, mode: source.mode,
    provider: costText(source.provider, 'effect cost evidence provider'), billingPlan: source.billingPlan,
    ...assertEvidenceAllowances(source),
    providerHardCapUsd: cap, quotaExhaustion: source.quotaExhaustion, paidPlanActive: false,
    addOnsActive: false, overagesEnabled: source.overagesEnabled, autoUpgradeEnabled: false,
    evidenceRef: costText(source.evidenceRef, 'effect cost evidence evidenceRef'),
    evidenceDigest: digest(source.evidenceDigest, 'effect cost evidence evidenceDigest'),
    scopeDigest: proofScope, verifiedAt, expiresAt });
}
export function validateEffectCostEvidenceVerification(value) {
  const source = snapshot(value);
  exactKeys(source, costEvidenceKeys(source.billingPlan, VERIFIED_COST_KEYS), 'verified effect cost evidence');
  const verifiedAt = instant(costText(source.verifiedAt, 'verified cost evidence verifiedAt'), 'verified cost evidence verifiedAt');
  const expiresAt = instant(costText(source.expiresAt, 'verified cost evidence expiresAt'), 'verified cost evidence expiresAt');
  if (source.schema !== VERIFIED_EFFECT_COST_EVIDENCE_SCHEMA || source.status !== 'verified-zero-cost'
    || !COST_MODES.includes(source.mode)
    || !['free', 'metered', 'none'].includes(source.billingPlan) || !meteredShapeIsValid(source)
    || source.providerHardCapUsd !== null && source.providerHardCapUsd !== 0
    || (source.mode === 'provider-hard-cap') !== (source.providerHardCapUsd === 0)
    || (source.mode === 'free-fail-closed') !== (source.billingPlan === 'free' && source.quotaExhaustion === 'deny')
    || source.mode === 'non-billable' && (source.billingPlan !== 'none' || source.quotaExhaustion !== 'not-applicable')
    || source.mode === 'provider-hard-cap' && source.quotaExhaustion !== 'not-applicable'
    || source.paidPlanActive !== false || source.addOnsActive !== false || source.autoUpgradeEnabled !== false
    || Date.parse(expiresAt) <= Date.parse(verifiedAt)) fail('verified cost evidence shape is invalid');
  assertEvidenceAllowances(source);
  return frozen({ ...source, provider: costText(source.provider, 'verified cost evidence provider'),
    verifiedAt, expiresAt, evidenceDigest: digest(source.evidenceDigest, 'verified cost evidence evidenceDigest'),
    scopeDigest: digest(source.scopeDigest, 'verified cost evidence scopeDigest') });
}
// Usage may move between the plan and its verification; the validator has already applied the margin to the newer figures.
const meterTerms = (list) => canonicalJson((list ?? []).map(({ used, reserved, ...terms }) => terms).sort((a, b) => a.unit < b.unit ? -1 : 1));
const costEvidenceMatches = (verification, evidence) =>
  meterTerms(verification.freeAllowances) === meterTerms(evidence.freeAllowances) &&
  canonicalJson(verification.accountAllowance ?? null) === canonicalJson(evidence.accountAllowance ?? null)
  && ['provider', 'mode', 'billingPlan', 'providerHardCapUsd',
  'quotaExhaustion', 'paidPlanActive', 'addOnsActive', 'overagesEnabled', 'autoUpgradeEnabled', 'evidenceDigest',
  'scopeDigest'].every((field) => verification[field] === evidence[field]);
export function validateStoredEffectCostEvidence(plan, request, value, transitionedAt) {
  const proof = validateEffectCostEvidenceVerification(value), evidence = plan.costEvidence;
  const effectTime = Date.parse(instant(costText(transitionedAt, 'effect transition time'), 'effect transition time'));
  if (!costEvidenceMatches(proof, evidence) || Date.parse(proof.verifiedAt) < Date.parse(request.observedAt)
    || Date.parse(proof.verifiedAt) > effectTime || Date.parse(proof.expiresAt) < Date.parse(request.expiresAt)
    || Date.parse(proof.expiresAt) > Date.parse(evidence.expiresAt) || effectTime >= Date.parse(proof.expiresAt))
    fail('stored cost verification does not cover this exact effect and authorization window');
  return proof;
}
export async function verifyEffectCostEvidence(plan, request, options) {
  const source = options ?? {};
  exactKeys(source, ['now', 'verifyCostEvidence'], 'effect cost verification options', false);
  if (typeof source.now !== 'function' || typeof source.verifyCostEvidence !== 'function')
    fail('effect cost verification requires a trusted clock and provider cost evidence verifier');
  let prior = null;
  const now = () => {
    const value = source.now();
    if (!Number.isSafeInteger(value) || value < 0 || prior !== null && value < prior)
      fail('effect cost verification trusted clock is invalid or moved backwards');
    return (prior = value);
  };
  const inWindow = (value) => { if (value < Date.parse(request.observedAt) || value >= Date.parse(request.expiresAt)) fail('effect cost verification is outside its validity window'); };
  const evidence = plan.costEvidence, before = now();
  inWindow(before);
  if (Date.parse(evidence.expiresAt) < Date.parse(request.expiresAt))
    fail('effect cost evidence expires before the exact authorization window');
  const supplied = await source.verifyCostEvidence(frozen({ evidence, plan, request, observedAt: new Date(before).toISOString() }));
  const checkedAt = now(); inWindow(checkedAt);
  const proof = validateEffectCostEvidenceVerification(supplied);
  if (!costEvidenceMatches(proof, evidence) || Date.parse(proof.verifiedAt) < before
    || Date.parse(proof.verifiedAt) > checkedAt || Date.parse(proof.expiresAt) < Date.parse(request.expiresAt)
    || Date.parse(proof.expiresAt) > Date.parse(evidence.expiresAt))
    fail('provider cost evidence is not current or does not cover the exact effect window');
  return proof;
}
