---
title: "Reference Implementation — Feature Index"
doc_type: "Feature Index"
version: "1.1.0"
date: "2026-12-19"
lang: "en-US"
frontmatter_contract: "required"
owner: "System architect function"
local_rung: "spec-complete"
delivered_rung: "undocumented"
lane: "authoring"
load_policy: "on-demand"
continuity_id: "TAD-COMPOSE-ARCH-001"
architecture_revision: "1.6.0"
architecture_source_revision: "46c14586282a952d4af76e9f61e3b53f9e32dfab"
guideline_revision: "2.4.0"
guideline_source_revision: "7bb36e9df2dfe14497c789b531bbc674c3d8da91"
worktree_id: "feature-index"
verification_scope: "source-grounded feature index; no runtime or commercial promotion"
---

# Reference implementation — Feature Index

Current composition identities live in [`catalog/composition-source-lock.json`](../catalog/composition-source-lock.json); revision-qualified links and grounding tables below are historical evidence, not current pins. [TECH-STACK.md](TECH-STACK.md) states the refresh commands.

The composition-level feature list for the seven-repository system: what users can achieve, who owns each capability, what source exists, and what must still be proved. The first target is discovery → explicit confirmation → settlement → receipt/replay → marketplace readback in a mobile browser. Individual product tools and widgets remain in their owners' inventories.

This is a derived navigation and acceptance index, not a complete independent PRD. [TECH-STACK.md](./TECH-STACK.md) owns architecture and embedded decisions; [PRD/TAD/ADR Guidelines](https://github.com/huijoohwee/huijoohwee.github.io/blob/main/guidelines/prd-tad-adr-mvp-gtm-guidelines.md), [templates](https://github.com/huijoohwee/huijoohwee.github.io/blob/main/guidelines/prd-tad-adr-mvp-gtm-templates.md) and [CID/RAO/SVO](https://github.com/huijoohwee/huijoohwee.github.io/blob/main/guidelines/cid-guidelines.md#shared-field-contract) own authoring; the [lean startup](https://github.com/huijoohwee/huijoohwee.github.io/blob/main/guidelines/lean-startup-guidelines.md) and venture projection guidelines own learning and audience records. [catalog/features.json](../catalog/features.json) remains the machine-readable commercial-candidate input. The [feature roadmap register](../catalog/feature-roadmap.json) holds only source references, lifecycle disposition and the next action; product requirements and evidence stay with their named owners.

For task-first discovery of a registered shared capability, use the [single-owner action-first capability index](./prd-tad-adr-mvp-gtm-single-owner-action-first-capability-index.md). This feature view stays portfolio-oriented; the action-first index maps task phrases to a registered owner source without changing lifecycle status, readiness or effect authority.

The feature register (`catalog/feature-roadmap.json`) holds what a feature is: its identity, owner, lifecycle and next action. The board cycle is the only place a date range belongs; no cycle is declared yet. The intended join is a board row naming its register id (`feature-roadmap.json#<feature-id>`) in `context_refs`. The board's reference rules do not define that form yet, and no row uses it yet. Shared capabilities and skills are discovered with `agentic-os capabilities` (CLI or MCP tool).

## Central feature roadmap

The register begins with OS scoped lanes and Graph's Python workspace, Source
Files cloud entry and planned localhost sign-in. Each row has one stable feature
ID, registered source owner, exact plan revision, continuity ID and version.
Its combined plan links PRD, TAD, ADR, MVP and GTM by one
`continuity_id@revision`, while the pinned authoring guideline supplies the
shared field meanings. Source and check paths identify the implementation
boundary. An optional candidate ID joins commercial ranking. The next action
names the smallest outstanding owner work.

| View | Feature ID | Joined PRD/TAD/ADR/MVP/GTM plan | Guideline | Status |
|---|---|---|---|---|
| Past | None admitted | — | — | Historical source remains in Git history until an owner records a retired or cancelled outcome |
| Current | `adlc-scoped-lanes` | [OS pipeline plan][roadmap-os-plan] | [2.7.0][roadmap-guideline-27] | Source active |
| Current | `graph-python-learning` | [Graph Python plan][roadmap-python-plan] | [3.1.0][roadmap-guideline-31] | Source under protected review |
| Current | `graph-source-cloud-entry` | [Graph storage plan][roadmap-storage-plan] | [2.7.0][roadmap-guideline-27] | Source under protected review |
| Future | `graph-local-browser-signin` | [Graph storage companion][roadmap-signin-plan] | [2.7.0][roadmap-guideline-27] | Provider registration, local configuration and live proof pending |

[roadmap-os-plan]: https://github.com/huijoohwee/agentic-os/blob/c047791e9dcfb8d6f075655d9a08d4214f57e63d/guides/PRD-TAD-ADR-MVP-GTM.md
[roadmap-python-plan]: https://github.com/huijoohwee/agentic-graph/blob/86924949a292949a8aa90d56188c7f625cd0319f/docs/documents/prd-tad-adr-mvp-gtm-offline-python-learning-workspace.md
[roadmap-storage-plan]: https://github.com/huijoohwee/agentic-graph/blob/86924949a292949a8aa90d56188c7f625cd0319f/docs/documents/agentic-graph-storage-sync-prd-tad-adr-mvp-gtm.md
[roadmap-signin-plan]: https://github.com/huijoohwee/agentic-graph/blob/86924949a292949a8aa90d56188c7f625cd0319f/docs/documents/agentic-graph-storage-sync-document.companion.md
[roadmap-guideline-27]: https://github.com/huijoohwee/huijoohwee.github.io/blob/e8d2a10a8d3e5735c43edf350a22523df05fdf91/guidelines/prd-tad-adr-mvp-gtm-guidelines.md
[roadmap-guideline-31]: https://github.com/huijoohwee/huijoohwee.github.io/blob/993eb0e28a6d2e9427364df98c39c8a5e10910b4/guidelines/prd-tad-adr-mvp-gtm-guidelines.md

Open the register for exact plan and guideline revisions, source paths, checks,
review links, dependencies and next actions. The feature ID stays stable when
an owner moves between views. Run `node --test
__tests__/feature-roadmap.test.mjs` to verify register fields, owner membership,
plan/guideline joins, source references and view membership.

Each registered feature also has a `costScopeId` into the [cost register](../catalog/costs.json).
The [portfolio cost view](COSTS.md) joins owner assumptions and observations without assigning
unknown actuals a zero value. Cloud entry and local browser sign-in share one storage cost scope;
count that scope once until the product owner records a feature allocation.

Lifecycle supplies the view: `proposed`/`planned` are future,
`developing`/`active` are current, and `retired`/`cancelled` are past. Empty
past means no historical feature has been admitted yet; Git history is not
rewritten into an invented release record. `spec-only` and `source-observed`
describe the cited material, not live delivery. A test file's presence is not
a passing test result. The test checks exact OS blobs. To verify external owner
blobs, set `AGENTIC_OS_FEATURE_ROADMAP_ROOTS` to an absolute JSON file mapping
registered repository IDs to local checkout roots before running it. Without a
Graph checkout, Graph links remain pinned references awaiting observation. The
test does not fetch repositories or grant integration or deployment authority.

Product plans remain editable beside each implementation. The private workspace
TODO/Kanban remains the task owner; this register contains feature outcomes and
the next owner action, not task assignments. Refresh the relevant row when its
owner plan, source or release identity changes. Confirm exact Git blobs and
five-role plan identity before calling a cross-repository view observed. After a
delivery attempt, apply the [planning release handover](./PRD-TAD-ADR-MVP-GTM.md#planning-release-handover)
to the affected feature rows: distinguish Development, Production Release and
Runtime evidence and link the successor TODO with its next owner action. A source
status does not fill a missing production or runtime indication.

## How to read the index

**Priority**: Must = required for the target technical loop or its safe delivery; Should = a useful follow-on without widening the initial transaction; Could = optional extension. Reuse implemented Must capabilities; priority is not an instruction to rebuild them. Commercial priority is unvalidated for every prospective offer. Load only prerequisites relevant to the selected behavior; this is not an always-on platform checklist.

**Observation**: source observed = implementation and an owner check exist at the cited revision; partial = source exists but the named integration or deployment gap remains; planned = intended behavior without an accepted executable proof here. These are inventory dispositions, not readiness rungs. All delivered feature rungs remain undocumented in this index; the document's spec-complete rung describes the index only. File presence and a named check do not prove that the check has passed.

Source links and the binding table below are revision-specific. Refresh affected evidence and companion joins when an owner changes. Linked owner sources are starting points: a structural check alone cannot prove behavior or delivery. This documentation change does not execute all product runtimes or renew prior production claims.

## MVP order and decision rationale

| Order | Feature scope | Exit condition |
|---|---|---|
| Reuse the foundation | F07, F10–F18, F20, F25 | Existing owner contracts and checks remain coherent; no new orchestration owner or dependency |
| Close technical gaps | F08, F09, F19 | Free-only execution transport, independent evaluator/lifecycle migration and authenticated release/configuration evidence are complete |
| Prove the composed loop | F01–F05 with the relevant foundation | Exact deployed versions pass discovery, confirmation, settlement readback, replay and marketplace checks; offline drafts never authorize offline money movement |
| Improve or expand on evidence | F06, F21–F24 | A measured bottleneck or validated payer justifies the smallest additional capability |

**Constraints ↔ Argumentation ↔ Outranking**: hard constraints reject paid plans/add-ons/overages, unknown licenses/costs, duplicate state owners and unsupported readiness claims. The near-built native composition is preferred over a new hosted dashboard or proxy because it reuses code and closes an existing loop; its weakness is unfinished runtime proof and unvalidated demand. This is a technical sequencing judgment, not a calculated commercial winner. New evidence reopens the affected comparison; no fabricated scalar score replaces the constraints.

The existing ranker was observed with catalog digest `sha256:17714ee450c8d72ac1ff194392d67e9b5a463f96e9d69571e0ce3f6a6325d985`: `no-admissible-candidate`, `selected: null`. All five existing offers lack named-payer/demand evidence. Its 4/8-hour estimates are catalog inputs, not delivery promises. Demand validation remains separately pending and does not block technical runtime implementation. Use `npm run feature:rank` for the current result; do not make this Markdown an alternative ranking input.

## Feature owner routes

Each row routes one feature to its owner source and owner check, the starting point for its acceptance; the per-feature acceptance sentences and dependency lines were retired from this file at `38c79947` and remain in git history, so an owner plan that needs them restates them. Owner codes are in the source bindings below. F23 and F24 are planned: their source link is design context only and no executable check exists yet.

| ID | Feature | Priority | Observation | Owner | Owner source | Owner check |
|---|---|---|---|---|---|---|
| F01 | Offer discovery | Must | source observed | G | [source](https://github.com/huijoohwee/agentic-graph/blob/4e9056ce12fc68a19ddec1381f2aee8b76de36ae/cloudflare/workers/agentic-graph-mcp/commerce-discovery-provider.ts) | [check](https://github.com/huijoohwee/agentic-graph/blob/4e9056ce12fc68a19ddec1381f2aee8b76de36ae/cloudflare/workers/agentic-graph-mcp/commerce-discovery-provider.test.mjs) |
| F02 | Explicit checkout confirmation | Must | source observed | C | [source](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/src/edge/checkout-confirmation-handler.ts) | [check](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/test/shared/human-confirmation.test.ts) |
| F03 | Settlement and exact replay | Must | source observed | G | [source](https://github.com/huijoohwee/agentic-graph/blob/4e9056ce12fc68a19ddec1381f2aee8b76de36ae/cloudflare/workers/agentic-graph-travel-commerce/src/commerce-checkout-provider.ts) | [check](https://github.com/huijoohwee/agentic-graph/blob/4e9056ce12fc68a19ddec1381f2aee8b76de36ae/cloudflare/workers/agentic-graph-travel-commerce/test/commerce-checkout-provider.test.ts) |
| F04 | Marketplace state and vendor settlement readback | Must | source observed | G | [source](https://github.com/huijoohwee/agentic-graph/blob/4e9056ce12fc68a19ddec1381f2aee8b76de36ae/cloudflare/workers/agentic-graph-marketplace/src/commerce-provider.ts) | [check](https://github.com/huijoohwee/agentic-graph/blob/4e9056ce12fc68a19ddec1381f2aee8b76de36ae/cloudflare/workers/agentic-graph-marketplace/test/commerce-provider.test.ts) |
| F05 | Mobile and offline draft continuity | Must | source observed | C | [source](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/src/edge/client/local-store.ts) | [check](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/test/shared/local-store.test.ts) |
| F06 | Offer-change monitoring | Should | source observed | C | [source](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/src/core/offer-watch.ts) | [check](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/test/workers/offer-watch.property.test.ts) |
| F07 | Authenticated effect admission | Must | source observed | A | [source](https://github.com/huijoohwee/agentic-canvas-os/blob/954de91689abc1ab99a783e54f5ca7ac61387449/agent-api/src/commerce-admission-provider.js) | [check](https://github.com/huijoohwee/agentic-canvas-os/blob/954de91689abc1ab99a783e54f5ca7ac61387449/__tests__/commerce-admission-provider.test.mjs) |
| F08 | Bounded isolated execution | Must | partial | C | [source](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/scripts/isolated-process.ts) | [check](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/test/operational/isolated-process.test.ts) |
| F09 | Independent runtime evidence | Must | partial | C | [source](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/scripts/evidence-runtime-context.ts) | [check](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/test/shared/evidence-runtime-context.test.ts) |
| F10 | Native agent composition and skill harness | Must | source observed | A | [source](https://github.com/huijoohwee/agentic-canvas-os/blob/954de91689abc1ab99a783e54f5ca7ac61387449/agent-api/src/agent-runtime-composition.js) | [check](https://github.com/huijoohwee/agentic-canvas-os/blob/954de91689abc1ab99a783e54f5ca7ac61387449/__tests__/agent-runtime-composition.test.mjs) |
| F11 | Commerce MCP and WebMCP interaction | Must | source observed | C | [source](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/src/edge/mcp.ts) | [check](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/test/browser/webmcp.spec.ts) |
| F12 | Scoped concurrent development lanes | Must | source observed | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/src/worktree.mjs) | [check](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/__tests__/lane-cache-publication-race.test.mjs) |
| F13 | Exact integration classification | Must | source observed | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/src/patch-identity.mjs) | [check](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/__tests__/integration-cleanup-proof.test.mjs) |
| F14 | Shared invocation grammar | Must | source observed | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/src/invocation.mjs) | [check](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/__tests__/invocation-core.test.mjs) |
| F15 | MCP-native harness access | Must | source observed | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/src/mcp-server.mjs) | [check](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/__tests__/mcp-server.test.mjs) |
| F16 | Evidence-grounded opportunity ranking | Must | source observed | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/src/rank.mjs) | [check](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/__tests__/rank.test.mjs) |
| F17 | Static composition evidence | Must | source observed | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/bin/composition-runtime-check.mjs) | [check](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/__tests__/composition-runtime-check.test.mjs) |
| F18 | Resource and loading budgets | Must | source observed | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/bin/agentic-os-doc-budget.mjs) | [check](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/__tests__/runtime-budgets.test.mjs) |
| F19 | Free-only production activation and recovery | Must | partial | C | [source](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/scripts/production-release/production-controller.ts) | [check](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/test/domain/production-release-safety.test.ts) |
| F20 | Traceable shared specifications | Must | source observed | D | [source](https://github.com/huijoohwee/huijoohwee.github.io/blob/7bb36e9df2dfe14497c789b531bbc674c3d8da91/guidelines/prd-tad-adr-guidelines.md) | [check](https://github.com/huijoohwee/huijoohwee.github.io/blob/7bb36e9df2dfe14497c789b531bbc674c3d8da91/scripts/check-prd-tad-adr-guideline.mjs) |
| F21 | Verified generated publication | Should | source observed | G | [source](https://github.com/huijoohwee/agentic-graph/blob/4e9056ce12fc68a19ddec1381f2aee8b76de36ae/scripts/sync-pages-agentic-graph.mjs) | [check](https://github.com/huijoohwee/agentic-graph/blob/4e9056ce12fc68a19ddec1381f2aee8b76de36ae/.github/workflows/release.yml) |
| F22 | Spatial browser and native client | Could | source observed | X | [source](https://github.com/huijoohwee/GameXR/blob/7609bebd4b72efa2038b9f222e22ca56d13370ed/src/runtime/GameRuntime.ts) | [check](https://github.com/huijoohwee/GameXR/blob/7609bebd4b72efa2038b9f222e22ca56d13370ed/tests/flight-simulation.test.ts) |
| F23 | Per-agent portable memory tier | Could | planned | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/guides/TECH-STACK.md) | none yet |
| F24 | Merchant and shopping roles | Could | planned | C | [source](https://github.com/huijoohwee/agentic-commerce-os/blob/4774a4fc1543c4bcb1b912fe79c78c61384efc7c/docs/runtime-api.md) | none yet |
| F25 | Preserved completion and canonical synchronization | Must | source observed | O | [source](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/src/canonical-sync.mjs) | [check](https://github.com/huijoohwee/agentic-os/blob/46c14586282a952d4af76e9f61e3b53f9e32dfab/__tests__/canonical-sync.test.mjs) |

## Success metrics and economics

| Metric | Baseline | Target / evidence | When |
|---|---|---|---|
| Buyer TTV | Unmeasured | ≤5 actions and ≤10 minutes to one supported receipt; timed mobile smoke | First complete deployed loop |
| Retry safety | Source contracts exist; no current paid receipt joined here | One money effect and identical replay receipt; F03 owner and paid-route evidence | Before accepting delivered behavior |
| Deterministic route cost | Declared target, not a measured monthly total | Zero model calls on discovery/readiness/receipt reads; owner telemetry and tests | Each affected release |
| Infrastructure spend | Actual total unmeasured | Zero incremental spend; enforce eligible Free quotas; no paid plans/add-ons/overages | Before adoption and deployment |
| Model usage | Unmeasured | Declare per-task token, iteration, time and spend limits; collect actual cost logs | Before each model-backed task |
| Operator TTV | Unmeasured | ≤3 steps/5 minutes to invocation; ≤6 steps/30 minutes to target onboarding; timed receipts | First supported walkthrough |
| Commercial return | No selected payer, price, reach or verified demand | Record willingness to pay and collected revenue independently of mechanism proof | Separate demand workstream |
| ROI per feature | Unknown impact, reach, build hours and operating totals | Remains unscored until sourced inputs support the guideline formula; technical order is provisional | Before commercial selection |
| Documentation cost | One bounded index; compliance token cost unmeasured | <200 lines, <25 kB, zero runtime dependencies; README navigation only; zero bytes added to the enforced always-load set | This authoring increment |

Paid services, a new monolithic gateway, a second payment ledger, copied dictionaries, unbounded autonomous purchases and an OS-hosted dashboard are **Won't** for this increment. Free hosted services are not FOSS software; verify both software licensing and host eligibility at adoption. The stricter Free-only user/runtime policy overrides any generic paid-option exception in the authoring guidelines.

## Source bindings — reference implementation

| Code | Repository / responsibility | Inspected revision |
|---|---|---|
| O | `agentic-os` — lifecycle, invocation and evidence tooling | [`46c145862`](https://github.com/huijoohwee/agentic-os/tree/46c14586282a952d4af76e9f61e3b53f9e32dfab) |
| C | `agentic-commerce-os` — commerce control plane and release | [`4774a4fc1`](https://github.com/huijoohwee/agentic-commerce-os/tree/4774a4fc1543c4bcb1b912fe79c78c61384efc7c) |
| A | `agentic-canvas-os` — agent and admission facade | [`954de9168`](https://github.com/huijoohwee/agentic-canvas-os/tree/954de91689abc1ab99a783e54f5ca7ac61387449) |
| G | `agentic-graph` — domain, payment and product publication | [`4e9056ce1`](https://github.com/huijoohwee/agentic-graph/tree/4e9056ce12fc68a19ddec1381f2aee8b76de36ae) |
| D | `huijoohwee.github.io` — shared authoring and schema contracts | [`7bb36e9df`](https://github.com/huijoohwee/huijoohwee.github.io/tree/7bb36e9df2dfe14497c789b531bbc674c3d8da91) |
| P | `huijoohwee` — generated publication projection | [`b7b6c39ce`](https://github.com/huijoohwee/huijoohwee/tree/b7b6c39ce0b5844a43042026a910f7552477c8ff) |
| X | `GameXR` — spatial product runtime | [`7609bebd4`](https://github.com/huijoohwee/GameXR/tree/7609bebd4b72efa2038b9f222e22ca56d13370ed) |

Architecture joins resolve to the [Division of Work](./TECH-STACK.md#division-of-work), [five-flow trace](./TECH-STACK.md#five-flow-trace), [integration contracts](./TECH-STACK.md#integration-contracts-and-interface-invariants), [embedded decisions](./TECH-STACK.md#embedded-decision-records) and [runtime acceptance](./TECH-STACK.md#cross-repository-acceptance-contract). This index does not duplicate topology diagrams, deployment registers or their historical evidence.

## Maintenance and verification

Validator checks unique IDs, one owner per feature, source links, frontmatter and the OS native suite. Run `npm run check` from OS and verify the cited Git blobs. A successful documentation check proves index integrity, not any feature's deployed behavior.

**Open questions**: independently managed evaluator enrollment; the eligible always-on execution host and authenticated transport; actual release configuration and paid-loop receipts; Graph/GameXR shared-project routing ownership; payer, priced offer and measured WTP. Route each question to its named owner, and continue unrelated authorized work. Do not infer product scope or release authority from this list.
