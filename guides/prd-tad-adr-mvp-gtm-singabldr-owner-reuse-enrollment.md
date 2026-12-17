---
title: "Singabldr owner reuse enrollment"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "1.0.0"
date: "2026-12-17"
lang: "en-US"
owner: "agentic-os"
continuity_id: "AGENTIC-OS-SINGABLDR-OWNER-REUSE-ENROLLMENT-001"
prd_revision: "1.0.0"
tad_revision: "1.0.0"
adr_revision: "1.0.0"
mvp_revision: "1.0.0"
gtm_revision: "1.0.0"
frontmatter_contract: "required"
local_rung: "spec-complete"
delivered_rung: "undocumented"
demand_status: "unvalidated"
load_policy: "on-demand"
budget: "Four scoped source files and this PRD; no runtime modules, dependencies, always-load bytes, or paid resources."
---

# Singabldr owner reuse enrollment

This joined record describes the AOS source side of Singabldr's audited owner reuse enrollment. Consumer package pins, profile policy, workflow, and lifecycle aliases remain owned by Singabldr.

## PRD

### Problem and outcome

Singabldr needs a protected owner reuse check bound to an audited source baseline. Its release profile also needs an exact transition record before the required check and quarantine cleanup policy can change. The outcome is a reviewable AOS catalog entry and transition record that the consumer can pin after this owner change is protected.

### Acceptance

| ID | Requirement | Acceptance |
|---|---|---|
| SOR-01 | Record the audited consumer baseline. | `catalog/owner-reuse.json` binds Singabldr to audited revision `d7b6f6859c71ef8a05d175c3e0cda6d383a18630` and its verified digest. |
| SOR-02 | Permit one exact profile transition. | The transition binds repository, bootstrap revision `35fccaf4c6cae614b4ffd4fa560e4407c72a0918`, prior profile digest `d367dec4900ca8ce6a7f362132bfa096d54a2ec22d35797189f2f40bf2319568`, and candidate digest `389e15a511c1ce63c853de8f75eebdc74b6f517b3d6677f798ecdb604c5e963a`. |
| SOR-03 | Keep baseline accounting explicit. | The existing fleet contract recognizes the separately audited consumer baseline while preserving the fleet repository inventory. |
| SOR-04 | Keep runtime ownership local. | AOS adds no application runtime dependency or product code. Singabldr pins the protected AOS revision in its own package lock and workflow. |
| SOR-05 | Admit an audited external consumer without weakening source-fleet checks. | Run fleet allocation for exact host-qualified repositories in the source-fleet registry. Otherwise skip only fleet allocation when the repository is permitted by the action policy and `AUDITED_BASE` matches its exact digest in the pinned owner-reuse catalog; continue owner-reuse and consumer-release checks. |

No customer demand, revenue, deployment, or runtime behavior is established by this source change.

## TAD

`catalog/owner-reuse.json` owns the audited revision digest. `catalog/consumer-profile-transitions.json` owns the exact profile transition consumed by the pinned composite action. The Singabldr repository owns its committed profile, required workflow job, dev-only package pin, lock integrity, and lifecycle aliases. CI runs fleet allocation for registered source repositories; an admitted external consumer can skip only that check with its exact catalog-bound baseline, while owner-reuse and consumer-release checks still run.

The transition records only the change from the committed bootstrap profile to the candidate profile. Branches, remote tracking refs, unreachable objects, and unrelated application files retain their existing policy.

## ADR

Extend the existing AOS catalogs and composite action policy. Registered source repositories keep fleet enforcement; an external repository must match its exact audited baseline before the action skips only fleet allocation. The action continues its owner-reuse and consumer-release checks, and the consumer workflow pins one exact protected AOS revision. No new runtime module, network service, or package is introduced.

## MVP

The AOS slice is the audited baseline digest, one exact profile transition, aligned baseline accounting, and fail-closed fleet-check admission for that audited external consumer. Readiness remains source-scoped. The consumer must complete its own workflow and lifecycle enrollment before its protected check can enforce release changes.

## GTM

The audience is the internal repository maintainer. This is free-tier, FOSS release plumbing. No paid plan, add-on, overage, market estimate, price, or willingness-to-pay claim is included. Demand and time saved remain unvalidated.

Shared-skill disposition: no-change — this enrollment changes release catalogs and policy evidence; it does not change a portable skill source.
