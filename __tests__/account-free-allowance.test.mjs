import test from 'node:test';
import assert from 'node:assert/strict';
import { assertAccountAllowance, assertFreeAllowances, verifyProviderCostEvidenceBeforeCall } from '../runtime/json-contract.mjs';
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

const GB = 1_000_000_000;
const meter = (unit, limit, used, requested = 0) => ({ scope: 'account', accountId, cap: 'owner-margin', unit, limit, used, reserved: 0, requested });
const meters = [meter('byte-month', 10 * GB, 108_788_747, 1000), meter('class-a/month', 1_000_000, 200, 1), meter('class-b/month', 10_000_000, 900)];
const { accountAllowance, ...withoutAllowance } = proof;
const metered = { ...withoutAllowance, mode: 'free-allowance', billingPlan: 'metered', quotaExhaustion: 'bill',
  overagesEnabled: true, freeAllowances: meters };
const accepts = async value => {
  const { status, ...common } = value;
  const plan = { ...common, schema: 'agentic-os/effect-cost-evidence/v1', evidenceRef: 'test://account' };
  const results = await Promise.allSettled([call(value), (async () => normalizeEffectCostEvidence(plan, plan.scopeDigest))(),
    (async () => validateEffectCostEvidenceVerification(value))()]);
  assert.equal(new Set(results.map(result => result.status)).size, 1, 'the runtime and authority contracts disagree');
  return results[0].status === 'fulfilled';
};

test('a metered plan is accepted while every account meter stays within half its free allowance', async () => {
  assert.equal(await accepts(metered), true);
  assert.equal(await accepts({ ...metered, freeAllowances: [meter('u', 10, 4, 1)] }), true);
  const { status, ...common } = metered;
  const plan = normalizeEffectCostEvidence({ ...common, schema: 'agentic-os/effect-cost-evidence/v1', evidenceRef: 'test://account' }, metered.scopeDigest);
  assert.deepEqual([plan.overagesEnabled, plan.freeAllowances.length], [true, 3]);
  // Half is allowed, the next unit is not, and an odd limit rounds down.
  for (const list of [[meter('u', 10, 5)], [meter('u', 11, 4, 1)], Array.from({ length: 16 }, (_, i) => meter(`u${i}`, 10, 0))]) {
    assert.equal(await accepts({ ...metered, freeAllowances: list }), true);
  }
  for (const freeAllowances of [undefined, [], meters[0], [meter('u', 10, 5, 1)], [meter('u', 10, 6)], [meter('u', 11, 5, 1)], [meter('u', 11, 6)],
    [meter('u', 10, 0, -1)], [meter('u', 10, 0, '1')], [meter('u', 10, 0, null)], [meter('u', 10, 0, 0.5)], [meter('u', '10', 0)], [meter('u', [10], 0)], [meter('u', 10.9, 0)],
    [meter('u', 2 ** 53, 0)], [meter('u', 1, 0)], [meter('U', 10, 0)], [meter('u\u200b', 10, 0)],
    [...meters, meter('other', 100, 51)], [meters[0], meters[0]], [meters[0], { ...meters[1], accountId: 'b'.repeat(32) }],
    [{ ...meters[0], scope: 'bucket' }], [{ ...meters[0], cap: 'provider-deny' }], [{ ...meters[0], used: null }],
    [{ ...meters[0], limit: null }], [{ ...meters[0], limit: Infinity }], Array.from({ length: 17 }, (_, i) => meter(`u${i}`, 10, 0))]) {
    assert.equal(await accepts({ ...metered, freeAllowances }), false, JSON.stringify(freeAllowances)?.slice(0, 80));
  }
  assert.throws(() => assertFreeAllowances({ length: 1, 0: meters[0] }));
});

test('a metered plan must say that it can bill, and no other plan may', async () => {
  for (const patch of [{ overagesEnabled: false }, { quotaExhaustion: 'deny' }, { billingPlan: 'none' }, { mode: 'free-fail-closed' }, { billingPlan: 'constructor' }, { billingPlan: '__proto__' },
    { paidPlanActive: true }, { addOnsActive: true }, { autoUpgradeEnabled: true }, { providerHardCapUsd: 0 }, { accountAllowance: allowance },
    { expiresAt: new Date(1000 + 3_600_001).toISOString() }]) assert.equal(await accepts({ ...metered, ...patch }), false, JSON.stringify(patch));
  assert.equal(await accepts({ ...metered, expiresAt: new Date(1000 + 3_600_000).toISOString() }), true);
  assert.equal(await accepts({ ...proof, mode: 'free-allowance', quotaExhaustion: 'bill', overagesEnabled: true }), false);
  assert.equal(await accepts(proof), true);
  for (const patch of [{ overagesEnabled: true }, { quotaExhaustion: 'bill' }, { freeAllowances: meters }]) assert.equal(await accepts({ ...proof, ...patch }), false);
});
