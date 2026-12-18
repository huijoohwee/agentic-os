---
title: "Local-provider completion status and END"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.2.1"
revision: "0.2.1"
date: "2026-12-18"
lang: "en-US"
frontmatter_contract: "required"
owner: "agentic-os product"
continuity_id: "agentic-os.local-completion-status"
prd_revision: "0.2.1"
tad_revision: "0.2.1"
adr_revision: "0.2.1"
mvp_revision: "0.2.1"
gtm_revision: "0.2.1"
local_rung: "spec-complete"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--end-retained-local-receipt"
agent_id: "codex"
---

# PRD–TAD–ADR–MVP–GTM: Local-provider completion status and END

## Join and evidence boundary

This joined record defines how shared completion status verifies a local-provider integration and how operators use one canonical END command. The status path is read-only. The END command delegates to existing lifecycle owners and exact local approval/check records; it does not invent a second authority model.

Evidence references: bin/agentic-os-completion-status.mjs owns status derivation; src/local-provider.mjs owns local profile binding and exact approval/check observation; bin/agentic-os-local.mjs routes END to the existing closeout flow. The exact retained-workspace receipt and CI remain the verification for this increment. Deployment evidence, user study, demand evidence, and cost measurement are absent.

Shared-skill disposition: no-change — the completion-status runtime owner changes; no portable skill source changed.

## PRD — Problem, users, and outcome

### Problem statement

Completion status used to treat every repository as requiring a GitHub transition policy, so a local-provider repository with exact local approval and check records was reported as authority-repository-unresolved. A later retained-workspace END receipt was also left pending because status required a redundant `canonicalSync.protectedRevision`; the producer binds `integration.protectedRevision` to `canonicalSync.revision`. Status should validate that single binding and confirm the revision is in current canonical.

This is internal command-line continuity. No external customer pain or willingness-to-pay evidence has been collected.

### Persona and journey

The persona is an agentic-os maintainer using the local provider in a repository checkout. The journey is invoke local CLI → request completion status → read the existing observation-only result → choose a separately authorized next lifecycle action. The status result itself cannot authorize that action.

### Must stories

- As a local-provider operator, I can see that the committed local profile and exact local approval/check records validate the integrated lane.
- As an operator, a retained-workspace END receipt closes status when its bound canonical revision is current.
- As an operator, I use the same `npm run end -- --ref=<lane> --stopped` entry point for local END.
- As an operator, I can distinguish observed readiness from permission to perform lifecycle effects.

### Acceptance criteria and VCCs

- Given a local provider profile using version 1 and the `approve` gate, when the exact lane is present in canonical history, then status validates the profile binding, local check record, and local approval record through `bindLocalRemote` and `observeLocalIntegration`.
- Given valid local records, when status is emitted, then `authorityBasis` is `local-provider`, the exact approval/check object IDs are exposed, and no GitHub authority repository is claimed.
- Given a valid retained-workspace END receipt, when `integration.protectedRevision` equals `canonicalSync.revision` and that revision is in current canonical, then status reports `retentionSatisfied: true` and `adlcState: complete` without requiring a duplicate field.
- Given a missing or mismatched retained-workspace revision, when status is emitted, then retention is not accepted and closeout remains incomplete.
- Given a missing or mismatched local record, when status is emitted, then it returns `local-provider-integration-unverified` and does not fall back to a GitHub authority-root override.
- Given a GitHub provider profile, when status is emitted, then the existing committed GitHub transition-policy path is unchanged.
- Given any status result, when an operator reads it, then observationOnly is true, grantsAuthority is false, and authorizesEffects is false.

### Success measures

| Measure | Baseline | Target | Window |
|---|---|---|---|
| Authority classification | Local profile and exact local approval/check records exist | Local integrations are reported under `local-provider`; GitHub path is unchanged | Each invocation |
| Side effects | Status is observation-only | No provider call or lifecycle effect during status observation | Each invocation |
| Single END entry point | Existing AOS release-common completion flow | `npm run end -- --ref=<lane> --stopped` in each participating repository | Each closeout |
| Local / delivered readiness | spec-complete / undocumented | Keep separate | Source evidence only |
| Time, cost, and TCO | No measurements | No savings or cost claim until measured | Before an operating claim |

### Must scope and exclusions

The Must scope is local-provider authority observation and one repository-local END alias to the existing AOS lifecycle flow. Excluded are new approval mechanisms, inferred authority, direct SQLite/file mutation, replacing GitHub policy, deployment, and weakening exact-head/check requirements.

### Agent experience

This route does not use an AI model or agent action. No agent-experience or user-effort measurement is claimed. Owner: agentic-os product. Next check: record operator feedback only if a broader local workflow is proposed.

## TAD — Architecture, data, and safety

### Owner and flow

bin/agentic-os-local.mjs owns provider routing. bin/agentic-os-completion-status.mjs owns status derivation and dispatches local-provider verification to src/local-provider.mjs. The verifier binds the local bare remote to the committed repository profile and validates the exact integrated lane, check, and approval objects. Status remains read-only. END remains owned by the existing progressive-completion flow.

| Flow | Applicability and boundary |
|---|---|
| User workflow | One local status observation and one canonical END command. |
| Data | Committed local repository profile plus exact check and approval records in the configured local bare remote. |
| Orchestration | Shared status owner delegates to the existing local-provider verifier; no duplicate authority implementation. |
| Interface | CLI only; no browser, WebMCP, MCP server, or network API added. |
| Delivery topology | Source and local invocation only; no deployment or hosted component. |

### Trust and failure cases

Local authority is limited to the committed `local/1` provider identity, its `approve` gate, the configured bare remote identity, and records bound to the exact lane base/head/write paths. Failure is explicit and fail-closed. `--authority-root` cannot override local mode. Status never grants authority or performs effects. Provider checks, canonical sync, cleanup, retirement, deploy, and rollback keep their existing separate exact evidence.

The route adds no dependency and requires no paid service. Incremental runtime cost is unmeasured; no cost saving or zero-cost infrastructure claim is made.

## ADR — Decision and tradeoffs

Decision: keep a single completion-status owner and let it select evidence from the committed provider profile. Local repositories reuse their exact approval/check records. A retained receipt binds `integration.protectedRevision` directly to `canonicalSync.revision`; status verifies that revision is in current canonical and requires no duplicate receipt field. GitHub repositories continue to use the committed transition policy.

## MVP — Smallest validated slice and readiness

The MVP is exact local-provider authority observation, retained-receipt recognition, and the same `npm run end -- --ref=<lane> --stopped` entry point used by the AOS closeout flow. Status remains observation-only; deployment and product delivery remain separate.

## GTM — Audience and economics

The audience is the internal operator role. There is no priced offer, acquisition channel, buyer, conversion, retention, revenue, or willingness-to-pay evidence. Do not assign a $1 offer or estimate market size from a local status route. No paid service is required by the code change; actual machine and support cost remain unknown. Commercialization is deferred.

## Learning and next increment

Next: run the affected AOS checks on the exact candidate head, then use the protected source-integration workflow. Owner: agentic-os product. The status output remains observation-only. Successor context: agentic-os.local-completion-status@0.2.1.

## C01–C16 coverage

| Domain ID | Decision | Source section@revision | Evidence / gap | Owner | Next check / trigger |
|---|---|---|---|---|---|
| C01 | covered | PRD Problem and users@0.2.1 | The local/GitHub authority classification gap is stated; external pain evidence is absent. | agentic-os product | Collect operator observations before an audience claim. |
| C02 | deferred | GTM Audience and economics@0.2.1 | Market size, timing, and segment data are absent. | agentic-os product | Revisit if an external segment is proposed. |
| C03 | deferred | ADR Decision@0.2.1 | No offer, price, or buyer alternative evidence. | agentic-os product | Revisit with buyer evidence. |
| C04 | covered | PRD Must stories@0.2.1 | Local status and the canonical END entry point are specified. | agentic-os product | Verify behavior through the affected AOS checks. |
| C05 | covered | TAD Owner and flow@0.2.1 | The shared status owner delegates local evidence checks to the existing local-provider owner. | agentic-os engineering | Recheck if either owner contract changes. |
| C06 | covered | TAD Trust and failure cases@0.2.1 | Exact local profile, approve gate, lane, checks, and approval are required; status grants no authority. | agentic-os security | Review exact check evidence before dev-proven. |
| C07 | covered | ADR Decision and tradeoffs@0.2.1 | Existing local records are reused without a second policy or repository identity. | agentic-os architecture | Revisit if provider profile contracts change. |
| C08 | covered | MVP Smallest validated slice@0.2.1 | One local authority path is specified; candidate checks are pending. | agentic-os product | Run affected checks on the exact candidate head. |
| C09 | deferred | GTM Audience and economics@0.2.1 | No acquisition, conversion, support, or retention evidence. | agentic-os product | Revisit after buyer discovery. |
| C10 | deferred | TAD Owner and flow@0.2.1 | External delivery, incident, and support operations are not in scope. | agentic-os operations | Revisit before offering the route to others. |
| C11 | deferred | GTM Audience and economics@0.2.1 | No organization, jurisdiction, contract, or hiring decision is proposed. | agentic-os governance | Review before external use or data transfer. |
| C12 | deferred | GTM Audience and economics@0.2.1 | Machine, support, and unit costs are unmeasured. | agentic-os finance | Measure before any viability claim. |
| C13 | deferred | GTM Audience and economics@0.2.1 | No funding request or capital milestone is proposed. | agentic-os product | Revisit only if a funded offer is proposed. |
| C14 | covered | Join and evidence boundary@0.2.1 | Source, cleanup, deploy, and rollback receipts remain separate. | agentic-os ADLC | Refresh receipts at source closeout and any deployment. |
| C15 | deferred | GTM Audience and economics@0.2.1 | No deck, plan, financial model, or audience claim exists. | agentic-os product | Revisit when an audience handoff is requested. |
| C16 | covered | Learning and next increment@0.2.1 | Exact candidate checks and protected source integration are the next evidence gate. | agentic-os product | Continue to dev-proven after checks pass. |

**Coverage**: 16/16 dispositioned; 8/16 applicable domains covered; 8 deferred; 0 not applicable. **Local / delivered readiness**: spec-complete / undocumented.
