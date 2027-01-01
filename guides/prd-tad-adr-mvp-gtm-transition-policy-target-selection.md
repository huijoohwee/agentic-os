---
title: "Exact Gateway target selection for authenticated transitions"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "1.0.1"
date: "2027-01-01"
lang: "en-US"
owner: "Runtime maintainers"
continuity_id: "TRANSITION-TARGET-SELECTION-001"
prd_revision: "1.0.1"
tad_revision: "1.0.1"
adr_revision: "1.0.1"
mvp_revision: "1.0.1"
gtm_revision: "1.0.1"
frontmatter_contract: "required"
local_rung: "spec-complete"
delivered_rung: "undocumented"
lane: "runtime"
universal_scope: false
guideline_revision: "3.5.5"
guideline_commit: "915ac08c0b0239d60af8f15cb46a3e9aff37fd88"
worktree_id: "device-0232231d4a19--gateway-transition-target"
agent_id: "codex-gateway-transition-target"
verification_scope: "Select the exact Gateway repository in the committed transition policy, retaining Skills and testing selected and rejected repository identities."
budget: "Four reserved paths; implementation ETA ≤20 active minutes; ≤16 KiB net new bytes; zero new modules, packages, provider calls, or always-load bytes; required CI is bound to the exact candidate."
---

# Exact Gateway target selection for authenticated transitions

## PRD

### Pain, user, and outcome

The Gateway source is absent from the committed target set used by the existing authenticated
transition workflow. Requests that name Gateway therefore fail closed before a transition can be
considered. Maintainers need its exact repository identifier added while keeping operation and
evidence checks unchanged.

The outcome is the exact Gateway repository identifier in the committed target set. Existing Skills
selection remains in place. Owner tests prove both are accepted while unlisted and lookalike names
remain refused. No wildcard, inferred target, or new transition behavior is introduced.

**User and beneficiary.** Repository maintainers who complete authorized source transitions. The
measured success is the Gateway target policy contract passing on the candidate.
Time-to-value and operational time saved are unknown.

### Acceptance and success measures

| ID | Class | Criterion | Verification |
|---|---|---|---|
| TP-01 | Must | The normalized target list includes Gateway and retains all current exact targets. | Existing policy validation accepts the committed JSON, with tests for Gateway, Skills and rejected identities. |
| TP-02 | Must | The target assertion accepts the selected repository and refuses an unlisted one. | The existing owner test covers both calls; the transition workflow fixture retains the exact canonical target list. |
| TP-03 | Must | Target selection alone grants no merge, retirement, cleanup, runtime, or deployment authority. | Existing operation, evidence, and release gates remain unchanged. |
| TP-04 | Must | An applicable joined planning record is part of the protected candidate and records one shared-skill disposition. | Exact candidate diff and ADLC PRD check. |
| TP-05 | Should | The change adds no runtime module, package, provider request, or always-loaded prompt bytes. | Diff and budget check. |

The minimum success threshold is one exact Gateway entry, retained Skills selection, positive and negative contract cases,
and green required source checks. No user-demand, revenue, or time-saved claim is made.

### Scope and disposition

- **In scope:** the exact Gateway repository entry, focused cases for Gateway, Skills, unlisted and lookalike identities in the existing policy test, the workflow target fixture, and this planning record.
- **Out of scope:** changing transition semantics, adding an operation, relaxing evidence, changing
  repository ownership, altering a portable skill, or deploying a service.
Shared-skill disposition: no-change — this policy task changes no reusable skill source.

A generated projection refresh is not required here because this candidate changes no shared agent
or skill catalog. A future protected source change follows its own automatic refresh workflow.

## TAD

### Owners and flow

The committed transition target list remains the only repository-selection source. The existing
validator canonicalizes repository identifiers and the existing target assertion rejects any target
not in that list. Downstream operation validation continues to bind the requested operation, exact
repository, authority reference, source revision, evidence, and authenticated provider result.

The candidate changes data in the policy file and its two existing owner tests. It adds no runtime
code path, network call, credential, data store, or dependency. The workflow remains headless and
uses the existing provider adapter and protected checks.

### Reference implementation

The current implementation is the transition policy owned by `github.com/huijoohwee/agentic-os`.
The newly selected target is `github.com/huijoohwee/agentic-gateway`; the existing Skills target remains selected. The authoring paths are
`.agentic-os/github-transition-policy.json`, `__tests__/github-transition-policy.test.mjs`,
`__tests__/transition-workflow.test.mjs`, and this planning record. The relevant function is
`assertGitHubTransitionPolicyTarget` in `src/github-transition-policy.mjs`.

### Failure and recovery

A missing, malformed, or unlisted target remains a fail-closed result before transition effects.
If the Gateway target is incorrect, revert only its exact list entry, retain all evidence and refs, and
rerun the required checks. A planning or check failure stops source promotion; it grants no alternate
effect authority.

## ADR

Select the exact canonical Gateway repository identifier in the existing committed policy and retain Skills. This makes the existing authenticated workflow usable for Gateway while keeping target selection reviewable and testable.

Reject wildcard ownership patterns, all repositories under one account, runtime discovery, or a
second policy file. Those choices broaden authority, add mutable inputs, or duplicate policy ownership.
Existing operation-specific approvals and evidence remain the controlling gates. Revisit only if a further source needs selection or the current repository identity contract changes.

## MVP

The minimum increment adds one Gateway allowlist entry, tests the selected and refused identities,
updates the exact target-list fixture, and includes this planning record. The required protected jobs validate the exact candidate. No user interface, mobile surface, edge service, or offline runtime change is needed because this is a control-plane
policy value consumed by an existing headless workflow.

The build budget is four reserved paths, at most 16 KiB net new bytes, zero new modules and
dependencies, and zero always-load bytes. Active implementation ETA is capped at 20 minutes;
provider wait is an external blocker and must be reported with a recheck. Required CI is the source
verification; no additional local test suite is added.

## GTM

This increment serves internal maintainers and has no separate offer or external buyer. The ranked
first-dollar path is none: the change is internal transition policy, not a proposed paid product.
Incremental provider cost is $0; ongoing operations and time saved are unmeasured. Do not add paid
capacity, credentials, or a hosted service. Revisit pricing only if measured external demand becomes
part of a separate product decision.

### 360-degree coverage

| ID | Domain | Disposition | Source / owner | Evidence or gap | Next check |
|---|---|---|---|---|---|
| C01 | Purpose and pain | covered | PRD@1.0.1 / Maintainers | The exact target is currently absent and its workflow selection fails closed. | Verify target assertion in CI. |
| C02 | Market and timing | deferred | GTM@1.0.1 / Product owner | No external market, segment, or timing evidence applies to this internal change. | Revisit before an external offer. |
| C03 | Offer and alternatives | covered | ADR@1.0.1 / Runtime owner | Exact selection is compared with wildcard and duplicate-policy alternatives. | Revisit if a further source needs selection. |
| C04 | Product and experience | covered | PRD@1.0.1 / Runtime owner | Existing headless workflow receives the exact source target. | Confirm positive and refusal cases. |
| C05 | Architecture and data | covered | TAD@1.0.1 / Runtime owner | One policy value and its validator remain authoritative. | Inspect exact policy diff. |
| C06 | Quality, security, and AI | covered | TAD@1.0.1 / Runtime owner | Exact matching and unchanged operation evidence keep the boundary closed. | Run required checks. |
| C07 | Decisions and tradeoffs | covered | ADR@1.0.1 / Runtime owner | Wildcards, discovery, and duplicate policy were rejected. | Revisit on identity-contract change. |
| C08 | Smallest validated slice | covered | MVP@1.0.1 / Runtime owner | Gateway and Skills are accepted and unlisted identities are refused by existing owner tests. | Verify exact protected head. |
| C09 | Acquisition and retention | deferred | GTM@1.0.1 / Product owner | No external acquisition or repeat-use evidence exists. | Revisit before public launch. |
| C10 | Business operations | covered | TAD@1.0.1 / Maintainers | Existing workflow, checks, and release owner remain in place. | Observe the first authorized transition. |
| C11 | Organization and obligations | not-applicable | GTM@1.0.1 / Maintainers | No new entity, staffing, contract, or data obligation is introduced. | Revisit if obligations change. |
| C12 | Financial viability | covered | GTM@1.0.1 / Product owner | No paid capacity is added; time saved and ongoing cost are unknown. | Measure only if usage warrants. |
| C13 | Capital and milestones | not-applicable | GTM@1.0.1 / Product owner | No capital request, financed milestone, or monetization is proposed. | Revisit if monetized. |
| C14 | ADLC execution | covered | MVP@1.0.1 / Runtime owner | Reserved scope, exact review, required checks, merge, sync, and cleanup remain separate. | Record native END receipts. |
| C15 | Audience projections | not-applicable | GTM@1.0.1 / Product owner | No deck, business plan, or financial model is produced. | Revisit before an audience handoff. |
| C16 | Learning and next increment | deferred | GTM@1.0.1 / Runtime owner | Repeat use and operational time saved are not yet measured. | Review after ten observed uses. |

### Release boundary

Source promotion requires exact-head review and green required checks. The repository's release
workflow controls merge authorization. Canonical sync and recoverable cleanup require their own
receipts. This policy update does not deploy, publish a user-facing product, or modify shared skill
content.
