---
title: "Reference Implementation — Technology Stack and Composition Architecture"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "1.7.0"
date: "2026-12-29"
lang: "en-US"
frontmatter_contract: "required"
owner: "Solo Founder / AI Orchestrator"
local_rung: "dev-proven"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
continuity_id: "TAD-COMPOSE-ARCH-001"
prd_revision: "1.7.0"
tad_revision: "1.7.0"
adr_revision: "1.7.0"
source_input_digest: "sha256:5e646e3afce86c05415c3f2545282603f3e58d77440382c6ab3fb5dc78e39418"
amendment_input_digest: "sha256:4abee8d5d6aafcc71919d95e222b2d3dea6ebd4fe3cd6d115a361d32009b7a7e"
execution_gate: "static-source-observation-authorized"
publication_gate: "per-repository-protected-integration-required"
worktree_id: "device-0232231d4a19--refresh-stack-and-harness-docs"
load_policy: "on-demand"
verification_scope: "static source, public HTTP status and a read-only deployed-Worker list; no composed runtime or payment proof"
topology_input_revision: "de4108f28741a6bfd3468da2781eb86bbd671dca"
techstack_input_revision: "8a0702ddca1fb2c9c88f85657d9dc6d91d05df27"
techstack_input_digest: "sha256:7506b52107a2cd94188f1786ddc20fd17c2afbddd6ff6f1406af8111eda1294e"
agent_id: "claude-code"
guideline_revision: "2.7.0"
guideline_source: "https://github.com/huijoohwee/huijoohwee.github.io/blob/e8d2a10a8d3e5735c43edf350a22523df05fdf91/guidelines/prd-tad-adr-mvp-gtm-guidelines.md"
reviewed_source_revision: "4f8c63eed16184541a5c1793e8615f95f5e88e44"
mvp_revision: "1.7.0"
gtm_revision: "1.7.0"
---

# Reference implementation — Technology Stack and Composition Architecture

Accepted composition pins live in [`catalog/composition-source-lock.json`](../catalog/composition-source-lock.json) and fleet membership in [`catalog/fleet-ownership.json`](../catalog/fleet-ownership.json). [Current state](#current-state) and the [fleet stack](#technology-stack--reference-implementation) are dated snapshots. Other revision-qualified links and grounding tables record historical evidence, not current pins.
Use `composition:runtime:check` with exact owner roots and `agentic-os pin --consumer=<root>` for current observations; refreshing a pin does not refresh historical verification evidence.

This combined PRD/TAD/ADR owns technology selection, composition and workspace topology for the 18 repositories in the fleet registry. The composition criteria and topology evidence below cover the seven repositories they were written for. Product and runtime owners remain independent: this guide observes interfaces and acceptance boundaries and creates no cross-repository controller. Shared semantics and template fields remain owned by [PRD/TAD/ADR Guidelines](../../huijoohwee.github.io/guidelines/prd-tad-adr-mvp-gtm-guidelines.md) and its [Core Templates](../../huijoohwee.github.io/guidelines/prd-tad-adr-mvp-gtm-templates.md). The digests in the frontmatter bind the imported baseline, its amendment and the former website documents; their runtime evidence and permissions are historical and are not renewed here.

## Current state

Observed 2026-12-29 (`ER-STATE-01`). A public response or a deployed Worker proves only that surface, not the composed purchase flow.

| Surface | Observed | Open |
|---|---|---|
| Governed commerce chain | Not deployed. Of the five services in Commerce's production manifest, only `agentic-mcp` exists | `agentic-canvas-os`, which `ACOS_ADMISSION` targets, was removed on 2026-09-16; commerce sandbox, checkout and marketplace Workers are absent, and so is commerce core |
| Commerce storefront | Local-first Worker live at `airvio.co/agentic-commerce-os/` from `75004e805236` (2026-11-29), with live-mode Stripe checkout for one education offer | `/readyz` returns 503 because the separate listing-fulfillment host is unavailable. No paid order was inspected |
| Graph | `airvio.co/agentic-graph/` and its MCP discovery return 200. Last successful release: 2026-10-30 from `f3c7816b2788` | `main` is 548 commits ahead of that release |
| Gateway | Worker live from `30bceb7ae42c` (2026-12-27); `/healthz` and `/readyz` return 200 | Read-only `open-data` profile, no caller authentication, WhatsApp off; `main` is 35 commits ahead |
| Other public routes | Design System has its own Worker (2026-12-25). Sheets, Base, GameXR and `81rv10` return 200 on the shared Pages project | Served revisions were not compared with source. Trading and MSME Launch return 404 on `airvio.co` |
| Composition source lock | `composition:runtime:check` passes at the locked revisions, with `productionRuntimeReady` false: Canvas `c49de34d3dee`, Commerce `2bbf12aaf350`, Graph `29aebbbd3450` ([PR 1107](https://github.com/huijoohwee/agentic-os/pull/1107)) | The check needs those exact revisions. Owner `main` branches have moved on since, so it fails against newer checkouts until the lock is refreshed |

## Opening directive

```yaml
directive_id: "DIR-DOC-PUBLISH-01"
context: "Four runtime/lifecycle owners and three workspace surfaces expose independently governed contracts"
intent: "Document their composition without duplicating capability ownership or inventing runtime proof"
directive: "Bind material claims to exact revisions, preserve provider boundaries, and leave execution closed"
role: "system-architect"
action: "document component composition and selection decisions"
outcome: "one grounded PRD/TAD/ADR with seven owners, topology, decisions, verification conditions, and explicit gaps"
subject: "agent"
verb: "compose"
object: "architecture"
```

## Runtime-source directive

```yaml
directive_id: "DIR-RUNTIME-READY-01"
operator_request: "IMPLEMENT production runtime ready"
context: "At agentic-os 99dd3d18, agentic-canvas-os 3c597227, agentic-graph 9ba90b95, and agentic-commerce-os d5323bc3, provider joins were absent or unverified; Commerce admission v1 could not bind its authorized full intent to the four-field provider effect"
intent: "Reach production-verifiable composition through the smallest owner-published contracts without duplicating admission, discovery, money movement, settlement, or marketplace state"
directive: "Implement admission provider v3 and the three evidence-bound provider adapters in independent owner lanes, bind their exact source artifacts without executing sibling code, and keep promotion closed until exact authenticated release inputs exist"
role: "solo-founder-ai-orchestrator"
action: "coordinate owner-scoped runtime implementation and independent verification"
outcome: "exact reviewable source candidates bind the intended joins while owner behavior, release, and paid-runtime VCCs remain separately evidenced and fail closed"
subject: "agent"
verb: "implement"
object: "production-runtime-composition"
```

<a id="feature-governed-commerce-composition-and-workspace-topology"></a>

## PRD: governed commerce composition and workspace topology

### Problem Statement, Personas and User Journey Stage
A solo maintainer needs one source map during development and release; duplicate topology documents already disagree on routes and deployment ownership. The buyer journey remains discovery to receipt.

### User Stories
As a maintainer, I want one inspectable owner per capability so that I can select the smallest safe change. As a buyer, I want a confirmed purchase and replay-safe receipt so that retrying cannot charge me twice.

### Acceptance Criteria
Given the seven source revisions, when a maintainer follows the composition map, then commands, routes and owners resolve and historical, intended and deployed states remain distinct (`AC-TOPOLOGY-01`). Verify this with `VCC-TOPOLOGY-01`; runtime acceptance remains in the cross-repository criteria below.

### MoSCoW Priority, Min-Viable Scope and Dependencies
Must: consolidate existing documentation and repair live references, reusing owner code and validators. Should: reconcile deployment-owner policy at its owners; prerequisite: actual provider configuration. Out of scope: runtime changes, product mirror migration, payment, deployment or new dependencies. Documentation integration and exact clean lane cleanup are authorized when required checks pass. Open question: the exact GameXR artifact admission into the Graph release remains unproved below. ROI score and monthly operating TCO are unmeasured; no demand or financial return is inferred.

### Pain-Point-to-Feature Mapping (runtime target; demand unvalidated)

| Field | Requirement |
|---|---|
| Pain point | `unvalidated` — a buyer can discover an offer but cannot complete one governed, replay-safe transaction across the four components |
| Hook | One mobile browser flow exposes discovery, explicit confirmation, settlement, and receipt readback |
| Break | Unjoined provider contracts and an unverifiable admission effect stop the flow before a real first dollar |
| Fix | Reuse each current owner and add only versioned adapters, exact evidence pins, and cross-repository checks |
| Close | A buyer receives one digest-valid settlement receipt; replay causes no second effect |
| Min-time-resource-max-value | Reuse owners within free quotas; fail closed at limits. [Cloudflare Containers require Workers Paid](https://developers.cloudflare.com/containers/platform/pricing/) and are forbidden; replace the sandbox execution owner while preserving isolation and receipts. Demand validation remains separately pending |

### Success metrics

| Metric | Target | Evidence |
|---|---|---|
| Time-to-value | One supported purchase in at most five buyer actions and ten minutes from a clean browser session | Timed production smoke receipt |
| Token economics | Discovery/readiness/receipt readback use zero model calls and zero LLM tokens | Per-route cost log and runtime probe |
| Transaction safety | One money effect for any count of exact confirmation retries | Provider and settlement idempotency suites |
| Infrastructure TCO | Free tiers only: zero spend, no paid plans/addons/overages; FOSS software | Bound configuration, license and quota inventory; unknowns block adoption |
| Documentation TTV | Baseline: two conflicting sources; target: one guide and direct references this increment | `VCC-TOPOLOGY-01` |
| Readiness | Historical local `dev-proven` / delivered `undocumented`; topology increment targets `spec-complete` / `undocumented` | Source/document checks only |
| Delivery | Every exact candidate and deployed version is joined to review, release, rollback, and runtime receipts | Per-repository lifecycle and delivery evidence |

### Five-flow trace

| Flow pattern | Requirement and owning surface |
|---|---|
| User journey | Buyer discovers → reviews → confirms → receives settlement state; the browser never holds provider credentials |
| Workflow | Commerce reserves admission/checkout authority before an owner effect and completes it only after exact echoed evidence |
| Data flow | Digests bind intent → provider request → owner receipt → settlement readback without copying authoritative state |
| Orchestration/harness | MCP handles discovery; typed service bindings handle admission, checkout, and marketplace; each emits zero-model cost evidence |
| Topology | Authoring, mirror, and delivery lanes remain distinct; Diagrams `COMP-1`, `TOP-1` and the Deploy Boundary Register bind component and promotion paths |

### Demo skeleton

| Beat | Bound | Observable result |
|---|---:|---|
| Hook | 30 s | Open the mobile storefront and submit one supported discovery intent |
| Probe | 60 s | Show exact offer/provider revision and confirmation total |
| Reveal | 90 s | Confirm once and surface the digest-valid settlement receipt satisfying `VCC-RUNTIME-X402-03` |
| Confirm | 30 s | Replay the same confirmation and show the identical receipt with no second effect |
| Close | 30 s | Read marketplace settlement and runtime evidence from zero-token routes |

Monetization: mechanism proof, priced WTP validation and collected payment are independent evidence. No new payer research or payment occurred here; buyer demand and ROI remain unvalidated.

## Constraints

- One capability owner; independent repository claim, review, integration, release and cleanup receipts.
- `agentic-os` is the lifecycle/orchestration, admission-vocabulary, and composition source-lock SSOT.
- ACOS, Commerce, and Graph remain separate runtime, state, and deployment owners. This decision does not physically migrate any of those repositories or their deployable assets into `agentic-os`.
- A provider mention is no adapter, dependency, deployment or receipt; extensions require owner contracts.
- `AG_REPO` identifies `huijoohwee/agentic-graph` source provenance; architecture keys use `AG_*`.
- Shared invocation/safety contracts stay separate from Graph collaboration grammar and domain schemas.

## Codebase Grounding Record

Baseline grounding was read-only on 2026-09-03; the admission/marketplace refresh below is 2026-09-04. A `confirmed` disposition proves only the cited revision and grants no lifecycle or delivery authority. The following baseline claims are historical; the 2026-12-29 fleet snapshot does not refresh their owner-suite, source-lock or delivery evidence. Repository:path locators resolve at the named revision; relative sibling links assume the canonical GitHub workspace, not an isolated worktree path.

| Input | Bound revision or digest | Observation |
|---|---|---|
| Imported TAD and amendment | `sha256:5e646e…39418` / `sha256:4abee8…b7a7e` | Untracked inputs; no committed source revision |
| `agentic-os` | `99dd3d18d573c2ccf7616e29dad15aad94359b84` | Clean canonical checkout; repository-local ADLC contracts and the released document baseline |
| `agentic-canvas-os` | `3c597227dbb1101a2d5d75cb83a8496e22357a0e` | Clean canonical checkout; invocation and composition contracts grounded there |
| `AG_REPO` | `9ba90b95bcde38db9f25f6b945ba66cfd264e735` | `agentic-graph` source at the immutable [Git locator](https://github.com/huijoohwee/agentic-graph/tree/9ba90b95bcde38db9f25f6b945ba66cfd264e735); GitHub repository identity is `huijoohwee/agentic-graph` |
| `agentic-commerce-os` | `d5323bc35a62cf2dace300990d5ee0db228897d8` | Clean canonical checkout; provider contracts and receipt gates inspected |
| Runtime refresh baseline | `agentic-os` `499296c7830ca62f30a6b6ac4181474e2511bae9`; ACOS `8e4d934123c01380059e1b1894c520c472fd4e23`; `AG_REPO` `286b00b5c229605547abfa3cfb127e433f8362f9`; Commerce `2857054241ba5bb5f35ffeba4e668590bbd8fb86` | Exact clean baseline revisions observed on 2026-09-04; no candidate, integration, or delivery authority inferred |
| Composition source lock | `agentic-os:catalog/composition-source-lock.json` | Candidate-local canonical lock binds exact owner origins, revisions, trees, tracked contract/fixture blobs, and the Commerce production topology manifest; it grants no runtime authority |
| External marketplace reference | `3c4b3cc04d0fa4bba597013ab7528c12acdd4013` | Private grounding-log reference only; no composed component |
| x402 / Cloudflare integration guide | `eb0d899ead358a88eb3899dd3f5051e990e02299` / `37b9c206ecbb92a87eeab0c6869a1e70675e7154` | Sources checked against the existing `agentic-graph` implementation |

| Material claim | Disposition | Evidence and consequence |
|---|---|---|
| `agentic-os` governs worktree/lane lifecycle | `confirmed` | `agentic-os:docs/LANE.md` defines one repository-scoped machine and denies authority to Git projections |
| ACOS is the sole owner of `/`, `#`, `@`, and all frontmatter semantics | `contradicted` | At the imported baseline ACOS supplied shared dictionaries/safety; current dictionary ownership is OS (stack inventory below). `AG_REPO:docs/collaboration-runtime-contract.md` is `agentic-graph`'s machine SSOT for its collaboration frontmatter and PR grammar |
| ACOS provides a native external Agents SDK | `contradicted` | It has a provider-neutral facade and blocked native skill harness; `docs/PROGRESSIVE-AGENTS.md` rejects emulating an external SDK |
| `agentic-graph` uses no external Agents SDK | `contradicted` | `AG_REPO:cloudflare/workers/agentic-graph-mcp/package.json` depends on Cloudflare's `agents` package for its MCP Worker |
| Commerce consumes a live ACOS admission contract | `static-source-confirmed; runtime-unverified` | Exact provider/consumer artifact blobs and identical canonical v3 / receipt v2 fixtures align. Commerce has owned the implementation in `src/admission` since 2026-09-15 and the Canvas path re-exports it; behavior is owner-suite evidence, and no production admission Worker is deployed |
| `agentic-graph` owns its domain graph and native marketplace/ledger behavior | `confirmed` | `AG_REPO:contracts/agentic-os-document.schema.js`, `ecs/agenticOsNodeContract.js`, `src/{ledger,marketplace,payout}`, and D1 migration `0016_native_marketplace_settlement.sql` contain the current owners |
| `agentic-graph` implements StraitsX and Avalanche as equivalent production payment rails | `contradicted` | StraitsX has an implemented rail and persisted schema; Avalanche appears in verification/configuration and planning surfaces, not as an equivalent rail in the current payment contract |
| Commerce discovery, checkout, marketplace, and receipt seams exist | `confirmed` | `agentic-commerce-os:src/core` owns all three provider contracts, clients, receipts, and fail-closed evidence joins |
| Marketplace binding names are interchangeable across repositories | `contradicted` | Commerce consumes `MARKETPLACE_PROVIDER`; `agentic-graph` travel commerce separately consumes `MARKETPLACE_SERVICE` |
| No code exists for the composition | `contradicted` | Owner lanes implement all four source joins and fail-closed evidence gates; the central observer binds their source but does not execute it, and protected integration remains separate |
| `agentic-graph` x402 implements `commerce.checkout-provider/v1` | `owner-suite-evidenced; delivery-unverified` | The exact owner candidate's adapter, route, settlement-readback, and replay suites pass locally; a nonzero operator payee and paid production receipt remain external |
| Commerce ACOS permit binds the provider POST payload | `owner-suite-evidenced` | Owner suites cover Commerce translation and ACOS full-intent digest enforcement; the central observer attests only their exact artifacts and identical fixture |
| Commerce discovery constraints map to the live owner input | `owner-suite-evidenced` | The owner suite covers one structured route projection and generic-synthesis rejection; protected deployed-version readback remains pending |

## Technology stack — reference implementation

Snapshot of protected `main` on 2026-12-29, read from manifests, lockfiles, Worker configuration and source. It is not deployment evidence or license certification for transitive dependencies. "None" means no root license file, so the repository cannot be called FOSS yet.

**Shared toolchain.** Native ES modules on Node 22.22 or later with `node --test`, npm lockfiles and GitHub Actions; Playwright for browser checks; Vite or esbuild for bundles; Wrangler or `cf` for Workers. Packages install from pinned GitHub archives; none is published to npm. At this snapshot all 17 registered consumers pinned `agentic-os` at `444f3dd758f0`, by archive URL and lockfile integrity. Later owner merges advance those pins by pull request. Other shared packages move at each consumer's pace: Design System is pinned at two revisions, Gateway at five, Geo at two and Base views at three.

| Repository | Stack | Sole ownership | License |
|---|---|---|---|
| `agentic-os@444f3dd758f0` | Node ESM, zero runtime dependencies; stdio and loopback MCP server | ADLC lifecycle, invocation dictionaries and resolver, shared agent runtime (`runtime/`), fleet registry, source lock | MIT |
| `agentic-graph@29aebbbd3450` | React 18, Vite, Tailwind, MapLibre, Three.js, Yjs and Dexie in the browser; Hono, D1 with Drizzle, R2 and Durable Objects at the edge; x402 packages | Markdown graph and canvas, collaboration grammar, domain execution, marketplace, payment rails, shared Pages release | None (`mcp/` is MIT) |
| `agentic-commerce-os@2bbf12aaf350` | TypeScript Workers, SQLite Durable Objects, MCP SDK, Zod, Stripe over HTTP; direct Podman executor. `@cloudflare/sandbox` remains a dependency, but its Containers hosting is forbidden | Commerce control plane, admission provider, local-first storefront, MSME MCP package | MIT |
| `agentic-canvas-os@c49de34d3dee` | No runtime dependencies; a Worker shell over the OS runtime and Commerce admission, with R2 source evidence | Read-only observability workspace, composition and safety interfaces, compatibility exports | None |
| `agentic-gateway@5f8f557393ff` | Zero runtime dependencies, Node 22.23; MCP over stdio, HTTP and WebMCP; Cloudflare Worker | Provider connectors, open-data tools, prompt presets, pinned reference index | MIT |
| `agentic-design-system@5375ce56b92a` | Static ES modules and CSS tokens; optional React peers | Shared tokens, panels, icons, map panel and annotation contract | MIT |
| `agentic-base@8cc35e690fc9` | Zero runtime dependencies; IndexedDB adapter; optional React and D3 views | Record engine, record links, table, Kanban and calendar projections | MIT |
| `agentic-sheets@1be4fe37b720` | Zero runtime dependencies; offline browser workbench; XLSX exchange | Workbook calculation and literal CSV | MIT |
| `agentic-database@a96c8a5baf78` | `node:sqlite` with the pinned Base engine; one trusted local host | Local persistence and reviewed directory import | MIT |
| `agentic-geo@bb090ea2d0cf` | Zero runtime dependencies; renderer supplied by the host | Longitude core, routes, transit, POI, directory views, planning areas | MIT |
| `agentic-skills@f02e0fc93430` | Plain-text skills with digest-bound JSON catalogs | Portable skills and agent role definitions | MIT |
| `agentic-trading-platform@b55dd9a2af81` | Browser journal on IndexedDB; local Node host; Gateway connectors | Trading journal, rehearsal and provider coverage; no public route | None |
| `msme-launch@29ede493239d` | Static build with esbuild and MapLibre; local MCP tools | Launch board, local map and deal review | None |
| `GameXR@33c4572e45f1` | Vite, TypeScript, Three.js PWA with packaged Graph spatial code; native Swift is KIV | Phone-browser flight, camera and control frontend | MIT |
| `huijoohwee.github.io@f18169749826` | Markdown, JSON-LD, Node validators | Authoring guidelines and shared schemas | ISC manifest |
| `huijoohwee@7bca46a25fb6` | Generated assets, headers, redirects and Pages functions | None: production projection only | None |
| `joohwee@4edb0e8e7afa`, `81rv10@7d2458c35cd6` | Documents | None: references only | None; MIT |

`agentic-data` is private. It holds the reviewed place datasets and is registered as their owner. Hosted checks cannot clone it, so its consumers record a disposition in place of a reuse proof.

`singabldr` and `MiaoXYZ` also pin `agentic-os` but have no active row in the fleet registry; classify them there before assigning them a capability here.

### Hosting, phone browser/camera and resource selection

Constraints → argumentation → outranking selects reuse of an existing qualified owner before a new service. Free hosted services are permitted but are not called FOSS. Unknown license, quota or recurring cost blocks adoption, as does automatic overage outside the [free-allowance rule](COSTS.md#free-allowance), not unrelated implementation work. Paid plans, Containers hosting, paid add-ons and metered overages are excluded; this document grants no upgrade authority. **Phone browser/camera is the default client (2026-09-25):** use standards-based touch controls and [camera capture](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) in a trusted HTTPS context with user permission, bounded video resolution/frame rate, and track cleanup on stop or page exit. Prefer on-device/local processing, no compulsory app-store installation and no runtime cloud/model dependency. Browser camera permission does not authorize physical actuation; drone control requires a validated device protocol, loss-of-control inhibition and measured hardware acceptance. Phone-to-host reachability must use an explicitly paired transport; localhost on a phone is not the attached computer. **KIV roadmap:** native Swift apps, iOS/visionOS SDK workflows, proprietary services and paid plans/add-ons remain outside the current MVP and default CI; retain existing source without implying migration or deployment. [Swift itself is open source](https://www.swift.org/about/) under Apache 2.0 with a runtime exception, so its deferral is a platform/scope choice, not a claim that the language is closed source or a paid service. Future proprietary/paid adoption needs an explicit policy change; FOSS/free eligibility still governs the current increment. The Graph spatial path keeps deterministic CPU generation and the existing WebGL Canvas as its required default. It can turn an image plus authored regions and dimensions into editable procedural geometry entirely on the device; independently admitted open-source CPU perception may propose masks or depth, but cannot silently claim hidden surfaces or metric scale. Neither Codex nor an external or paid generation service is required at runtime. [WebGPU](https://www.w3.org/TR/webgpu/) is a possible opt-in device renderer, not a paid API or server dependency: it has no usage fee by itself but adds engineering, migration and mobile-test time, plus device GPU, memory, battery and download cost. [Three.js WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer) requires porting current custom shaders to node/TSL materials; preserve WebGL and 2D/export fallback until measured phone and Safari compatibility and a source-owned decision justify that work.

| Option | Constraint and tradeoff | Decision |
|---|---|---|
| Existing free edge hosting | Keep only workloads whose required APIs and enforced quotas fit the actual Free plan; local success does not prove host compatibility | Retain eligible Workers/Pages contracts; verify configuration before deployment |
| Agentic Gateway runtime | Dedicated Cloudflare Worker for the browser, MCP and health surfaces. First deployed 2026-12-27 ([run 52047105529](https://github.com/huijoohwee/agentic-gateway/actions/runs/52047105529)) | Keep. Each deployment needs an exact `main` revision, a current billing receipt and a rollback version. Workers must reject requests at the Free quota, and any other metered plan must stay inside the [free-allowance rule](COSTS.md#free-allowance). Workers Paid/Standard, Cloudflare Containers, GCP and Cloud Run are forbidden for this workload |
| Already-owned device with FOSS runtime | Podman provides isolated execution without a hosted container subscription; uptime, network transport, recovery and resource limits still need owner evidence | Reuse the implemented runner; Workers-to-Podman transport, rollout migration and independent evaluator remain unfinished |
| Newly provisioned infrastructure or paid hybrid | Subscription, usage or operational cost is unknown/nonzero; extra ownership increases maintenance | Excluded from this increment; no new infrastructure or dependencies |

Dollar savings, ROI scores, scale/MAU figures and monthly cost estimates in the old stack document were scenarios, not measurements. No numeric savings or zero-total-cost claim is carried forward. Deterministic invocation means zero model calls in that resolver, not zero cost for an entire ADLC session. Track actual calls, tokens, wall time, storage and quota use at the owning execution boundary.

### Operator journey and bounded cross-repository invocation

Choose transport by runtime and trust boundary. A repository is a source owner; it does not require a network hop. **AC-INVOKE-01 / VCC-INVOKE-01:** the caller reuses one owner handler and validating contract; evidence records source revision, input/output digest, elapsed time, bytes, calls and tokens. **RAO-INVOKE-01:** the integrating maintainer selects and verifies the smallest supported route below; no new proxy, SDK, parser, controller or product runtime is implied.

| Boundary | Preferred existing route | Economic and authority rule |
|---|---|---|
| Same process / Graph host | Direct handler plus the pinned Canvas validating client | Batch grounding and edge explanation in one bounded request; no model for dispatch or metadata. |
| Browser → reachable owner | Native authenticated HTTP API; stream only useful progress/output | Lazy-load adapters; propagate cancellation/deadlines; avoid a browser orchestration SDK. |
| Worker → Worker | Existing private service binding, retaining its HTTP contract or supported RPC | Reuse deployed bindings and owner validation; private reachability does not replace operation authorization. |
| External agent → owner | Existing MCP; WebMCP for the active browser surface | Resolve only needed tools/contracts; reuse the pinned SDK and handler. Honor the implemented protocol version; catalog membership is not executable capability. |
| Graph → OS publication | Existing pinned proposal handoff and protected lane/queue | Bind exact files, output repository/base, source snapshot and approval; inspect status after ambiguous writes, never automatically replay them. |
| Public page → local Graph | Explicit short-lived paired host relay | Reuse Graph PR 975; it is a bounded bridge beside MCP, not standard MCP transport. An SDK alone cannot make localhost reachable. |

Grounding at [Graph d003fc266](https://github.com/huijoohwee/agentic-graph/tree/d003fc2663a5d842c9865a1e6fdceb5063e2368c): `canvas/viteAgentGraphProposal.ts` calls existing graph tools through Canvas validators; `agentGraphHostAdapter.ts` chooses the reachable API or paired relay; `mcp/agent-graph/host-transport.mjs` owns pairing; `canvas/viteAgentGraphHandoff.ts` owns exact-content handoff. Importing a commerce reference repository does not invoke Commerce effects. Invoke the existing authenticated Commerce API only for a requested domain operation. Launch Copilot remains within the Graph shell at `/81rv10/`.

Cache only bounded derived results by source commit/snapshot plus query/selection and contract revision; never cache approval as authority. Prefer one composition pass and explicit refinement over repeated model planning. Measure cold/warm import, payload and relay acknowledgement time, model calls/tokens, and approval-to-PR latency before adding concurrency or infrastructure. Pairing currently adds base64 expansion and acknowledged chunks; no public latency, financial saving or always-on availability is established. A managed tunnel or hosted owner is a separate operating/dependency decision, not part of this zero-new-dependency increment.

Platform references: [service bindings support private HTTP and RPC](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/); [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) defines an agent protocol, not private-host reachability. Keep credentials server-owned and validate origins, identity, input/output/error, bounds, idempotency and source/CID joins at each boundary. Retain completed proposal review/export offline; fresh grounding and drafting require their owners.

Follow OS `START-WORKFLOW.md` and `RELEASE-WORKFLOW.md`: discover → scoped lane → affected owner checks → exact protected integration → completion receipt → governed cleanup/sync. Deploy and runtime readback remain separate. Supervisors own ports/process identity; preserve unrelated listeners. TTV targets (unmeasured): ≤3 steps/5 minutes to resolve a supported invocation, ≤6 steps/30 minutes to onboard a repository, ≤1 session for the first multi-repository release. Bound work, calls, bytes and wall time; external waits use condition-based rechecks. Keep the evaluator trust anchor independent. Source-linked memory and projections confer no authority; DR-8 memory remains specification-only.

### Consolidated source and historical evidence

The removed website stack document is preserved in [its immutable source revision](https://github.com/huijoohwee/huijoohwee.github.io/blob/8a0702ddca1fb2c9c88f85657d9dc6d91d05df27/docs/documents/agentcos-tech-stack-document.md); `techstack_input_digest` binds its bytes. DR-7, DR-8, DR-10 and DR-11 reconcile its decisions. Its August 2026 checks and release runs stay dated evidence there and renew no authority, readiness rung or deployment identity.

## Division of Work

| Component | Sole owned capability | Consumes | Explicit exclusion |
|---|---|---|---|
| `agentic-os` | Lifecycle/orchestration, shared agent runtime, shared invocation dictionaries/resolution, admission-vocabulary, and source-lock SSOT: repository-local ADLC records, static composition observation, exact integration classification | Exact owner Git identities, tracked artifacts, canonical fixtures/topology, and external authority receipts | No sibling candidate execution, cross-repository claim service, product runtime, or ownership migration |
| `agentic-canvas-os` | Composition/safety interfaces, read-only observability workspace and compatibility exports | OS shared invocation and agent runtime; Commerce admission; `agentic-graph` observability entry and executors | No ownership of `agentic-graph`'s collaboration grammar, admission implementation, payment rails, settlement persistence, or external Agents SDK dependency |
| `agentic-graph` | Repository collaboration grammar, Agentic OS/domain schemas, B2C marketplace storefront/orchestration, domain execution/state, payment rails, bundle/vendor splits, and payouts | OS shared invocation package, ACOS safety interfaces and configured providers | D1 marketplace projections are not the authoritative bundle ledger |
| `agentic-commerce-os` | Local-first storefront and its Stripe checkout, edge coordination, admission provider and receipt validation, local projection, provider routing, derived markup, and evidence gates | OS agent runtime plus discovery, checkout, and marketplace provider bindings | No ownership of discovery execution, governed settlement ledger, or payout execution |
| `huijoohwee.github.io` | Shared guideline/schema vocabulary and documentation navigation | This guide for composition; `guidelines/prd-tad-adr-mvp-gtm-guidelines.md` for authoring | No product runtime or deployment controller |
| `huijoohwee` | Generated production projections, validation, headers and redirects | Graph-generated assets and source-owned release policy (`AGENTS.md`, `_redirects`, `package.json`) | No authored Graph app code |
| `GameXR` | Phone-browser camera, telemetry and spatial/control UI; native host is KIV | Packaged Graph spatial/shared code (`package.json`, `vite.config.ts`, `docs/RELEASE.md`) | No shared-root publication without a routing decision |
| x402 | External protocol packages; the current adapter and paid-resource routes are owned by `agentic-graph` | `agentic-graph` PRD/TAD, configuration, and readiness gates | No Commerce-owned x402 rail and no delivered paid-runtime proof |

This table covers the composed commerce path. The [fleet stack](#technology-stack--reference-implementation) lists the other owners, and [fleet ownership](../catalog/fleet-ownership.json) holds all 63 declared responsibilities.

<a id="architecture-component-composition"></a>

## TAD: component composition

### Overview and Journey → System Mapping
From buyer intent through Commerce to owner admission/discovery/checkout/marketplace and receipt, reuse the five-flow trace and the component/connection inventories below as the journey-to-system map. Orchestration is a bounded sequential request/replay path: discovery and receipt reads use zero model calls, budget 0 prompt + 0 completion tokens/request, and fail closed on invalid evidence. Product providers own their cost logs and optional inference; this guide starts no model or service.

Edges describe owned or intended relationships; the companion join state distinguishes static source from deployed runtime. Dotted edges are lifecycle guidance, non-binding input, or an unverified deployment join and must not be read as observed runtime calls.

**Diagram COMP-1** · Class: Component topology · Notation: `flowchart TB` · Surface: Markdown source · Version: 10 — 2026-09-04 **Caption**: Independent owners compose source-declared providers; deployed joins remain unproved.

```mermaid
flowchart TB
    AOS["agentic-os<br/>Dispatcher · ADLC harness"]
    CANVAS["agentic-canvas-os<br/>Router · composition/safety interfaces"]
    AG["agentic-graph<br/>Executor · repo contracts + B2C marketplace"]
    COMMERCE["agentic-commerce-os<br/>Router · edge control plane"]
    DISCOVERY["Discovery provider<br/>Gateway · upstream service"]
    CHECKOUT["Checkout provider<br/>Gateway · upstream service"]
    MARKET["Marketplace provider<br/>Gateway · upstream service"]
    X402["x402<br/>Observer · external protocol dependency"]
    AOS -.->|"batch · lifecycle advisory"| CANVAS
    AOS -.->|"batch · lifecycle advisory"| AG
    AOS -.->|"batch · lifecycle advisory"| COMMERCE
    CANVAS -.->|"batch · composition/safety contract"| AG
    COMMERCE -.->|"sync request · admission"| CANVAS
    AG -.->|"batch · owner mapping"| DISCOVERY
    AG -.->|"batch · owner mapping"| CHECKOUT
    AG -.->|"batch · owner mapping"| MARKET
    COMMERCE -.->|"sync request · service binding"| DISCOVERY
    COMMERCE -.->|"sync request · service binding"| CHECKOUT
    COMMERCE -.->|"sync request · service binding"| MARKET
    X402 -->|"batch · package dependency"| AG
```

### Component inventory — Diagram COMP-1

| Layer | Component | Node key | File / module | Role · type | Local rung | Delivered rung |
|---|---|---|---|---|---|---|
| Lifecycle | `agentic-os` | `AOS` | `agentic-os:docs/LANE.md` | Dispatcher · ADLC harness | `spec-complete` | `undocumented` |
| Interface | `agentic-canvas-os` | `CANVAS` | `agentic-canvas-os:docs/FACTS.md` | Router · composition/safety interfaces | `dev-proven` | `undocumented` |
| Domain | `agentic-graph` | `AG` | `AG_REPO:contracts/agentic-os-document.schema.js`, `ecs/agenticOsNodeContract.js`, `src/marketplace` | Executor · repository contracts and B2C marketplace orchestration | `spec-complete` | `undocumented` |
| Control | `agentic-commerce-os` | `COMMERCE` | `agentic-commerce-os:src/core` | Router · edge control plane | `dev-proven` | `undocumented` |
| Provider | `agentic-graph` discovery | `DISCOVERY` | `AG_REPO:cloudflare/workers/agentic-graph-mcp` | Gateway · upstream service | `dev-proven` | `undocumented` |
| Provider | `agentic-graph` checkout | `CHECKOUT` | `AG_REPO:cloudflare/workers/agentic-graph-travel-commerce` | Gateway · upstream service | `dev-proven` | `undocumented` |
| Provider | `agentic-graph` marketplace | `MARKET` | `AG_REPO:cloudflare/workers/agentic-graph-marketplace` | Gateway · upstream service | `dev-proven` | `undocumented` |
| Protocol | x402 | `X402` | `AG_REPO:cloudflare/workers/agentic-graph-payment/agenticCommerceX402.ts` | Observer · external protocol dependency | `spec-complete` | `undocumented` |

### Connection inventory — Diagram COMP-1
All 12 labelled edges are the connection inventory. Lifecycle and shared-contract edges are advisory; provider edges are source-declared, not observed deployed calls. The historical ACOS package pin `087c7246...` was not the grounded `3c597227...` revision; all three now follow the owner's automatic pin updates. The admission edge follows the production manifest, whose Canvas target is retired. Admission v3 / receipt v2 artifacts align at the locked baseline. x402 remains an upstream dependency.

## Runtime topology

**Diagram TOP-1** · Class: Runtime topology · Notation: `flowchart TB` · Surface: Markdown source · Version: 7 — 2026-09-04 **Caption**: The Topology pattern specifies four trust boundaries in the Authoring lane. The tracked Commerce manifest fixes expected binding names; neither that manifest nor release code proves deployment. The Worker/container sandbox is the legacy configured topology, forbidden under current Free-only policy; the direct Podman runner below does not yet replace its deployed transport. **Boundaries**: admission trust; commerce trust; `agentic-graph` payment trust; provider trust external to commerce.

```mermaid
flowchart TB
    subgraph admission_zone["Admission trust boundary · provider-owned residency"]
        ACOS_ADM["Configured ACOS target<br/>Gateway · configured service<br/>Authoring lane"]
    end
    subgraph commerce_zone["Commerce trust boundary · configured edge residency"]
        COMMERCE_EDGE["Commerce edge<br/>Gateway · Worker<br/>Authoring lane"]
        COMMERCE_CORE["Commerce core<br/>Router · Worker<br/>Authoring lane"]
        COMMERCE_SANDBOX["Commerce sandbox<br/>Executor · Worker/container<br/>Authoring lane"]
        COMMERCE_STORE["Commerce state<br/>Store · DO SQLite<br/>configured placement · Authoring lane"]
    end
    subgraph agentic_graph_zone["agentic-graph payment trust boundary · configured edge residency"]
        AG_PAY["agentic-graph payment<br/>Gateway · Worker<br/>Authoring lane"]
        AG_STORE["Payment state<br/>Store · D1<br/>configured placement · Authoring lane"]
    end
    subgraph provider_zone["Provider trust external to commerce · provider-owned residency"]
        DISCOVERY_RT["Discovery provider<br/>Gateway · service<br/>Authoring lane"]
        CHECKOUT_RT["Checkout provider<br/>Gateway · service<br/>Authoring lane"]
        MARKET_RT["Marketplace provider<br/>Gateway · service<br/>Authoring lane"]
        X402_FAC["x402 facilitator<br/>Gateway · service<br/>Authoring lane"]
    end
    COMMERCE_EDGE -.->|"sync request · private binding"| COMMERCE_CORE
    COMMERCE_CORE -.->|"sync request · private sandbox"| COMMERCE_SANDBOX
    COMMERCE_CORE -.->|"sync request · admission"| ACOS_ADM
    COMMERCE_CORE -.->|"sync request · discovery"| DISCOVERY_RT
    COMMERCE_CORE -.->|"sync request · checkout"| CHECKOUT_RT
    COMMERCE_CORE -.->|"sync request · marketplace"| MARKET_RT
    CHECKOUT_RT -.->|"sync request · MARKETPLACE_SERVICE"| MARKET_RT
    COMMERCE_CORE -->|"sync request · local persistence"| COMMERCE_STORE
    AG_PAY -->|"sync request · D1 persistence"| AG_STORE
    AG_PAY -->|"sync request · HTTPS facilitator"| X402_FAC
```

| Node | Boundary | Role | Type | Lane | Connects to | Connection type | Data residency |
|---|---|---|---|---|---|---|---|
| `ACOS_ADM` | admission trust | Gateway | configured service | Authoring | `COMMERCE_CORE` inbound | sync request | Provider-owned; unproved here |
| `COMMERCE_EDGE` | commerce trust | Gateway | Worker | Authoring | public prefix and `COMMERCE_CORE` | sync request | Request-local; public delivery unproved |
| `COMMERCE_CORE` | commerce trust | Router | Worker | Authoring | admission, three providers, local store | sync request | Request-local; state in `COMMERCE_STORE` |
| `COMMERCE_SANDBOX` | commerce trust | Executor | Worker/container | Authoring | `COMMERCE_CORE` inbound | sync request | Private container placement; unproved here |
| `COMMERCE_STORE` | commerce trust | Store | DO SQLite | Authoring | `COMMERCE_CORE` inbound | sync request | Configured placement; jurisdiction unproved |
| `AG_PAY` | `agentic-graph` payment trust | Gateway | Worker | Authoring | `AG_STORE`, `X402_FAC` | sync request | Request-local; state in `AG_STORE` |
| `AG_STORE` | `agentic-graph` payment trust | Store | D1 | Authoring | `AG_PAY` inbound | sync request | Configured placement; jurisdiction unproved |
| `DISCOVERY_RT` | provider trust external to commerce | Gateway | service | Authoring | `COMMERCE_CORE` inbound | sync request | Provider-owned; unproved here |
| `CHECKOUT_RT` | provider trust external to commerce | Gateway | service | Authoring | `COMMERCE_CORE` inbound | sync request | Provider-owned; unproved here |
| `MARKET_RT` | provider trust external to commerce | Gateway | service | Authoring | `COMMERCE_CORE` inbound | sync request | Provider-owned; unproved here |
| `X402_FAC` | provider trust external to commerce | Gateway | service | Authoring | `AG_PAY` inbound | sync request | Provider-owned; unproved here |

### Connection inventory — Diagram TOP-1
All 10 labelled edges are the connection inventory. Core-to-store and payment-to-D1 are source-owned persistence relationships; service/facilitator edges require separate protected deployment readback. Travel checkout uses `MARKETPLACE_SERVICE`, distinct from Commerce's `MARKETPLACE_PROVIDER`.

### Component inventory — Diagram TOP-1

| Layer | Component | Node key | File / module | Role · type | Local rung | Delivered rung |
|---|---|---|---|---|---|---|
| Admission | `agentic-canvas-os` | `ACOS_ADM` | `agentic-canvas-os:agent-api/src/commerce-admission-{contract,provider}.js` | Gateway · configured service | `dev-proven` | `undocumented` |
| Edge | `agentic-commerce-os` | `COMMERCE_EDGE` | `agentic-commerce-os:src/edge` | Gateway · Worker | `dev-proven` | `undocumented` |
| Control | `agentic-commerce-os` | `COMMERCE_CORE` | `agentic-commerce-os:src/core` | Router · Worker | `dev-proven` | `undocumented` |
| Execution | `agentic-commerce-os` | `COMMERCE_SANDBOX` | `agentic-commerce-os:src/sandbox` | Executor · Worker/container | `dev-proven` | `undocumented` |
| State | Commerce state | `COMMERCE_STORE` | `agentic-commerce-os:src/core/{checkout-session,revenue-ledger}.ts` | Store · DO SQLite | `spec-complete` | `undocumented` |
| Payment | `agentic-graph` payment | `AG_PAY` | `AG_REPO:cloudflare/workers/agentic-graph-payment` | Gateway · Worker | `spec-complete` | `undocumented` |
| State | Payment state | `AG_STORE` | `AG_REPO:cloudflare/workers/agentic-graph-payment/agenticCommercePersistence.ts` | Store · D1 | `spec-complete` | `undocumented` |
| Provider | `agentic-graph` discovery | `DISCOVERY_RT` | `AG_REPO:cloudflare/workers/agentic-graph-mcp` | Gateway · service | `dev-proven` | `undocumented` |
| Provider | `agentic-graph` checkout | `CHECKOUT_RT` | `AG_REPO:cloudflare/workers/agentic-graph-travel-commerce` | Gateway · service | `dev-proven` | `undocumented` |
| Provider | `agentic-graph` marketplace | `MARKET_RT` | `AG_REPO:cloudflare/workers/agentic-graph-marketplace` | Gateway · service | `dev-proven` | `undocumented` |
| Provider | x402 facilitator | `X402_FAC` | `AG_REPO:cloudflare/workers/agentic-graph-payment/wrangler.toml` | Gateway · service | `spec-complete` | `undocumented` |

### Workspace Dev, runtime interfaces and deployment strategy

| Surface | Source declaration and owner locator |
|---|---|
| Graph Dev | `agentic-graph:package.json`: `dev`, `dev:apex`, guarded `dev:latest`; `scripts/dev-source-consistency.mjs` requires the unique clean canonical `main` at the fetched revision. Admitted task previews are not canonical Dev proof. |
| Graph app / discovery | `cloudflare/pages/agentic-graph-agent-ready-shared.mjs`: `/agentic-graph`; `/agentic-graph/mcp` is public discovery. `root-agent-ready-index.mjs` injects root alias metadata into the same React shell. MCP is not the Canvas render transport. |
| Control-plane MCP | `agentic-graph:cloudflare/workers/agentic-graph-mcp/wrangler.toml`: `/agentic-os/control-plane/mcp`; Canvas `AGENTIC_OS_MCP_ENDPOINT` agrees. |
| Canvas facade | `agentic-canvas-os:wrangler.jsonc`: `worker/index.js`, `web/dist`, `CANVAS_ROOM`, `AGENT_STATE`. The production Worker was removed on 2026-09-16; only `agentic-canvas-os-dev` remains. `npm run dev` serves the Graph-owned observability workspace. |
| Commerce | `npm run dev` starts the local-first storefront; `dev:apex` starts edge, core and sandbox. Route `airvio.co/agentic-commerce-os*` serves `wrangler.local-first.jsonc`. `wrangler.edge.jsonc` declares the same Worker name, `agentic-commerce-edge-production`, so releasing the full topology would replace the live storefront. |
| GameXR | `package.json`: `dev`, `dev:apex`, `build`, `build:apex`; `vite.config.ts`: `/gamexr/`, or root mode with service-worker registration disabled at shared root. |

`bin/composition-deployment-topology.mjs:inspectCompositionDeploymentTopology` passed five static joins at the 2026-09-09 snapshot with zero findings and `candidateCodeExecuted:false`. Commerce's production manifest and core configuration agree on `ACOS_ADMISSION→agentic-canvas-os`, `CHECKOUT_PROVIDER→agentic-travel-commerce-production`, `COMMERCE_SANDBOX→agentic-commerce-sandbox-production`, `DOCS_MCP→agentic-mcp` and `MARKETPLACE_PROVIDER→agentic-marketplace-production`. Manifest digest: `fbd529714b6d236aa85a0f12fffd3a71c19eefbb83850c5a4e34dc6fda3ff9c4`. The manifest bytes are unchanged, but only its `agentic-mcp` target is deployed. The check proves declaration consistency, not a paid loop.

The mirror serves `/agentic-graph/` from `content/agentic-graph` and keeps finite redirects from retired public namespaces in `_redirects`. `/gamexr/` and `/singabldr` are adjacent mirror routes. Vercel/AWS tiering is superseded (`agentic-canvas-os:docs/PRD-TAD-ADR-MVP-GTM.md` and `agentic-graph:docs/agentic-graph-acos-topology-decision.md`). Do not hand-repair generated assets.

Graph's `.github/workflows/release.yml` owns exact source/dependency validation → generated candidate → protected production authorization → Wrangler Pages deployment → immutable/stable/public and browser verification → verified mirror publication → release evidence. Its actual scripts are `pages:sync`, `pages:build-sync`, `pages:functions:build`, `pages:check-sync`; `sync:pages` and `release:pages` are absent. `pages:deploy-cloudflare` exists but grants no bypass authority. Consumers retain installed pinned OS workflows. No VM, container, browser, Worker or model starts unless the selected check requires it. GameXR's `docs/RELEASE.md` and the mirror's `AGENTS.md` now assign deployment, rollback, verification and mirror publication for the shared Pages project to this same workflow, whose `runtime:pages:owner-enforce` step disables Git-triggered Pages deployments. The earlier ownership conflict is therefore resolved in source. Commerce's storefront, the Design System route and the Gateway Worker each keep their own protected release workflow. This documentation change authorizes no release.

### Quality Attributes

| Attribute | Requirement and verification |
|---|---|
| Performance / scalability | Bounded reads and zero-model discovery; existing owner suites and topology inspector, not new services |
| Security / observability | Exact identity, receipt and protected readback; keep unverified deployment claims closed |
| Offline / device reach | Browser-local views may work offline; provider mutations require connectivity; mobile/browser owner checks before release |
| TCO / token cost | Documentation adds $0 infrastructure and 0 runtime model calls; total managed, self-hosted and hybrid operating costs remain unmeasured |

## Diagram register

Diagrams are unchanged since version 1.6.6. Site `scripts/check-diagram-canvas-render.mjs` passed: 2 diagrams, 19 nodes, 22 edges, 4 clusters, no findings.

| Diagram | Class | Notation | Surface | Projects | Nodes | Edges | Clusters | Version |
|---|---|---|---|---|---|---|---|---|
| `COMP-1` | Component topology | `flowchart TB` | Markdown source → graph elements | yes | 8 | 12 | 0 | 10 |
| `TOP-1` | Runtime topology | `flowchart TB` | Markdown source → graph elements | yes | 11 | 10 | 4 | 7 |

## Integration Contracts and Interface Invariants

Commerce consumes JSON `commerce.discovery-provider/v1`, `commerce.checkout-provider/v1` and `commerce.marketplace-provider/v1` over HTTP/service bindings; exact digests and owner receipts gate effects. Graph’s Bundle Graph owns bundle/vendor splits and ordered settlement; D1 is a reference/projection store. OS owns shared dictionaries/resolution; ACOS owns safety interfaces; Commerce owns the admission implementation; Graph owns collaboration grammar/domain/payment/state; Commerce owns its control plane/DO/deploy boundary. Checkout retains upstream x402 guardrails and evidence (DR-2). `MARKETPLACE_PROVIDER` and `MARKETPLACE_SERVICE` are distinct interfaces, never aliases. Errors fail closed.

<a id="embedded-decision-records"></a>

## ADR: embedded decision records

### DR-1 — External marketplace research is reference-only
An MIT-licensed Node.js/PostgreSQL/Redis marketplace informed seller/commission/split/payout concepts. Decision: no import, fork, deployment or compatibility claim; identity stays in the private grounding log.

### DR-2 — Retain upstream x402 and join through the checkout owner
Decision: reuse Graph's x402 adapter through `commerce.checkout-provider/v1`; add no Commerce payment rail. Constraints: Apache-2.0 protocol and Fetch/Workers compatibility pass; network/facilitator portability is conditional on an implemented scheme. Prepare persists guardrails; replay returns the stored settlement. The historical zero-address `payTo` and absent paid replay receipt keep production readiness unproved. Primary historical evidence: [principles](https://github.com/x402-foundation/x402/blob/eb0d899ead358a88eb3899dd3f5051e990e02299/README.md#principles), [protocol](https://github.com/x402-foundation/x402/blob/eb0d899ead358a88eb3899dd3f5051e990e02299/specs/x402-specification-v2.md), [Workers integration](https://github.com/cloudflare/cloudflare-docs/blob/37b9c206ecbb92a87eeab0c6869a1e70675e7154/src/content/docs/agents/tools/payments/x402/index.mdx).

### DR-3 — Admission provider v3 binds the authorized effect and deployed identity
Decision: `commerce.agentic-os-admission-provider/v3` and `agentic-os-adapter-registration/v2` retain `authoring_mutation_intent` as the fifth body field, fixing v1's lossy four-field effect projection. A signed `agentic-graph-commerce-admission-authority/v1` binds authority; the provider independently checks inputs/operation/permit and atomically journals fence plus outcome, with zero rejected writes. Exact replay retains the original `acos-cloudflare-deployment-identity/v1` receipt. POST header `x-agentic-os-serving-deployment-identity` and authenticated `readyz` independently prove current serving identity; Commerce checks exact keys and candidate pins, so old receipt bytes prove no cutover.

### DR-4 — Reuse owner state and typed service bindings
Decision: discovery accepts supported structured intents only; checkout reuses issuance/settlement and a DO journal; marketplace extends existing D1 fence/outcome state. Add no database, queue, cache, model or ledger. Calls bind four-field evidence, checks/request/binding digests; bodies cap at 65,536 bytes.

### DR-5 — Authenticate private service-binding operations
Private transport grants no authority. Decision: `commerce-agentic-os-admission-auth/v1` signs admission URL/method/body digest and twelve authoring headers; `commerce-provider-auth/v1` signs checkout/marketplace request and evidence digests. Distinct protected HMAC secrets precede disclosure, parsing and mutation; secrets never enter receipts. Public runtime-evidence routes remain read-only.

### DR-6 — Release each owner with authenticated forward recovery

Decision: ACOS uses its own protected production controller to seal the exact protected-main source, artifact, manifest, and Graph authority; upload one inactive tagged version; compare-and-swap the exact 100% active baseline while preserving unmanaged bindings; activate that version; and authenticate `readyz` readback against its deployment identity and Graph authority. Ambiguous upload, activation, or readback produces a preserve-required receipt for an independently authenticated forward-recovery run.

Historical configured release design (requires Free-only migration): Commerce separately seals its tracked `config/production-core-services.json`, uploads core and edge inactive, deploys and proves the private sandbox Worker/container, compare-and-swaps the active sandbox/core/edge tuple before each activation, and proves the exact `airvio.co/agentic-commerce-os*` prefix. Bootstrap requires absence; steady state requires an authenticated predecessor receipt. Cloudflare cannot atomically activate this tuple and container rollout, so ambiguous effects are preserved for forward recovery and no path claims transactional rollback.

### DR-7 — Keep orchestration native to the harness

No composed repository may add an external agent-orchestration SDK as a build dependency. Existing Cloudflare platform primitives remain repository-owned implementation details; other model providers are inference endpoints behind an owned gateway, never a second orchestration layer.

### DR-8 — Specify future ownership transfer without migrating repositories

`agentic-os` remains the executable lifecycle/orchestration and admission-vocabulary SSOT; consumers use an exact pinned package rather than copied workflows. ACOS consumes OS invocation and retains safety interfaces and its Worker/state, Commerce retains its control plane, and Graph retains domain/payment runtimes. No repository, deployable asset, or state is physically migrated by this decision. A future native Worker and per-agent Durable Object memory tier is specification-only: identity, authorization, storage transfer, idempotent `@mem-` export, rehydration, and rollback require a separate owner-approved design and executable VCC/RAO.

The portable [Canvas authoring skill](../skills/canvas/SKILL.md) is OS-owned and packaged for on-demand consumption. It selects browser-document or structured-document capabilities from the available environment and has no repository-relative dependencies. Renderer, storage, execution and payment remain with their product owners. [portable-skills.test.mjs](../__tests__/portable-skills.test.mjs) checks relocation and resource resolution; native host rendering needs the selected host's own verification.

Successor state (2026-12-29): the approved [durable workflow consolidation](DURABLE-WORKFLOWS.md) moved the generic agent runtime, including reasoning continuity, from ACOS to OS `runtime/`, and admission to Commerce `src/admission`. ACOS keeps compatibility exports. Remaining application, documentation and deployment ownership still needs its own migration receipts.

### DR-9 — Gate merchant and shopping roles on demand

Future MCP/WebMCP merchant and shopping roles may compose `agentic-os` runtime with the existing Commerce control plane. Demand validation remains separately pending and does not block technical runtime implementation. Commercial role selection and first-dollar claims require real micro-SME interviews and willingness-to-pay evidence. Merchant writes remain staged for approval; checkout remains with the existing owner. No external-reference code, prompt, schema, skill, or test may be copied.

### DR-10 / ADR-10: One composition and topology owner
**Status**: Accepted for documentation candidate; integration pending. **Date**: 2026-09-09. **Context**: Two topology narratives disagree on commands, routes and deployment order. **Decision**: Reuse this guide for composition/topology, retain shared authoring rules in the website, and remove the replaced website document after the owner candidate exists. Product owners keep execution. **Alternatives Considered**: (1) Keep both Markdown/FOSS documents: no infrastructure cost, recurring manual reconciliation; (2) generate a second projection: no paid dependency, but another generator and staleness surface. Constraints reject competing owners; argumentation favors direct references; outranking selects consolidation by zero new runtime code and fewer maintained artifacts. **Rationale**: One owner removes the observed documentation disagreement without moving product code. **TCO Impact**: all options add $0 infrastructure/egress/model runtime cost; consolidation lowers duplicate editing, generation adds maintenance, and monthly totals/12-month savings are unmeasured. No new managed, self-hosted or hybrid deployment is introduced; no variant price or vendor-risk reduction is asserted. **Consequences**: Positive—one topology owner; negative—old file links need migration; neutral—runtime and release evidence remain with current owners. `DIR-DOC-PUBLISH-01` → `AC-TOPOLOGY-01` → this decision/ workspace topology → `VCC-TOPOLOGY-01` → `ER-TOPOLOGY-01` is the bidirectional trace. **RAO/SVO**: `RAO-TOPOLOGY-01` Writer consolidates source claims; `02` validator checks VCC output; `03` publisher exposes exact owner/references/removal candidates in that dependency order. Protected integration and exact clean lane cleanup follow the standing user authorization and green checks; runtime effects remain separate.

### DR-11 / ADR-11: One technology-stack and composition guide
**Status**: Accepted for this documentation change. **Date**: 2026-09-09. **Continuity**: `TAD-COMPOSE-ARCH-001` is retained; a file rename does not create a new contract identity. **Context / decision**: The website stack and OS composition guide overlap and conflict on ownership, economics and readiness. Consolidate supported material into `guides/TECH-STACK.md`, update live navigation and static observer inputs, then remove the website source after protected owner integration. Preserve original bytes through the immutable source link and digest above. **Alternatives / rationale**: Keep both, generate a mirror, or use one directly linked owner. Constraints reject duplicate authority and new dependencies; argumentation favors source-grounded revision links; outranking selects direct consolidation by minimum maintained artifacts and no runtime change. TCO impact is reduced duplicate editing; realized savings remain unmeasured. **Consequences / verification**: Old active paths must migrate across OS, Graph and website; historical references remain dated. `DIR-DOC-PUBLISH-01` / `AC-TOPOLOGY-01` → `RAO-STACK-01` writer consolidates supported claims → `RAO-STACK-02` validator runs OS checks and consumer link/schema checks → `RAO-STACK-03` publisher integrates owner, references and removal in order. `VCC-STACK-01` requires one bounded guide, no replaced active files, exact grounding hashes and green required PR checks; receipts establish documentation integration only.

## Cross-repository acceptance contract

This section separates publication, source acceptance, protected integration, and public delivery. `DE-DOC-PUBLISH-01` is the discoverable combined PRD/TAD/ADR and focused conformance test. `DE-RUNTIME-COMPOSE-01` is admission provider v3 / receipt v2, three owner adapters, the bounded four-component observer, and release-plan metadata injection. The observer requires four distinct canonical Git identities and binds every pass-contributing source read to its exact `HEAD` blob; it also binds each owner's singular package/lockfile resolution to an exact ancestor of the harness candidate, while selected cross-owner blobs are named by `catalog/composition-source-lock.json`. It compares the provider and consumer canonical admission fixtures byte-for-byte and verifies the tracked Commerce topology manifest and digest. It never imports, evaluates, spawns, or otherwise executes sibling candidate code. Owner suites remain the authority for HMAC, mutation, durability, replay, settlement, and route behavior; their local results may be recorded here but are not machine-bound or protected evidence in the observer report.

| Report field | Meaning |
|---|---|
| `sourceInterfaceContractsReady` | Exact static source identities, trees, blobs, canonical fixtures, and topology align |
| `sourceCandidateReviewReady` | The locked source candidate is clean and statically reviewable; no owner behavior or deployment is implied |
| `candidateCodeExecuted` | Always false; the observer has no sibling-code execution path |
| `ownerSuiteEvidenceObserved` / `protectedOwnerEvidenceObserved` | False until separately authenticated, exact-candidate receipts are joined |
| `productionRuntimeReady` | False until protected integration, required secrets, nonzero operator x402 payee, Cloudflare activation/readback, and one paid-route receipt all exist |

### Operator decision

`OP-20260903-FIX-RELEASE` records the 2026-09-03 Operator fix/release and production-runtime implementation requests. It authorizes the bounded owner-lane source implementations and each repository's normal protected review/integration path after named checks pass. It does not supply an x402 payee, provider credential, consumed release receipt, product-deployment authority, retirement authority, or cleanup proof.

### Documentation-publication criterion

| Criterion | Given / When / Then | VCC and check | Constraint | Local result |
|---|---|---|---|---|
| `AC-DOC-PUBLISH-01` | Given the imported draft and four pinned repositories, when the candidate is evaluated, then the README link resolves, grounding and required architecture sections exist, terminology is canonical, and every unproved runtime join remains visibly unverified or absent | `VCC-DOC-PUBLISH-01`: focused tests and the full repository check pass; exact-base classification records the authority-controlling scope | This candidate is bounded to this TAD, one canonical source lock, two public composition CLIs, two internal static inspectors, one trusted-Git helper, and three composition tests; sibling runtime implementation remains in owner lanes | Satisfied by final committed-scope classification; the exact ten-file scope contains no sibling-code execution helper |

### Runtime-composition criteria

| Criterion | VCC end state and independent check | Current result |
|---|---|---|
| `AC-RUNTIME-OWNERSHIP-01` | `VCC-RUNTIME-OWNERSHIP-01`: exact candidates for `agentic-canvas-os`, `agentic-graph`, and `agentic-commerce-os` pass owner suites and every consumer/provider join resolves to one versioned contract | Source-review ready when the static lock passes and exact local owner-suite evidence is recorded; delivery remains unsatisfied without protected integration, active versions, binding pins, and live readback |
| `AC-RUNTIME-AUTHORITY-02` | `VCC-RUNTIME-AUTHORITY-02`: every changed repository independently yields current claim, review, integration, release, and cleanup-boundary receipts joined to its exact candidate | Unsatisfied; no current exact-candidate integration, release, retirement, or cleanup receipt is joined across the independently owned repositories |
| `AC-RUNTIME-X402-03` | `VCC-RUNTIME-X402-03`: `agentic-graph` production configuration has a non-placeholder payee and its checkout-provider adapter passes owner, Commerce, paid-resource, settlement-readback, and exact-replay checks | Unsatisfied; the source adapter passes, but the production payee and paid deployment receipt are absent |

### Publication RAO
Historical `RAO-DOC-01` implementer produces `DE-DOC-PUBLISH-01`; `RAO-DOC-02` validator checks `VCC-DOC-PUBLISH-01`; `RAO-DOC-03` publisher exposes the exact candidate; `RAO-DOC-04` integrator requires its own exact authenticated authority and green checks. Each depends on the preceding step. Current consolidation instead uses ADR-10’s `RAO-TOPOLOGY-01`–`03` and `AC-TOPOLOGY-01`.

### Runtime RAO

| RAO Step | Depends on | Role | Atomic action | Measurable outcome |
|---|---|---|---|---|
| `RAO-RUNTIME-01` | none | `agentic-canvas-os` owner | Publish admission provider v3 / receipt v2, signed Graph authority validation, instruction resolution, and durable fence/outcome journal | Native provider suite and Commerce cross-lane request pass |
| `RAO-RUNTIME-02` | none | `agentic-graph` owner | Publish discovery, checkout, and marketplace provider adapters | Owner suites prove exact contracts, zero-model discovery, one settlement effect, and fenced marketplace mutation |
| `RAO-RUNTIME-03` | `RAO-RUNTIME-01`, `RAO-RUNTIME-02` | `agentic-commerce-os` owner | Consume the exact owner-published admission generation and signed Graph authority, plus authenticated discovery and bounded evidence bindings; stage its core, edge, and private-sandbox Workers behind `airvio.co/agentic-commerce-os*` | Consumer domain/Worker suites, owner-scoped contract checks, release-controller recovery, and three-Worker dry bundles pass |
| `RAO-RUNTIME-04` | `RAO-RUNTIME-01`–`03` | `agentic-os` evaluator | Run `npm run composition:runtime:check -- <four exact roots>` | One v2 static-source report names four canonical components, sets `sourceCandidateReviewReady`, and keeps `productionRuntimeReady` false |
| `RAO-RUNTIME-05` | `RAO-RUNTIME-04` | Repository publishers | Create exact source commits and protected reviews independently | Four immutable review heads and current required checks |
| `RAO-RUNTIME-06` | `RAO-RUNTIME-05` | Repository integrators | Consume each repository's authenticated integration authority in dependency order | Protected main revisions and integration receipts match reviewed trees |
| `RAO-RUNTIME-07` | `RAO-RUNTIME-06` | `agentic-graph` operator | Supply protected evidence metadata, provider credential, and operator-owned x402 payee | Configuration preflight contains no placeholder, missing secret, or sentinel |
| `RAO-RUNTIME-08` | `RAO-RUNTIME-07` | Release controller | Consume exact-candidate human authorization and activate owner versions | Upload, activation, migration, route, preserve-required, forward-recovery, and binding receipts are sealed without claiming transactional rollback |
| `RAO-RUNTIME-09` | `RAO-RUNTIME-08` | Evaluator | Run mobile discovery → confirm → settlement readback → exact replay → marketplace read | One paid effect, byte-identical replay, zero-token discovery/read routes, and matching evidence pins |
| `RAO-RUNTIME-10` | `RAO-RUNTIME-09` | Cleanup authority | Retire only exact clean source lanes with joined receipts | Canonical checkouts fast-forward and unrelated worktrees remain untouched |

Baseline coverage: `2/2` directives, `14/14` RAOs; ADR-10 adds topology trace without renewing runtime authority.

## Evidence references

| ID | Invocable check | Recorded result | Surface | Scope |
|---|---|---|---|---|
| `ER-TOPOLOGY-01` | Source SHA/path inspection, YAML parse, static topology inspector, focused/full checks and stale-reference scan | Results recorded at consolidation handoff; runtime checks not rerun | Authoring | Seven-repository declarations, topology input revision and reference/removal candidates only |
| `ER-STATE-01` | Public GET requests, GitHub release-run history, a read-only Cloudflare Worker list, `composition:runtime:check` at the locked revisions, and manifest reads at the listed revisions | [Current state](#current-state) and fleet stack, 2026-12-29 | Authoring | Observed surfaces only; no owner suite, payment, secret or binding was exercised |
| `ER-GROUND-001` | Exact-revision source inspection named in the grounding record | Claim dispositions recorded on 2026-09-03 | Authoring | Establishes document inputs only |
| `ER-DOC-001` | `node --test __tests__/composition-architecture.test.mjs` | Final focused result recorded at handoff | Authoring | Satisfies the document-specific assertions in `VCC-DOC-PUBLISH-01` |
| `ER-CROSS-REPO-001` | `npm run composition:runtime:check -- --agentic-os-root=… --agentic-canvas-os-root=… --agentic-graph-root=… --agentic-commerce-os-root=…` | Exact Git origins/revisions/trees, locked artifact blobs, identical admission fixtures, and the canonical Commerce topology manifest align at clean candidates | Authoring | Establishes static `sourceCandidateReviewReady`; candidate code was not executed and owner/protected/runtime evidence remains false |
| `ER-ADMISSION-001` | Native ACOS and Commerce owner suites for the exact source-lock candidates | HMAC-before-parse, zero-write rejection, Graph authority, ACOS deployment identity, durable outcome, and restart replay behaviors pass locally | Owner authoring lanes | Separately recorded owner-suite evidence for `RAO-RUNTIME-01`; it is not machine-bound by the central observer and authorizes no integration or deployment |
| `ER-PROVIDERS-001` | `agentic-graph` commit `fcf29326` full affected CI and production-shaped dry bundles | Discovery, checkout, and marketplace adapters pass bounded evidence, exact replay, fencing, authenticated mutation, response parity, zero-model assertions, 2,209 runtime tests, storage and package gates | Owner authoring lane | Separately recorded owner-suite evidence for `RAO-RUNTIME-02`; npm's retiring audit endpoint returned HTTP 400 and deployment remains absent |
| `ER-COMMERCE-001` | Exact source-lock Commerce candidate `npm run check:implementation` and production dry bundles | Domain, unit, Worker, persistence-compatibility, exact ACOS identity, named checks, and bounded production bundles pass locally | Owner authoring lane | Owner-suite evidence for `RAO-RUNTIME-03`; the central observer does not execute it and protected integration remains closed |
| `ER-AUTHORING-001` | `npm run check` | Final repository result recorded at handoff | Authoring | Satisfies the repository-wide assertion in `VCC-DOC-PUBLISH-01`; satisfies no delivered-runtime VCC |
| `ER-SCOPE-002` | `npm run autonomy:class -- --base=origin/main --head=HEAD --json` plus exact committed name-only diff | Final immutable candidate: this TAD, one lock, one trusted-Git helper, two public composition CLIs, two internal static inspectors, and three composition tests | Authoring | Exact ten-file committed write-scope check for `VCC-DOC-PUBLISH-01`; removed marketplace/module-loader helpers contribute no final diff |

## Verification conditions

| VCC | Condition | Independent check | Current result |
|---|---|---|---|
| `VCC-TOPOLOGY-01` | One guide contains seven owners and actual routes/release boundaries; replaced document is absent in removal candidate and live references target this owner | YAML, source links, static inspector, repository checks and exact diff/reference scan (`ER-TOPOLOGY-01`) | Candidate verification at handoff; integration/delivery not established |
| `VCC-DOC-PUBLISH-01` | The bounded document-and-observer candidate is discoverable, grounded, complete for its declared scope, terminology-safe, and explicit about every open runtime join | Focused tests, full repository check, and exact-base committed-scope classification | Satisfied by the immutable ten-file candidate and final `ER-SCOPE-002` |
| `VCC-RUNTIME-OWNERSHIP-01` | Every intended runtime consumer/provider join in Diagram `COMP-1` resolves to exactly one owner-published versioned contract at exact passing candidates | Exact owner suites, static four-root source lock, and protected evidence-pin readback | Unsatisfied for delivery; static source and separately recorded local owner suites converge, but integrated/deployed revisions, pins, and live readback are absent |
| `VCC-RUNTIME-AUTHORITY-02` | Each changed repository has its own current claim, lane, review, integration proof, and release boundary | Authenticated consumer lifecycle evaluator | Unsatisfied; no exact consumed integration or release receipt exists for the refreshed candidates |
| `VCC-RUNTIME-X402-03` | The existing `agentic-graph` x402 path satisfies production configuration and the checkout-provider adapter preserves Commerce receipt/evidence semantics | Owner/Commerce suites plus paid production and exact-replay probes | Unsatisfied; adapter source passes, but operator payee and paid delivery evidence are absent |

Historical `local_rung: dev-proven` records owner-suite/static baseline evidence, not this topology refresh. Current delivery remains `undocumented`; the three runtime VCCs require exact integration/live evidence.

## Known gaps

- Historical source/owner suites do not establish current integration, delivery, storage or route identity.
- The observer proves static source review only; owner suites prove HMAC, durable replay and settlement.
- `sourceCandidateReviewReady` does not set `productionRuntimeReady`. Protected integration, authenticated
  release authority, required secrets, nonzero operator x402 payee, Cloudflare activation/readback and paid
  settlement/replay receipts remain separate mandatory evidence.
- Authentication keys, discovery bearer token and operator payee require exact current owner readback; earlier missing-input lists are historical.
- Graph's `MARKETPLACE_SERVICE` and Commerce's `MARKETPLACE_PROVIDER` need separate live binding readback.
- Avalanche equivalence was not proved; DR-8 memory tier is unbuilt; DR-9 roles lack pain/WTP evidence.
- `composition:runtime:check` passes only against checkouts at the locked revisions. Refresh the lock when a locked contract changes and before a release; the release pin check refuses more than 128 commits of drift.
- `ACOS_ADMISSION` must target a deployed admission owner, and the two Commerce configurations need distinct Worker names or an explicit cutover, before a full-topology release.
- Graph, Canvas, Trading and MSME Launch have no root license; the owner must choose one before any FOSS claim.
- GameXR/Graph release ownership is reconciled in source; an exact GameXR candidate receipt was not inspected.
- No external code/schema import, wallet creation, bypass, synthetic payment or runtime-owner transfer occurs.

## Lane topology and deploy boundaries

The generic historical authoring→mirror→delivery drawing is replaced by the actual Graph sequence above. Repository-local lanes retain independent claim, exact review, integration and cleanup receipts. Source resides on the operator device; generated mirrors and delivery are provider-owned. The consolidation authorizes documentation integration and exact clean lane cleanup when green; it renews no historical runtime authority.

### Deploy Boundary Register

| Boundary | From lane | To lane | Evidence Reference | Operator instruction | Rollback statement | State |
|---|---|---|---|---|---|---|
| Composition publication | Authoring | Protected source | `ER-TOPOLOGY-01`, required CI | Consolidation request and standing green-merge authorization | Revert exact documentation commit through protected review; run checks | authorized; exact required checks and integration receipt pending |
| Graph product | Generated candidate | Delivery, then verified mirror | Graph release workflow and exact browser/runtime receipts | none in this increment | Owner release recovery; preserve sibling artifacts and exact prior evidence | closed |
| Shared Pages / GameXR | Source / mirror candidate | Delivery | Graph release workflow owns the project; exact GameXR release evidence not inspected | none in this increment | Graph release owner restores the prior Pages deployment | closed |
| Commerce storefront | Source | `airvio.co/agentic-commerce-os/` | [Run 46246511830](https://github.com/huijoohwee/agentic-commerce-os/actions/runs/46246511830) | none in this increment | Commerce local-first release owner and its retained reader version | live since 2026-11-29; outside the governed chain |

## MVP — reference implementation

`TAD-COMPOSE-ARCH-001@1.7.0` selects one source-locked composition whose ownership and interfaces agree. Reuse the PRD acceptance and TAD owners above; deferred features stay outside this slice. Verify that acceptance with `npm run composition:runtime:check` and the affected repository checks, preserving their exact source, result and authoring surface. The named command is a check plan; existing observations above retain their original scope and revision.

## GTM — reference implementation

The initial user is a solo developer or operator completing the selected engineering outcome. WTP, priced-offer acceptance, collected payment and repeat use remain unvalidated. Reuse this free local slice for a timed pilot before considering a hosted service; reject paid infrastructure until buyer evidence justifies it.

Experience assessment for `TAD-COMPOSE-ARCH-001@1.7.0` in the authoring environment: Core Requirements & Functionality, Innovation & Theme Alignment, Technical Execution & Integration, and Usefulness & Agentic Experience are all **unassessed**. No user-study evidence is attached; the document owner must record one timed pilot and criterion-specific observations before rating them. Keep token usage, active minutes, provider waits and actual cost separate; no savings or revenue follows from structural checks.
