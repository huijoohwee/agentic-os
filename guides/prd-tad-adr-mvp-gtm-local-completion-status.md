---
title: "Local completion status dispatch"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.1.0"
revision: "0.1.0"
date: "2026-12-17"
lang: "en-US"
frontmatter_contract: "required"
owner: "agentic-os product"
continuity_id: "agentic-os.local-completion-status"
prd_revision: "0.1.0"
tad_revision: "0.1.0"
adr_revision: "0.1.0"
mvp_revision: "0.1.0"
gtm_revision: "0.1.0"
local_rung: "spec-complete"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--local-completion-status"
agent_id: "codex"
---

# PRD–TAD–ADR–MVP–GTM: Local completion status dispatch

## Join and evidence boundary

This joined record describes one local CLI route in bin/agentic-os-local.mjs to the shared read-only owner in bin/agentic-os-completion-status.mjs. The command observes completion state only. It grants no authority and performs no merge, sync, cleanup, retirement, deployment, or rollback effect.

Evidence references: the route is present at agentic-os revision 1000f67cdcf2fda363c39f236966a1cfdb4fcf72 in bin/agentic-os-local.mjs. The shared status owner and its contract tests are in bin/agentic-os-completion-status.mjs and __tests__/completion-status.test.mjs. No targeted test for this local-provider dispatch, deployment evidence, user study, demand evidence, or cost measurement has been recorded.

Shared-skill disposition: no-change — this lane adds a local CLI route and documentation only; no portable skill source changed.

## PRD — Problem, users, and outcome

### Problem statement

An operator using the local provider can invoke existing local lifecycle commands but lacks a direct route to the shared completion status observation. The smallest opportunity is to route completion status to its existing owner so the operator can inspect the same bounded status contract without a provider-specific implementation.

This is internal command-line continuity. No external customer pain or willingness-to-pay evidence has been collected.

### Persona and journey

The persona is an agentic-os maintainer using the local provider in a repository checkout. The journey is invoke local CLI → request completion status → read the existing observation-only result → choose a separately authorized next lifecycle action. The status result itself cannot authorize that action.

### Must stories

- As a local-provider operator, I can request completion status through the same command family I already use.
- As an operator, I receive the shared completion status result without a duplicate status implementation or mutation.
- As an operator, I can distinguish observed readiness from permission to perform lifecycle effects.

### Acceptance criteria and VCCs

- Given a local-provider invocation of completion status, when the command is dispatched, then it invokes the shared completion-status owner and returns its observation-only status.
- Given an unsupported completion subcommand, when the local provider routes it, then it preserves the existing refusal behavior.
- Given any status result, when an operator reads it, then observationOnly is true, grantsAuthority is false, and authorizesEffects is false.
- Verify the shared status contract with __tests__/completion-status.test.mjs; a dispatch-specific test for runLocal is missing, so this route remains spec-complete until that evidence exists.

### Success measures

| Measure | Baseline | Target | Window |
|---|---|---|---|
| Dispatch ownership | Shared status owner exists; local route added at cited revision | Local command reaches the shared owner | Each invocation |
| Side effects | Shared status is observation-only | No provider, filesystem, or lifecycle effect from status dispatch | Each invocation |
| Route-specific verification | No direct local-dispatch test recorded | A focused test asserts route and refusal behavior | Before dev-proven |
| Local / delivered readiness | spec-complete / undocumented | Keep separate | Source evidence only |
| Time, cost, and TCO | No measurements | No savings or cost claim until measured | Before an operating claim |

### Must scope and exclusions

The Must scope is only the local route to existing completion status. Excluded are a new status schema, changed closeout rules, lifecycle effects, provider-specific evidence, a user interface, automatic next actions, and any approval or merge authority.

### Agent experience

This route does not use an AI model or agent action. No agent-experience or user-effort measurement is claimed. Owner: agentic-os product. Next check: record operator feedback only if a broader local workflow is proposed.

## TAD — Architecture, data, and safety

### Owner and flow

bin/agentic-os-local.mjs owns provider command routing. It delegates completion status to bin/agentic-os-completion-status.mjs, which owns status derivation. The command reads local repository state and emits the shared status result. It does not fetch provider state or mutate repository state.

| Flow | Applicability and boundary |
|---|---|
| User workflow | Local CLI; operator asks for one status observation. |
| Data | Existing local repository and lifecycle records are read by the shared owner. |
| Orchestration | Direct single-owner dispatch; no agent delegation or background workflow. |
| Interface | CLI only; no browser, WebMCP, MCP server, or network API added. |
| Delivery topology | Source and local invocation only; no deployment or hosted component. |

### Trust and failure cases

The route must preserve shared status output and fail-closed refusal for unsupported commands. The status contract is observation-only with grantsAuthority false and authorizesEffects false. A missing test for local dispatch is an evidence gap; existing shared-owner tests do not prove that the local command reaches that owner. Provider checks, canonical sync, cleanup, retirement, deploy, and rollback each require their own exact authority and receipt.

The route adds no dependency and requires no paid service. Incremental runtime cost is unmeasured; no cost saving or zero-cost infrastructure claim is made.

## ADR — Decision and tradeoffs

Decision: add a narrow dispatcher route to the existing completion-status owner. Alternatives were duplicating status logic in the local provider, adding a provider-specific status schema, or leaving the command unavailable. Reusing the owner minimizes code and keeps one status contract. The tradeoff is that a dedicated route test is needed to prove the new dispatch; the existing shared-owner suite alone is insufficient. Revisit if the status owner or command grammar changes.

## MVP — Smallest validated slice and readiness

The MVP is one local completion status route with unchanged shared-owner semantics. Acceptance requires exact dispatch, unchanged refusal for unsupported completion operations, and proof that the result cannot authorize effects. Current source and shared-owner tests establish the specification, but no focused route test has been recorded. Local readiness is spec-complete; delivered readiness is undocumented. No runtime, production, user-benefit, or deployment evidence exists.

## GTM — Audience and economics

The audience is the internal operator role. There is no priced offer, acquisition channel, buyer, conversion, retention, revenue, or willingness-to-pay evidence. Do not assign a $1 offer or estimate market size from a local status route. No paid service is required by the code change; actual machine and support cost remain unknown. Commercialization is deferred.

## Learning and next increment

The next increment is a focused local-provider test asserting that completion status dispatches to the shared owner, preserves observation-only flags, and unsupported completion commands refuse. Until that evidence passes on an exact candidate head, retain spec-complete. Owner: agentic-os product. Successor context: agentic-os.local-completion-status@0.1.0.

## C01–C16 coverage

| Domain ID | Decision | Source section@revision | Evidence / gap | Owner | Next check / trigger |
|---|---|---|---|---|---|
| C01 | covered | PRD Problem and users@0.1.0 | Internal operator access gap is stated; external pain evidence is absent. | agentic-os product | Collect operator observations before an audience claim. |
| C02 | deferred | GTM Audience and economics@0.1.0 | Market size, timing, and segment data are absent. | agentic-os product | Revisit if an external segment is proposed. |
| C03 | deferred | ADR Decision@0.1.0 | No offer, price, or buyer alternative evidence. | agentic-os product | Revisit with buyer evidence. |
| C04 | covered | PRD Must stories@0.1.0 | Local CLI user journey and dispatch result are specified. | agentic-os product | Verify route behavior with a focused test. |
| C05 | covered | TAD Owner and flow@0.1.0 | Local provider delegates to the shared status owner. | agentic-os engineering | Recheck if either owner contract changes. |
| C06 | covered | TAD Trust and failure cases@0.1.0 | Observation-only flags and unsupported-command refusal are explicit; dispatch test is missing. | agentic-os security | Review focused test and safety flags before dev-proven. |
| C07 | covered | ADR Decision and tradeoffs@0.1.0 | Reuse is selected over duplicate logic with a test gap and revisit trigger. | agentic-os architecture | Revisit if command or status contract changes. |
| C08 | covered | MVP Smallest validated slice@0.1.0 | One-route specification is bounded; direct route evidence is missing. | agentic-os product | Add and pass route-specific test. |
| C09 | deferred | GTM Audience and economics@0.1.0 | No acquisition, conversion, support, or retention evidence. | agentic-os product | Revisit after buyer discovery. |
| C10 | deferred | TAD Owner and flow@0.1.0 | External delivery, incident, and support operations are not in scope. | agentic-os operations | Revisit before offering the route to others. |
| C11 | deferred | GTM Audience and economics@0.1.0 | No organization, jurisdiction, contract, or hiring decision is proposed. | agentic-os governance | Review before external use or data transfer. |
| C12 | deferred | GTM Audience and economics@0.1.0 | Machine, support, and unit costs are unmeasured. | agentic-os finance | Measure before any viability claim. |
| C13 | deferred | GTM Audience and economics@0.1.0 | No funding request or capital milestone is proposed. | agentic-os product | Revisit only if a funded offer is proposed. |
| C14 | covered | Join and evidence boundary@0.1.0 | Source revision is bound; PR merge, cleanup, deploy, and rollback receipts remain separate. | agentic-os ADLC | Refresh receipts at source closeout and any deployment. |
| C15 | deferred | GTM Audience and economics@0.1.0 | No deck, plan, financial model, or audience claim exists. | agentic-os product | Revisit when an audience handoff is requested. |
| C16 | covered | Learning and next increment@0.1.0 | A specific route-test increment and evidence gate are defined. | agentic-os product | Continue to dev-proven only after the focused test passes. |

**Coverage**: 16/16 dispositioned; 8/16 applicable domains covered; 8 deferred; 0 not applicable. **Local / delivered readiness**: spec-complete / undocumented.
