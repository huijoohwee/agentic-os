---
title: "Single-Owner Action-First Capability Index"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.1.3"
revision: "0.1.3"
date: "2026-12-11"
lang: "en-US"
frontmatter_contract: "required"
owner: "Lifecycle governance"
continuity_id: "single-owner-action-first-capability-index"
prd_revision: "0.1.3"
tad_revision: "0.1.3"
adr_revision: "0.1.3"
mvp_revision: "0.1.3"
gtm_revision: "0.1.3"
local_rung: "spec-complete"
delivered_rung: "undocumented"
lifecycle_status: "proposed"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--capability-index"
agent_id: "codex"
load_policy: "on-demand"
upstream: "fleet-registry@1.0.3"
guideline_revision: "3.5.2"
guideline_source_revision: "f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7"
source_docs:
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:guides/SYSTEM-PROMPT-RUNTIME.md"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:docs/adlc-runtime-rules.md"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:docs/START-WORKFLOW.md"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:docs/RELEASE-WORKFLOW.md"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:guides/prd-tad-adr-mvp-gtm-fleet-registry.md"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:guides/INVOCATION-DICTIONARIES.md"
  - "agentic-gateway@0d3abf7b79979e7e5a208661730d75dd80cd6c7f:catalog/PROMPT-PRESETS.md"
  - "agentic-graph@e5467c8b1b85413e896499e9db24a87b272aaaea:docs/documents/launch-copilot-prd-tad-adr-mvp-gtm.md"
  - "agentic-graph@e5467c8b1b85413e896499e9db24a87b272aaaea:docs/launch-copilot.md"
  - "huijoohwee.github.io@f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7:guidelines/prd-tad-adr-mvp-gtm-process-flows.md"
  - "huijoohwee.github.io@f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7:guidelines/prd-tad-adr-mvp-gtm-diagram-guidelines.companion.md"
  - "huijoohwee.github.io@f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7:guidelines/prd-tad-adr-mvp-gtm-diagram-templates.companion.md"
  - "huijoohwee.github.io@f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7:guidelines/prd-tad-adr-mvp-gtm-diagram-canvas-render.companion.md"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:catalog/fleet-ownership.json"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:DOCUMENTS.md"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:guides/FEATURES.md"
  - "agentic-os@d70a38fa12fd08cd3a27e240c26cfd10b2f9a391:catalog/feature-roadmap.json"
  - "agentic-os@a04065f7611e63450f1a0ff1ca37ca65d69a5a1f:catalog/dictionaries/DICTIONARY-COMMAND.md"
  - "https://github.com/huijoohwee/agentic-gateway/blob/b7f09173f7d6178327ed4797a86166ede7559ad1/references/README.md#guidelineprd-tad-adr-mvp-gtm"
---

# Single-Owner Action-First Capability Index

One on-demand, owner-linked view for finding a registered capability by what a user wants to do. This document joins PRD, TAD, ADR, MVP and GTM at `single-owner-action-first-capability-index@0.1.3`. The 43-row reference inventory is a navigation projection of the AOS fleet registry; the registry and each owner's source remain authoritative. The frontmatter local rung describes this authored index/spec only; it does not claim owner runtime or delivered behavior.

## Scope and continuity

The AOS fleet registry owns cross-repository responsibility IDs, source owners, source paths and declared consumers. Product repositories own their behavior, checks and product plans. `DOCUMENTS.md` owns workspace document routing. The AOS invocation dictionaries own `/`, `#` and `@` meanings. The AOS feature roadmap owns portfolio lifecycle references; Gateway owns its prompt preset catalog. This plan adds an action-first view, not a second ownership or route registry.

This scope is distinct from [Fleet centralization and neutrality enforcement](./prd-tad-adr-mvp-gtm-fleet-centralization-neutrality.md): that artifact owns enforcement of fleet rules and repository proofs; this one owns read-only discovery and navigation. Neither changes the other's identity or requirements.

A workspace filename search finds planning artifacts in several owner repositories. Distributed placement is intentional: the owner and exact `continuity_id@revision` determine authority; matching `prd-tad-adr-mvp-gtm-*` names alone do not prove conflict. This index points to capability owners and does not consolidate product plans.

## PRD

### Feature: Find the owner of a capability

### Problem Statement

A contributor looking for a shared command, skill, dictionary, connector, runtime or product feature must know which repository and source directory to inspect. The central ownership registry already contains 43 responsibility records, while the related navigation surfaces include `DOCUMENTS.md`, `FEATURES.md`, the feature roadmap, AOS dictionaries and skills, and Gateway prompt presets. There is no single action-first view joining those records for a person who starts with a desired task.

The user's request establishes a real discovery need. Its frequency, time cost, buyer value and willingness to pay remain unmeasured. Duplicate or conflicting PRD artifacts are assessed by owner, scope and continuity revision, not by file count.

### Personas

| Persona | Job to be done |
|---|---|
| Contributor | Find the one source owner before implementing or editing a capability |
| Product integrator | Find the owner contract and supported invocation surface for a task |
| Source owner | Direct consumers to the canonical behavior, plan and check |
| Maintainer | Spot missing, stale or ambiguous ownership links without changing product behavior |

### User Journey Stage

Each story below is anchored to this contributor journey.

| Stage | Action | Touchpoint | Pain point | Opportunity |
|---|---|---|---|---|
| Trigger | Contributor receives a task and needs an owner | Existing task or workspace | No repository is named | Start from the desired action |
| Discover | Open the on-demand index and scan verb-object labels | Static Markdown | Noun-only catalogs hide the task | Match the imperative label |
| Engage | Select a stable responsibility ID | Index row | Similar names can blur scope | Keep one ID and source owner |
| Complete | Open the pinned owner source and plan | Owner repository | A stale path could mislead | Stop and mark an unresolved row |
| Return | Begin the next lookup from the same index | Static Markdown | No persistent query state | Reuse the owner link without adding a service |

### User Stories

As a contributor, I want to search by an imperative verb and object so that I can move from a task such as “resolve a capability” to its single owner source. Journey: Discover → Engage → Complete.

As an integrator, I want commands, skills, routes and implementation owners distinguished so that a discoverable route does not look like permission to execute it. Journey: Engage → Complete.

As a maintainer, I want unknown or stale references labelled explicitly so that the index cannot make an unsupported ownership or readiness claim. Journey: Complete, including the unresolved path.

### Acceptance Criteria

| ID | Priority | Given / when / then | VCC |
|---|---|---|---|
| CI-F1 | Must | Given a task phrase, when a reader scans the index, then each registered responsibility is discoverable by one imperative verb-object label and one stable responsibility ID. | CI-V1: Compare index IDs with `catalog/fleet-ownership.json`; require one row for each of the 43 records, no duplicate ID and no missing ID. |
| CI-F2 | Must | Given an index row, when the reader follows its owner link, then it opens the exact owner repository, pinned commit and registered source path. | CI-V2: Resolve all 43 pinned Git objects and paths; unresolved links are marked as gaps and cannot be presented as observed capability behavior. |
| CI-F3 | Must | Given a command, skill, prompt preset, dictionary token or product API, when it appears in the index, then its discovery surface is distinguished from its implementation owner and effect authority. | CI-V3: `/`, `#` and `@` meanings link to the AOS dictionary owner; surfaces do not grant execution authority; each missing mapping is explicit. |
| CI-F4 | Must | Given a product-owned plan or implementation, when a user follows the index, then requirements, behavior, checks and evidence remain with that owner. | CI-V4: The index contains links and status only; no copied product requirements, schemas, implementation or check result becomes an alternate source. |
| CI-F5 | Must | Given missing, stale, dirty or conflicting owner evidence, when the index is refreshed, then the affected row is marked unverified with its owner and next check. | CI-V5: Revisions are exact; unknown data remains unknown; no `source-observed`, delivered or runtime claim is inferred from a registry pointer. |
| CI-F6 | Should | Given a contributor on a mobile browser or offline checkout, when the index is opened, then its navigation is readable without a hosted service or runtime dependency. | CI-V6: The Markdown view loads on demand and needs no network call to display its local content; external links are optional navigation. |

### Success Metrics

| Metric | Baseline | Target / observation |
|---|---|---|
| Registered fleet responsibilities represented | 43 in the registry; no verb-object view | 43 of 43 stable IDs represented once |
| Owner source paths resolving at sampled commit | Not previously measured in this view | 43 of 43 Git objects and paths resolve; checks do not imply behavior |
| Owner choice time | Unmeasured | Hypothesis: at most 2 minutes from task phrase to pinned owner source in an uncoached trial |
| Ambiguous or duplicate owner labels | Unmeasured | 0 unresolved ambiguity silently presented as a single-owner fact |
| Readiness claims | No index evidence | Keep source, release, runtime and demand evidence separate |
| Time-to-value steps | Unmeasured | Hypothesis: at most 2 navigation steps to the owner source |
| Token cost / month | No model call in the static view | 0 index-generated model calls; per-reader token use is not applicable |
| Monthly TCO | No new service | USD 0 incremental spend |
| ROI score | Unscored | Leave unscored until the economics owner supplies evidence |

### Agent Experience Assessment

Unassessed. This static index has no agent model, harness or agent-side evaluation. A future agent-facing search integration requires measured repeated lookup pain and a separate decision.

### MoSCoW Priority

- **Must:** One row per fleet responsibility; imperative verb-object label; stable ID; exact owner source link; freshness and evidence status; links to canonical dictionaries and owner plans.
- **Should:** A brief pointer from an existing AOS feature navigation page after the source owner reviews this document.
- **Could:** A generated projection if repeated drift is measured and an existing generator can own it.
- **Won't (this increment):** New registry, search service, command aliases, route tokens, runtime package, per-product copy of this table, or migration of product plans.

### Min-Viable Scope

A static, on-demand Markdown index for the 43 fleet registry responsibilities, each linked to its source path at an exact repository commit. Existing plans and feature roadmap records are linked as sources, not imported as rows or copied into this document.

### Out of Scope

Changing owner assignments; settling unrelated fleet enforcement findings; consolidating or renaming product plans; implementing capability behavior; changing `/`, `#` or `@`; creating a new runtime, package, MCP server, route, hosted UI, storage system, ranking engine or release controller; production deployment; commercial validation.

### Dependencies

[Workspace document routing](../DOCUMENTS.md), [fleet ownership registry](../catalog/fleet-ownership.json), [fleet operator rules](./prd-tad-adr-mvp-gtm-fleet-registry.md), [feature roadmap register](../catalog/feature-roadmap.json), [feature view](./FEATURES.md), [invocation dictionary routing](./INVOCATION-DICTIONARIES.md), the [shared command dictionary](../catalog/dictionaries/DICTIONARY-COMMAND.md), product-owned source and plan files, and Gateway's pinned [prompt preset catalog](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/catalog/PROMPT-PRESETS.md).

### Ecosystem Outcome and Evidence

Contributors should find one registered owner from a task phrase. The initial inventory is grounded in 43 AOS registry rows and pinned source paths; lookup frequency, time saved, payer value and willingness to pay remain unmeasured. The TAD Ecosystem Contract owns participant/source joins at this continuity revision.

### Reuse Outcome

Reuse `catalog/fleet-ownership.json` for responsibility identity and owner paths, `DOCUMENTS.md` for document routing, the feature roadmap for product lifecycle references, and the dictionary owner for invocation semantics. No duplicate behavior count, drift reduction or support-cost saving is claimed. Measure lookup time before considering automation.

### Open Questions

| ID | Question | Owner | Next check |
|---|---|---|---|
| CI-Q1 | Which existing AOS page should link to this on-demand index? | Lifecycle governance | Review after this document is accepted |
| CI-Q2 | Which owner checks should appear as links for each responsibility? | Each registered source owner | Add only when an exact named check and revision are verified |
| CI-Q3 | Does an uncoached timed lookup show repeated enough pain to justify generation or search? | Product owner | Run one bounded discovery trial before proposing code |

## TAD

### Overview

From a task phrase to an owner source: the reader follows this static view to a registered capability ID, then opens the exact owner path and consults that owner's plan, interface and check. The index owns only its labels, grouping and navigation links. Existing owner contracts define behavior and authority.

### Journey → System Mapping

| Journey stage | Workflow | Data flow | Harness flow | Topology / component |
|---|---|---|---|---|
| Find task label | Read this Markdown | Action-object label to registry ID | Not applicable; no model call | Local file / CI-C2 |
| Select owner | Open the pinned source link | ID to repository, revision and path | Not applicable | Git object navigation / CI-C1 |
| Check route semantics | Open AOS dictionaries and owner adapter | Route token to semantic and binding owners | Not applicable | AOS dictionaries / CI-C4 |
| Change behavior | Continue in source repository | Owner contract to owner check and release | Owner-defined | Product owner / out of scope |

### Five Canonical Flow Types

| Flow type | Disposition | Reason / bound artifact |
|---|---|---|
| User Journey Flow | Applicable | CI-JRN-1 maps the contributor's trigger-to-owner path |
| Workflow Flow | Applicable | CI-WFL-1 maps the contributor, index and owner-source interaction |
| Data Flow | Not applicable | There is no runtime pipeline or schema transformation; the Markdown rows are a reviewed navigation snapshot |
| Orchestration / Harness Flow | Not applicable | The index makes no model call and has no agent harness |
| Topology | Not applicable | The authoring artifact has no runtime component, network, store or deployment topology |
| Lane Topology & Deploy Boundary | Not applicable this increment | No source promotion or deployment is specified |

### User Journey Flow — Diagram CI-JRN-1

**Diagram CI-JRN-1** · Class: Journey stage map · Notation: flowchart LR · Surface: static Markdown · Version: 1 — 2026-12-11\
**Caption:** The contributor moves from a task phrase to a pinned owner source; a stale target ends at an explicit gap.

~~~mermaid
flowchart LR
  persona["Contributor<br/>Actor · External"]
  trigger["Trigger<br/>Stage · task phrase"]
  discover["Discover<br/>Stage · action-first index"]
  engage["Engage<br/>Stage · stable responsibility ID"]
  complete["Complete<br/>Stage · pinned owner source"]
  return["Return<br/>Stage · next task"]
  gap["Gap<br/>Stage · source unavailable"]
  review["Escalate<br/>Stage · lifecycle owner review"]
  persona -->|"starts"| trigger
  trigger -->|"opens"| discover
  discover -->|"selects"| engage
  engage -->|"follows"| complete
  complete -->|"begins another lookup"| return
  engage -->|"link is stale"| gap
  gap -->|"requests owner review"| review
~~~

#### Component Inventory — Diagram CI-JRN-1

| Layer | Component | Node key | Role · Type | Local rung | Delivered rung |
|---|---|---|---|---|---|
| Reader | Contributor | persona | External actor | undocumented | undocumented |
| Journey | Trigger | trigger | Stage · task phrase | undocumented | undocumented |
| Journey | Discover | discover | Stage · action-first index | undocumented | undocumented |
| Journey | Engage | engage | Stage · stable responsibility ID | undocumented | undocumented |
| Journey | Complete | complete | Stage · pinned owner source | undocumented | undocumented |
| Journey | Return | return | Stage · next task | undocumented | undocumented |
| Journey | Gap | gap | Stage · source unavailable | undocumented | undocumented |
| Journey | Escalate | review | Stage · lifecycle owner review | undocumented | undocumented |

### Workflow Flow — Diagram CI-WFL-1

**Trigger:** A contributor needs the owner of a capability.\
**Actors:** Contributor, static index, registered owner source.

**Happy path:**
1. Contributor opens the index and matches the task to an action-object label.
2. Contributor selects its stable ID and follows the pinned owner link.
3. Contributor opens the owner plan and named check before proposing a change.

**Alternate path:** No matching ID exists; open the fleet registry, leave ownership unresolved, and propose a registry update to the lifecycle owner.

**Error path:** The pinned path does not resolve; stop, mark the row unverified, and request owner review. Do not guess a replacement or infer route authority.

**Postcondition:** The contributor has the exact owner source or an explicit unresolved gap; no product effect has run.

**Diagram CI-WFL-1** · Class: User workflow · Notation: sequenceDiagram · Surface: static Markdown · Version: 1 — 2026-12-11\
**Caption:** The contributor receives a pinned owner path from the index and stops if the source cannot be resolved.

~~~mermaid
sequenceDiagram
  actor C as Contributor
  participant I as Static index
  participant F as Fleet registry
  participant O as Owner source
  alt Happy path
  C->>I: "1 · enter task phrase · sync read"
  I-->>C: "2 · return action/object label and ID"
  C->>I: "3 · select one ID · sync read"
  I-->>C: "4 · return repository, commit, and path"
  C->>O: "5 · open exact source · sync read"
  O-->>C: "6 · show owner contract or unavailable response"
  else No matching ID
  C->>F: "Check registered responsibility IDs"
  F-->>C: "No registered owner found"
  C->>F: "Propose registry update to lifecycle owner"
  end
  Note over C,O: "Error path: stale source; stop and mark unverified"
~~~

#### Component Inventory — Diagram CI-WFL-1

| Layer | Component | Node key | Role · Type | Local rung | Delivered rung |
|---|---|---|---|---|---|
| Reader | Contributor | C | External actor | undocumented | undocumented |
| Authoring | Static index | I | Document · read-only navigation | spec-complete | undocumented |
| Registry | Fleet ownership registry | F | Registry · responsibility IDs | in-use | in-use |
| Owner | Registered source | O | Repository source · behavior authority | undocumented | undocumented |

### Runtime Topology — Not Applicable

No runtime topology is claimed. The index has zero runtime components; it is a static authoring file. The topology threshold and deployment boundary diagrams do not apply before a source promotion.

### Component Specifications

| Component | Responsibility | Reuse decision | Runtime boundary | VCC / evidence |
|---|---|---|---|---|
| CI-C1 Fleet registry | Declares each responsibility ID, owner, source and consumers | Reuse unchanged | AOS catalog; no runtime use by this document | CI-V1, CI-V2; registry links |
| CI-C2 Action-first view | Presents each registered responsibility as verb-object navigation | This document only; no second registry | On-demand Markdown | CI-V1 to CI-V6; local document checks |
| CI-C3 Owner contract | Defines product behavior, plans, checks and effect authority | Keep with each product owner | Owner runtime and release boundary | CI-V4, CI-V5; owner evidence not reproduced |
| CI-C4 Invocation dictionaries | Define shared `/`, `#` and `@` meanings | Reuse AOS dictionaries | Static shared definitions | CI-V3; dictionary source links |

### Integration Contracts

- Registry identity is the stable responsibility ID in `catalog/fleet-ownership.json`.
- Owner source link uses `https://github.com/<owner>/blob/<full-commit>/<registered-path>`; mutable branch names are not evidence.
- Index status means `registered pointer`, `source path resolves`, or `unverified`; it does not mean feature readiness.
- Product plan joins use their declared `continuity_id@revision`. A filename match is not a join.
- Invocation route tokens and semantic meanings remain in the AOS dictionary owners. A capability adapter or skill does not acquire the underlying effect authority.
- The static view has no write API, network access requirement, persistence, credentials, user data or provider dependency.

### Ecosystem Contract

This document owns the navigation view for its bounded scope. Each product owner keeps behavior and its local product documents. The AOS registry keeps repository responsibility assignments. Gateway keeps prompt presets and connector contracts. Website guidelines keep shared authoring rules. No owner changes because its capability is named here.

| Participant / job | Value exchange / payer | Native owner / exact revision | Interface / authority | Current evidence / gap | Cost, privacy and exit |
|---|---|---|---|---|---|
| Contributor / find an owner | Less search and rework; payer unknown | AOS registry `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391` | Read-only Markdown; no effect authority | 43 registered pointers; owner behavior and checks not assessed | $0 new spend; local/offline content; remove this view without changing owner sources |
| Product owner / maintain behavior | Keep semantic authority in the product repo | Each exact owner commit and source path in the inventory | Existing repository contract and owner check | Source paths resolve at pinned commits; behavior checks remain owner-local | No product data copied |
| Maintainer / refresh navigation | Resolve drift from the canonical registry | AOS lifecycle governance | Manual source review in this increment | No automated drift check added | No network required to read the Markdown |

**Developer path:** discover label → inspect ID and owner → inspect exact source and plan → run the owner's named check → propose change under that repository's START/RELEASE/DEPLOY workflow.

**Supported surfaces:** Markdown navigation and links to existing browser, API, MCP/WebMCP, skills, command, `/`, `#` or `@` documentation when the owner already declares them. Unsupported surfaces remain unlisted. This index grants no host, filesystem, provider or mutation permission.

### Shared Utility and Invocation Reuse

| Capability | Native owner and source | Decision | Boundary / evidence |
|---|---|---|---|
| Owner and consumer identity | AOS `catalog/fleet-ownership.json` | Reuse directly | Exact registry revision is in this document's source list |
| Product-feature lifecycle | AOS `catalog/feature-roadmap.json` and `guides/FEATURES.md` | Link; do not copy lifecycle or roadmap fields | Product plans remain owner-local |
| `/`, `#`, `@` definitions | AOS `catalog/dictionaries` | Link only | No tokens, aliases or semantics added |
| Prompt presets | Gateway `catalog/PROMPT-PRESETS.md` | Link only | Selecting a preset is not submission or authority |
| Skills | AOS skill catalog and owning skill files | Link to declared owner | A skill orchestrates existing commands; it does not create an owner |
| Product behavior | The registered repository source | Keep local | No extraction or sibling-source import |

A generic package, search API or index generator is deferred. No repeated measured need or two concrete consumers currently justify extracting one.

### Architectural Decisions

See ADR-CI-1 for the owner and reuse decision; this TAD adds no behavior or registry.

### Quality Attributes

- **Correctness:** every row originates from the pinned registry snapshot; unknown fields remain unknown.
- **Safety:** discovery is read-only; invocation does not imply authorization.
- **Interoperability:** links use repository, immutable commit and owner path; Markdown works offline except when opening an external link.
- **Modularity:** keep one short row per responsibility; load this index only on demand.
- **Performance:** no runtime import, query or hosted call; no new always-load prompt bytes.
- **Neutrality:** verbs describe user outcomes, not vendors; vendor-specific rows remain under their actual owner source.
- **Size and sprint:** one Markdown file, at most 128,000 bytes, at most 30 active minutes for a routine refresh, zero new code modules, zero model calls and zero spend. Recheck on registry or owner revision drift.

### Deployment Strategy

This is an authoring artifact only. Source review, protected integration, publication, runtime delivery and rollback remain distinct owner-controlled effects. This task does not publish or deploy the document.

### Architecture Diagrams

#### Diagram Register: Single-Owner Action-First Capability Index

CI-JRN-1 and CI-WFL-1 are the only diagrams. This document declares no graph-canvas surface, so it makes no graph-projection claim and does not invoke the diagram projection route. Static Markdown is the only declared render surface; no rendering dependency is added.

| Diagram | Class | Notation | Surface | Projects to graph canvas | Source nodes | Source edges | Clusters | Version |
|---|---|---|---|---|---:|---:|---:|---|
| CI-JRN-1 | Journey stage map | flowchart LR | Static Markdown | No surface declared | 6 | 5 | 0 | 1 |
| CI-WFL-1 | User workflow | sequenceDiagram | Static Markdown | No | 0 | 0 | 0 | 1 |

The counts above describe authored source only. The diagram canvas-render contract applies when a graph-canvas surface is declared; none is declared here, and no graph-renderability is claimed.

### Component Inventory

| ID | Owner | Source |
|---|---|---|
| CI-C1 | Lifecycle governance | `catalog/fleet-ownership.json` |
| CI-C2 | Lifecycle governance | This document |
| CI-C3 | Each registered source owner | Registered path in the capability inventory |
| CI-C4 | Lifecycle governance | `catalog/dictionaries/` |

### Deploy Boundary Register

| Boundary | Source | Release / deployment owner | This increment |
|---|---|---|---|
| This Markdown plan and index | AOS | AOS source owner controls integration; publication is separate | Local authoring only |
| Product behavior and data | Each product repository | That product owner | No change |
| Hosted site or runtime | Not part of this artifact | Service owner | No deployment |

### 43 registered capabilities — action/object navigation

Rows below are a derived view of the fleet registry at AOS `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`. Each owner link pins the registered source path to that repository's sampled full `HEAD` on 2026-12-11. All 43 Git objects and paths resolved in the local-owner preflight. This verifies navigation targets only; no symbol semantics, named check result, live delivery, readiness, demand or runtime behavior is claimed. A mutable local worktree is excluded from these pinned links. Owner-check links below point to an exact `package.json` script definition at the same pinned owner revision. They identify entrypoints only: no command was run, and no pass or behavior-coverage claim is made. `—` means no suitable exact named check was verified for that responsibility.

#### Discover and resolve

| Action / object | Registry ID | Pinned owner source | Owner check definition (not run) |
|---|---|---|---|---|
| Resolve gateway capabilities | `gateway-resolution` | [agentic-gateway / `resolver.mjs`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/resolver.mjs) | [`npm test` @ `0d3abf7b79979e7e5a208661730d75dd80cd6c7f`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/package.json#L311) |
| Resolve pinned owner references | `gateway-references` | [agentic-gateway / `references.mjs`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/references.mjs) | [`npm run references:check` @ `0d3abf7b79979e7e5a208661730d75dd80cd6c7f`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/package.json#L323) |
| Find local points of interest | `geo-local-poi` | [agentic-geo / `src/local-poi.mjs`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/src/local-poi.mjs) | [`npm run check` @ `0c4dd24cff59ad2dc27833896d0a7b58868ad4f8`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/package.json#L20) |
#### Route and connect

| Action / object | Registry ID | Pinned owner source | Owner check definition (not run) |
|---|---|---|---|
| Route hosted MCP profiles | `hosted-mcp-profiles` | [agentic-gateway / `provider-profiles.mjs`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/provider-profiles.mjs) | [`npm test` @ `0d3abf7b79979e7e5a208661730d75dd80cd6c7f`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/package.json#L311) |
| Connect Google Maps MCP | `google-maps-mcp-connector` | [agentic-gateway / `connectors/google-maps-mcp.mjs`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/connectors/google-maps-mcp.mjs) | [`npm test` @ `0d3abf7b79979e7e5a208661730d75dd80cd6c7f`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/package.json#L311) |
| Connect GitHub MCP | `github-mcp-connector` | [agentic-gateway / `connectors/github-mcp.mjs`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/connectors/github-mcp.mjs) | [`npm test` @ `0d3abf7b79979e7e5a208661730d75dd80cd6c7f`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/package.json#L311) |
| Transfer browser files | `gateway-browser-transfer` | [agentic-gateway / `transfer/browser-files.mjs`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/transfer/browser-files.mjs) | [`npm test` @ `0d3abf7b79979e7e5a208661730d75dd80cd6c7f`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/package.json#L311) |
| Describe web app capabilities | `gateway-web-app` | [agentic-gateway / `connectors/web-app-manifest.mjs`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/connectors/web-app-manifest.mjs) | [`npm test` @ `0d3abf7b79979e7e5a208661730d75dd80cd6c7f`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/package.json#L311) |
| Route commerce controls | `commerce-control-plane` | [agentic-commerce-os / `wrangler.edge.jsonc`](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/wrangler.edge.jsonc) | [`npm run check:deploy-boundary` @ `4c6345e366cab69e240b69a15f661883c63b6891`](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/package.json#L37) |
| Serve MSME commerce tools | `commerce-msme-mcp` | [agentic-commerce-os / `packages/agentic-msme-mcp/cli.mjs`](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/packages/agentic-msme-mcp/cli.mjs) | [`npm run check` @ `4c6345e366cab69e240b69a15f661883c63b6891`](https://github.com/huijoohwee/agentic-commerce-os/blob/4c6345e366cab69e240b69a15f661883c63b6891/package.json#L68) |
| Serve OS MCP tools | `os-mcp-server` | [agentic-os / `src/mcp-server.mjs`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/src/mcp-server.mjs) | [`npm run check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L306) |
| Serve Gateway MCP tools | `gateway-mcp-server` | [agentic-gateway / `mcp/server.mjs`](https://github.com/huijoohwee/agentic-gateway/blob/a2ceec4834c85722104fae76e712caa6e6b6caf4/mcp/server.mjs) | [`npm test` @ `a2ceec4834c85722104fae76e712caa6e6b6caf4`](https://github.com/huijoohwee/agentic-gateway/blob/a2ceec4834c85722104fae76e712caa6e6b6caf4/package.json#L311) |
#### Define and guide

| Action / object | Registry ID | Pinned owner source | Owner check definition (not run) |
|---|---|---|---|
| Define invocation dictionaries | `invocation-dictionaries` | [agentic-os / `catalog/dictionaries/DICTIONARY-COMMAND.md`](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/catalog/dictionaries/DICTIONARY-COMMAND.md) | [`npm run docs:check` @ `a04065f7611e63450f1a0ff1ca37ca65d69a5a1f`](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/package.json#L299) |
| Author planning guidelines | `planning-guidelines` | [Gateway reference index / `guideline/prd-tad-adr-mvp-gtm`](https://github.com/huijoohwee/agentic-gateway/blob/b7f09173f7d6178327ed4797a86166ede7559ad1/references/README.md#guidelineprd-tad-adr-mvp-gtm) | [`npm run references:check` @ `b7f09173f7d6178327ed4797a86166ede7559ad1`](https://github.com/huijoohwee/agentic-gateway/blob/b7f09173f7d6178327ed4797a86166ede7559ad1/package.json#L276) |
| Prompt ADLC sessions | `adlc-prompt` | [agentic-os / `guides/SYSTEM-PROMPT-RUNTIME.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/guides/SYSTEM-PROMPT-RUNTIME.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Catalog reusable skills | `skills-catalog` | [agentic-os / `runtime/agents/docs/SKILLS.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/runtime/agents/docs/SKILLS.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Guide Canvas workflows | `canvas-skill` | [agentic-os / `skills/canvas/SKILL.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/skills/canvas/SKILL.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Guide ESP-IDF firmware | `esp-idf-skill` | [agentic-os / `skills/esp-idf/SKILL.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/skills/esp-idf/SKILL.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Store shared task memory | `shared-task-memory` | [agentic-os / `guides/MEMORY.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/guides/MEMORY.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Guide trading workflows | `trading-skill` | [agentic-os / `skills/trading/SKILL.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/skills/trading/SKILL.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Investigate software behavior | `software-forensics-skill` | [agentic-os / `skills/software-forensics/SKILL.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/skills/software-forensics/SKILL.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Orchestrate workflows | `orchestration-skill` | [agentic-os / `skills/orchestration/SKILL.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/skills/orchestration/SKILL.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Configure agent hosts | `customizations-skill` | [agentic-os / `skills/customizations/SKILL.md`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/skills/customizations/SKILL.md) | [`npm run docs:check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L299) |
| Guide web app integration | `web-app-skill` | [agentic-os / `skills/web-app/SKILL.md`](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/skills/web-app/SKILL.md) | [`npm run docs:check` @ `a04065f7611e63450f1a0ff1ca37ca65d69a5a1f`](https://github.com/huijoohwee/agentic-os/blob/a04065f7611e63450f1a0ff1ca37ca65d69a5a1f/package.json#L299) |
| Select chat prompt presets | `chat-prompt-presets` | [agentic-gateway / `catalog/PROMPT-PRESETS.md`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/catalog/PROMPT-PRESETS.md) | [`npm run presets:check` @ `0d3abf7b79979e7e5a208661730d75dd80cd6c7f`](https://github.com/huijoohwee/agentic-gateway/blob/0d3abf7b79979e7e5a208661730d75dd80cd6c7f/package.json#L320) |
| Adapt progressive agents | `agent-facade` | [agentic-os / `runtime/adapters/progressive-agents.js`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/runtime/adapters/progressive-agents.js) | [`npm run check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L306) |
#### Compose and govern

| Action / object | Registry ID | Pinned owner source | Owner check definition (not run) |
|---|---|---|---|
| Run lifecycle governance | `lifecycle-governance` | [agentic-os / `bin/agentic-os.mjs`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/bin/agentic-os.mjs) | [`npm run check` @ `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`](https://github.com/huijoohwee/agentic-os/blob/d70a38fa12fd08cd3a27e240c26cfd10b2f9a391/package.json#L306) |
| Compose invocation surfaces | `invocation-control-surface` | [agentic-canvas-os / `docs/PRD-TAD-ADR-MVP-GTM.md`](https://github.com/huijoohwee/agentic-canvas-os/blob/f6c10c7b0fc4ae047685273267742f341f4dc51a/docs/PRD-TAD-ADR-MVP-GTM.md) | [`npm run xr-invocation-contract:check` @ `f6c10c7b0fc4ae047685273267742f341f4dc51a`](https://github.com/huijoohwee/agentic-canvas-os/blob/f6c10c7b0fc4ae047685273267742f341f4dc51a/package.json#L34) |
| Plan Launch Copilot | `launch-copilot-plan` | [agentic-graph / `docs/documents/launch-copilot-prd-tad-adr-mvp-gtm.md`](https://github.com/huijoohwee/agentic-graph/blob/e5467c8b1b85413e896499e9db24a87b272aaaea/docs/documents/launch-copilot-prd-tad-adr-mvp-gtm.md) | [`npm run check` @ `e5467c8b1b85413e896499e9db24a87b272aaaea`](https://github.com/huijoohwee/agentic-graph/blob/e5467c8b1b85413e896499e9db24a87b272aaaea/package.json#L252) |
| Operate Launch Copilot runtime | `launch-copilot-runtime` | [agentic-graph / `docs/launch-copilot.md`](https://github.com/huijoohwee/agentic-graph/blob/e5467c8b1b85413e896499e9db24a87b272aaaea/docs/launch-copilot.md) | [`npm run runtime:check` @ `e5467c8b1b85413e896499e9db24a87b272aaaea`](https://github.com/huijoohwee/agentic-graph/blob/e5467c8b1b85413e896499e9db24a87b272aaaea/package.json#L144) |
| Track trading provider coverage | `trading-provider-coverage` | [agentic-trading-platform / `src/provider-coverage.mjs`](https://github.com/huijoohwee/agentic-trading-platform/blob/125a79d0d4d7dc2a0d8ca105e79327879e8e1c18/src/provider-coverage.mjs) | [`npm run check` @ `125a79d0d4d7dc2a0d8ca105e79327879e8e1c18`](https://github.com/huijoohwee/agentic-trading-platform/blob/125a79d0d4d7dc2a0d8ca105e79327879e8e1c18/package.json#L21) |
#### Calculate and map

| Action / object | Registry ID | Pinned owner source | Owner check definition (not run) |
|---|---|---|---|
| Target browser annotations | `annotation-targets` | [agentic-design-system / `site/annotation-targets.js`](https://github.com/huijoohwee/agentic-design-system/blob/d449aaeef5aed019b480b6f73eb64c70c928f503/site/annotation-targets.js) | [`npm run check:design-system` @ `d449aaeef5aed019b480b6f73eb64c70c928f503`](https://github.com/huijoohwee/agentic-design-system/blob/d449aaeef5aed019b480b6f73eb64c70c928f503/package.json#L156) |
| Apply shared UI profiles | `shared-ui-profile` | [agentic-design-system / `site/tokens/shared-ui-profile.json`](https://github.com/huijoohwee/agentic-design-system/blob/d449aaeef5aed019b480b6f73eb64c70c928f503/site/tokens/shared-ui-profile.json) | [`npm run check:design-system` @ `d449aaeef5aed019b480b6f73eb64c70c928f503`](https://github.com/huijoohwee/agentic-design-system/blob/d449aaeef5aed019b480b6f73eb64c70c928f503/package.json#L156) |
| Calculate workbook formulas | `workbook-calculation` | [agentic-sheets / `sheets/formula.mjs`](https://github.com/huijoohwee/agentic-sheets/blob/ee5cb182be1024178945181522c8e518ebb749b0/sheets/formula.mjs) | [`npm run check:sheets` @ `ee5cb182be1024178945181522c8e518ebb749b0`](https://github.com/huijoohwee/agentic-sheets/blob/ee5cb182be1024178945181522c8e518ebb749b0/package.json#L24) |
| Operate base records | `base-record-engine` | [agentic-base / `src/engine.mjs`](https://github.com/huijoohwee/agentic-base/blob/cef5851df13f1b9df233a10f9ed3933ab203ffdc/src/engine.mjs) | [`npm run check` @ `cef5851df13f1b9df233a10f9ed3933ab203ffdc`](https://github.com/huijoohwee/agentic-base/blob/cef5851df13f1b9df233a10f9ed3933ab203ffdc/package.json#L41) |
| Normalize longitude | `geo-longitude-core` | [agentic-geo / `src/core.mjs`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/src/core.mjs) | [`npm run check` @ `0c4dd24cff59ad2dc27833896d0a7b58868ad4f8`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/package.json#L20) |
| Decode route polylines | `geo-route-polylines` | [agentic-geo / `src/routes.mjs`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/src/routes.mjs) | [`npm run check` @ `0c4dd24cff59ad2dc27833896d0a7b58868ad4f8`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/package.json#L20) |
| Project maps MCP data | `geo-maps-mcp` | [agentic-geo / `src/maps-mcp.mjs`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/src/maps-mcp.mjs) | [`npm run check` @ `0c4dd24cff59ad2dc27833896d0a7b58868ad4f8`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/package.json#L20) |
| Load Singapore planning boundaries | `geo-sg-planning-areas` | [agentic-geo / `data/sg/planning-areas/manifest.json`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/data/sg/planning-areas/manifest.json) | [`npm run check` @ `0c4dd24cff59ad2dc27833896d0a7b58868ad4f8`](https://github.com/huijoohwee/agentic-geo/blob/0c4dd24cff59ad2dc27833896d0a7b58868ad4f8/package.json#L20) |
| Run Graph import and query runtime | `graph-runtime` | [agentic-graph / `mcp/agent-graph/runtime.mjs`](https://github.com/huijoohwee/agentic-graph/blob/e5467c8b1b85413e896499e9db24a87b272aaaea/mcp/agent-graph/runtime.mjs) | [`npm run runtime:check` @ `e5467c8b1b85413e896499e9db24a87b272aaaea`](https://github.com/huijoohwee/agentic-graph/blob/e5467c8b1b85413e896499e9db24a87b272aaaea/package.json#L144) |
| Use shared spatial core | `spatial-shared-core` | [agentic-graph / `Package.swift`](https://github.com/huijoohwee/agentic-graph/blob/e5467c8b1b85413e896499e9db24a87b272aaaea/Package.swift) | — |
| Run GameXR frontend | `gamexr-frontend` | [GameXR / `src/runtime/GameRuntime.ts`](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/src/runtime/GameRuntime.ts) | [`npm run typecheck` @ `ec74e74ac5081536a022165057ba1b006acc6815`](https://github.com/huijoohwee/gamexr/blob/ec74e74ac5081536a022165057ba1b006acc6815/package.json#L16) |
#### Mirror and expose

| Action / object | Registry ID | Pinned owner source | Owner check definition (not run) |
|---|---|---|---|
| Mirror production routes | `production-mirror` | [huijoohwee / `_routes.json`](https://github.com/huijoohwee/huijoohwee/blob/edbd282aa83f20b03d2822e85eb736a3eac03f12/_routes.json) | [`npm run commerce:mirror:check` @ `edbd282aa83f20b03d2822e85eb736a3eac03f12`](https://github.com/huijoohwee/huijoohwee/blob/edbd282aa83f20b03d2822e85eb736a3eac03f12/package.json#L10) |

The registry contains 43 responsibilities; this first view groups them by task verb. If an ID appears under two useful labels later, retain one row and add a cross-reference rather than duplicating its owner record. Product-local features not registered in the fleet catalog remain in their own product inventories and roadmap records.

### Invocation and authority boundary

This view does not normalize transport-specific behaviors. HTTP, browser, MCP/WebMCP, skills and command adapters may expose the same owner capability with different limits. The owner contract remains authoritative for supported inputs, errors, offline/device behavior and effect permission. `/`, `#` and `@` remain dictionary-owned tokens and are never synthesized from a label.

## ADR

### ADR-CI-1: Derive navigation from existing owners

**Status:** Proposed\
**Date:** 2026-12-11

#### Context

Ownership, invocation definitions, product roadmaps and owner-local plans already have distinct sources. A second capability database would duplicate owner assignments and create another place to resolve drift. Searching every repository at each lookup is expensive and does not identify semantic ownership.

#### Decision

Use the existing fleet registry as the only owner/source index input. Keep imperative verb-object text in this on-demand Markdown view. Link to exact owner revisions and paths. Keep each product's behavior, plan, schema, check and release evidence with its owner. Add an explicit unverified status rather than infer a check or readiness rung.

#### Alternatives Considered

1. Build a new cross-repository JSON registry: decline because `catalog/fleet-ownership.json` already owns responsibility IDs and source paths.
2. Copy product feature descriptions and plans into one central index: decline because product owners already own their requirements and evidence.
3. Traverse all repositories on every lookup: decline because it costs time and bytes while still leaving owner authority implicit.
4. Selected: maintain a thin Markdown view over the registered owner records; $0 incremental infrastructure and no runtime dependency.

#### Rationale

The selected option keeps one owner per responsibility, keeps definitions with their owners and makes task-first labels available in a static, portable view. It adds one documentation artifact only. A refresh can be done from the registry and exact owner revisions; no model, provider or hosted search is needed.

#### Reuse Compatibility Decision

Reuse existing registry IDs, owner paths, dictionaries and product plan joins. Do not move source, extract shared behavior or rewrite route names. If labels differ from owner terminology, preserve the registered ID and link to the owner term. A future generator requires measured recurring drift, at least two concrete consumers, an ADR and a named owner check.

#### TCO Impact

| Dimension | Selected static view | Best FOSS alternative: repository search |
|---|---|---|
| Infrastructure | $0 | $0 |
| Egress | $0 | $0 |
| Model tokens | 0 generated calls | 0 generated calls |
| Ops burden | Manual refresh; bounded to registered rows | Repeated manual traversal |
| Vendor risk | None added | None added |

No actual reader-time savings or commercial return is claimed.

#### Consequences

- **Positive:** one action-first starting point; owner source identities remain canonical; offline-readable.
- **Negative:** links can become stale and require an owner-grounded refresh.
- **Neutral:** the view cannot prove behavior, deployment, user demand, payment or release authority.

## MVP

**Projects:** CI-F1 to CI-F6 · CI-C1 to CI-C4 · ADR-CI-1 at `single-owner-action-first-capability-index@0.1.3`.

| Feature | VCC | Evidence Reference | Local rung | Delivered rung |
|---|---|---|---|---|
| CI-F1 | CI-V1: one row per registered responsibility | Local owner-object preflight and registry comparison: 43 unique IDs and 43 pinned owner paths resolve at their referenced Git commits | undocumented | undocumented |
| CI-F2 | CI-V2: exact repository commit and path | Full commit links in the inventory; owner-object preflight | undocumented | undocumented |
| CI-F3 | CI-V3: route semantics resolve to dictionary owner | Dictionary references in TAD; static link review remains | undocumented | undocumented |
| CI-F4 | CI-V4: no copied product behavior or evidence | Scope review against owner-routing rules | undocumented | undocumented |
| CI-F5 | CI-V5: unknown and dirty state stays explicit | Source-status note and unverified labels | undocumented | undocumented |
| CI-F6 | CI-V6: static on-demand/offline view | This Markdown file; no runtime dependency | undocumented | undocumented |

**Demo Skeleton:** Hook (ask “who owns this?”) → Probe (choose a verb-object label) → Reveal = CI-V2 → find the exact owner path → Close (read the owner contract before acting) — target 120 seconds, unmeasured.

**Domain-object rubric:** unassessed. The index's domain object is an owner-linked capability record. No maturity-rubric assessment is included.

**Min-viable scope:** the 43 registry records, source identity, stable IDs and action-first labels. **Won't (this increment):** new runtime functionality, generated search, route or registry changes, commercial offering or owner migration.

### Roadmap

**Owner and join:** one AOS-owned document at `single-owner-action-first-capability-index@0.1.3`; product roadmaps remain with each product owner.

| Phase / outcome | Pain evidence / rank | Reuse / new delta / owner | Prerequisite / exit VCC | Bounds / wait condition | Stop, recovery / next check |
|---|---|---|---|---|---|
| 1. Prepare and review a static index | User request is qualitative; frequency unmeasured. Lowest cost because all owner IDs and paths already exist. | Fleet registry and owner links / one Markdown file / Lifecycle governance | 43 unique IDs and 43 exact paths / CI-V1, CI-V2 | 30 active minutes; ≤128,000 bytes; one file; zero modules, model calls and spend | Stop on owner conflict or missing path; retain unresolved row as a gap; recheck the exact owner source |
| 2. Measure lookup time | Hypothesis that task-first labels reduce navigation steps | Static index / one uncoached timed trial / Product owner | Phase 1 accepted / record elapsed time and path correctness | One session; no user data collection; wait for a reviewer; recheck on reply | Stop if no user is available; do not assign an ETA to external wait |
| 3. Consider automated refresh | Repeated drift not established | Existing registry checker / no implementation until justified | Two concrete consumers and measured repeated drift / new ADR and owner check | No added spend or always-load bytes; lazy-load any future tool | Stop if existing check or manual refresh is sufficient |

**Reuse rollout:** owner source and checks remain where they are; no compatibility shim or migration is needed. **Deferred ideas:** search UI, generated index, plan deduplication and owner enforcement lack measured need. **Milestones:** documentation is current; source integration, publication, deployment, runtime, first collection and repeat demand need separate owner evidence and authority.

### Recommended Next Steps

| Order | Next step | State | Owner | Why now | Exit signal |
|---|---|---|---|---|---|
| 1 | Run one bounded uncoached lookup trial against the merged index | Pending: a valid uncoached result needs a participant who has not already inspected this index; the author has read the answer and cannot supply that observation | Product owner | The source integration is complete, but lookup-time improvement is still a hypothesis | Record elapsed time, wrong-owner selections, and whether the contributor reaches the intended pinned source in one session |
| 2 | Add owner-check links only where an exact named check and revision can be verified | Completed for verified definitions: 42 rows link to pinned check entrypoints; 1 remains explicitly blank. Definitions were inspected, not run | Each registered source owner | The index already routes to the right owner; the next useful increment is stronger verification hints without copying owner evidence | Each populated row links to the exact script definition at the owner revision; the blank row makes no check claim |
| 3 | Revisit generated refresh only if drift is repeated and at least two consumers need it | Deferred: current evidence does not establish either trigger | Lifecycle governance | Manual refresh and the merged tracked-document map are sufficient for now | Two concrete consumers plus measured repeated drift justify a new ADR and owner check |

### Planning Record

#### 2026-12-11

| PRD-TAD-ADR-MVP-GTM | CID | RAO | Updated Date |
|---|---|---|---|
| `single-owner-action-first-capability-index@0.1.0` | C: registered capability sources are discoverable only through owner-oriented catalogs · I: find one owner from a task · D: present unique verb-object labels linked to exact owner source records | R: Lifecycle governance · A: Index author links each registered responsibility to its owner path · O: one read-only navigation view · check: 43-ID registry comparison and owner-object preflight | 2026-12-11 |
| `single-owner-action-first-capability-index@0.1.1` | C: owner links and local draft copies drift across repositories · I: find the correct owner without duplicating its plans · D: refresh changed source pins and record the tracked-document map plus exact-copy cleanup | R: Lifecycle governance · A: Index author verifies 43 registry IDs and pinned paths; local cleanup retires only copies tied to merged PRs with no live lane · O: one current action-first view and zero byte-identical draft groups · check: 123 tracked-document rows in the map candidate, 12 exact-copy drafts retired, unique drafts retained, and the current local-plan scan found zero duplicate groups | 2026-12-11 |
| `single-owner-action-first-capability-index@0.1.2` | C: the tracked-document map remained unpublished while the action-first index and cleanup evidence pointed to it · I: publish one central tracked-document map without creating a competing owner registry · D: surface the tracked PRD/TAD document map in `DOCUMENTS.md` and keep local drafts excluded | R: Lifecycle governance · A: Index author reuses the document-map cleanup lane, preserves owner links, and keeps zero exact-duplicate local draft groups in the current related-repo scan · O: one published owner-routing page, one action-first index, and no conflicting local-draft authority | 2026-12-11 |
| `single-owner-action-first-capability-index@0.1.3` | C: the index and tracked-document map are merged, but the next operator action is still implicit · I: recommend the smallest post-merge follow-up without inventing demand or automation need · D: record merged evidence and explicit next steps owned by the existing lifecycle and product owners | R: Lifecycle governance · A: Index author updates merged-source evidence and names the bounded next actions; O: one merged static index with explicit post-merge follow-up guidance | 2026-12-11 |

## GTM

**Projects:** MVP slice CI-F1 to CI-F6 · qualitative discovery need; willingness to pay and demand evidence are absent.

| Stream | Segment exists now | Distance to first dollar | Mechanism | Demand | Collected revenue |
|---|---|---|---|---|---|
| Internal contributor navigation | Yes, contributors use the workspace | Not applicable; this is not an offer | Not applicable | Not validated as a paid product | None |

**Learn loop:** completed lookup trial and owner-path correctness → successor context after observation.\
**Learning records:** if an external offer is later proposed, record hypotheses and experiments in the Lean Startup owner; do not create a second learning register here.\
**Execution-integrity VCCs:** document comparison and local Git object existence only; no runtime, payment, production or revenue VCC is claimed.\
**Ecosystem dependency:** one source owner per capability from the AOS fleet registry; product pain and behavior stay at their product owner.\
**Reuse outcome measurement:** compare uncoached time-to-owner and wrong-owner selections before/after, over one bounded trial; no savings or payment is presumed.\
**Roadmap join:** Phase 1 document acceptance; continue only if the owner links stay correct and users can find the right source.

### From-0-to-1 Coverage Record

Every row joins `single-owner-action-first-capability-index@0.1.3`; source section and revision are named once per disposition.

| ID | Domain | Disposition | Owner / source @ revision | Evidence, gap and next check |
|---|---|---|---|---|
| C01 | Purpose, customer and pain | covered | PRD@0.1.3 / contributor discovery | User request is qualitative; validate frequency with one timed lookup |
| C02 | Market and timing | not-applicable | GTM@0.1.3 / internal navigation view | Reviewer: Lifecycle governance; no external market offer; reopen only if a payer hypothesis is proposed |
| C03 | Offer and alternatives | not-applicable | ADR-CI-1@0.1.3 | Reviewer: Lifecycle governance; no commercial offer; compare do-nothing and manual search only |
| C04 | Product and experience | covered | PRD/TAD@0.1.3 / this Markdown view | Mobile/offline is static file access; accessibility trial remains open |
| C05 | Architecture and data | covered | TAD@0.1.3 / AOS registry and owner links | No new data store; check source drift at refresh |
| C06 | Quality, security and AI | covered | TAD@0.1.3 / read-only boundary | No AI, credentials or provider call; review every newly added surface |
| C07 | Decisions and tradeoffs | covered | ADR-CI-1@0.1.3 | Decision is proposed; accept or revise during source review |
| C08 | Smallest validated slice | deferred | MVP@0.1.3 / index review | Reason: no user trial; dependency: source review; owner: Product owner; revisit: timed lookup after acceptance |
| C09 | Acquisition through retention | not-applicable | GTM@0.1.3 | Reviewer: Lifecycle governance; no standalone offer; reopen only with payer evidence |
| C10 | Business operations | covered | TAD@0.1.3 / lifecycle governance | Manual refresh owner named; measure effort at next revision |
| C11 | Organization and obligations | not-applicable | TAD@0.1.3 | Reviewer: Lifecycle governance; no new entity, contract, data processing or hiring scope |
| C12 | Financial viability | not-applicable | ADR-CI-1@0.1.3 | Reviewer: Lifecycle governance; no service spend; do not infer internal time savings as revenue |
| C13 | Capital and milestones | not-applicable | GTM@0.1.3 | Reviewer: Lifecycle governance; bootstrap at $0 incremental spend; no funding ask |
| C14 | ADLC execution | covered | TAD@0.1.3 / AOS START/RELEASE/DEPLOY workflows | This artifact is authoring only; release and deployment remain separate |
| C15 | Audience projections | not-applicable | GTM@0.1.3 | Reviewer: Lifecycle governance; no pitch deck, business plan or financial model needed |
| C16 | Learning and next increment | deferred | GTM@0.1.3 / successor context | Reason: no lookup outcome yet; dependency: Phase 1; owner: Product owner; revisit after a timed lookup |

### Monetization

No monetization mechanism or payer is proposed. Demand and willingness to pay are unvalidated. Do not convert navigation time saved into a revenue claim.

### Evidence References and Status

- `CI-E1` — local owner-object preflight, 2026-12-11: 43 of 43 registry source paths exist as Git objects at their sampled owner `HEAD`; this verifies navigation targets only, not symbols, owner-check results, live delivery or runtime.
- `CI-E2` — AOS registry snapshot: commit `d70a38fa12fd08cd3a27e240c26cfd10b2f9a391`, SHA-256 `0eb4b7d02807debac85b04d1deed9ec9b2e34557b9b1f0b971be52c4ed0b62bc`; `CI-E3` — planning guideline snapshot: commit `f924c1f9a6cfb371f9a34fa89bafdd25e8f1bde7`, version `3.5.2`, SHA-256 `0404413d4953b546e12c72ffaf15f10e59afa8afb89ae7968899031d28ecfe1a`.
- `CI-E4` — document conformance: AOS `npm run docs:check` and affected `npm run check` passed on the current authored state of revision `0.1.3`. The source, owner-check links, and relative links were reviewed. Diagram projection is not claimed because no graph-canvas surface is declared.
- `CI-E5` — cleanup and pin refresh, 2026-12-11: 12 byte-identical `.local-plans` copies tied to merged PRs and absent lane worktrees were retired; Geo's owner-side POI draft and unique drafts were preserved. A later scan of all 15 registered repository roots found 101 local Markdown drafts across 10 `.local-plans` directories and zero exact-duplicate groups. One superseded `single-owner-action-first-capability-index@0.1.0` pending-start draft (42,655 bytes; SHA-256 `a4bf4cbeb34b173cc6e71eeeda02014a53ce38e1ca1309665c6305a32d56ca58`) was copied byte-for-byte to a local recovery handoff before its stale `.local-plans` path was retired; the tracked 0.1.3 successor is under review in [PR #871](https://github.com/huijoohwee/agentic-os/pull/871). The 123-row tracked PRD/TAD/ADR map merged through [PR #870](https://github.com/huijoohwee/agentic-os/pull/870) at commit `174a24f87dec0dfc4801898926771172994bf1ad`; it excludes local drafts. The action-first index owner-document map merged through PR #869 at commit `d1cdada628a4877a482ff948e6ff8d8604b90fd0`. Changed Gateway MCP server and AOS dictionary/web-app skill paths now point at their published current owner commits.
- `CI-E6` — owner-check definition inventory, 2026-12-11: 42 responsibility rows link to an exact named package script at the same pinned owner commit; `spatial-shared-core` remains blank because no suitable exact named check was verified for the pinned `Package.swift` owner source. The scripts were read from each pinned `package.json`; none was executed and no pass or capability-coverage claim is made.
- Dirty local checkouts were observed for Base, Canvas, Design System, Geo, Sheets and the production mirror; links use committed `HEAD` only. Website had an unrelated untracked `.local-plans/` directory; its guideline was clean. No owner bytes were imported, and no protected integration, production release, deployment, runtime behavior, buyer validation or payment receipt was observed for this index.
