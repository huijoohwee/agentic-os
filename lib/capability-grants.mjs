/**
 * Protocol-agnostic owner capability grants (0n fail-closed default) and
 * 3-tier autonomy escalation seam composing guardrails-human-review and
 * function-execution-receipts without moving Commerce/wire behavior into OS.
 */
import { createHash } from 'node:crypto';
import { canonicalizeJson } from '../runtime/json-contract.mjs';
import { createFunctionExecutionReceiptRuntime } from '../runtime/adapters/function-execution-receipts.js';

export const CAPABILITY_GRANT_SCHEMAS = Object.freeze([
  'agentic-os/capability-grant/v1',
  'agentic-x402-spend-grant/v1',
]);
export const DEFAULT_CAPABILITY_BUDGET_ATOMIC = 0n;

const HEX_PATTERN = /^[0-9a-f]+$/u;
const ATOMIC_UINT_PATTERN = /^(?:0|[1-9]\d{0,77})$/u;
const UTF8_ENCODER = new TextEncoder();

export function canonicalGrantBytes(grant) {
  return UTF8_ENCODER.encode(JSON.stringify(canonicalizeJson(grant)));
}

export function capabilityGrantDigest(grant) {
  return createHash('sha256').update(canonicalGrantBytes(grant)).digest('hex');
}

function parseHexBytes(hex) {
  if (typeof hex !== 'string' || hex.length === 0 || hex.length % 2 !== 0 || !HEX_PATTERN.test(hex)) return null;
  return Uint8Array.from(Buffer.from(hex, 'hex'));
}

async function resolveVerifyKey(publicKeyOrJwk) {
  if (publicKeyOrJwk && typeof publicKeyOrJwk === 'object' && publicKeyOrJwk.type === 'public') {
    const alg = publicKeyOrJwk.algorithm?.name;
    if (alg === 'Ed25519') return { key: publicKeyOrJwk, verifyParams: { name: 'Ed25519' } };
    if (alg === 'ECDSA') return { key: publicKeyOrJwk, verifyParams: { name: 'ECDSA', hash: 'SHA-256' } };
  }
  if (publicKeyOrJwk && typeof publicKeyOrJwk === 'object' && typeof publicKeyOrJwk.kty === 'string') {
    if (publicKeyOrJwk.kty === 'OKP' && publicKeyOrJwk.crv === 'Ed25519') {
      const key = await globalThis.crypto.subtle.importKey('jwk', publicKeyOrJwk, { name: 'Ed25519' }, false, ['verify']);
      return { key, verifyParams: { name: 'Ed25519' } };
    }
    if (publicKeyOrJwk.kty === 'EC' && publicKeyOrJwk.crv === 'P-256') {
      const key = await globalThis.crypto.subtle.importKey(
        'jwk', publicKeyOrJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'],
      );
      return { key, verifyParams: { name: 'ECDSA', hash: 'SHA-256' } };
    }
  }
  return null;
}

export async function signOwnerCapabilityGrant(grant, privateKey) {
  const bytes = canonicalGrantBytes(grant);
  const algName = privateKey?.algorithm?.name;
  const signParams = algName === 'ECDSA' ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'Ed25519' };
  const sig = await globalThis.crypto.subtle.sign(signParams, privateKey, bytes);
  return Buffer.from(sig).toString('hex');
}

export async function verifyOwnerCapabilityGrant(grant, signatureHex, publicKeyOrJwk, {
  expectedSchema = null, expectedPurpose = null, nowMs = null,
} = {}) {
  const deny = (code, reason) => Object.freeze({ ok: false, code, reason });
  if (!grant || typeof grant !== 'object' || Array.isArray(grant)) return deny('INVALID_GRANT', 'grant must be an object');
  if (!CAPABILITY_GRANT_SCHEMAS.includes(grant.schema)) return deny('UNSUPPORTED_GRANT_SCHEMA', 'unsupported capability grant schema');
  if (expectedSchema && grant.schema !== expectedSchema) return deny('GRANT_SCHEMA_MISMATCH', 'grant schema mismatch');
  if (expectedPurpose && grant.purpose !== expectedPurpose) return deny('GRANT_PURPOSE_MISMATCH', 'grant purpose mismatch');
  if (typeof grant.grantId !== 'string' || !grant.grantId.trim()
    || typeof grant.ownerSubjectId !== 'string' || !grant.ownerSubjectId.trim()
    || typeof grant.delegateKeyId !== 'string' || !grant.delegateKeyId.trim()) {
    return deny('INVALID_GRANT_SUBJECTS', 'grantId, ownerSubjectId, and delegateKeyId are required');
  }
  if (!Number.isSafeInteger(grant.issuedAt) || !Number.isSafeInteger(grant.expiresAt) || grant.expiresAt <= grant.issuedAt) {
    return deny('INVALID_GRANT_WINDOW', 'grant issuedAt/expiresAt window is invalid');
  }
  if (!ATOMIC_UINT_PATTERN.test(String(grant.maxPerCallAtomic ?? ''))
    || !ATOMIC_UINT_PATTERN.test(String(grant.maxWindowAtomic ?? ''))) {
    return deny('INVALID_GRANT_BUDGET', 'maxPerCallAtomic and maxWindowAtomic must be non-negative integer strings');
  }
  if (nowMs !== null) {
    if (!Number.isSafeInteger(nowMs) || nowMs < grant.issuedAt) return deny('GRANT_NOT_YET_VALID', 'grant is not yet valid');
    if (nowMs >= grant.expiresAt) return deny('GRANT_EXPIRED', 'grant has expired');
  }
  const sigBytes = parseHexBytes(signatureHex);
  if (!sigBytes) return deny('INVALID_GRANT_SIGNATURE_ENCODING', 'signatureHex must be lowercase hex');
  let resolved;
  try { resolved = await resolveVerifyKey(publicKeyOrJwk); } catch { resolved = null; }
  if (!resolved) return deny('INVALID_OWNER_PUBLIC_KEY', 'unsupported or malformed owner public key');
  let verified = false;
  try {
    verified = await globalThis.crypto.subtle.verify(
      resolved.verifyParams, resolved.key, sigBytes, canonicalGrantBytes(grant),
    );
  } catch { verified = false; }
  if (!verified) return deny('INVALID_GRANT_SIGNATURE', 'owner capability grant signature verification failed');
  return Object.freeze({
    ok: true,
    grant: Object.freeze(structuredClone(grant)),
    grantDigest: capabilityGrantDigest(grant),
  });
}

export function createInMemoryCapabilityBudgetLedger() {
  const windows = new Map();
  return Object.freeze({
    async reserve({ grantId, intentKey, amountAtomic, maxWindowAtomic }) {
      if (typeof grantId !== 'string' || !grantId || typeof intentKey !== 'string' || !intentKey) return false;
      if (!ATOMIC_UINT_PATTERN.test(String(amountAtomic ?? '')) || !ATOMIC_UINT_PATTERN.test(String(maxWindowAtomic ?? ''))) return false;
      const amount = BigInt(amountAtomic), ceiling = BigInt(maxWindowAtomic);
      let state = windows.get(grantId);
      if (!state) { state = { spent: 0n, intents: new Map() }; windows.set(grantId, state); }
      if (state.intents.has(intentKey)) return state.intents.get(intentKey) === amount;
      if (state.spent + amount > ceiling) return false;
      state.spent += amount;
      state.intents.set(intentKey, amount);
      return true;
    },
    async release({ grantId, intentKey }) {
      const state = windows.get(grantId);
      if (!state || !state.intents.has(intentKey)) return false;
      const amount = state.intents.get(intentKey);
      state.intents.delete(intentKey);
      state.spent -= amount;
      return true;
    },
    snapshot(grantId) {
      const state = windows.get(grantId);
      return Object.freeze({
        spentAtomic: String(state?.spent ?? DEFAULT_CAPABILITY_BUDGET_ATOMIC),
        activeIntents: state ? state.intents.size : 0,
      });
    },
  });
}

/**
 * 3-tier mandate policy evaluation:
 * - Tier 0 (`deny`, 0n default): missing/invalid/expired grant, sandbox caller, disallowed network/asset, or window exceeded.
 * - Tier 1 (`allow_autonomous`): direct caller + verified owner grant + allowlisted scope + <= maxPerCallAtomic + atomic window lock.
 * - Tier 2 (`require_human_review`): valid grant requiring confirmation, > maxPerCallAtomic (within escalation bound), unlisted payee, or upfront flow.
 */
export async function evaluateApprovalPolicy({
  caller = { type: 'direct' }, requirement, grant = null, grantSignatureHex = null, ownerPublicKey = null,
  nowMs = Date.now(), quoteExpiresAtMs = null, cartContents = null, intentKey, budgetLedger = null,
} = {}) {
  const deny = (code, reason) => Object.freeze({
    tier: 0, decision: 'deny', code, reason, effectiveCapAtomic: String(DEFAULT_CAPABILITY_BUDGET_ATOMIC),
  });
  if (caller?.type !== 'direct') return deny('SANDBOX_CALLER_FORBIDDEN', 'capability-gated spend requires direct caller');
  if (!grant || !grantSignatureHex || !ownerPublicKey) {
    return deny('OUTBOUND_SPEND_DISABLED', 'default capability budget is 0n without an owner-signed grant');
  }
  if (typeof intentKey !== 'string' || !intentKey.trim()) return deny('INVALID_INTENT_KEY', 'intentKey is required');
  if (!requirement || typeof requirement !== 'object' || !ATOMIC_UINT_PATTERN.test(String(requirement.amount ?? ''))) {
    return deny('INVALID_AMOUNT', 'requirement.amount must be a canonical atomic integer string');
  }
  const verified = await verifyOwnerCapabilityGrant(grant, grantSignatureHex, ownerPublicKey, { nowMs });
  if (!verified.ok) return deny(verified.code, verified.reason);
  if (quoteExpiresAtMs !== null && (!Number.isSafeInteger(quoteExpiresAtMs) || nowMs >= quoteExpiresAtMs)) {
    return deny('EXPIRED_QUOTE', 'quote has expired before capability evaluation');
  }
  if (Array.isArray(grant.allowedNetworks) && !grant.allowedNetworks.includes(requirement.network)) {
    return deny('NETWORK_MISMATCH', 'requirement network is outside owner grant allowlist');
  }
  if (Array.isArray(grant.allowedAssets) && !grant.allowedAssets.includes(requirement.asset)) {
    return deny('ASSET_MISMATCH', 'requirement asset is outside owner grant allowlist');
  }
  const amount = BigInt(requirement.amount);
  const maxPerCall = BigInt(grant.maxPerCallAtomic);
  const maxWindow = BigInt(grant.maxWindowAtomic);
  const maxEscalation = grant.maxEscalationAtomic !== undefined && ATOMIC_UINT_PATTERN.test(String(grant.maxEscalationAtomic))
    ? BigInt(grant.maxEscalationAtomic) : maxWindow;
  if (amount > maxEscalation) return deny('EXCEEDS_MAX_ESCALATION_CAP', 'amount exceeds owner grant window/escalation ceiling');

  const flow = requirement.extra?.paymentFlow ?? 'authorization';
  const payeeAllowed = Array.isArray(grant.allowedPayees) && grant.allowedPayees.includes(requirement.payTo);
  const escalateReasons = [];
  if (grant.userCartConfirmationRequired === true) escalateReasons.push('grant_requires_user_confirmation');
  if (cartContents?.user_cart_confirmation_required === true) escalateReasons.push('cart_requires_user_confirmation');
  if (!payeeAllowed) escalateReasons.push('unlisted_payee');
  if (flow !== 'authorization' && grant.allowUpfrontFlow !== true) escalateReasons.push(`unapproved_payment_flow:${flow}`);
  if (amount > maxPerCall) escalateReasons.push('amount_exceeds_per_call_cap');

  if (escalateReasons.length > 0) {
    const reason = escalateReasons.join(',');
    return Object.freeze({
      tier: 2,
      decision: 'require_human_review',
      reason,
      grantId: grant.grantId,
      grantDigest: verified.grantDigest,
      reviewPayload: Object.freeze({
        grantId: grant.grantId, intentKey, reason,
        requirement: structuredClone(requirement),
        cartContents: cartContents ? structuredClone(cartContents) : null,
      }),
    });
  }

  if (!budgetLedger || typeof budgetLedger.reserve !== 'function') {
    return deny('BUDGET_LEDGER_REQUIRED', 'autonomous Tier 1 execution requires an atomic budgetLedger');
  }
  const reserved = await budgetLedger.reserve({
    grantId: grant.grantId, intentKey, amountAtomic: String(amount), maxWindowAtomic: String(maxWindow),
  });
  if (reserved !== true) return deny('WINDOW_BUDGET_EXHAUSTED', 'cumulative window budget exhausted');

  return Object.freeze({
    tier: 1,
    decision: 'allow_autonomous',
    grantId: grant.grantId,
    delegateKeyId: grant.delegateKeyId,
    grantDigest: verified.grantDigest,
    intentKey,
    reservedAtomic: String(amount),
  });
}

export async function executeWithCapabilityPolicy({
  policyInput, reviewCoordinator = null, executionReceiptStore = null,
  runId, callId, conversationId = 'default', agent = 'autonomous-client',
  toolName = 'capability-action', toolRevision = '1', execute,
}) {
  const verdict = await evaluateApprovalPolicy(policyInput);
  if (verdict.decision === 'deny') return Object.freeze({ status: 'denied', verdict });
  if (verdict.decision === 'require_human_review') {
    if (!reviewCoordinator || typeof reviewCoordinator.requestReview !== 'function') {
      return Object.freeze({ status: 'denied', verdict: Object.freeze({ ...verdict, tier: 0, decision: 'deny', code: 'HUMAN_REVIEW_UNAVAILABLE' }) });
    }
    const paused = await reviewCoordinator.requestReview({
      runId, conversationId,
      agent: typeof agent === 'string' ? { agentId: agent, revision: toolRevision } : agent,
      action: {
        actionId: policyInput.intentKey, kind: 'capability-grant', name: toolName,
        riskClass: 'mutating', payload: verdict.reviewPayload,
      },
      message: `Human review required (${verdict.reason})`,
    });
    return Object.freeze({ status: 'paused', verdict, review: paused });
  }
  if (!executionReceiptStore) {
    try {
      const output = await execute({ verdict });
      return Object.freeze({ status: 'completed', verdict, output });
    } catch (error) {
      await policyInput.budgetLedger?.release?.({ grantId: verdict.grantId, intentKey: policyInput.intentKey });
      throw error;
    }
  }
  const receipts = createFunctionExecutionReceiptRuntime({ executionReceiptStore });
  const argsPayload = { intentKey: policyInput.intentKey, requirement: policyInput.requirement };
  const request = {
    runId, callId: callId ?? policyInput.intentKey, toolName, toolRevision,
    riskClass: 'mutating', arguments: argsPayload, requiresUpstreamReceipt: true,
  };
  let step = await receipts.prepare(request);
  if (step.status === 'reserved') {
    step = await receipts.authorize(step, {
      arguments: argsPayload,
      reviewAudit: { mode: 'autonomous-capability-grant', grantId: verdict.grantId, grantDigest: verdict.grantDigest, reservedAtomic: verdict.reservedAtomic },
    });
  }
  const claimed = await receipts.claim(step);
  if (claimed.status === 'completed') return Object.freeze({ status: 'completed', replayed: true, verdict, output: claimed.output });
  if (claimed.status !== 'execute') return Object.freeze({ status: 'blocked', verdict, receiptError: claimed });
  let executed;
  try {
    executed = await execute({ verdict, execution: claimed.execution });
  } catch (error) {
    await receipts.release(claimed.fence);
    await policyInput.budgetLedger?.release?.({ grantId: verdict.grantId, intentKey: policyInput.intentKey });
    throw error;
  }
  const { output, upstreamReceipt } = executed;
  const done = await receipts.complete(claimed.fence, {
    output,
    upstreamReceipt: upstreamReceipt ?? {
      schema: 'agentic-os-tool-execution-receipt/v1',
      idempotencyKey: claimed.execution.idempotencyKey,
      requestDigest: claimed.execution.requestDigest,
      status: 'applied',
    },
  });
  return Object.freeze({ status: done.status === 'completed' ? 'completed' : 'blocked', replayed: false, verdict, output: done.output ?? output });
}
