import test from 'node:test';
import assert from 'node:assert/strict';
import { assertAccountAllowance, verifyProviderCostEvidenceBeforeCall } from '../runtime/json-contract.mjs';
import { normalizeEffectCostEvidence, validateEffectCostEvidenceVerification } from '../src/authority-record.mjs';

const accountId = 'a'.repeat(32);
const allowance = { scope: 'account', accountId, cap: 'provider-deny', unit: 'requests',
  limit: 10, used: 5, reserved: 3, requested: 2 };
const proof = { schema: 'agentic-os/verified-effect-cost-evidence/v1', status: 'verified-zero-cost',
  provider: 'fixture', mode: 'free-fail-closed', billingPlan: 'free', quotaExhaustion: 'deny',
  paidPlanActive: false, providerHardCapUsd: null, addOnsActive: false, overagesEnabled: false,
  autoUpgradeEnabled: false, accountAllowance: allowance, evidenceDigest: 'a'.repeat(64),
  scopeDigest: 'b'.repeat(64), verifiedAt: new Date(1000).toISOString(), expiresAt: new Date(2000).toISOString() };
const call = value => verifyProviderCostEvidenceBeforeCall({ provider: proof.provider, effect: 'read',
  resource: 'fixture', request: {}, now: () => 1000,
  verifyProviderCostEvidence: ({ scopeDigest }) => ({ ...value, scopeDigest }) });

test('free calls and planned effects require account headroom including other reservations', async () => {
  const { status, ...common } = proof;
  const plan = { ...common, schema: 'agentic-os/effect-cost-evidence/v1', evidenceRef: 'test://account' };
  await call(proof);
  normalizeEffectCostEvidence(plan, plan.scopeDigest);
  validateEffectCostEvidenceVerification(proof);
  await assert.rejects(call({ ...proof, accountAllowance: undefined }));
  for (const patch of [{ scope: 'worker' }, { cap: 'alert' }, { used: 6 }, { reserved: -1 },
    { limit: null }, { used: 0.5 }, { accountId: '' }, { requested: 0 }, { reserved: 2 ** 53 }]) {
    const accountAllowance = { ...allowance, ...patch };
    assert.throws(() => assertAccountAllowance(accountAllowance));
    assert.throws(() => normalizeEffectCostEvidence({ ...plan, accountAllowance }, plan.scopeDigest));
    assert.throws(() => validateEffectCostEvidenceVerification({ ...proof, accountAllowance }));
    await assert.rejects(call({ ...proof, accountAllowance }));
  }
});
