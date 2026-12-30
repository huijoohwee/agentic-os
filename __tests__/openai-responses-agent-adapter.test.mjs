import assert from "node:assert/strict";
import test from "node:test";

import { createOpenAiResponsesAgentAdapter } from "../runtime/adapters/openai-responses-agent-adapter.js";

const MODEL = "offline-model";

test("the model reads its remaining allowance next to the task, and nothing when none is supplied", async () => {
  const sent = [];
  const adapter = createOpenAiResponsesAgentAdapter({
    apiKey: "offline",
    model: MODEL,
    pricing: { inputUsdPerMillion: 0, cachedInputUsdPerMillion: 0, outputUsdPerMillion: 0 },
    now: () => 1_000,
    verifyProviderCostEvidence: async (scope) => ({
      schema: "agentic-os/verified-effect-cost-evidence/v1",
      status: "verified-zero-cost",
      provider: scope.provider,
      mode: "provider-hard-cap",
      accountAllowance: { scope: "account", accountId: "fixture", cap: "provider-deny", unit: "calls", limit: 10, used: 2, reserved: 1, requested: 1 },
      billingPlan: "free",
      providerHardCapUsd: 0,
      quotaExhaustion: "not-applicable",
      paidPlanActive: false,
      addOnsActive: false,
      overagesEnabled: false,
      autoUpgradeEnabled: false,
      evidenceDigest: "b".repeat(64),
      scopeDigest: scope.scopeDigest,
      verifiedAt: scope.observedAt,
      expiresAt: new Date(Date.parse(scope.observedAt) + 60_000).toISOString(),
    }),
    fetchImpl: async ({ body }) => {
      sent.push(JSON.parse(body.input[0].content[0].text));
      return { status: 200, body: { id: "response", status: "completed", model: MODEL, output_text: "done",
        reasoning: { context: "current_turn" }, usage: { input_tokens: 1, output_tokens: 1 } } };
    },
  });
  const call = {
    agent: "agent",
    input: "task",
    preparedAgent: { instructions: [{ name: "purpose", content: "Answer." }] },
    modelProvider: { model: { id: MODEL } },
    continuation: { strategy: "previous-response" },
  };
  const allowance = { stepsUsed: 1, stepsLeft: 0, cost: { status: "unreported", estimated_cost_usd: null } };
  await adapter.advanceAgent({ ...call, allowance });
  await adapter.advanceAgent(call);
  assert.deepEqual(sent, [{ task: "task", allowance }, { task: "task" }]);
});
