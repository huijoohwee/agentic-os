/** Portable JSON and cost-verification contracts; all provider access stays injected. */
export const JSON_LIMITS = Object.freeze({ depth: 32, nodes: 50_000, chars: 1_000_000 });
export function canonicalizeJson(value, path = "value") {
  const seen = new Set();
  let nodes = 0, chars = 0;
  const measure = text => {
    if ((chars += text.length) > JSON_LIMITS.chars) throw new RangeError(`${path} exceeds the JSON character budget.`);
  };
  function visit(source, depth) {
    if (++nodes > JSON_LIMITS.nodes || depth > JSON_LIMITS.depth)
      throw new RangeError(`${path} exceeds the JSON structure budget.`);
    if (typeof source === "string") { measure(source); return source; }
    if (source === null || typeof source === "boolean") return source;
    if (Number.isFinite(source)) return source;
    if (typeof source === "number") throw new TypeError(`${path} must contain only finite numbers.`);
    if (typeof source !== "object") throw new TypeError(`${path} must be JSON-compatible.`);
    if (seen.has(source)) throw new TypeError(`${path} must not contain cycles.`);
    const array = Array.isArray(source), prototype = Object.getPrototypeOf(source);
    if (!array && prototype !== Object.prototype && prototype !== null)
      throw new TypeError(`${path} must contain only plain objects.`);
    const keys = Reflect.ownKeys(source);
    const length = array ? Object.getOwnPropertyDescriptor(source, "length").value : keys.length;
    if (length > JSON_LIMITS.nodes - nodes || keys.length > JSON_LIMITS.nodes)
      throw new RangeError(`${path} exceeds the JSON structure budget.`);
    if (array && keys.length !== length + 1) throw new TypeError(`${path} must contain dense arrays.`);
    seen.add(source);
    const result = array ? [] : {}, selected = array ? Array.from({ length }, (_, index) => String(index)) : keys.sort();
    for (const key of selected) {
      if (typeof key !== "string") throw new TypeError(`${path} must contain only string keys.`);
      measure(key);
      const descriptor = Object.getOwnPropertyDescriptor(source, key);
      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value"))
        throw new TypeError(`${path} must contain data properties, without accessors or sparse arrays.`);
      Object.defineProperty(result, key, { value: visit(descriptor.value, depth + 1),
        enumerable: true, configurable: true, writable: true });
    }
    seen.delete(source);
    return result;
  }
  return visit(value, 0);
}
export function freezeJson(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freezeJson(child);
  return Object.freeze(value);
}
export function normalizeJson(value, path = "value") { return freezeJson(canonicalizeJson(value, path)); }
export function serializedJsonLength(value) { return JSON.stringify(value).length; }
export async function sha256JsonDigest(value) {
  const subtle = globalThis.crypto?.subtle; if (!subtle) throw new TypeError('WebCrypto SHA-256 is unavailable.');
  return Array.from(new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(canonicalizeJson(value))))), b => b.toString(16).padStart(2, '0')).join('');
}
// Across all workloads, reserved excludes this request. The provider must independently deny excess.
export function assertAccountAllowance(value) {
  const a = canonicalizeJson(value, 'account allowance');
  const count = n => Number.isSafeInteger(n) && n >= 0;
  if (!a || Object.keys(a).sort().join(',') !== 'accountId,cap,limit,requested,reserved,scope,unit,used'
    || a.scope !== 'account' || a.cap !== 'provider-deny'
    || ![a.accountId, a.unit].every(v => typeof v === 'string' && /^[^\s\x00-\x1f]{1,256}$/u.test(v))
    || ![a.limit, a.used, a.reserved, a.requested].every(count)
    || !a.requested || a.requested > a.limit - a.used - a.reserved)
    throw new TypeError('Account-wide free tier allowance is missing, unsafe or exhausted.');
  return a;
}

// A metered plan bills past its allowance, so each account meter, used by this effect or not, stays within half of it for an hour at most.
export function assertFreeAllowances(value) {
  const list = canonicalizeJson(value, 'free allowances');
  if (!Array.isArray(list) || !list.length || list.length > 16 || new Set(list.map(a => a?.unit)).size !== list.length || new Set(list.map(a => a?.accountId)).size !== 1
    || list.some(a => a?.cap !== 'owner-margin' || !/^[a-z0-9][a-z0-9/._-]*$/u.test(a.unit) || !Number.isSafeInteger(a.limit) || a.limit < 2 || !Number.isSafeInteger(a.requested) || a.requested < 0)) throw new TypeError('Free allowances must list each meter of one account with an owner margin.');
  for (const a of list) assertAccountAllowance({ ...a, cap: 'provider-deny', limit: Math.floor(a.limit / 2) + (a.requested ? 0 : 1), requested: a.requested || 1 });
  return list;
}
const COST_SCOPE = 'agentic-os/provider-cost-call-scope/v1', COST_REQUEST = 'agentic-os/provider-cost-verification-request/v1';
const COST_KEYS = 'addOnsActive,autoUpgradeEnabled,billingPlan,evidenceDigest,expiresAt,mode,overagesEnabled,paidPlanActive,provider,providerHardCapUsd,quotaExhaustion,schema,scopeDigest,status,verifiedAt';
export const costEvidenceKeys = (plan, keys) => [...keys, ...(plan === 'free' ? ['accountAllowance'] : plan === 'metered' ? ['freeAllowances'] : [])];
export function assertEvidenceAllowances({ billingPlan, verifiedAt, expiresAt, accountAllowance, freeAllowances }) {
  if (billingPlan === 'free') return { accountAllowance: assertAccountAllowance(accountAllowance) };
  if (billingPlan === 'metered' && !(Date.parse(expiresAt) - Date.parse(verifiedAt) <= 3_600_000)) throw new TypeError('Free allowance evidence must expire within an hour.');
  return billingPlan === 'metered' ? { freeAllowances: assertFreeAllowances(freeAllowances) } : {};
}
export async function verifyProviderCostEvidenceBeforeCall({ provider, effect, resource, request, verifyProviderCostEvidence, now = () => Date.now() } = {}) {
  if ([provider, effect, resource].some(v => typeof v !== 'string' || !v.trim() || v.length > 4096) || !/^[a-z][a-z0-9-]{0,127}$/u.test(effect.trim()) || typeof verifyProviderCostEvidence !== 'function') throw new TypeError('A trusted provider cost evidence verifier is required.');
  const scope = { provider: provider.trim(), effect: effect.trim(), resource: resource.trim(), requestDigest: await sha256JsonDigest(request) };
  const scopeDigest = await sha256JsonDigest({ schema: COST_SCOPE, ...scope }), before = now();
  if (!Number.isSafeInteger(before) || before < 0) throw new TypeError('Provider cost verification clock is invalid.');
  const proof = normalizeJson(await verifyProviderCostEvidence(Object.freeze({ schema: COST_REQUEST, ...scope, scopeDigest, observedAt: new Date(before).toISOString() })), 'provider cost evidence'), after = now();
  const capMode = proof.mode === 'provider-hard-cap' && proof.providerHardCapUsd === 0 && ['free', 'none'].includes(proof.billingPlan) && proof.quotaExhaustion === 'not-applicable';
  const freeMode = proof.mode === 'free-fail-closed' && proof.providerHardCapUsd === null && proof.billingPlan === 'free' && proof.quotaExhaustion === 'deny';
  const allowanceMode = proof.mode === 'free-allowance' && proof.providerHardCapUsd === null && proof.billingPlan === 'metered' && proof.quotaExhaustion === 'bill';
  const localMode = proof.mode === 'non-billable' && proof.providerHardCapUsd === null && proof.billingPlan === 'none' && proof.quotaExhaustion === 'not-applicable';
  if (Object.keys(proof).sort().join(',') !== costEvidenceKeys(proof.billingPlan, COST_KEYS.split(',')).sort().join(',') || proof.schema !== 'agentic-os/verified-effect-cost-evidence/v1' || proof.status !== 'verified-zero-cost' || !/^[a-f0-9]{64}$/u.test(proof.evidenceDigest ?? '') || !(capMode || freeMode || allowanceMode || localMode) || proof.overagesEnabled !== allowanceMode || ['paidPlanActive', 'addOnsActive', 'autoUpgradeEnabled'].some(k => proof[k] !== false)) throw new TypeError('Provider cost evidence is not verified zero cost.');
  const verifiedAt = Date.parse(proof.verifiedAt), expiresAt = Date.parse(proof.expiresAt);
  if (!Number.isSafeInteger(after) || after < before || proof.provider !== scope.provider || proof.scopeDigest !== scopeDigest || !Number.isFinite(verifiedAt) || new Date(verifiedAt).toISOString() !== proof.verifiedAt || !Number.isFinite(expiresAt) || new Date(expiresAt).toISOString() !== proof.expiresAt || verifiedAt < before || verifiedAt > after || expiresAt <= after) throw new TypeError('Provider cost evidence does not cover this exact call.');
  assertEvidenceAllowances(proof);
  return proof;
}
export async function readBoundedJsonResponse(response, maxBytes = 256 * 1024) {
  if (!response.headers.get('content-type')?.includes('application/json')) throw new TypeError('Run endpoint returned a non-JSON response.');
  const reader = response.body?.getReader(); if (!reader) throw new TypeError('Run response body is missing.');
  const chunks = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; if ((size += value.byteLength) > maxBytes) throw new RangeError('Run response exceeds its byte bound.'); chunks.push(value); } }
  finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new TypeError('Run response must be an object.');
  return result;
}
