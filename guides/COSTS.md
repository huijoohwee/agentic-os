---
title: "Reference Implementation — Portfolio Cost Index"
doc_type: "Cost Index"
version: "1.2.0"
date: "2026-12-26"
lang: "en-US"
owner: "agentic-os"
load_policy: "on-demand"
lifecycle_status: "active"
---

# Portfolio cost index

[`catalog/costs.json`](../catalog/costs.json) joins the [feature roadmap](../catalog/feature-roadmap.json)
to product cost sources. Feature IDs remain stable across past, current and future views. Each feature
resolves to one cost scope, one owner plan and its exact `continuity_id@revision`. A shared cost scope
appears once in portfolio totals; feature rows that share it need an owner allocation before any
feature-level monetary total is stated. The register contains references and evidence gaps, not a
second execution ledger.

The [authoring guideline][guideline] and [Venture Record][venture] at pinned revisions define
financial assumptions, scenarios, cash versus imputed cost and the ADLC Cost Ledger. Each product
plan retains its own pinned guideline revision in the feature roadmap; this central index does not
silently upgrade an older plan. [ADLC Guidelines][adlc] own execution budgets and receipts. Product
owners own TAD budgets, GTM assumptions, serving costs and financial models. Existing
[`docs/BUDGETS.md`](../docs/BUDGETS.md) governs document and module sizes.

## Current pilot

| View | Feature | Cost scope | Owner evidence | Actual / forecast |
|---|---|---|---|---|
| Past | None admitted | — | No retired feature in the roadmap | Unknown, not zero |
| Current | `adlc-scoped-lanes` | `os-scoped-lanes` | [Workflow observation contract][os-cost] | Receipts unlinked / forecast unknown |
| Current | `graph-python-learning` | `graph-python-learning` | [Discovery model and authoring ledger][python-cost] | Development cost unmetered / model incomplete |
| Current | `graph-source-cloud-entry` | `graph-storage-sync` | [Storage TCO assumptions][storage-cost] | Actuals unreported / forecast unknown |
| Future | `graph-local-browser-signin` | `graph-storage-sync` | Same owner TCO source | No separate allocation or scenario |

The Python plan labels its B1–B8 assumptions and Base/Downside/Upside outputs unknown or incomplete;
its authoring ledger records source reads and checks but leaves active minutes, tokens and cash
unmetered. The OS workflow adapter can carry resource observations, including explicit nulls; its
presence is not an actual-cost receipt. The storage TCO source compares optional paid variants; they
are outside this index's zero incremental paid-spend constraint. A free path is admissible only
when it has no billable usage, the provider enforces a hard USD 0 spend cap or denies use at the
quota, or the account stays within the [free allowance](#free-allowance) of a metered plan.
A free allowance or below-quota usage snapshot alone does not prove zero cost. Never
label quota compliance as a provider spend cap. No row proves a payment, global R2 headroom or a
complete financial model.

### Free allowance

A metered plan has no fixed fee and bills only past a free allowance, such as Cloudflare R2. It is
allowed while spend stays at USD 0. The provider would bill rather than stop, so the owner keeps a
margin instead:

- List every meter of the plan, with the provider's current limit and the whole account's usage.
  The code cannot know the meters of a plan, so the trusted adapter answers for a complete list.
- Used, reserved and requested amounts together stay at or below **50%** of each limit.
- Usage is measured, not estimated. The evidence expires within an hour, so an effect plan and its
  authorization window must end within an hour of the measurement.
- Verification measures again. Usage may have moved; the meters, limits, requested amounts and
  `evidenceDigest` may not. Compute that digest from the plan's terms, not from its usage.
- The evidence states that the plan can bill: `mode: free-allowance`, `billingPlan: metered`,
  `quotaExhaustion: bill` and `overagesEnabled: true`. Its effect plan carries cost policy v3.
- Plans with a fixed fee, paid add-ons, trials and automatic upgrades stay blocked.

A per-bucket or per-application reading, an alert or an old snapshot does not show account usage.
Unknown usage on any meter blocks the effect. The margin lowers the risk of a bill. It is not a cap:
other workloads on the account can still use the rest of the allowance after the check.

This rule applies to storage, compute, telemetry, CI and deployment effects across every repository
and worktree. Cloudflare R2's current Standard Free allowance is 10 GB-month of storage, 1 million
Class A operations and 10 million Class B operations per month; Infrequent Access is excluded and
has retrieval fees. Storage uses the average of daily peak usage over a 30-day period, with billing
units rounded up. Check the provider's [current R2 terms](https://developers.cloudflare.com/r2/pricing/)
before an effect. Apply half of these limits to total account usage across all buckets and callers,
not one bucket or application. See also Cloudflare's [usage-based billing](https://developers.cloudflare.com/billing/understand/usage-based-billing/).

For scale, 108.8 MB held in Standard for 30 days is about 0.11 GB-month, within the 10 GB-month
storage allowance; storage alone adds no charge at that usage. Confirm total account storage and
operations stay within their separate monthly allowances. Infrequent Access remains billable.

This public repository uses GitHub-hosted standard runners, which GitHub currently provides at no charge for public repositories. Workflow artifacts and caches can incur storage charges beyond included limits, so repository workflows do not upload, download or cache artifacts. CI and canary evidence remains in the run log and local receipts; preserve existing provider artifacts through their configured expiry. Recheck repository visibility and GitHub billing terms before relying on this runner path.

## Cost continuity and budget view

For each cost scope, follow `feature ID → owner plan + continuity ID + exact revision → cost source →
dated receipt or assumption → financial projection`. The [cost register](../catalog/costs.json) pins
the first three joins. A future receipt reference must identify its unique event ID, owner, exact
source revision, task/change ID, period, cost class, unit, actual/estimate label and digest. Check
that reference at its owner before reporting a number. Do not commit private billing or customer
records to this public catalog.

| Measure | Source of record | Missing input |
|---|---|---|
| Development effort and tokens | ADLC task and harness observations | Unknown; do not convert an estimate to actual |
| Provider CI execution and wait | Provider observation at an exact run | Keep execution and waiting separate |
| Serving tokens and infrastructure | Product harness and deployment-model TCO | Unknown COGS; no assumed free capacity |
| Cash paid and collected | Product billing and payment evidence | Unknown; no first-dollar claim |
| Experiment time and spend | Owner learning record (E-id) under the [validated-learning loop][lean] | Unknown until the experiment is registered with bounds |
| Operator opportunity cost | Dated time and stated rate | Unknown imputed cost, separate from cash |

The paid-spend ceiling is **USD 0 incremental** under the [ADLC policy][adlc]. It is a constraint,
not an observed expense. Track free-quota limit, usage, reset and allocated headroom by owner and
period. A provider hard USD 0 cap, denial at the quota or the [free allowance](#free-allowance) rule
can guard an effect; the last two include all account consumers. Unknown cost, consumer coverage or headroom blocks; stop, reduce scope or use a nonbillable
local/offline fallback. Budget reporting never authorizes a paid plan, add-on or overage.

An effect plan binds the provider, billing mode, evidence digest, exact effect scope and evidence
expiry. Its trusted provider adapter must verify that evidence immediately before effect authority
runs and return a current zero-cost verification receipt that covers the complete authorization
window. For free quota or a free allowance, that receipt binds current terms and account-wide usage.
A below-quota usage view, budget alert, or owner-entered claim is not that receipt.

Built-in runtime model, skill-proposal and remote MCP calls use this rule per provider request: the
adapter obtains current evidence bound to the exact provider, resource, operation and request digest
before sending it. The exported Graph MCP client applies this gate to initialization and every tool
request, including when called outside the Agent API. Missing verifier configuration blocks the
request before transport. Default MCP fetch rejects redirects so a verified endpoint cannot replay
an unverified request elsewhere. Missing, stale, mismatched or non-zero evidence blocks the call.
HTTPS Agent Run clients require a trusted verifier and current provider evidence bound to the
endpoint, operation and request digest before dispatch. Loopback HTTP remains the local/offline path.
The executing runtime still verifies provider evidence before each billable call; transport evidence
does not replace runtime verification.
A caller-supplied spend flag, token estimate, HTTPS endpoint or input budget does not replace
provider verification.
The Agent API accepts only a USD 0 downstream request budget; consumers must enforce their own
provider-side cap before executing it.

## Financial projection readiness

| Scope | Assumptions | Base / Downside / Upside | Linked monthly statements | Audience-ready |
|---|---|---|---|---|
| `os-scoped-lanes` | Not recorded | Unknown | Not recorded | No |
| `graph-python-learning` | B1–B8 incomplete at owner | All outputs unknown | Owner sketch only | No |
| `graph-storage-sync` | TCO variants only; paid variant excluded by the spend cap, free path unselected | Unknown | Not recorded | No |

This table is a readiness projection, not a financial statement. For an audience model, the owner
must resolve currency, dated assumptions, actuals cut-off, opening balances and accounting basis;
then build the model the [Venture Record][venture] requires, structured and checked per the
[financial model guideline][model] and exported through its Headline Register. Cash, quota consumption, estimated economic cost
and imputed labor remain distinct. Serving cost enters COGS once; development and recovery cost
enter operating cost once. A shared scope requires an allocation whose weights total one before
per-feature contribution is calculated. Undefined ratios and missing inputs stay unknown.

## Refresh and checks

1. Recheck the exact owner-plan, guideline and cost-source blobs when a feature pin changes.
2. Add receipt references only after owner identity, period, unit, status and digest can be checked.
   Include failed checks, retries and abandoned work when incurred; a merge is not needed to
   recognize development cost.
   Lane and completion records do not yet emit ledger fields; the [pipeline plan](PRD-TAD-ADR-MVP-GTM.md)
   records that emitter as planned work, so OS rows stay unknown until it exists.
3. Compare observed usage with the matching period and budget. Keep actual, forecast and reserved
   capacity separate. Reconcile allocations and currencies before a portfolio total.
4. Refresh this view and the model only after the owner updates its assumptions or observations.
   A source check or model calculation grants no integration, spending or deployment authority.

Run `node --test __tests__/cost-index.test.mjs` for the register joins and pinned source checks;
`npm run check` remains the repository gate. The register has no hosted service, runtime model call
or additional production dependency.

[guideline]: https://github.com/huijoohwee/huijoohwee.github.io/blob/4e5227ad892f8b0125a31c83cf87e14dc3c2621c/guidelines/prd-tad-adr-mvp-gtm-guidelines.md
[venture]: https://github.com/huijoohwee/huijoohwee.github.io/blob/4e5227ad892f8b0125a31c83cf87e14dc3c2621c/guidelines/prd-tad-adr-mvp-gtm-venture.md
[lean]: https://github.com/huijoohwee/huijoohwee.github.io/blob/4e5227ad892f8b0125a31c83cf87e14dc3c2621c/guidelines/lean-startup-guidelines.md
[model]: https://github.com/huijoohwee/huijoohwee.github.io/blob/4e5227ad892f8b0125a31c83cf87e14dc3c2621c/guidelines/financial-model-guidelines.md
[adlc]: https://github.com/huijoohwee/agentic-os/blob/617b777793d9b8e5d9649ad97039bc6d8ce2af80/docs/adlc-runtime-rules.md
[os-cost]: https://github.com/huijoohwee/agentic-os/blob/ac9ea610d8ad3771618caa4d528c703908611639/bin/agentic-os-workflow-observation.mjs
[python-cost]: https://github.com/huijoohwee/agentic-graph/blob/86924949a292949a8aa90d56188c7f625cd0319f/docs/documents/prd-tad-adr-mvp-gtm-offline-python-learning-workspace.md#discovery-financial-model
[storage-cost]: https://github.com/huijoohwee/agentic-graph/blob/86924949a292949a8aa90d56188c7f625cd0319f/docs/documents/agentic-graph-storage-sync-prd-tad-adr-mvp-gtm.part-01.md#tco-comparison
