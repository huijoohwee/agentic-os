---
title: "Workspace Document Owners"
doc_type: "Index"
version: "1.2.6"
date: "2026-12-16"
lang: "en-US"
owner: "agentic-os"
frontmatter_contract: "required"
load_policy: "on-demand"
---

# Workspace document owners

Start here to find the source owner across the seven repositories. This is a routing index;
definitions, guidelines, product contracts and evidence remain at the linked owners.
Use the [Gateway reference index][gateway] for pinned planning guidelines, the JSON-LD context, dictionaries, the runtime command catalog and skills. Each ID links to an exact owner file and digest.

## Shared concerns

| Need | Authoritative entry point |
|---|---|
| Document authoring and ownership rules | [Documentation guidelines][documentation] |
| Naming conventions and syntax profile selection | [Conventions and syntax guidelines][conventions] |
| Agent experience maturity and evidence gaps | [Four-criterion rubric][maturity] |
| Common YAML frontmatter | [Runtime frontmatter guidelines][frontmatter] |
| Bounded parsed metadata API | [Shared frontmatter boundary](guides/FRONTMATTER.md) |
| Markdown validation and template maintenance plan | [Documentation-management PRD/TAD/ADR/MVP/GTM](guides/prd-tad-adr-mvp-gtm-documentation-management.md) |
| Native design enforcement plan behind the design export | [Design-enforcement PRD/TAD/ADR/MVP/GTM](guides/prd-tad-adr-mvp-gtm-design-enforcement.md) |
| Completed spatial stabilization slice | [Spatial-stabilization PRD/TAD/ADR/MVP/GTM](guides/spatial-stabilization-prd-tad-adr-mvp-gtm.md) |
| CID, RAO, SVO and specification fields | [`guideline/prd-tad-adr-mvp-gtm`][gateway], [shared semantic schema][semantics] |
| `/`, `#`, `@` dictionary definitions and consumption | [Invocation dictionary owner](guides/INVOCATION-DICTIONARIES.md) |
| Executable harness invocation grammar | [Invocation contract](docs/INVOCATION.md) |
| Global development lifecycle | [ADLC runtime profile](docs/adlc-runtime-rules.md), [`guideline/adlc`][gateway] |
| Public-source archive handling | [Private archive policy](guides/PRIVATE-ARCHIVE-POLICY.md) |
| Start, release, deploy, or cleanup work | [Start](docs/START-WORKFLOW.md), [release](docs/RELEASE-WORKFLOW.md), [deploy](guides/DEPLOY-WORKFLOW.md) — global protocol, repo-local mechanics |
| Shared workspace startup, source freshness and offline retrieval | [Workspace routine](guides/WORKSPACE.md), [memory format](guides/MEMORY.md) |
| Cache lifecycle, reuse, retention and measured cost | [Shared cache policy](guides/CACHE.md) |
| Divide work across devices and check write boundaries | [Fleet allocation](FLEET.md) |
| Central planning records and current task state | [Workspace TODO contract][todo], [Workspace Kanban][kanban] |
| Visual and lifecycle skills | [Canvas skill](skills/canvas/SKILL.md), [Lifecycle](skills/lifecycle/SKILL.md) |
| Universal Web App and PWA skill | [Web App skill](https://github.com/huijoohwee/agentic-skills/blob/main/skills/web-app/SKILL.md) |
| Orchestration, workflow and schedule skill | [Orchestration skill](skills/orchestration/SKILL.md) |
| Customization, bundle and migration skill | [Customizations skill](skills/customizations/SKILL.md) |
| Forensic dossier skill | [Software Forensics](skills/software-forensics/SKILL.md) |
| Trading and firmware skills | [Trading](skills/trading/SKILL.md), [ESP-IDF](skills/esp-idf/SKILL.md) |
| Architecture and repository composition | [Technology and ownership decisions](guides/TECH-STACK.md) |
| Implemented lifecycle features and specification | [Features](guides/FEATURES.md), [PRD/TAD/ADR](guides/PRD-TAD-ADR-MVP-GTM.md) |
| Find a shared capability owner from a task phrase | [Single-owner action-first capability index](guides/prd-tad-adr-mvp-gtm-single-owner-action-first-capability-index.md) |
| Past, current and future product features | [Central roadmap register](catalog/feature-roadmap.json), [derived views](guides/FEATURES.md) |
| Feature cost and budget continuity | [Cost register](catalog/costs.json), [portfolio cost view](guides/COSTS.md), [`guideline/pd-bp-fm`][gateway] |
| Validated learning and audience projections | [`guideline/lean-startup`][gateway], [`guideline/pitch-deck`][gateway], [`guideline/business-plan`][gateway] and [`guideline/financial-model`][gateway] |
| Executable check discovery and evidence | [Shared testing](test/README.md) |
| Stream observations into portable dashboards | [Observation and template boundary](guides/STREAM-DASHBOARDS.md) |

The website's [guideline and schema map][guideline-map] owns its on-demand guideline inventory.
The [repository check catalog](test/repositories.json) owns check-owner membership, script/workflow
references, `releaseCommon`, and declared `worktreeCleanup`. It does not store lane checkouts.
The [composition source lock](catalog/composition-source-lock.json) owns accepted composition revisions.
Follow those existing registries; this page does not repeat their inventories, commands, pins or verdicts.
The action-first capability index is a read-only navigation view over the fleet registry; it maps task
phrases to pinned owner sources without replacing the registry, owner plans or evidence.

Planning is centralized in private `huijoohwee/.workspace/.todo`: the TODO contract owns immutable records and
Kanban owns current task state. The website and Canvas retain migration routes, not writable copies.
The planning owner validates imported record hashes and the board projection.

[gateway]: https://github.com/huijoohwee/agentic-gateway/blob/faab27a5bae87e72faaa2165e4804fb0a22e7e23/references/README.md
[todo]: https://github.com/huijoohwee/.workspace/blob/main/.todo/docs/TODO.md
[kanban]: https://github.com/huijoohwee/.workspace/blob/main/.todo/docs/kanban.md

## Repository concerns

Each row identifies a local documentation owner. Shared concerns above apply by reference;
a product's rules and executable validators stay beside its implementation.

| Repository | Local responsibility | Entry points |
|---|---|---|
| `agentic-os` | Shared lifecycle, reusable contracts, catalogs and skills | [README](README.md), shared concerns above |
| `huijoohwee.github.io` | Common authoring guidelines, semantic schemas and reusable planning validators | [Guidelines][guidelines], [schema map][guideline-map] |
| `agentic-commerce-os` | Commerce control plane, buyer loop and product readiness | [README][commerce], [MVP/GTM][gtm], [runtime][commerce-runtime] |
| `agentic-canvas-os` | Agent application contracts and local documentation control surface | [Docs index][canvas], [product rules][canvas-rules] |
| `agentic-graph` | Graph/browser execution and shared deployment orchestration | [README][graph], [readiness][graph-runtime], [collaboration][graph-collaboration] |
| `huijoohwee` | Generated production mirror and its local acceptance contract | [Mirror routing][mirror], [readiness][mirror-runtime] |
| `GameXR` | Spatial frontend, native adapter and source-artifact handoff | [README][game], [design][game-design], [release][game-release] |

Graph's protected release workflow owns generated mirror publication. Follow the mirror routing contract
back to Graph before changing generated output. A link to a repository is not deployment authorization.
Canvas application code, Graph execution and Commerce behavior do not move into `agentic-os`
merely because an agent uses them. Shared ownership follows responsibility, not the word "agent".

## Document placement and lifecycle

Keep one editable source per concern, beside its implementation owner in that repository's existing
directory convention. Shared authoring rules stay at [their owner][documentation]; this page routes them.

The shared geographic plan and evidence live with [agentic-geo](https://github.com/huijoohwee/agentic-geo/tree/main/docs). Graph retains its [Mapping Stack](https://github.com/huijoohwee/agentic-graph/blob/main/docs/documents/agentic-graph-mapping-stack-prd-tad-adr-mvp-gtm.md) and [Local POI Directory](https://github.com/huijoohwee/agentic-graph/blob/main/docs/documents/agentic-graph-local-poi-directory-prd-tad-adr-mvp-gtm.md) product plans. The Joohwee entries in the immutable snapshot below identify historical source locations.

For PRD/TAD/ADR/MVP/GTM, update the existing plan at a stable filename. Join all five roles by continuity
ID and exact revision, including companions. Follow the owner's naming/templates; do not relocate plans
merely to standardize folders. Lifecycle plans belong to OS; product plans belong to their product owner.

`huijoohwee.github.io/docs/documents` holds website-owned documents or explicit projections/references
to another source. Published copies identify that source and exact revision; edits return to the source.
A folder named `docs` or a published plan proves neither live deployment nor implemented readiness.

Use Git history for prior revisions. If a retained snapshot is needed, mark it historical and record its
source repository/path, exact revision, digest and successor. `joohwee/prd-tad-ard` becomes an archive only
through an explicit handoff; its directory name alone does not make existing plans historical.

When moving a source, preserve its bytes/history, repair inbound links and identify the successor in
the reviewed migration. Retire competing editable copies through that handoff. Reuse the existing
[Fleet ownership check](FLEET.md#cross-repository-source-ownership) for duplicate plans and exact historical
exclusions; source review still resolves semantic overlap. Archive/publication status grants no effects.

## Tracked PRD/TAD/ADR/MVP/GTM map

This is a navigation snapshot of files present in Git trees at the immutable owner commits linked below. Each editable plan stays in its repository; this page does not copy plan content. The repository role is the fleet registry's broad role. For a specific document, follow its declared owner and source references.

Only Git-tracked files are listed. Local `.local-plans/`, `.tmp/`, `.artifacts/`, and worktree-only changes
are drafts or workflow evidence; they are not canonical documents and do not establish ownership. Keep those
local inputs separate from the tracked owner map. In the AOS clone, local plans belong in `.local-plans/` or
an admitted lane; do not recreate the former ignored `undocumented-draft/` directory. A same-named tracked
folder in a product repository remains that owner's source. Missing frontmatter values are shown as `—`; do
not infer them from filenames.

A repeated continuity ID can identify related documents or revisions. Use the exact repository, path, declared owner, and revision to distinguish records; the ID alone does not prove a conflict. The local AOS fleet ownership check on 2026-12-11 reported 15 registered repositories, 740 artifacts, 182 planning families, and zero findings (`authority: false`).

| Repository · fleet role | Tracked document · immutable source | Declared owner · continuity ID · revision/version |
|---|---|---|
| `huijoohwee/agentic-base` · `source` | [Shared View Token Adoption](https://github.com/huijoohwee/agentic-base/blob/cef5851df13f1b9df233a10f9ed3933ab203ffdc/docs/prd-tad-adr-mvp-gtm-design-system-token-adoption.md) (`docs/prd-tad-adr-mvp-gtm-design-system-token-adoption.md`) | `Portable structured-data and file product function` · `BASE-DESIGN-TOKEN-ADOPTION-001` · `0.4.9` |
| `huijoohwee/agentic-base` · `source` | [Shared Settings Host Adapter](https://github.com/huijoohwee/agentic-base/blob/cef5851df13f1b9df233a10f9ed3933ab203ffdc/docs/prd-tad-adr-mvp-gtm-settings-host-adapter.md) (`docs/prd-tad-adr-mvp-gtm-settings-host-adapter.md`) | `agentic-base shared views` · `BASE-SHARED-SETTINGS-HOST-001` · `0.1.0` |
| `huijoohwee/agentic-base` · `source` | [agentic-base: Headless Data and Views](https://github.com/huijoohwee/agentic-base/blob/cef5851df13f1b9df233a10f9ed3933ab203ffdc/prd-tad-adr-mvp-gtm-agentic-base.md) (`prd-tad-adr-mvp-gtm-agentic-base.md`) | `Portable structured-data and file product function` · `headless-data-base` · `0.9.46` |
| `huijoohwee/agentic-canvas-os` · `source` | [Agentic Canvas Suite - Codebase Grounding](https://github.com/huijoohwee/agentic-canvas-os/blob/f6c10c7b0fc4ae047685273267742f341f4dc51a/docs/prd-tad-adr-mvp-gtm-agentic-canvas-suite-grounding.md) (`docs/prd-tad-adr-mvp-gtm-agentic-canvas-suite-grounding.md`) | `Product and documentation maintainers` · `PRD-TAD-ADR-AGENTIC-CANVAS-SUITE-001` · `0.3.0` |
| `huijoohwee/agentic-canvas-os` · `source` | [Agentic Canvas Suite - Planning Record](https://github.com/huijoohwee/agentic-canvas-os/blob/f6c10c7b0fc4ae047685273267742f341f4dc51a/docs/prd-tad-adr-mvp-gtm-agentic-canvas-suite-planning-record.md) (`docs/prd-tad-adr-mvp-gtm-agentic-canvas-suite-planning-record.md`) | `Product and documentation maintainers` · `PRD-TAD-ADR-AGENTIC-CANVAS-SUITE-001` · `0.3.2` |
| `huijoohwee/agentic-canvas-os` · `source` | [Agentic Canvas Suite - Local Codebase Evidence Review](https://github.com/huijoohwee/agentic-canvas-os/blob/f6c10c7b0fc4ae047685273267742f341f4dc51a/docs/prd-tad-adr-mvp-gtm-agentic-canvas-suite.md) (`docs/prd-tad-adr-mvp-gtm-agentic-canvas-suite.md`) | `Product and documentation maintainers` · `PRD-TAD-ADR-AGENTIC-CANVAS-SUITE-001` · `0.3.2` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Agentic Commerce OS Solopreneur MVP-to-GTM Sprint](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-20260909T1320Z-solopreneur-mvp-gtm.md) (`docs/prd-tad-adr-mvp-gtm-20260909T1320Z-solopreneur-mvp-gtm.md`) | `Solo Founder / AI Orchestrator` · `PRD-TAD-ADR-COMMERCE-MVP-GTM-001` · `1.2.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [prd-tad-adr-mvp-gtm-a2a-x402-monetization.md](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-a2a-x402-monetization.md) (`docs/prd-tad-adr-mvp-gtm-a2a-x402-monetization.md`) | `—` · `—` · `—` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Commerce A2MCP Services](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-a2mcp-services.md) (`docs/prd-tad-adr-mvp-gtm-a2mcp-services.md`) | `Commerce product owner` · `PRD-TAD-ADR-COMMERCE-A2MCP-001` · `0.5.6` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Business Transfer Catalogue and Takeover Check](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-agentic-commerce-os.md) (`docs/prd-tad-adr-mvp-gtm-agentic-commerce-os.md`) | `Commerce product function` · `COMMERCE-CONTROL-PLANE-001` · `0.5.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [Agentic Commerce Playbook: headless rule packs for buyer-side and seller-side agents](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-agentic-commerce-playbook.md) (`docs/prd-tad-adr-mvp-gtm-agentic-commerce-playbook.md`) | `Commerce product function` · `AGENTIC-COMMERCE-PLAYBOOK-001` · `0.1.3` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference answers for small-business agents: sourced, dated, read-only records from published data](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-agentic-msme-mcp.md) (`docs/prd-tad-adr-mvp-gtm-agentic-msme-mcp.md`) | `Commerce product function` · `MSME-REFERENCE-DATA-001` · `0.2.1` |
| `huijoohwee/agentic-commerce-os` · `source` | [Commerce Shared Design Token Adoption](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-commerce-design-system-tokens.md) (`docs/prd-tad-adr-mvp-gtm-commerce-design-system-tokens.md`) | `Commerce product function` · `COMMERCE-DESIGN-SYSTEM-TOKENS-001` · `0.1.13` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Native Commerce Workspace Increment](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-commerce-workspaces.md) (`docs/prd-tad-adr-mvp-gtm-commerce-workspaces.md`) | `Commerce product architecture` · `edge-commerce-agent-mvp` · `0.26.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [Agentic Design System route release](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-design-system-route.md) (`docs/prd-tad-adr-mvp-gtm-design-system-route.md`) | `agentic-commerce-os` · `DESIGN-SYSTEM-ROUTE-01` · `0.1.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [Driver Planning Model — PRD/TAD/ADR/MVP/GTM](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-driver-planning-model.md) (`docs/prd-tad-adr-mvp-gtm-driver-planning-model.md`) | `Product Manager function` · `PRD-TAD-ADR-DRIVER-PLANNING-MODEL-001` · `0.1.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Native Commerce, Workspaces and First-Dollar Boundary](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-edge-commerce-agent.md) (`docs/prd-tad-adr-mvp-gtm-edge-commerce-agent.md`) | `Commerce product architecture` · `edge-commerce-agent-mvp` · `0.23.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Commerce Planning Evidence Handoff](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-handoff.md) (`docs/prd-tad-adr-mvp-gtm-handoff.md`) | `Commerce verification evidence` · `PRD-TAD-ADR-COMMERCE-MVP-GTM-001` · `1.2.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Shared Utility and Invocation Reuse](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-native-commerce-shared-utils.md) (`docs/prd-tad-adr-mvp-gtm-native-commerce-shared-utils.md`) | `Commerce product architecture` · `NATIVE-COMMERCE-TRANSFER-001` · `0.2.1` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Native Transfer Architecture and Evidence](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-native-commerce-transfer-architecture.md) (`docs/prd-tad-adr-mvp-gtm-native-commerce-transfer-architecture.md`) | `Commerce product architecture` · `NATIVE-COMMERCE-TRANSFER-001` · `0.2.1` |
| `huijoohwee/agentic-commerce-os` · `source` | [Reference Implementation — Native Commerce Transfer Ecosystem](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-native-commerce-transfer.md) (`docs/prd-tad-adr-mvp-gtm-native-commerce-transfer.md`) | `Commerce product architecture` · `NATIVE-COMMERCE-TRANSFER-001` · `0.2.1` |
| `huijoohwee/agentic-commerce-os` · `source` | [Adopt shared clean worktree removal](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-shared-clean-worktree.md) (`docs/prd-tad-adr-mvp-gtm-shared-clean-worktree.md`) | `agentic-commerce-os` · `agentic-commerce-os-shared-clean-worktree-adoption` · `1.0.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [Storage Management Static Route with Live Checkout Preserved](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-storage-management-route-preserving-live.md) (`docs/prd-tad-adr-mvp-gtm-storage-management-route-preserving-live.md`) | `agentic-commerce-os` · `COMMERCE-STORAGE-MANAGEMENT-ROUTE-001` · `0.4.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [E2E Storage Management Route](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-storage-management-route.md) (`docs/prd-tad-adr-mvp-gtm-storage-management-route.md`) | `agentic-commerce-os` · `COMMERCE-STORAGE-MANAGEMENT-ROUTE-001` · `0.1.0` |
| `huijoohwee/agentic-commerce-os` · `source` | [Student Housing Comparison Workspace](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/docs/prd-tad-adr-mvp-gtm-student-housing-workspace.md) (`docs/prd-tad-adr-mvp-gtm-student-housing-workspace.md`) | `Commerce product function` · `HOUSING-COMPARISON-001` · `0.3.1` |
| `huijoohwee/agentic-design-system` · `source` | [Agentic Design System — Shared Ownership and Singleton Tokens](https://github.com/huijoohwee/agentic-design-system/blob/d449aaeef5aed019b480b6f73eb64c70c928f503/prd-tad-adr-mvp-gtm-agentic-design-system.md) (`prd-tad-adr-mvp-gtm-agentic-design-system.md`) | `Design-system product function` · `DESIGN-TOKEN-ADOPTION-001` · `0.9.32` |
| `huijoohwee/agentic-gateway` · `source` | [Capability gateway — reference implementation: agentic-gateway WhatsApp Cloud](https://github.com/huijoohwee/agentic-gateway/blob/d5bf08c7d3dd12fd4a10863eafbfa92a6af91954/docs/prd-tad-adr-mvp-gtm-agentic-gateway-whatsapp-cloud.md) (`docs/prd-tad-adr-mvp-gtm-agentic-gateway-whatsapp-cloud.md`) | `Integration Engineering` · `portable-capability-gateway-whatsapp-cloud` · `1.1.0` |
| `huijoohwee/agentic-gateway` · `source` | [Capability gateway — reference implementation: agentic-gateway](https://github.com/huijoohwee/agentic-gateway/blob/a2ceec4834c85722104fae76e712caa6e6b6caf4/docs/prd-tad-adr-mvp-gtm-agentic-gateway.md) (`docs/prd-tad-adr-mvp-gtm-agentic-gateway.md`) | `Integration Engineering` · `portable-capability-gateway` · `1.1.0` |
| `huijoohwee/agentic-gateway` · `source` | [Portable table handoff — reference implementation: Lark Suite](https://github.com/huijoohwee/agentic-gateway/blob/a2ceec4834c85722104fae76e712caa6e6b6caf4/docs/prd-tad-adr-mvp-gtm-lark-suites.md) (`docs/prd-tad-adr-mvp-gtm-lark-suites.md`) | `Integration Engineering` · `portable-table-handoff` · `1.0.1` |
| `huijoohwee/agentic-graph` · `source` | [Geo+XR Cinema Aigeddon — Product, Architecture, Decisions, MVP, and GTM](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-agentic-graph-geo-xr-cinema-aigeddon.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-graph-geo-xr-cinema-aigeddon.md`) | `Product architecture` · `PLAN-GEO-XR-CINEMA-AIGEDDON` · `0.12.0` |
| `huijoohwee/agentic-graph` · `source` | [Agentic-Graph Reverse-Engineering Surface — PRD/TAD/ADR/MVP/GTM](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-agentic-graph-reverse-engineering-surface.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-graph-reverse-engineering-surface.md`) | `Technical Writer function` · `PRD-TAD-ADR-AGENTIC-GRAPH-RE-SURFACE-001` · `0.1.0` |
| `huijoohwee/agentic-graph` · `source` | [Agentic-Graph — Native Canvas Authoring, Prompt-to-Canvas Turns and Replay](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-agentic-graph.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-graph.md`) | `Technical Writer function` · `PRD-TAD-ADR-AGENTIC-GRAPH-CANVAS-AUTHORING-001` · `0.1.0` |
| `huijoohwee/agentic-graph` · `source` | [Local 3D Authoring MCP Integration — Refined Option B](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-blender-mcp.md) (`docs/documents/prd-tad-adr-mvp-gtm-blender-mcp.md`) | `agentic-graph` · `BLENDER-MCP-INTEGRATION-001` · `0.1.0` |
| `huijoohwee/agentic-graph` · `source` | [Native Block Editor and Four-Format Workspace](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-block-editor.md) (`docs/documents/prd-tad-adr-mvp-gtm-block-editor.md`) | `Editor Workspace product engineering` · `NATIVE-BLOCK-EDITOR-001` · `1.4.4` |
| `huijoohwee/agentic-graph` · `source` | [Reference implementation — Graph Markdown documentation maintenance](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-documentation-management.md) (`docs/documents/prd-tad-adr-mvp-gtm-documentation-management.md`) | `Graph documentation maintainers` · `DOC-MGMT-GRAPH-001` · `0.1.0` |
| `huijoohwee/agentic-graph` · `source` | [Graph to GameXR simulated drone flight path](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-drone-flight-path.md) (`docs/documents/prd-tad-adr-mvp-gtm-drone-flight-path.md`) | `Learning runtime maintainer` · `DRONE-FLIGHT-PATH-001` · `1.9.0` |
| `huijoohwee/agentic-graph` · `source` | [Reusable Spatial Panels and Cooperative City Planning](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-geo-xr-cooperative-city-overlay.md) (`docs/documents/prd-tad-adr-mvp-gtm-geo-xr-cooperative-city-overlay.md`) | `Product` · `CITY-GEOPLAY-001` · `0.7.0` |
| `huijoohwee/agentic-graph` · `source` | [Document nodes, relationships and evidence groups](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-knowledge-graph-node-cluster-edge.md) (`docs/documents/prd-tad-adr-mvp-gtm-knowledge-graph-node-cluster-edge.md`) | `Document graph product function` · `kg-node-cluster-edge` · `0.6.5` |
| `huijoohwee/agentic-graph` · `source` | [Provider-neutral logistics supply-chain operations overview](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-logistics-supply-chain-overview.md) (`docs/documents/prd-tad-adr-mvp-gtm-logistics-supply-chain-overview.md`) | `Canvas experience owner` · `logistics-supply-chain-operations-overview` · `0.2.0` |
| `huijoohwee/agentic-graph` · `source` | [End-to-end logistics supply chain overview](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-logistics-supply-chain.md) (`docs/documents/prd-tad-adr-mvp-gtm-logistics-supply-chain.md`) | `Product and engineering` · `agentic-graph-supply-chain-overview` · `1.0.0` |
| `huijoohwee/agentic-graph` · `source` | [MiaoXYZ Bouquet Commerce](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-miaoxyz.md) (`docs/documents/prd-tad-adr-mvp-gtm-miaoxyz.md`) | `Product Owner` · `miaoxyz-bouquet-commerce` · `0.4.0` |
| `huijoohwee/agentic-graph` · `source` | [Reference implementation - Offline Python Learning Workspace](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-offline-python-learning-workspace.md) (`docs/documents/prd-tad-adr-mvp-gtm-offline-python-learning-workspace.md`) | `Learning workspace product maintainer` · `OFFLINE-PYTHON-LEARNING-WORKSPACE-001` · `1.2.0` |
| `huijoohwee/agentic-graph` · `source` | [Production Runtime Readiness Demo Implementation](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-production-runtime-readiness-demo.md) (`docs/documents/prd-tad-adr-mvp-gtm-production-runtime-readiness-demo.md`) | `Graph product and runtime owners` · <code>RUNTIME&#45;READY-DEMO-IMPLEMENTATION-001</code> · `1.0.2` |
| `huijoohwee/agentic-graph` · `source` | [Self-contained document Share URL without sign-in](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-share-url-without-sign-in.md) (`docs/documents/prd-tad-adr-mvp-gtm-share-url-without-sign-in.md`) | `Canvas source-sharing` · `canvas-local-document-share-url` · `0.1.0` |
| `huijoohwee/agentic-graph` · `source` | [Global UI appearance alignment](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-ui-appearance.md) (`docs/documents/prd-tad-adr-mvp-gtm-ui-appearance.md`) | `Application UI function` · `ui-appearance` · `1.0.4` |
| `huijoohwee/agentic-graph` · `source` | [Workspace data views: Table, Multi-dimensional Table, Kanban and Calendar](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-workspace-data-views.md) (`docs/documents/prd-tad-adr-mvp-gtm-workspace-data-views.md`) | `Workspace data-view product function` · `workspace-data-views` · `1.5.5` |
| `huijoohwee/agentic-graph` · `source` | [Reference implementation — Workspace Program Pack adapter](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-workspace-program-pack.md) (`docs/documents/prd-tad-adr-mvp-gtm-workspace-program-pack.md`) | `Graph conversion owner` · `GRAPH-WORKSPACE-PROGRAM-PACK-001` · `0.1.0` |
| `huijoohwee/agentic-graph` · `source` | [XR scene MP4 recovery — reference implementation](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/documents/prd-tad-adr-mvp-gtm-xr-mp4-recovery.md) (`docs/documents/prd-tad-adr-mvp-gtm-xr-mp4-recovery.md`) | `Native XR export maintainer` · `XR-MP4-RECOVERY-001` · `1.0.0` |
| `huijoohwee/agentic-graph` · `source` | [Aviation Swarm — native evidence-led analysis](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/prd-tad-adr-mvp-gtm-aviation-swarm.md) (`docs/prd-tad-adr-mvp-gtm-aviation-swarm.md`) | `Aviation product function` · `aviation-swarm` · `0.2.0` |
| `huijoohwee/agentic-graph` · `source` | [Adopt shared clean worktree removal](https://github.com/huijoohwee/agentic-graph/blob/0783a585a46d312218d6bd499fe8c6865ce4f4d2/docs/prd-tad-adr-mvp-gtm-shared-clean-worktree.md) (`docs/prd-tad-adr-mvp-gtm-shared-clean-worktree.md`) | `agentic-graph` · `agentic-graph-shared-clean-worktree-adoption` · `1.0.0` |
| `huijoohwee/agentic-os` · `source` | [Lifecycle assets: keep what the development life cycle reads, give the rest one owner](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-adlc-assets.md) (`guides/prd-tad-adr-mvp-gtm-adlc-assets.md`) | `ADLC pipeline architecture` · `ADLC-ASSET-001` · `0.4.0` |
| `huijoohwee/agentic-os` · `source` | [Agentic-Graph — Native Canvas Authoring, Prompt-to-Canvas Turns and Replay](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-agentic-graph.md) (`guides/prd-tad-adr-mvp-gtm-agentic-graph.md`) | `Technical Writer function` · `PRD-TAD-ADR-AGENTIC-GRAPH-CANVAS-AUTHORING-001` · `0.2.1` |
| `huijoohwee/agentic-os` · `source` | [Adoptable gated pipeline: a deterministic software factory for one developer and several agents](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-agentic-os.md) (`guides/prd-tad-adr-mvp-gtm-agentic-os.md`) | `ADLC pipeline architecture` · `ADOPTABLE-PIPELINE-001` · `0.2.1` |
| `huijoohwee/agentic-os` · `source` | [Budget guards and exact branch retirement](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-branch-retirement-budget-guards.md) (`guides/prd-tad-adr-mvp-gtm-branch-retirement-budget-guards.md`) | `agentic-os` · `BRANCH-RETIREMENT-BUDGET-001` · `0.1.0` |
| `huijoohwee/agentic-os` · `source` | [Coordinated repository work without repeated closeout](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md) (`guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md`) | `agentic-os` · `AGENTIC-OS-CROSS-REPO-ECONOMY-001` · `0.2.0` |
| `huijoohwee/agentic-os` · `source` | [Native design enforcement PRD-TAD-ADR-MVP-GTM](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-design-enforcement.md) (`guides/prd-tad-adr-mvp-gtm-design-enforcement.md`) | `Runtime maintainers` · `NATIVE-DESIGN-ENFORCEMENT` · `0.3.0` |
| `huijoohwee/agentic-os` · `source` | [Shared Design System ownership and lane admission continuity](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-design-system-ownership-enforcement.md) (`guides/prd-tad-adr-mvp-gtm-design-system-ownership-enforcement.md`) | `agentic-os` · `design-system-ownership-enforcement` · `1.0.0` |
| `huijoohwee/agentic-os` · `source` | [Reference implementation — Markdown documentation management](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-documentation-management.md) (`guides/prd-tad-adr-mvp-gtm-documentation-management.md`) | `Documentation maintenance` · `DOC-MGMT-001` · `0.1.1` |
| `huijoohwee/agentic-os` · `source` | [Fleet centralization and neutrality enforcement](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-fleet-centralization-neutrality.md) (`guides/prd-tad-adr-mvp-gtm-fleet-centralization-neutrality.md`) | `Lifecycle governance` · `fleet-centralization-neutrality` · `0.1.0` |
| `huijoohwee/agentic-os` · `source` | [Fleet registry and shared capability ownership](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-fleet-registry.md) (`guides/prd-tad-adr-mvp-gtm-fleet-registry.md`) | `Lifecycle governance` · `fleet-registry` · `1.0.3` |
| `huijoohwee/agentic-os` · `source` | [Portfolio First-Dollar Experiment](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-portfolio-first-dollar.md) (`guides/prd-tad-adr-mvp-gtm-portfolio-first-dollar.md`) | `Agentic OS product portfolio` · `AGENTIC-PORTFOLIO-FIRST-DOLLAR-001` · `1.0.0` |
| `huijoohwee/agentic-os` · `source` | [Recovery inventory recursive paths](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-recovery-inventory-recursive-paths.md) (`guides/prd-tad-adr-mvp-gtm-recovery-inventory-recursive-paths.md`) | `Agentic OS runtime maintainers` · `AGENTIC-OS-RECOVERY-INVENTORY-RECURSIVE-PATHS-001` · `1.0.0` |
| `huijoohwee/agentic-os` · `source` | [Reference implementation — Native Session History, Indexing & Observability Economics](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-session-history.md) (`guides/prd-tad-adr-mvp-gtm-session-history.md`) | `Session continuity and efficiency architecture` · `NATIVE-SESSION-HISTORY-001` · `0.2.3` |
| `huijoohwee/agentic-os` · `source` | [START refreshes the protected base and recovers exact lineage](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-start-remote-refresh.md) (`guides/prd-tad-adr-mvp-gtm-start-remote-refresh.md`) | `Agentic OS runtime maintainers` · `AGENTIC-OS-START-REMOTE-REFRESH-001` · `1.5.0` |
| `huijoohwee/agentic-os` · `source` | [START uses the canonical checkout and local PRD drafts](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-start-scratch-local-plan.md) (`guides/prd-tad-adr-mvp-gtm-start-scratch-local-plan.md`) | `agentic-os` · `AGENTIC-OS-START-DRAFT-PLAN-001` · `0.3.0` |
| `huijoohwee/agentic-os` · `source` | [Unpublished lane abandonment with recoverable quarantine](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-unpublished-lane-abandonment.md) (`guides/prd-tad-adr-mvp-gtm-unpublished-lane-abandonment.md`) | `agentic-os` · `unpublished-lane-abandonment` · `1.1.0` |
| `huijoohwee/agentic-os` · `source` | [Measured budget update for unpublished lane abandonment](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/guides/prd-tad-adr-mvp-gtm-unpublished-lane-budget-guards.md) (`guides/prd-tad-adr-mvp-gtm-unpublished-lane-budget-guards.md`) | `agentic-os` · `UNPUBLISHED-LANE-BUDGET-001` · `0.1.0` |
| `huijoohwee/agentic-trading-platform` · `source` | [Agentic Trading Skills: native gateway consumer](https://github.com/huijoohwee/agentic-trading-platform/blob/125a79d0d4d7dc2a0d8ca105e79327879e8e1c18/undocumented-draft/prd-tad-adr-mvp-gtm-agentic-trading-skills.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-agentic-trading-skills.md`) | `Product function` · `AGENTIC-TRADING-SKILLS-001` · `0.35.6` |
| `huijoohwee/agentic-trading-platform` · `source` | [Agentic Trading Platform: provider-neutral API/MCP gateway](https://github.com/huijoohwee/agentic-trading-platform/blob/125a79d0d4d7dc2a0d8ca105e79327879e8e1c18/undocumented-draft/prd-tad-adr-mvp-gtm-agentic-trading.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-agentic-trading.md`) | `Product function` · `AGENTIC-TRADING-HYBRID-001` · `0.45.0` |
| `huijoohwee/gamexr` · `source` | [PRD, TAD & ADR Guidelines](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/docs/drone/evidence/inputs/prd-tad-adr-mvp-gtm-guidelines-v2.7.0.md) (`docs/drone/evidence/inputs/prd-tad-adr-mvp-gtm-guidelines-v2.7.0.md`) | `Technical Writer function` · `—` · `2.7.0` |
| `huijoohwee/gamexr` · `source` | [Reference implementation — GameXR control of an ESP32 drone over local Wi-Fi](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/docs/drone/history/prd-tad-adr-mvp-gtm-gamexr-esp32-drone-control-v0.1.0.md) (`docs/drone/history/prd-tad-adr-mvp-gtm-gamexr-esp32-drone-control-v0.1.0.md`) | `Drone control product maintainer` · `DRONE-RC-001` · `0.1.0` |
| `huijoohwee/gamexr` · `source` | [GameXR execution of Graph drone paths](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/docs/drone/prd-tad-adr-mvp-gtm-drone-flight-path.md) (`docs/drone/prd-tad-adr-mvp-gtm-drone-flight-path.md`) | `GameXR bench maintainer` · `GAMEXR-DRONE-PATH-CONSUMER-001` · `1.2.1` |
| `huijoohwee/gamexr` · `source` | [Reference implementation — GameXR control of an ESP32 drone over local Wi-Fi](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/docs/drone/prd-tad-adr-mvp-gtm-gamexr-esp32-drone-control.md) (`docs/drone/prd-tad-adr-mvp-gtm-gamexr-esp32-drone-control.md`) | `Drone control product maintainer` · `DRONE-RC-001` · `0.2.0` |
| `huijoohwee/gamexr` · `source` | [prd-tad-adr-mvp-gtm-usb-diagnostics-dashboard.md](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/docs/drone/prd-tad-adr-mvp-gtm-usb-diagnostics-dashboard.md) (`docs/drone/prd-tad-adr-mvp-gtm-usb-diagnostics-dashboard.md`) | `—` · `—` · `—` |
| `huijoohwee/gamexr` · `source` | [prd-tad-adr-mvp-gtm-usb-diagnostics-firmware.md](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/docs/drone/prd-tad-adr-mvp-gtm-usb-diagnostics-firmware.md) (`docs/drone/prd-tad-adr-mvp-gtm-usb-diagnostics-firmware.md`) | `—` · `—` · `—` |
| `huijoohwee/gamexr` · `source` | [GameXR saved scene review — reference implementation](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/docs/prd-tad-adr-mvp-gtm-scene-review.md) (`docs/prd-tad-adr-mvp-gtm-scene-review.md`) | `—` · `GAMEXR-SCENE-REVIEW-001` · `0.1.0` |
| `huijoohwee/gamexr` · `source` | [Reference implementation: agentic-graph to GameXR programmatic drone flight](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/firmware/esp32-usb-diagnostics/prd-tad-adr-mvp-gtm-programmatic-drone-flight.md) (`firmware/esp32-usb-diagnostics/prd-tad-adr-mvp-gtm-programmatic-drone-flight.md`) | `Flight Integration Architect` · `GAMEXR-FLIGHT-PATH-INTEGRATION-001` · `0.2.2` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Lean ADLC Economy: Simple, Measured End-to-End Delivery](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-adlc-economy.md) (`docs/documents/prd-tad-adr-mvp-gtm-adlc-economy.md`) | `Solo Founder / AI Orchestrator function` · `ADLC-ECON-01` · `0.2.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Agentic Base Joined Product Plan](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-agentic-base-plan.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-base-plan.md`) | `Product function` · `AGENTIC-BASE-PRD-001` · `0.1.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Reference implementation: shared data-view runtime](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-agentic-base.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-base.md`) | `Product function` · `SHARED-VIEW-RUNTIME-001` · `0.4.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Shared UI Icon-Size Adoption Delta](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-agentic-design-system.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-design-system.md`) | `Design-system product function` · `DESIGN-TOKEN-ADOPTION-001` · `0.5.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Central Design System](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-agentic-design-systems.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-design-systems.md`) | `Product design system function` · `DESIGN-SYSTEM-01` · `0.5.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Reference implementation — Agentic Functions](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-agentic-functions.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-functions.md`) | `Product function` · `AGENTIC-FUNCTIONS-001` · `0.1.1` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Agentic RAG Venture Evidence Projection](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-agentic-rag-schema.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-rag-schema.md`) | `Product function` · `AGENTIC-RAG-VENTURE-EVIDENCE-001` · `0.2.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Reference implementation: Agentic Sheets general-purpose workbook](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-agentic-sheets.md) (`docs/documents/prd-tad-adr-mvp-gtm-agentic-sheets.md`) | `Product function` · `SHEETS-WORKBOOK-001` · `0.5.1` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Native design consistency evidence and handoff](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-design-consistency-evidence.md) (`docs/documents/prd-tad-adr-mvp-gtm-design-consistency-evidence.md`) | `Design maintainers` · `NATIVE-DESIGN-CONSISTENCY` · `0.2.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Native design consistency — reference implementation](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-design-consistency-reference.md) (`docs/documents/prd-tad-adr-mvp-gtm-design-consistency-reference.md`) | `Design maintainers` · `NATIVE-DESIGN-CONSISTENCY` · `0.2.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Native design consistency PRD-TAD-ADR-MVP-GTM](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-design-consistency.md) (`docs/documents/prd-tad-adr-mvp-gtm-design-consistency.md`) | `Design maintainers` · `NATIVE-DESIGN-CONSISTENCY` · `0.2.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Lean business guideline applicability](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-lean-business-guidelines.md) (`docs/documents/prd-tad-adr-mvp-gtm-lean-business-guidelines.md`) | `Guideline maintainers` · `LEAN-BUSINESS-GUIDELINES` · `1.0.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Agentic OS Leanification](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-leanification.md) (`docs/documents/prd-tad-adr-mvp-gtm-leanification.md`) | `agentic-os harness economy` · `PRD-TAD-ADR-OS-LEAN-001` · `1.1.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [MiaoXYZ Bouquet Commerce](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-miaoxyz.md) (`docs/documents/prd-tad-adr-mvp-gtm-miaoxyz.md`) | `Product Owner` · `miaoxyz-bouquet-discovery` · `0.1.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Motion Control — Selected-Object Precision](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-motion-control.md) (`docs/documents/prd-tad-adr-mvp-gtm-motion-control.md`) | `Product Engineering function` · `PLAN-MOTION-CONTROL-OBJECT-PRECISION-001` · `0.1.1` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PR #218 historical closeout and retained recovery](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-pr218-closeout.md) (`docs/documents/prd-tad-adr-mvp-gtm-pr218-closeout.md`) | `huijoohwee.github.io recovery operator` · `PR218-RECOVERY-CLOSEOUT-001` · `0.1.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PR #297 current facts enrollment and closeout](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/docs/documents/prd-tad-adr-mvp-gtm-pr297-closeout.md) (`docs/documents/prd-tad-adr-mvp-gtm-pr297-closeout.md`) | `huijoohwee.github.io recovery operator` · `PR297-RECOVERY-CLOSEOUT-001` · `0.1.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Agentic Reverse Engineering - Reference Implementation](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-agentic-reverse-engineering.md) (`guidelines/prd-tad-adr-mvp-gtm-agentic-reverse-engineering.md`) | `Product owner` · `—` · `0.1.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR CID Directive Matrix Module](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-cid-matrix.md) (`guidelines/prd-tad-adr-mvp-gtm-cid-matrix.md`) | `Technical Writer function` · `—` · `1.4.1` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD-TAD-ADR-MVP-GTM Codebase Grounding - Reference Implementation](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-codebase-grounding.md) (`guidelines/prd-tad-adr-mvp-gtm-codebase-grounding.md`) | `Technical Writer function` · `—` · `1.2.1` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Diagram Canvas-Render Contract (Companion)](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-diagram-canvas-render.companion.md) (`guidelines/prd-tad-adr-mvp-gtm-diagram-canvas-render.companion.md`) | `Technical Writer function` · `—` · `1.0.2` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Diagram Guidelines (Companion)](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-diagram-guidelines.companion.md) (`guidelines/prd-tad-adr-mvp-gtm-diagram-guidelines.companion.md`) | `Technical Writer function` · `—` · `1.1.3` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Diagram Templates (Companion)](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-diagram-templates.companion.md) (`guidelines/prd-tad-adr-mvp-gtm-diagram-templates.companion.md`) | `Technical Writer function` · `—` · `1.0.2` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Economics & Time-to-Value Module](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-economics.md) (`guidelines/prd-tad-adr-mvp-gtm-economics.md`) | `Technical Writer function` · `—` · `1.2.2` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Gateway reference index / `guideline/prd-tad-adr-mvp-gtm`](https://github.com/huijoohwee/agentic-gateway/blob/b7f09173f7d6178327ed4797a86166ede7559ad1/references/README.md#guidelineprd-tad-adr-mvp-gtm) (`guidelines/prd-tad-adr-mvp-gtm-guidelines.md`) | `Technical Writer function` · `—` · `3.5.2` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Agent Experience Maturity Rubric](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-maturity.md) (`guidelines/prd-tad-adr-mvp-gtm-maturity.md`) | `Technical Writer function` · `—` · `1.0.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR MVP→GTM Planning Record Module](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-planning-record.md) (`guidelines/prd-tad-adr-mvp-gtm-planning-record.md`) | `Planning record contract` · `—` · `1.1.5` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Process & Flow Patterns Module](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-process-flows.md) (`guidelines/prd-tad-adr-mvp-gtm-process-flows.md`) | `Technical Writer function` · `—` · `1.5.2` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Readiness & Lane Topology Module](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-readiness.md) (`guidelines/prd-tad-adr-mvp-gtm-readiness.md`) | `Technical Writer function` · `—` · `1.1.1` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Selection Criteria Module](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-selection.md) (`guidelines/prd-tad-adr-mvp-gtm-selection.md`) | `Selection pipeline contract` · `—` · `1.0.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Core Templates Module](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-templates.md) (`guidelines/prd-tad-adr-mvp-gtm-templates.md`) | `Technical Writer function` · `—` · `1.6.1` |
| `huijoohwee/huijoohwee.github.io` · `source` | [Townies Town - Reference Implementation](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-townies-town.md) (`guidelines/prd-tad-adr-mvp-gtm-townies-town.md`) | `Product owner` · `—` · `0.1.0` |
| `huijoohwee/huijoohwee.github.io` · `source` | [PRD, TAD & ADR Verification & Conformance Module](https://github.com/huijoohwee/huijoohwee.github.io/blob/f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7/guidelines/prd-tad-adr-mvp-gtm-verification.md) (`guidelines/prd-tad-adr-mvp-gtm-verification.md`) | `Technical Writer function` · `—` · `1.3.4` |
| `huijoohwee/joohwee` · `reference` | [MSME Launch: a daily launch board and local directory for new micro, small and medium enterprises](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/drafts/prd-tad-adr-mvp-gtm/prd-tad-adr-mvp-gtm-msme-launch.md) (`drafts/prd-tad-adr-mvp-gtm/prd-tad-adr-mvp-gtm-msme-launch.md`) | `MSME Launch product owner` · `PRD-TAD-ADR-MSME-LAUNCH-001` · `0.1.0` |
| `huijoohwee/joohwee` · `reference` | [Shop Locator — PRD/TAD/ADR/MVP/GTM](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/drafts/prd-tad-adr-mvp-gtm/prd-tad-adr-mvp-gtm-shop-locator.md) (`drafts/prd-tad-adr-mvp-gtm/prd-tad-adr-mvp-gtm-shop-locator.md`) | `Technical Writer function` · `PRD-TAD-ADR-SHOP-LOCATOR-001` · `0.1.0` |
| `huijoohwee/joohwee` · `reference` | [Agentic Workloads — PRD, TAD, ADR, MVP, GTM](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/prd-tad-adr-mvp-gtm-agentic-workloads.md) (`prd-tad-adr-mvp-gtm-agentic-workloads.md`) | `Offer and Orchestration Function` · `agentic-workloads` · `0.3.0` |
| `huijoohwee/joohwee` · `reference` | [Reference implementation: shared data-view runtime](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-agentic-base.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-agentic-base.md`) | `Product function` · `SHARED-VIEW-RUNTIME-001` · `0.3.0` |
| `huijoohwee/joohwee` · `reference` | [agentic-geo implementation evidence — reference implementation](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-agentic-geo-evidence.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-agentic-geo-evidence.md`) | `Geospatial capability architecture` · `AGENTIC-GEO-001` · `0.3.2` |
| `huijoohwee/joohwee` · `reference` | [Reference implementation — agentic-geo PRD, TAD, ADR, MVP, GTM](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-agentic-geo.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-agentic-geo.md`) | `Geospatial capability architecture` · `AGENTIC-GEO-001` · `0.3.2` |
| `huijoohwee/joohwee` · `reference` | [Agentic Trading Skills: native gateway consumer](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-agentic-trading-skills.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-agentic-trading-skills.md`) | `Product function` · `AGENTIC-TRADING-SKILLS-001` · `0.16.0` |
| `huijoohwee/joohwee` · `reference` | [Agentic Trading Platform: provider-neutral API/MCP gateway](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-agentic-trading.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-agentic-trading.md`) | `Product function` · `AGENTIC-TRADING-HYBRID-001` · `0.20.0` |
| `huijoohwee/joohwee` · `reference` | [Native Listing Entry Management — PRD, TAD, ADR, MVP, GTM](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-database.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-database.md`) | `Commerce product architecture / Solo Founder` · `listing-db-admin` · `0.10.0` |
| `huijoohwee/joohwee` · `reference` | [Geo map technology stack — grounding and verification companion](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-geomaps.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-geomaps.md`) | `Solo Founder / AI Orchestrator` · `geostack` · `0.4.1` |
| `huijoohwee/joohwee` · `reference` | [Geo map technology stack — PRD, TAD, ADR, MVP, GTM](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-geostack.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-geostack.md`) | `Solo Founder / AI Orchestrator` · `geostack` · `0.4.1` |
| `huijoohwee/joohwee` · `reference` | [SME Business Plan Workspace — E2E Pitch, Plan, and Financial Model](https://github.com/huijoohwee/joohwee/blob/8f6b2b3bd0f95e65e74c4e06aebfffffa7f4682f/undocumented-draft/prd-tad-adr-mvp-gtm-sme-business-pack-mcp.md) (`undocumented-draft/prd-tad-adr-mvp-gtm-sme-business-pack-mcp.md`) | `Product Manager function` · `sme-business-pack` · `1.23.0` |
| `huijoohwee/msme-launch` · `related-unregistered` | [MSME Launch: pre-opening readiness, a daily launch board and a local directory for new micro, small and medium enterprises](https://github.com/huijoohwee/msme-launch/blob/c02ba23ee4cc415c55402ef2c3036e7f70acdb71/prd-tad-adr-mvp-gtm-msme-launch.md) (`prd-tad-adr-mvp-gtm-msme-launch.md`) | `MSME Launch product owner` · `PRD-TAD-ADR-MSME-LAUNCH-001` · `0.12.0` |

## Dictionary and guideline routing

Shared invocation definitions live only in [catalog/dictionaries](catalog/dictionaries):
[commands](catalog/dictionaries/DICTIONARY-COMMAND.md),
[semantics](catalog/dictionaries/DICTIONARY-SEMANTIC.md), and
[bindings](catalog/dictionaries/DICTIONARY-BINDING.md).
Canvas's [dictionary projections][canvas-dictionaries] preserve published raw-document paths;
their refresh command and byte-equality gate are owned there. Edit the upstream assets first.
Product terminology registers and field schemas remain local where they describe product behavior.
Common CID/RAO/SVO meanings remain in the shared semantic schema, separate from invocation tokens.

Guidelines describe common authoring rules; local contracts select product fields, syntax profiles
and executable validation. A local profile may narrow the shared contract, not fork its definitions.
Source checks and authored readiness requirements remain separate from observed runtime evidence.

## Resolution and maintenance

`DOCUMENTS.md` is the sole workspace routing page. Keep existing local `README.md` entry points;
do not add a parallel workspace `INDEX.md` or copy this table into each repository.
Local indexes may link here and list their own product documents. Navigation backlinks do not
create an authority dependency: follow each concern to its defining source and stop there.

Cross-repository links below select an explicit repository and path for human navigation.
URLs containing `main` support navigation. The Gateway pin selects the planning reference index. The cost register retains its own validation evidence.
For offline work, resolve that repository/path from an explicitly selected clone or installed
asset at the required revision. Do not scan sibling directories, auto-fetch missing owners,
or assume this page's presence upgrades an installed consumer dependency.

Package consumers may resolve `agentic-os/DOCUMENTS.md` from their exact installed revision.
This asset loads on demand; no runtime import, agent-provider registration or session prompt changes.
When moving an owner, update its inbound links in the same migration, retain only required
compatibility projections, and verify targets against the selected source revisions.

Validation: `npm run check` verifies the owning package. For navigation edits, also resolve
Markdown targets against the selected owner trees and inspect `npm pack --dry-run --json`
for this asset. Document checks establish source consistency only.

[documentation]: https://github.com/huijoohwee/huijoohwee.github.io/blob/main/guidelines/documentation-guidelines.md
[conventions]: https://github.com/huijoohwee/huijoohwee.github.io/blob/main/guidelines/conventions-and-syntax-guidelines.md
[frontmatter]: https://github.com/huijoohwee/huijoohwee.github.io/blob/main/guidelines/runtime-frontmatter-guidelines.md
[semantics]: https://github.com/huijoohwee/huijoohwee.github.io/blob/main/schema/agentic-rag/roles-actions-outcomes-schema.jsonld
[guidelines]: https://github.com/huijoohwee/huijoohwee.github.io/tree/main/guidelines
[guideline-map]: https://github.com/huijoohwee/huijoohwee.github.io/blob/main/schema/agentic-rag/agenticrag-guidelines-and-surfaces-map.graph.jsonld
[commerce]: https://github.com/huijoohwee/agentic-commerce-os/blob/main/README.md
[gtm]: https://github.com/huijoohwee/agentic-commerce-os/blob/main/docs/prd-tad-adr-mvp-gtm-handoff.md
[commerce-runtime]: https://github.com/huijoohwee/agentic-commerce-os/blob/main/docs/production-runtime.md
[canvas]: https://github.com/huijoohwee/agentic-canvas-os/blob/main/docs/README.md
[canvas-rules]: https://github.com/huijoohwee/agentic-canvas-os/blob/main/docs/PROJECT-RULES.md
[canvas-dictionaries]: https://github.com/huijoohwee/agentic-canvas-os/blob/main/docs/DICTIONARY-OWNERSHIP.md
[graph]: https://github.com/huijoohwee/agentic-graph/blob/main/README.md
[graph-runtime]: https://github.com/huijoohwee/agentic-graph/blob/main/docs/runtime-readiness-contract.md
[graph-collaboration]: https://github.com/huijoohwee/agentic-graph/blob/main/docs/collaboration-runtime-contract.md
[mirror]: https://github.com/huijoohwee/huijoohwee/blob/main/AGENTS.md
[mirror-runtime]: https://github.com/huijoohwee/huijoohwee/blob/main/docs/RUNTIME-READINESS.md
[game]: https://github.com/huijoohwee/GameXR/blob/main/README.md
[game-design]: https://github.com/huijoohwee/GameXR/blob/main/docs/GAME-DESIGN-TECHNICAL-ARCHITECTURE.md
[game-release]: https://github.com/huijoohwee/GameXR/blob/main/docs/RELEASE.md

[maturity]: https://github.com/huijoohwee/huijoohwee.github.io/blob/main/guidelines/prd-tad-adr-mvp-gtm-maturity.md
