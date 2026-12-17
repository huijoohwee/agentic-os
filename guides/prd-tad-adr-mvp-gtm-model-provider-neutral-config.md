---
title: "Provider-neutral model-provider configuration"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "1.0.0"
date: "2026-12-17"
lang: "en-US"
owner: "agentic-os"
continuity_id: "AGENTIC-OS-MODEL-PROVIDER-NEUTRAL-CONFIG-001"
prd_revision: "1.0.0"
tad_revision: "1.0.0"
adr_revision: "1.0.0"
mvp_revision: "1.0.0"
gtm_revision: "1.0.0"
frontmatter_contract: "required"
local_rung: "spec-complete"
delivered_rung: "undocumented"
demand_status: "unvalidated"
load_policy: "on-demand"
budget: "One existing regression test and this PRD; no runtime changes, dependencies, always-load bytes, or paid resources."
---

# Provider-neutral model-provider configuration

This record documents the existing fail-closed environment contract and its regression fixture. The change replaces one project-specific legacy environment key in the test input; it does not alter provider behavior.

## PRD

### Problem and outcome

Provider configuration must remain explicit and owned by the local model configuration adapter. An unsupported environment alias must not select a provider or make an incomplete route ready. The outcome is a provider-neutral regression fixture and a source record of that boundary.

### Acceptance

| ID | Requirement | Acceptance |
|---|---|---|
| MPC-01 | Keep provider configuration explicit. | `runtime/adapters/model-config.js` reads the declared `AGENT_MODEL_*` fields and does not infer a provider from unrelated environment names. |
| MPC-02 | Preserve fail-closed behavior for unsupported aliases. | `__tests__/model-providers.test.mjs` supplies a generic unsupported legacy key and verifies `ready: false`, an empty `providerId`, and `providerId_missing`. |
| MPC-03 | Keep the change source-scoped. | Only the existing regression fixture and this PRD change; runtime code and package dependencies remain unchanged. |

No customer demand, revenue, deployment, runtime behavior change, or time savings are established by this source change.

## TAD

`runtime/adapters/model-config.js` owns environment normalization and readiness. `runtime/adapters/model-providers.js` owns provider registration, revision fencing, model/transport matching, and typed resolution. Configuration exposes explicit identifiers; it does not execute providers or return secret values. Unknown environment names do not act as aliases.

## ADR

Keep the existing `AGENT_MODEL_*` contract and regression test. Replace the named legacy fixture key with a generic unsupported key so the test protects the fail-closed owner contract without retaining a project-specific alias. No runtime module, network service, package, or provider behavior is introduced.

## MVP

The source slice is one neutralized regression fixture and this boundary record. Provider readiness still requires the complete declared environment route. Local source checks and protected CI remain the release evidence; this document alone makes no runtime-readiness claim.

## GTM

This is internal FOSS configuration plumbing. No paid plan, add-on, overage, market estimate, price, or willingness-to-pay claim is included. Demand and time saved remain unvalidated.

Shared-skill disposition: no-change — this configuration test does not change a portable skill source.
