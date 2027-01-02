---
title: "WhatsApp connector integration — reference implementation: host channel plugin and agentic-gateway"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.2.5"
revision: "0.2.5"
prd_revision: "0.2.5"
tad_revision: "0.2.5"
adr_revision: "0.2.5"
mvp_revision: "0.2.5"
gtm_revision: "0.2.5"
date: "2027-01-02"
lang: "en-US"
frontmatter_contract: "required"
owner: "Integration Engineering"
continuity_id: "whatsapp-connector-integration"
local_rung: "spec-complete"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--whatsapp-prd-025"
agent_id: "qoder-desktop"
runtime_readiness_policy: "fail-closed"
lifecycle_status: "proposed"
agenticOsCanvasRenderMode: "2d"
agenticOsCanvas2dRenderer: "flowchart"
surfaces:
  - "2d canvas"
source_docs:
  - "https://github.com/huijoohwee/agentic-gateway/blob/d5bf08c7d3dd12fd4a10863eafbfa92a6af91954/references/README.md#guidelineprd-tad-adr-mvp-gtm"
  - "agentic-gateway@d5bf08c7d3dd12fd4a10863eafbfa92a6af91954:docs/prd-tad-adr-mvp-gtm-agentic-gateway-whatsapp-cloud.md"
---

# WhatsApp connector integration — reference implementation: host channel plugin and agentic-gateway

## Context and authority

**Join:** `whatsapp-connector-integration@0.2.5`. This lifecycle record joins one bounded cross-repository
capability: connecting a host IM channel plugin's delivery surface to the existing Gateway WhatsApp
connector without creating a second messaging owner. It consumes — and does not restate or widen —
`portable-capability-gateway-whatsapp-cloud@1.1.0` (product plan, `agentic-gateway/docs/prd-tad-adr-mvp-gtm-agentic-gateway-whatsapp-cloud.md`,
inspected at `d5bf08c7d3dd12fd4a10863eafbfa92a6af91954`; the `DOCUMENTS.md` registry pin was refreshed to
that revision in the sibling `whatsapp-registry` lane, E8).
Placement follows `DOCUMENTS.md#document-placement-and-lifecycle`: lifecycle plans belong to OS; the
WhatsApp Cloud product plan stays with its product owner. The authoring guidelines were inspected at
website HEAD `0278b16c` (v3.5.5); the `source_docs` citation resolves through the Gateway registered
reference, which currently pins v3.5.2 — advancing that reference is a Gateway-owner follow-up.

**0:** An operator running the stack in a host agent desktop has two unjoined WhatsApp surfaces: the
enabled host channel plugin (reference implementation: `whatsapp-channel@qoder-marketplace`, declaring MCP
server `whatsapp-channel:whatsapp`) and the Gateway's host-bound WhatsApp Cloud connector. No grounded
route, ownership join, or verified plugin contract connects them. Unknowns: the plugin's actual tool
schema (session discovery returned zero tools on 2026-12-16; the installed bundle declares two
app-only settings tools and no messaging contract, E10), its credential and quota model, and any
buyer demand.

**1:** Produce one reviewable joined record that resolves the single capability owner, grounds the
plugin contract as verified-or-gap, maps the delivery lifecycle onto existing Gateway surfaces, and
names the smallest next authorized delta — within one 30-active-minute authoring increment, ≤48 KiB
(authoring-set hard cap 64 KiB / 600 lines), zero new modules, dependencies, always-load bytes, or model
calls in checks. Observation window: the
next session where the plugin's tools are discoverable, or 14 days, whichever first.

**Authority:** Plan-only at 0.1.0. On 2026-12-16 the operator issued an explicit IMPLEMENT instruction;
at 0.2.0 it covers only the plan's unblocked deltas: G2/G3 registration in the sibling `whatsapp-registry`
lane (E8), the predecessor V4 webhook recheck evidence (E6), and a local zero-external-I/O E2E rehearsal
(E9). It grants no merge, deployment, provider, or send authority; P3/P4 remain fail-closed on G1 per
ADR-2. Any further implementation requires explicit scope authorization per the native feature
inspiration default (`guides/PRD-TAD-ADR-MVP-GTM.md#native-feature-inspiration-default`).
At 0.2.1 the record adds the post-merge G1 recheck (E10) and refreshes the merge state: both lanes
merged on 2026-12-16 under the operator's explicit END instruction (PR #915 → `561e5ee0`, PR #914 →
`7c840a79`), separate from this plan's authority. No deployment, provider, or send authority is added.
At 0.2.2: live-E2E receive-leg rehearsal (E11) + host-binding placement state (operator chose live Meta
E2E); no live run/send/provider/deployment authority added.
At 0.2.3: post-reinstall G1 recheck and live QR-pairing receipt (E12) under the full-live-integration
instruction; no send/provider/deployment authority added; authorization request pending.
At 0.2.4: stale-ref cleanup receipt (E13) and per-send grant; binding placement and $0 proof pending
(Meta test-number setup chosen).
At 0.2.5: KIV browser-guided Meta setup + $0 send instruction; bindings re-verified absent.

Shared-skill disposition: no-change — E11–E13 receipts only; no portable skill changes.

**DIR-WA-01** — Context: the predecessor plan records local runtime proof for the WhatsApp Cloud connector
while the host plugin surface is unverified and no fleet ownership join exists for the integration.
Intent: one operator can trace a WhatsApp delivery route to exactly one owner per capability with a
verified-or-gap contract. Directive: author the joined integration record, resolve ownership in the
existing fleet registry, and record the plugin discovery receipt without inventing a schema.
Role/Subject: Integration Engineering. Action: specify the cross-repository integration join.
Outcome: one reviewable record with criterion-to-owner-to-check joins and explicit gaps.
Verb/Object: specify / the integration join. This prose consumes the shared CID/RAO/SVO fields.

## PRD

### Problem, personas, and pain-point mapping

Target operator: a solo stack maintainer who wants task results delivered to an existing WhatsApp chat.
Target developer: a host/runtime owner binding credentials and channel authority. Beneficiary: downstream
MCP clients reusing one safe send path. Pain evidence is a technical observation, not buyer evidence;
the pain label is `unvalidated` and the Must tier carries a bounded learning hypothesis.

**P-01 (fixed form).** Pain point: two unjoined WhatsApp surfaces force the operator to choose between a
host plugin with an unverified contract and a Gateway connector with no host delivery route. Hook: task
results reach the operator's own WhatsApp chat. Break: without an ownership join and a verified contract,
each new integration duplicates send logic and risks credential leakage into callers. Fix: one fleet
owner per capability plus a verified-or-gap contract mapping onto existing Gateway tools. Close: the
operator traces one delivery route end-to-end with a receipt and no second implementation.
Min-time-resource-max-value note: reuse the Gateway connector and shared MCP registry (Division of Work
rows below); the only new delta is the ownership join and contract mapping — no new runtime.

### User journey stage

Discovery → deliberate confirmation → delivery → receipt/readback. This record addresses discovery and
the confirmation contract; delivery and readback stay with the predecessor's guarded call path.

### Features, stories, and acceptance

| ID | Tier | User story | Acceptance intent |
|---|---|---|---|
| F1 | Must | As a maintainer, I want one resolved owner for each WhatsApp capability so no competing implementation is admitted | Fleet discovery resolves the connector owner; the integration join is recorded against the existing registry, not a second register |
| F2 | Must | As an integration owner, I want the host plugin contract grounded so mapping never rests on an assumed schema | A discovery receipt records the verified tool schema, or an explicit fail-closed gap with a recheck trigger |
| F3 | Should | As an operator, I want a mapped outbound delivery route so a confirmed host delivery reuses the guarded Gateway call | Design maps host delivery commit onto `gateway.whatsapp_cloud.call` with `confirmSend=true`; implementation awaits authorization |
| F4 | Should | As a host owner, I want an inbound routing design so verified webhook events can reach a host session | Design consumes the existing webhook projection; persistence, eligibility, idempotency and retention remain predecessor blockers |
| F5 | Won't (this increment) | — | Message persistence/store, template lifecycle, generic cross-provider normalization, phone-number onboarding (predecessor non-goals retained) |

| VCC | Condition | Stated check | Constraint / current state |
|---|---|---|---|
| VCC-1 | One owner per WhatsApp capability resolves through the existing fleet registry; no competing registration is introduced | `node bin/agentic-os-fleet.mjs --discover --query=whatsapp` plus `node --test __tests__/fleet.test.mjs` | Satisfied at registry-lane candidate `cf33e7ad` (E8): discovery total 2, both owned by `agentic-gateway`; fleet tests 31/31; protected merge pending |
| VCC-2 | The plugin contract is recorded as verified schema or explicit gap; no invented tool names or arguments appear in the mapping | Session MCP discovery receipt (E1) reviewed against the mapping table; recheck receipts E7/E10/E12 | Fail-closed: zero discovered tools at 0.1.0 and 2026-12-16; E10/E12 (2027-01-02): two app-only settings tools, no messaging contract ⇒ G1 open, mapping rows `unverified` |
| VCC-3 | Every mapped route names an exact existing Gateway export or MCP tool at the inspected revision | Source inspection receipt (E3) against `connectors/whatsapp-cloud.mjs`, `connectors/whatsapp-webhook.mjs`, `mcp/tools-messaging.mjs` at `d5bf08c7` | No new interface is specified as implemented; F3/F4 are design-only |
| VCC-4 | This record passes the owner's document and diagram checks at the lane candidate | `npm run docs:check`; `node scripts/check-diagram-canvas-render.mjs` (website owner) with projected counts recorded | Zero model calls; counts in the Diagram Register |

### Success metrics

| Metric | Baseline | Target | Timeline |
|---|---|---|---|
| Readiness rung (local / delivered) | undocumented / undocumented | spec-complete / undocumented | this increment |
| Time-to-value (TTV steps) | est. 3 (discover → resolve owner → read join) | ≤ 3 steps | next plugin-bound session |
| Time-to-value (TTV elapsed) | est. ≤ 10 min from prepared checkout | ≤ 10 min | validated before Phase 3 sign-off; unmeasured now |
| Token cost / month | 0 (deterministic checks) | $0 | continuous |
| Monthly TCO | $0 local Node runtime | $0 | continuous |
| ROI Score | — | unmeasured | after pilot |

### MoSCoW and min-viable scope

Must: F1, F2 (ROI unmeasured; ranked first because they close the observed duplication/ambiguity risk at
near-zero cost against built capability). Should: F3, F4 design rows (depend on G1 closure and explicit
implementation authorization). Won't: F5. Min-viable scope: this joined record with the discovery
receipt, ownership resolution, verified-or-gap mapping, and named next delta; the 0.2.0 IMPLEMENT delta
adds only the sibling-lane registry registration (E8) and local rehearsal evidence (E6, E9) — no
runtime code changes.

### Out of scope

Live Meta calls or sends; Cloudflare deployment (predecessor G1–G3); plugin installation, enablement or
configuration changes; any second messaging registry, store, or normalization layer; demand claims.

### Dependencies

Predecessor plan at its exact revision; Gateway shared MCP registry and Tier gating; host plugin runtime
(authority stays with the host); fleet registry and checker; website authoring set at the pinned revision.

### Ecosystem outcome and evidence

Operator job: deliver one task result to an owned chat with a receipt. Value exchanged: reduced integration
duplication (hypothesis; unmeasured). One measurable outcome: a plugin-bound session resolves the contract
table with zero `unverified` rows, or records why not, within the observation window. Joins the TAD
Ecosystem Contract at this revision. Reuse outcome: baseline integration time is unmeasured; target is one
discovery pass instead of per-product re-inspection; savings stay unmeasured until observed.

### Open questions

G1 plugin tool schema and credential/quota model; whether the host plugin and the Cloud connector target
the same WhatsApp business number or distinct channels. Resolved at 0.2.0: predecessor V4 webhook recheck
status at HEAD (passed, E6). Open at 0.2.5: binding placement, Meta webhook subscription, $0 send path (E11/E13); per-send authority granted (E13).

## TAD

### Overview

**From a host delivery intent to a guarded provider request**: host channel plugin → contract mapping
(this record) → Gateway shared MCP registry → WhatsApp Cloud connector → provider API, with credentials
host-owned and every send explicitly confirmed.

### Journey → system mapping (five flow types)

| Journey stage | Workflow | Data flow | Orchestration/Harness | Topology node(s) | Component owner |
|---|---|---|---|---|---|
| Discovery | Diagram WA-W1 | N/A: no payload moves at discovery | N/A: deterministic discovery, no model calls | host_plugin, fleet_registry | fleet checker (OS) |
| Confirmation | Diagram WA-W1 | Diagram WA-D1 | N/A: deterministic gating (`confirmSend`, Tier 2) | gateway_mcp, wa_connector | `mcp/tools-messaging.mjs` |
| Delivery (design, F3) | Diagram WA-W1 | Diagram WA-D1 | N/A: single bounded call, no agentic loop | wa_connector, provider_api | `connectors/whatsapp-cloud.mjs` |
| Inbound (design, F4) | N/A: no host workflow yet authorized | Diagram WA-D1 | N/A: deterministic verification | wa_webhook, gateway_http | `connectors/whatsapp-webhook.mjs` |
| Receipt/readback | Diagram WA-W1 | N/A: receipt stays in predecessor evidence | N/A | host_plugin | predecessor plan |

### Topology

**Version**: 1 — 2026-12-16. **Boundaries**: host trust zone (plugin credentials, host grants), Gateway
zone (host-bound secrets, local/edge runtime), provider zone (external API; no local authority).

| Node | Role | Type | Lane | Connects to | Connection type | Data residency |
|---|---|---|---|---|---|---|
| host_plugin | Gateway (host delivery) | Host MCP server | Delivery (host-owned) | gateway_mcp | Async tool call (mapped, unverified) | Host device |
| fleet_registry | Store (ownership) | JSON catalog + checker | Authoring | host_plugin, gateway_mcp | Sync read | Local |
| gateway_mcp | Router | MCP registry | Authoring→Mirror | wa_connector | Sync in-process | Local/edge |
| wa_connector | Producer | Connector module | Authoring→Mirror | provider_api | Sync HTTPS (guarded) | Local/edge |
| wa_webhook | Consumer | Verifier module | Authoring→Mirror | gateway_http | Sync in-process | Local/edge |
| gateway_http | Gateway | HTTP surface | Mirror→Delivery (closed) | wa_webhook | Sync HTTP | Edge |
| provider_api | Provider | External API | External | — | Sync HTTPS | Provider cloud |

**Diagram WA-T1** · Class: topology · Notation: flowchart TB · Surface: 2d canvas · Version: 1 — 2026-12-16
**Caption:** Credentials stay host- or Gateway-owned; the dashed mapping is design-only until G1 closes.

```mermaid
flowchart TB
  subgraph host_zone["Host trust zone · device"]
    host_plugin["Host channel plugin<br/>gateway · host MCP server"]
  end
  subgraph gateway_zone["Gateway zone · local/edge"]
    fleet_registry["Fleet registry<br/>store · ownership"]
    gateway_mcp["Shared MCP registry<br/>router · Tier gating"]
    wa_connector["WhatsApp Cloud connector<br/>producer · guarded call"]
    wa_webhook["Webhook verifier<br/>consumer · HMAC + challenge"]
    gateway_http["HTTP surface<br/>gateway · /webhooks path"]
  end
  subgraph provider_zone["Provider zone · external cloud"]
    provider_api["WhatsApp Cloud API<br/>provider · external"]
  end
  host_plugin -.->|"mapped delivery (unverified)"| gateway_mcp
  fleet_registry -->|"owner resolution"| host_plugin
  gateway_mcp -->|"Tier 2 + confirmSend"| wa_connector
  wa_connector -->|"HTTPS, host-bound secret"| provider_api
  provider_api -->|"signed events"| gateway_http
  gateway_http -->|"raw bytes"| wa_webhook
```

**Diagram WA-W1** · Class: user workflow · Notation: flowchart LR · Surface: 2d canvas · Version: 1 — 2026-12-16
**Caption:** Discovery and confirmation precede any guarded delivery; a gap stops the mapped route.

```mermaid
flowchart LR
  discover["Operator discovers plugin tools"]
  resolve["Maintainer resolves fleet owner"]
  contract["Integration owner reads verified-or-gap mapping"]
  confirm["Operator confirms delivery"]
  deliver["Gateway guarded call (design)"]
  receipt["Operator reads receipt"]
  discover -->|"schema or gap"| resolve
  resolve -->|"one owner"| contract
  contract -->|"verified only"| confirm
  confirm -->|"confirmSend=true"| deliver
  deliver -->|"projected response"| receipt
```

**Diagram WA-D1** · Class: data flow · Notation: flowchart TB · Surface: 2d canvas · Version: 1 — 2026-12-16
**Caption:** Outbound arguments never carry secrets; inbound payloads project only after signature checks.

```mermaid
flowchart TB
  intent["Delivery intent<br/>text + destination ref"]
  args["Typed tool arguments<br/>no secret material"]
  request["Built Graph request<br/>host-bound identifiers"]
  response["Projected response<br/>bounded fields"]
  event["Signed webhook event<br/>raw bytes"]
  projection["Projected inbound payload<br/>post-verification only"]
  intent -->|"mapping (unverified)"| args
  args -->|"build_request"| request
  request -->|"guarded call"| response
  event -->|"HMAC verify"| projection
```

### Orchestration/Harness flows

N/A for this increment: every mapped component is deterministic (schema validation, HMAC verification,
request building); no AI pipeline, model call, or agentic loop is introduced. Any future AI-assisted
routing must add a harness row with typed input/output, cost log, fallback, max iterations and a
circuit-breaker before admission.

### Component specifications (reuse-or-new)

| Component | Responsibility (SVO) | Owner at inspected revision | Decision | VCC join |
|---|---|---|---|---|
| WhatsApp Cloud connector | Connector builds and projects guarded Graph requests | `agentic-gateway@d5bf08c7:connectors/whatsapp-cloud.mjs` (`describeWhatsAppCloudTool`:121, `admitWhatsAppCloudTool`:135, `buildWhatsAppCloudRequest`:200, `projectWhatsAppCloudResponse`:252, `callWhatsAppCloudTool`:310) | Reuse unchanged | VCC-3 |
| Webhook verifier | Verifier validates challenge and raw-body HMAC before projection | `agentic-gateway@d5bf08c7:connectors/whatsapp-webhook.mjs` (`verifyWhatsAppWebhookChallenge`:31, `verifyWhatsAppWebhookSignature`:38, `projectWhatsAppWebhookPayload`:52, `readWhatsAppWebhook`:132) | Reuse unchanged; predecessor V4 recheck passed at HEAD (E6) | VCC-3 |
| Shared MCP registry | Registry exposes Tier 1 describe/build and Tier 2 call with send confirmation | `agentic-gateway@d5bf08c7:mcp/tools-messaging.mjs`:26–40, 73–89 (`confirmSend` guard :86–87) | Reuse unchanged | VCC-3 |
| HTTP webhook surface | Server serves `/webhooks/whatsapp-cloud` with a 262,144-byte cap | `agentic-gateway@d5bf08c7:tools/gateway-http.mjs` | Reuse unchanged | VCC-3 |
| Fleet registry | Registry resolves one owner per capability | `agentic-os` lane `whatsapp-registry`@`cf33e7ad`: `catalog/fleet-ownership.json`, `bin/agentic-os-fleet.mjs` | Extended in the sibling registry lane under the IMPLEMENT instruction: two rows (`whatsapp-cloud-connector`, `whatsapp-webhook-verification`), one owner (E8) | VCC-1 |
| Host channel plugin | Plugin delivers host task results to bound chats | `whatsapp-channel@qoder-marketplace` (host-owned; schema unverified, G1) | Contract-only mapping; no fork, no vendoring | VCC-2 |
| This record | Record joins the integration criterion to owners and checks | `agentic-os` lane `whatsapp-connector` | New (plan-only) | VCC-4 |

### Integration contracts

**Interface**: Gateway MCP tools | **Protocol**: MCP stdio / stateless Streamable HTTP | **Format**: JSON | **Errors**: typed refusal (Tier gate, missing `confirmSend`, missing host binding).
**Interface**: host plugin delivery | **Protocol**: host MCP (reference implementation precedent: the Feishu channel's `prepare → commit → status` lifecycle with opaque `delivery_id` and staged files, inspected 2026-12-16) | **Format**: JSON | **Errors**: fail-closed gap until G1 closes; no assumed schema is normative.

### Ecosystem contract

| Participant / job | Value exchange / payer | Native owner / exact revision | Interface / authority | Current evidence / gap | Cost, privacy, exit |
|---|---|---|---|---|---|
| Operator / deliver result | reduced duplication / none (internal) | this record @0.2.5 | host grants; explicit confirmation | E1–E3, E6–E13; G1 | $0; no payload persistence; exit = disable mapping |
| Host plugin / channel transport | delivery reach / host-owned | host plugin (unverified) | host MCP server gate | E1 gap | unknown quota blocks live use; credentials host-side |
| Gateway / guarded provider call | safe reuse / none | predecessor @1.1.0 at `d5bf08c7` | Tier 2 + `confirmSend`; host-bound secrets | predecessor E1–E4 (subject: its revision) | $0 local; provider cost unproven ⇒ no live send |
| Provider / message transport | external delivery / operator | external API | operator-owned business account | absent (predecessor G2) | provider pricing unknown; exit = revoke token |

**Developer path**: discovery (fleet + MCP) → local rehearsal (offline build) → authenticated invocation
(host-bound, authorized) → events (verified webhook) → reconciliation (predecessor receipts) → support
(owner review) → retirement (pin revert). **Invocation join**: existing Gateway MCP registry and
`catalog/invocation.json` routes; no new `/`, `#`, `@` route is minted here. **Dependency order**:
predecessor connector → shared registry → this mapping → host adapter (future); acyclic, distinct from
runtime request/reply. **External seams**: provider cost/license unproven; zero-spend fallback is the
offline describe/build path; exit is pin revert with no persisted data.

### Shared utility and invocation reuse

| Capability / pain-VCC | Source export / exact revision / consumers | Decision / smallest delta | Runtime boundary | Acceptance check / retention |
|---|---|---|---|---|
| WhatsApp request building / VCC-3 | `agentic-gateway/connectors/whatsapp-cloud` at `d5bf08c7`; exported via `package.json`:102–109; consumers: Gateway MCP registry | Reuse; no extraction (one consumer today) | Pure module + host-bound fetch | Predecessor `test/whatsapp-cloud.test.mjs`; retain |
| Webhook verification / VCC-3 | `agentic-gateway/connectors/whatsapp-webhook` at `d5bf08c7` | Reuse | Pure verification over raw bytes | Predecessor `test/whatsapp-webhook.test.mjs`; V4 recheck |
| Channel delivery lifecycle / VCC-2 | Host plugin (reference implementation: Feishu `deliver_result` prepare/commit/status inspected 2026-12-16) | Contract-only mapping after G1 verification; no second delivery store | Host transport; effect boundary stays host-gated | Discovery receipt; gap recorded |

| Invocation Register join | Surface and actual name | Input/output contract / dispatch owner | Mode / principal and effect boundary | Conformance evidence / unsupported reason |
|---|---|---|---|---|
| Gateway MCP Tier 1 | `gateway.whatsapp_cloud.describe`, `gateway.whatsapp_cloud.build_request` | Typed tool enum + args / `mcp/tools-messaging.mjs` | Read-only, zero-token, offline | Predecessor E2 at its revision; rechecked at HEAD (E6) and rehearsed over MCP HTTP (E9) |
| Gateway MCP Tier 2 | `gateway.whatsapp_cloud.call` | Typed args + `confirmSend` / same owner | Effectful; host-bound secrets + explicit confirmation | Predecessor E2; guard and stubbed dispatch rehearsed (E9); live send unauthorized here |
| Host plugin binding | `whatsapp-channel:whatsapp` MCP server (host `@` binding) | Unverified (G1) | Host-gated; no effect authority from this record | E1/E7: zero model-facing tools 2026-12-16; E10/E12: two app-only settings tools (`configure`, `manage`), configuration-only bridge; host QR delivery live, no send surface |
| HTTP webhook | `/webhooks/whatsapp-cloud` | Challenge GET + signed POST / `tools/gateway-http.mjs` | Read-only projection; no persistence | Predecessor E1/E3; V4 recheck passed (E6); signed delivery rehearsed (E9) |

**Compatibility cases**: invalid tool enum refused; missing `confirmSend` refused for write tools;
missing secret/signature refused before projection; oversized webhook body refused at the byte cap.
**Migration and recovery**: no code migration in this increment; rollback is a reviewed revert of this
record; no persisted data exists. **Budgets**: zero always-load delta; this file ≤48 KiB / 600 lines; zero new modules.

### Value-moving flow and policy evidence

Not applicable: no funds, assets, or settlement move through this capability; message delivery is an
effect gated by host confirmation and provider authority, not a value transfer. Reviewer: Integration
Engineering. The predecessor's send guard and $0 policy evidence remain the enforcement owner.

### Quality attributes

| Attribute | Scenario | Pattern | Validation |
|---|---|---|---|
| Security | Secret leakage into callers or fixtures | Host-bound identifiers; arguments never carry secrets | Predecessor tests; source review |
| Reliability | Unverified plugin schema drives a wrong mapping | Fail-closed gap; verified-or-gap table | VCC-2 review |
| Observability | Delivery without receipt | Predecessor projected response + host delivery status | Receipt readback (design) |
| Token cost | Any mapped route | Deterministic checks; zero model calls | $0 cost log |
| Offline behaviour | Provider or plugin unreachable | Offline describe/build remains usable | Predecessor V1 |
| TCO | 12-month spend | $0 local Node; edge deploy closed pending predecessor G1 | Monthly cost audit; ADR-1 |
| Device reach | Operator on mobile | Host chat client is the mobile surface; no new UI | N/A this increment (no UI) |

### Deployment strategy

None this increment. Source release follows START → LAND → END with protected review; any Cloudflare
delivery remains the predecessor's closed, guarded workflow. Rollback: reviewed revert of this record.

### Diagram Register

| Diagram | Class | Notation | Surface | Projects | Nodes | Edges | Clusters | Version |
|---|---|---|---|---|---|---|---|---|
| WA-T1 | topology | flowchart TB | 2d canvas | yes | 8 | 6 | 3 | 1 |
| WA-W1 | user workflow | flowchart LR | 2d canvas | yes | 7 | 5 | 0 | 1 |
| WA-D1 | data flow | flowchart TB | 2d canvas | yes | 6 | 4 | 0 | 1 |

### Component Inventory

| Layer | Component | File / Module | Local rung | Delivered rung |
|---|---|---|---|---|
| Integration spec | this record | `guides/prd-tad-adr-mvp-gtm-whatsapp-connector.md` | spec-complete | undocumented |
| Connector | WhatsApp Cloud | `agentic-gateway:connectors/whatsapp-cloud.mjs` | not runtime-ready here (predecessor E1–E4 at its revision) | undocumented |
| Connector | Webhook verifier | `agentic-gateway:connectors/whatsapp-webhook.mjs` | not runtime-ready here (predecessor V4 recheck passed at HEAD, E6) | undocumented |
| Registry | Shared MCP tools | `agentic-gateway:mcp/tools-messaging.mjs` | not runtime-ready here (predecessor E2 at its revision) | undocumented |
| Host transport | channel plugin | host-owned | undocumented (G1) | undocumented |

### Deploy Boundary Register

| Boundary | From lane | To lane | Evidence Reference | Operator instruction | Rollback statement | State |
|---|---|---|---|---|---|---|
| Source release | Authoring | Mirror | lane checks (E4) + protected review | none yet | reviewed revert of this record | closed |
| Worker delivery | Mirror | Delivery | predecessor G1–G3 open | none | predecessor rollback target | closed |
| Host plugin enablement | Host config | Delivery | G1 open; host authority absent | none | disable plugin binding | closed |
| Live provider send | Any | External | predecessor G2; $0/quota proof absent | none | revoke token | closed |

## ADR

### ADR-1: Reuse the existing Gateway connector and shared MCP registry; add no WhatsApp-specific runtime

**Status**: Accepted · **Date**: 2026-12-16

**Context:** The host plugin and the Gateway connector could each grow a full send path, duplicating
credentials handling, confirmation gating and response projection.

**Decision:** The integration is a contract-only mapping onto the existing connector and registry
(predecessor ADR-1 remains binding for the registry choice).

**Alternatives considered:**
1. New plugin-side WhatsApp runtime: fastest local demo; duplicates the owner, forks credential boundaries. Rejected (`duplicate-owner`).
2. Direct provider calls from the host: removes one hop; leaks secrets into callers and bypasses Tier gating. Rejected.
3. FOSS alternative — unofficial Web-protocol libraries (e.g. Baileys-class, MIT): no provider account needed; unofficial protocol, ban/ToS risk, session persistence burden, no business template support. Rejected for this capability; revisit only if the official path is proven unavailable and a risk ADR passes.

**Rationale:** Near-built reuse closes the observed duplication risk at zero new runtime cost; the
predecessor already proves the guarded path locally.

**Reuse compatibility decision:** direct owner reuse via public exports (`package.json`:102–109); no
extraction (one consumer); no differing semantics introduced; rollback is pin revert.

**TCO Impact:**

| Dimension | Chosen: reuse, local Node | FOSS alt: unofficial Web lib, self-hosted | Delta / 12 months |
|---|---|---|---|
| Infra cost | $0 | $0 + always-on session host | +$0 known; host uptime unpriced |
| Egress cost | $0 local | unknown | unknown |
| Token cost | $0 | $0 | $0 |
| Ops burden | Low | High (session repair, ban risk) | — |
| Vendor risk | Medium (official API policy) | High (unofficial protocol) | — |

**Consequences:** Positive — one owner, inherited guards, $0. Negative — host delivery waits on G1 and
provider authority. Neutral — provider naming stays inside reference-implementation scope.

### ADR-2: Fail-closed contract grounding for the host plugin

**Status**: Accepted · **Date**: 2026-12-16

**Context:** Session discovery returned zero tools for the declared plugin MCP server (E1). Assuming a
Feishu-equivalent schema would be an `unproven-claim`. A post-merge recheck (E10) confirmed the
installed bundle exposes only two app-only settings tools (`configure`, `manage`) and no messaging
contract; E12 reconfirms this after reinstall; the decision stands.

**Decision:** Record the surface as gap G1; mark every dependent mapping row `unverified`; proceed with
disjoint specification work; recheck when a plugin-bound session exposes tools.

**Alternatives considered:**
1. Assume the Feishu-equivalent prepare/commit/status schema: fast; unverified and likely wrong in detail. Rejected.
2. Block the whole record until the plugin is verified: safe; stalls disjoint, zero-cost ownership work. Rejected.
3. FOSS alternative — self-hosted MCP bridge with a hand-written schema: full control; invents the very contract that must be discovered. Rejected.

**Consequences:** Positive — no invented API, honest readiness. Negative — F3/F4 cannot advance past
design until G1 closes. Revisit trigger: tool discovery succeeds, or 14 days elapse (stop/re-scope).

### ADR-3: Lifecycle record placement in OS; product plan stays with Gateway

**Status**: Accepted · **Date**: 2026-12-16

**Context:** Two editable WhatsApp plans would compete (`duplicate-owner`).

**Decision:** This cross-repository integration/lifecycle record lives in `agentic-os/guides/` per the
placement rule; the product plan remains `agentic-gateway/docs/prd-tad-adr-mvp-gtm-agentic-gateway-whatsapp-cloud.md`
at its own continuity ID. This record consumes it by exact revision and restates none of its criteria.

**Alternatives considered:** extend the Gateway product plan (rejected: mixes host-lifecycle scope into a
product owner); a new shared registry document (rejected: second register). **Consequences:** one
editable owner per concern; the registry pin refresh (a2ceec48 → current) stays a registry-owner action.

## MVP

**Projects**: PRD F1/F2 (Must) · TAD reuse rows and invocation join · ADR-1/2/3 at `whatsapp-connector-integration@0.2.5`.

| Feature | VCC | Evidence Reference | Local rung | Delivered rung |
|---|---|---|---|---|
| F1 ownership resolution | VCC-1 | E8: two registry rows at lane candidate `cf33e7ad`; discovery total 2, one owner; fleet tests 31/31 | dev-proven (registry lane merged as PR #915, `561e5ee0`) | undocumented |
| F2 contract grounding | VCC-2 | E1 discovery + E7/E10/E12 rechecks (no model-facing messaging tools ⇒ gap G1 stays open, no invented schema) | spec-complete | undocumented |
| Record integrity | VCC-3, VCC-4 | E3, E4, E5 (checks at the lane candidate); E6/E9 rehearsal evidence | spec-complete | undocumented |

**Demo Skeleton** (budget 120 s): Hook 15 s — "send this result to my WhatsApp" meets two unjoined
surfaces. Probe 25 s — run plugin discovery and fleet owner query live. Reveal 30 s — VCC-2: the
verified-or-gap contract table with zero invented fields. [domain action] 35 s — resolve the capability
owner through fleet discovery and open the joined mapping. Close 15 s — name the next authorized delta
and its recheck trigger. Sum 120 s ≤ budget.

**Domain-Object Rubric**: domain object is the connector integration join (not a chat product). Current
contiguous level: L1 (specified, grounded). Next unpassed: L2 — blocker: G1 verified plugin contract.

**Min-viable scope**: this record + receipts. **Won't (this increment)**: F5, any runtime code delta,
deployment, live send. The registry edit authorized by the 2026-12-16 IMPLEMENT instruction executes in
the sibling `whatsapp-registry` lane (E8), not here.

### Roadmap

**Owner and join**: one product-owned roadmap at `whatsapp-connector-integration@0.2.5`; the predecessor
roadmap stays with its plan; portfolio views reference both by continuity ID.

| Phase / outcome | Pain evidence / rank | Reuse / new delta / owner | Prerequisite / exit VCC | Bounds / wait condition | Stop, recovery / next check |
|---|---|---|---|---|---|
| P1 joined spec (this) | technical observation / 1 (nearest built) | predecessor plan + fleet registry / this record / Integration Engineering | none / VCC-1–4 | 30 active min, ≤48 KiB, 0 modules, $0 | stop if checks fail twice; reviewed revert. 0.2.0 adds IMPLEMENT evidence E6–E9; G2/G3 executed in lane `whatsapp-registry`; 0.2.1 records the post-merge G1 recheck (E10) and confirmed merges |
| P2 plugin contract verified | same / 2 | E1 receipt / verified schema rows / Integration Engineering | plugin-bound session (external wait; unblock: tools discoverable; recheck: session start or 14 days) / VCC-2 with zero unverified rows | 20 active min, $0 | re-scope or drop F3 if no surface by day 14 |
| P3 outbound mapping implementation | hypothesis / 3 | connector + registry / smallest adapter delta / Gateway owner | P2 + explicit implementation authorization + predecessor send authority / new VCC at successor revision | caps set at authorization; $0 hard cap | revert pin; no live send without provider $0/quota proof |
| P4 inbound routing | hypothesis / 4 | webhook projection / routing delta / Gateway + host owners | P3 + eligibility, idempotency, retention, $0 evidence (predecessor boundary) / new VCC | caps at authorization | stop on any persistence requirement without retention authority |

**Reuse rollout**: no extraction; consumer pins unchanged this increment. **Deferred ideas**: F5 rows —
reason: predecessor non-goals; dependency: retention/eligibility authority; owner: Gateway; revisit:
operator demand evidence. **Milestones**: documentation (this record), local proof (predecessor E1–E4 at
its revision), source release (lane END), deployment (closed), first collection (none), repeat demand
(none) — each links its own evidence; none is blended.

## GTM

**Projects**: MVP slice · pain P-01 (`unvalidated`) · WTP evidence: none at `whatsapp-connector-integration@0.2.5`.

| Stream | Segment exists now | Distance to first dollar | Mechanism | Demand | Collected revenue |
|---|---|---|---|---|---|
| S1 internal integration reuse | yes (stack maintainers) | far — no priced offer | no | no | none |
| S2 assisted connector setup for external operators | hypothesis | farther — needs P2/P3 proof | no | no | none |

**Monetization deferral (explicit):** this is an internal $0 increment; no stream is pursued before a
priced offer and an observed buyer. Ranking rationale: S1 precedes S2 because the segment exists now and
the capability is nearest built; no demand is claimed.

**Learn loop**: completed outcome (contract verified or gap re-scoped) → successor Context under the
enrolled workspace todo contract; no backward edit of this accepted revision. **Learning records**:
hypothesis H-01 "operators with the host plugin want one guarded WhatsApp delivery route" — experiment:
P2 discovery plus one operator walkthrough; threshold: zero unverified mapping rows and one completed
receipt; window: 14 days. **Execution-integrity VCCs**: VCC-2 (receipt before observation) and VCC-4
(checks at candidate). **Ecosystem dependency**: TAD ecosystem rows and P-01 at this revision.
**Reuse outcome measurement**: before/after integration time unmeasured; observation starts at P2.
**Roadmap join**: P2 exit feeds continue/pivot/stop; no second roadmap.

## Coverage and decision record

**Join**: `whatsapp-connector-integration@0.2.5` · **As of**: 2027-01-02 · **Owner**: Integration Engineering
**0**: grounded opportunity (two unjoined surfaces, verified connector, unverified plugin) + unknowns (G1, demand, provider cost).
**1**: one reviewable integration join with verified-or-gap contract and named next delta; scope: this record; window: 14 days.

| ID | Disposition | Source section@revision | Evidence / gap | Owner | Next check / trigger |
|---|---|---|---|---|---|
| C01 | covered | PRD@0.2.5 | P-01 fixed form; pain `unvalidated`, hypothesis bounded | Product | buyer evidence at P2 walkthrough |
| C02 | deferred | GTM@0.2.5 | no market sizing; internal increment first | Product | revisit after P2 outcome |
| C03 | covered | ADR-1@0.2.5 | alternatives incl. FOSS; do-nothing = manual dual surfaces | Integration Engineering | revisit on provider policy change |
| C04 | covered | PRD/TAD@0.2.5 | journey stages, Must stories, VCCs; mobile via host chat client | Product | usability at P3 |
| C05 | covered | TAD@0.2.5 | owners, flows, boundaries, acyclic dependency order | Architecture | recheck at HEAD drift |
| C06 | covered | TAD/ADR-2@0.2.5 | secret boundaries, fail-closed gap, $0, no persistence | Engineering | predecessor V4 recheck |
| C07 | covered | ADR-1/2/3@0.2.5 | decisions, alternatives, consequences, recovery | Architecture | revisit triggers stated |
| C08 | covered | MVP@0.2.5 | Must slice with E1–E13 joins; rungs derived | Evaluation | checks at candidate (E4/E5) |
| C09 | deferred | GTM@0.2.5 | no funnel/retention observations | Product | after authorized external pilot |
| C10 | covered | TAD/roadmap@0.2.5 | owner review, closed boundaries, rollback per phase | Release | incident at P3 |
| C11 | covered | ADR-3/ecosystem@0.2.5 | host retains grants; provider ToS and license obligations named | Source owner | at adoption |
| C12 | deferred | GTM@0.2.5 | unit economics unmeasured; $0 known costs only | Finance | after P2 |
| C13 | not-applicable | — | internal zero-spend increment; no capital request · reviewer: Sponsor | Sponsor | on funding decision |
| C14 | covered | Context/roadmap@0.2.5 | START lane registered; plan-only authority; receipts E4 | Release | LAND/END receipts |
| C15 | not-applicable | — | no audience projection requested · reviewer: Product | Product | on audience request |
| C16 | covered | GTM learn loop@0.2.5 | H-01 threshold, 14-day window, successor Context | Product | P2 result |

**Coverage**: 16/16 dispositioned; 11/14 applicable covered; 3 deferred; 2 not applicable.
**Local / delivered readiness**: spec-complete / undocumented for this record — derived from E1–E13, kept
separate from coverage; the F1 registration slice is additionally dev-proven at the registry candidate (E8).

## Evidence

| ID | Evidence | Result |
|---|---|---|
| E1 | Session MCP discovery for `whatsapp-channel:whatsapp` (keyword and server-scoped listing), 2026-12-16 | Zero tools returned; plugin surface recorded as gap G1, fail-closed |
| E2 | Host channel precedent inspection: Feishu `deliver_result` input schema (prepare/commit/status, `delivery_id`, staged files), 2026-12-16 | Verified reference shape for the mapping; not normative for the WhatsApp plugin |
| E3 | Source inspection at `agentic-gateway@d5bf08c7`: connector exports, webhook exports, MCP registration and `confirmSend` guard, package exports; predecessor plan read at same revision | Confirmed; line joins in Component specifications |
| E4 | Lane checks at the candidate: `npm run docs:check` passed (always-load 35.2/36.0 KB, no delta); `fleet --discover --query=whatsapp` → 0 entries (confirms G2), `--query=gateway` → 9 responsibilities (owner `agentic-gateway`); fleet test 31/31; check receipt `outcome: passed`, exit 0, 22 suites + evaluators, 80.7 s, bound to `ed1993556e932da571bf6693d337e4a328f67a07` | Passed as listed; LAND and required CI bind the landed head separately |
| E5 | `DIAGRAM_REGISTER=1 node scripts/check-diagram-canvas-render.mjs` (website owner @0278b16c) against this file | Passed, no findings; 3 projecting diagrams; WA-T1 n=8 e=6 c=3, WA-W1 n=7 e=5 c=0, WA-D1 n=6 e=4 c=0; totals 21/15/3; cost 0 prompt + 0 completion tokens |
| E6 | Predecessor V4 recheck at `agentic-gateway@d5bf08c7` (canonical checkout, read-only): `node --test test/whatsapp-cloud.test.mjs test/whatsapp-webhook.test.mjs test/whatsapp-mcp.test.mjs`, 2026-12-16 | 13/13 pass, 0 fail, 0 skipped, exit 0; checkout verified clean at the same revision afterwards; closes the V4 recheck item of G4 |
| E7 | G1 recheck during the 2026-12-16 IMPLEMENT turn: session MCP discovery (keyword and server-scoped) for `whatsapp-channel:whatsapp` | Zero tools again; G1 stays open, ADR-2 keeps P3/P4 fail-closed; recheck trigger unchanged (plugin-bound session or 2026-12-30) |
| E8 | Lane `whatsapp-registry`@`cf33e7ad4ac67376464814e23472d8c973f2703d` (base `282c9e05`): ownership rows in `catalog/fleet-ownership.json` + `DOCUMENTS.md` pin a2ceec48 → d5bf08c7 (index 1.2.6); `--discover --query=whatsapp` → total 2, one owner `agentic-gateway`; fleet test 31/31 | Closes G2/G3 at the candidate; check receipt `outcome: passed`, exit 0, 112 suites, 0 failures, 304.8 s, bound to `cf33e7ad` (4 first-run timeouts: budget starvation; re-run passed); PR #915 https://github.com/huijoohwee/agentic-os/pull/915 merged 2026-12-16 as `561e5ee0` under explicit operator END |
| E9 | Local E2E rehearsal, 2026-12-16: harness (sha256 `1f83e6dfb1c11511286bf13447cb6032390e21ca04242899505e7374064b8eff`) driving `createGatewayServer` + MCP HTTP at `agentic-gateway@d5bf08c7` vs a loopback Graph stub: 13/13 pass, exit 0 | Send→receipt loop correlated by `wamid`; `confirmSend` refusal, zero dispatch; upstream error fail-closed; challenge + HMAC verified; tampered signature 401; byte cap enforced; loopback-only dispatch (zero external I/O); checkout clean. Scratch only — permanent test awaits a Gateway-owner lane; no runtime rung |
| E10 | Post-merge G1 recheck, 2026-12-16: session MCP discovery (keyword + server-scoped) + `whatsapp-channel@0.0.1` `server.js` ListTools inspection | Session: zero tools (no plugin server in chat). Bundle: two tools — `configure` (empty schema, read-only) and `manage` (status/prepareQr/login/cancel/reconnect/enable/disable/remove/admission/rename/avatar/pairingHistory/reviewPairing) — both `_meta.ui.visibility:["app"]` (settings-UI-only). No messaging tool; personal-account QR pairing via local desktop bridge, not Cloud API. G1 open; ADR-2 P3/P4 fail-closed; recheck trigger unchanged (plugin-bound session or 2026-12-30) |
| E11 | Live-E2E receive-leg rehearsal, 2026-12-16: harness (sha256 `b5228596590f5094451c44a1810e6b003418a8d1d012f9733a894012f38e4133`, /tmp, ephemeral) vs gateway `tools/dev.mjs --port=8787` `/webhooks/whatsapp-cloud`, throwaway credentials, localhost.run SSH tunnel | 6/6 pass: GET challenge correct-token 200 echo, wrong-token refused; POST valid HMAC 200, tampered/missing signature 401; tunnel challenge echo 200. cloudflared quick-tunnel DNS NXDOMAIN — localhost.run used. Five bindings reported set but absent here; no live Meta send or webhook subscription. Scratch only; no runtime rung |
| E12 | Post-reinstall G1 recheck + QR receipt, 2027-01-02: reinstall of `whatsapp-channel@0.0.1` (bundle `58bf98da_whatsapp-0.0.1-new.zip`, op `0c00a309`); new `server.js`/bridge inspection; loopback `status` probe (token never in chat) | Bundle unchanged: two app-only tools (`configure`, `manage`); bridge configuration-only (E10), no send ⇒ G1 open. QR live: bot `3b0336b3614283adcb6bc817` → `6583039979@s.whatsapp.net`, enabled; bridge `phase/sdkState: ready`; welcome + outbound ledger `sent`. Host delivery works; programmable send stays with the Gateway Cloud connector, unauthorized |
| E13 | Cleanup + grant, 2027-01-02: profile opt-in PR #1179 (`1a5bd2b8`), provider fix PR #1182 (`7ab3f809`); 1,074 lane refs in 5 batches, 510 proven integrated | 446 retired with per-effect merged-PR plans/receipts (443 remote, 444 local, 445 tracking); 64 retained (58 never-pushed/no PR, 6 tip beyond merged head). Per-send authority granted for `gateway.whatsapp_cloud.call` + `confirmSend=true`; bindings and $0 proof pending ⇒ P3/P4 fail-closed |

## Readiness, gaps, and next action

**Readiness statement:** locally `spec-complete` for this join only; the connector's runtime rung
belongs to the predecessor at its own revision and is not re-earned here — the E9 rehearsal is local
scratch evidence, not a delivery proof. Delivered remains `undocumented`; no deployment, send, or demand
evidence exists.

| Gap | Missing evidence | Owner | Recheck trigger |
|---|---|---|---|
| G1 plugin contract | Discoverable model-facing messaging tool schemas, credential/quota model | Integration Engineering | plugin-bound session or 2026-12-30; rechecked 2026-12-16 (E7, E10) and 2027-01-02 (E12): app-only tools, configuration-only bridge, no messaging contract; host QR delivery live, no send surface |
| G2 fleet registration | — closed and merged (E8): PR #915 at `561e5ee0` | Lifecycle governance | — merged 2026-12-16 |
| G3 registry pin freshness | — closed and merged in the same registry lane (E8): pin d5bf08c7 | Registry owner | — merged 2026-12-16 |
| G4 predecessor rechecks | V6 remote proof; G1–G3 delivery gaps (V4 recheck now passed, E6) | Gateway owner | predecessor plan's own triggers |

**Next bounded action:** at the next plugin-bound session, rerun discovery (E1 method); if model-facing
messaging tools appear, record the verified schema in a successor revision and request implementation
authorization for the P3 delta. The app-only `configure`/`manage` bundle tools (E10) do not close G1.
Live-E2E track (E11): place the five host bindings where the execution environment loads them
(`~/.zshenv` or a private env file outside any repo; never in chat), then run the harness `--real` mode
(gateway :8787 + localhost.run tunnel), subscribe the Meta dashboard webhook to the printed callback URL,
and choose the $0 send path — free test number with ≤5 verified recipients, or a free-form reply inside a
24-hour service window; billed template sends stay prohibited. One free-path test send then records
provider-$0 evidence and the `wamid` receipt. No live send or deployment occurs under this revision.

**Authorization request (full-live-integration instruction, 2027-01-02):** the plugin has no send
surface (E12); live delivery uses the Cloud path. P3/P4 unblock only when the operator
(1) places the five host bindings here, (2) proves the $0 send path (free test
number ≤5 verified recipients, or 24-hour service-window reply), (3) grants per-send authority for
`gateway.whatsapp_cloud.call` with `confirmSend=true`. Item 3 granted 2027-01-02 (one confirmed dispatch
per send, digest-bound redacted receipt); items 1–2 pending — Meta test-number setup chosen, bindings
absent here (E13). P3/P4 stay fail-closed (ADR-2); host-side QR
delivery to the operator's chat already works.
**KIV (2027-01-02):** operator instruction — browser-guided Meta test-number setup, binding
placement, then the one confirmed $0 send — held pending that session; bindings re-verified absent
(env file, shell, zsh configs, gateway .env).