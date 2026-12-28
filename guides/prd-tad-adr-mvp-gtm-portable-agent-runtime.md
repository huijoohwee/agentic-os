---
title: "Portable agent definition consumer"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.2.0"
prd_revision: "0.2.0"
tad_revision: "0.2.0"
adr_revision: "0.2.0"
mvp_revision: "0.2.0"
gtm_revision: "0.2.0"
continuity_id: "AGENTIC-OS-PORTABLE-AGENT-RUNTIME-001"
owner: "agentic-os"
date: "2026-12-28"
lane: "authoring"
local_rung: "spec-complete"
delivered_rung: "undocumented"
---

# Portable agent definition consumer

## PRD

**Pain.** Host-owned review can repeat portable role guidance or resolve mutable content, making
behavior harder to reproduce and weakening the boundary between advice and authority.

**Outcome.** Agentic OS discovers provider-neutral agent metadata from its existing invocation
catalog and loads exact, locally packaged role text on demand. Shared guidance stays owned by its
source repository; Agentic OS keeps control of execution, providers, tools, and effects.

**Users.** Agentic OS maintainers and developers who run local advisory code review. No external
market or production deployment is claimed by this increment.

### Acceptance and success measures

| ID | Criterion | Verification |
|---|---|---|
| PA-01 | Each portable role is pinned to a protected source revision, path, and SHA-256 digest. | Exact Git source and packaged bytes match the pin. |
| PA-02 | Discovery returns metadata without loading role text; explicit load verifies the pin and digest. | Existing portable-agent contracts cover discover, load, mismatch, missing file, and digest refusal. |
| PA-03 | Loading reads only the bounded local package; it makes no runtime network request. | Existing resolver contracts and affected checks pass. |
| PA-04 | Local review may use the portable role with the existing review procedure and remains advisory. | Existing review contracts preserve `authorizesEffects: false` and result semantics. |
| PA-06 | Search by task and inspect role dependencies offline. | CLI and read-only MCP agree on matches and links. Unknown or foreign skill IDs fail catalog validation. |
| PA-05 | A consumer pin advances only after the source is on protected `main` and its source checks pass. | Record the exact source revision, `check`, and `test` proof in the closeout. |

Success is the exact pin and packaged digest passing their contracts. Adoption, review quality,
time-to-value, and time saved have not been measured.

### PRD decisions and scope

- Shared-skill disposition: **no-change** — this increment changes no reusable skill instruction.
- A changed portable-agent catalog still triggers the existing automatic Gateway reference refresh;
  that projection is separate from reusable-skill disposition and from Agentic OS runtime loading.
- In scope: pinned role metadata and content, on-demand local resolution, and its use by local
  advisory review.
- Out of scope: remote execution, model or provider selection, tool grants, independent review,
  authorization, deployment, paid capacity, and user-demand claims.

## TAD

`agentic-skills` owns portable agent guidance. Its catalog and Git revision describe the source;
Agentic OS owns `catalog/portable-agent-pins/`, the invocation adapter, local package verification,
and advisory review behavior. Gateway owns generated cross-repository reference projections; it is
not a runtime dependency of this resolver.

Discovery reads bounded metadata. Loading requires the exact pin, verifies the SHA-256 of a regular
local file, and fails closed on mismatch or unavailable content. The role text is on-demand. Existing
host code retains all execution and effect authority. No new package or network dependency is added.

### Find and inspect local guidance

Use `agentic-os skill discover --query="review code"` or
`agentic-os /skill.discover '#read-only' '@query:review code'`. All terms must match
the ID or description. An exact ID ranks first. Queries allow 12 distinct terms within
128 characters. An empty result covers only the packaged catalog.

Use `agentic-os /agent.discover '@agent:code-reviewer'` to inspect the role and its
declared skills. The same dependency pairs appear for an exact skill lookup. Metadata
grants no access and does not attest to the presence or integrity of a body.

The read-only MCP profile exposes the same four routes. Discovery accepts an optional
`query` or one exact `skill` or `agent` ID for the corresponding route. Loading accepts
only the exact ID. For example, call `skill.load` with `{"skill":"code-review"}`.
The host verifies that body alone and leaves related instructions unloaded.

### Verification and recovery

Use the existing portable-skill, portable-agent, model-provider, and local-review contracts through
the affected Agentic OS checks. Source checks and consumer checks remain separate receipts. A
protected source revert restores the prior pin and package; retain the old revision and digest for
that recovery. A generated Gateway projection is verified through its own refresh run and PR.

## ADR

Pin the portable definition by immutable Git revision and content digest, package the content for
offline use, and load it only when requested. Keep the role descriptive; let the host own models,
tools, execution, and authority.

Duplicating role text in each consumer risks drift. Fetching mutable or remote content at runtime
adds availability, network, and trust dependencies. Giving the role execution authority would cross
the host boundary. Those options are rejected. Revisit if a second consumer cannot use the same
source contract or if the current package size limit becomes insufficient.

## MVP

The smallest useful slice is one `code-reviewer` definition exposed through the native invocation
catalog, exact pin, local resolver, and existing advisory review path. The portable discovery tests exercise
matching, link validation and read-only MCP dispatch through the same CLI.

At this revision, the consumer change is a reviewed source candidate. Protected integration and
delivery are separate gates. No production or external-user result is claimed.

## GTM

The initial audience is the Agentic OS maintainers and developers using its existing local review
entry point. Adoption outside that audience, repeat use, and support demand are unknown. Distribution
uses the existing source repository and native invocation surface; there is no new hosted service,
pricing, or paid plan. Incremental provider cost is $0; measured developer time and downstream model
cost are unknown. Reassess after ten observed uses or before proposing an external audience.

### 360-degree coverage

| ID | Disposition | Evidence or gap | Next check |
|---|---|---|---|
| C01 Purpose and pain | covered | Maintainer need and manual-copy workaround are stated. | Revisit after observed use. |
| C02 Market and timing | deferred | No external market sizing or timing evidence. | Before external launch. |
| C03 Offer and alternatives | covered | Pinning is compared with duplication and runtime fetch. | Revisit if another consumer cannot reuse the contract. |
| C04 Product and experience | covered | Discovery, on-demand load, and advisory review are testable. | Check host discovery after integration. |
| C05 Architecture and data | covered | Source, pin, package, and host owners are named. | Verify exact source and package digest. |
| C06 Quality, security, and AI | covered | Bounded local reads, digest checks, offline use, and non-authorizing output are specified. | Run affected owner checks. |
| C07 Decisions and tradeoffs | covered | ADR records alternatives and revisit conditions. | Revisit on a new consumer boundary. |
| C08 Smallest validated slice | covered | One role and existing contracts define the MVP; integration remains pending. | Verify exact protected PR head. |
| C09 Acquisition through retention | deferred | No external acquisition or repeat-use evidence. | Revisit before external launch. |
| C10 Business operations | covered | Source, consumer, and projection owners retain separate operations. | Review the first protected refresh. |
| C11 Organization and obligations | not-applicable | No entity, staffing, contract, or new data obligation is introduced. | Revisit before public service. |
| C12 Financial viability | covered | No new paid capacity; time and downstream model cost are unknown. | Confirm $0 per source effect. |
| C13 Capital and milestones | not-applicable | No capital request or financed milestone is proposed. | Revisit if monetized. |
| C14 ADLC execution | covered | Exact source pin, source checks, consumer checks, and PR closeout are separated. | Record protected merge and canonical receipts. |
| C15 Audience projections | not-applicable | No deck, business plan, or financial model is produced. | Revisit before audience handoff. |
| C16 Learning and next increment | deferred | No ten-use adoption sample exists. | Review after ten observed uses. |
