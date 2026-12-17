---
title: "Stale detached main snapshot cleanup"
doc_type: PRD-TAD-ADR-MVP-GTM
version: 0.1.2
revision: 0.1.2
date: 2026-12-17
lang: en-US
frontmatter_contract: required
owner: agentic-os cleanup lifecycle
continuity_id: AOS-STALE-DETACHED-SNAPSHOT-CLEANUP-001
prd_revision: 0.1.2
tad_revision: 0.1.2
adr_revision: 0.1.2
mvp_revision: 0.1.2
gtm_revision: 0.1.2
load_policy: on-demand
local_rung: spec-complete
delivered_rung: undocumented
demand_status: unvalidated
lane: authoring
universal_scope: false
worktree_id: device-0232231d4a19--stale-detached-main-snapshot-cleanup
agent_id: codex
guideline_revision: 3.5.5
---
# Stale detached main snapshot cleanup

Status: source implementation is merged; this revision aligns the committed cleanup profile with the recoverable snapshot effect. The first operator receipt remains a separate local effect; this is an internal operator workflow.
Owner: agentic-os cleanup lifecycle.

## PRD

A clean detached checkout at an older commit retained by current main can use the local-snapshot cleanup plan. The remaining blocker is profile policy: the committed profile selects remove-clean while snapshot cleanup requires quarantine, so the native planner refuses with snapshot-cleanup-policy.

The repository maintainer is the operator and contributors are the beneficiaries. The current fallback is to leave the stale checkout mounted. Its frequency, time-to-value, and willingness to pay are unmeasured.

Set both committed worktreeProjection and worktreeRegistration policy values to quarantine so the native snapshot planner can apply its existing recoverable effect. Cleanup still requires the exact detached target commit to be an ancestor of exact protected main. Canonical local, tracking, and live remote main must agree; canonical and target must be clean; target and registration identities must match; inventory stays bounded and digest-bound; readers stop; apply rechecks policy and inventory. Projection and registration enter recoverable quarantine; branches, refs, and objects remain untouched. Divergent, unknown, dirty, aliased, stale, or changed targets remain blocked.

Acceptance: Given a clean detached target at an ancestor of current main and the committed profile selects quarantine, when the operator applies a fresh exact plan after stopping readers, then the projection and registration enter recoverable quarantine, bytesDeleted is false, and refs and objects remain. A profile that selects remove-clean remains blocked for this snapshot effect. Must: ancestry proof and recoverable quarantine. Won't: ref rewriting, object deletion, deployment, or production claims. Time-to-first-safe-cleanup has no measured baseline.

## TAD

The committed .agentic-os.json profile owns cleanup disposition. The existing snapshotPolicy owner in bin/agentic-os-cleanup-recovery.mjs already requires quarantine for detached snapshot cleanup and proves ancestry against current main. This revision aligns the profile to that owner without changing the plan/apply API, receipt schema, target checkout, refs, or objects. The same profile now selects recoverable quarantine for all worktree projections and registrations.

## ADR

Choose quarantine as the repository default so detached snapshots can use the existing recoverable path. This retains worktree projections and registrations in the clone-private quarantine, trading immediate disk reclamation for recoverability. Refs and objects stay retained. Revisit the global default only when a reviewed policy can express separate dispositions for integrated lanes and detached snapshots.

Shared-skill disposition: no-change — this cleanup plan changes no reusable portable skill source.

## MVP and acceptance

- A fixture whose detached target is an older ancestor of clean current main gets a valid plan and recoverable quarantine receipt.
- A detached target on a divergent commit is refused without moving bytes.
- Existing exact-current-main, dirty-target, stale-remote, alias, identity, and inventory-drift cases keep their behavior.
- Source PR #920 passed `test` and `budgets` on exact head `61eb5deb3478b46d6b962a460a74fc4373f252cf` in CI run `49867687179`.
- The current pinned snapshot is a clean detached ancestor of main; a native plan is blocked until this profile revision is protected. Its cleanup receipt remains a separate local effect; source integration does not prove it.
- No dependencies, new runtime modules, always-load bytes, network calls beyond the existing single live-main observation, ref changes, deployment, or physical deletion.

## Bounds and rollback

Two source paths, under 16 KiB authored, 30 active minutes, no runtime module or dependency increase. Roll back through a reviewed source revert. Keep the blocked checkout mounted until a fresh plan authorizes recoverable quarantine.

## Source closeout

PR #920 at head `61eb5deb3478b46d6b962a460a74fc4373f252cf` merged into `main` as `c070ce4303af0c885ea088daf2c1a67409493c07` on 2026-12-16. Its source checks passed. The profile-policy PR and the exact local quarantine effect retain separate source, push-CI, and cleanup receipts; no deployment or production proof is claimed here.

The earlier canonical draft is preserved byte-for-byte in [the 0.1.0 archive](archive/prd-tad-adr-mvp-gtm-stale-detached-snapshot-cleanup-plan-v0.1.0.md.txt), SHA-256 `54d50deb78a240d66e9c8a66b94695f4fb529ee72d78b5dd2682c442fb417c17`.

## C01–C16 coverage

| ID | Source@revision | Disposition and record | Owner; next check |
|---|---|---|---|
| C01 | PRD@0.1.2 | covered — native planner refusal is observed for the internal operator; external demand remains unmeasured | Product; after first quarantine receipt |
| C02 | GTM@0.1.2 | deferred — no market segment or timing claim for this internal workflow | GTM; if externalized |
| C03 | GTM/ADR@0.1.2 | deferred — no offer, price, or alternatives study | GTM; before external offer |
| C04 | PRD/MVP@0.1.2 | covered — exact local CLI plan/apply journey; mobile UI is out of scope | Product; first operator run |
| C05 | TAD@0.1.2 | covered — committed profile now matches snapshotPolicy quarantine requirement | Engineering; owner contract change |
| C06 | TAD/MVP@0.1.2 | covered — exact identity, stop, drift, and recovery gates; no AI or new dependency | Security; remote-data change |
| C07 | ADR@0.1.2 | covered — quarantine is selected to preserve exact detached snapshot bytes | Engineering; revisit when per-target policy exists |
| C08 | MVP@0.1.2 | covered — source implementation is present; exact operator plan/apply remains pending | Operations; apply the refreshed native plan |
| C09 | GTM@0.1.2 | deferred — no acquisition, conversion, or retention scope | GTM; before external launch |
| C10 | TAD/GTM@0.1.2 | deferred — support load and operator capacity are unmeasured | Operations; after first use |
| C11 | TAD/ADR@0.1.2 | not-applicable — no hiring, entity, contract, or jurisdiction change | Product; before distribution |
| C12 | GTM/TAD@0.1.2 | deferred — dependency spend is unchanged; operating cost is unmeasured | Finance; if usage costs arise |
| C13 | GTM/ADR@0.1.2 | not-applicable — no capital or fundraising decision | Product; if commercialization starts |
| C14 | Source closeout@0.1.2 | covered — source promotion, protected push CI, and local cleanup each require their own receipt | ADLC operator; record exact policy and cleanup receipts |
| C15 | GTM@0.1.2 | not-applicable — no deck, business plan, or financial-model projection | Product; if an audience projection is requested |
| C16 | MVP/GTM@0.1.2 | covered — continue only when ancestry checks pass and quarantine receipt preserves bytes and refs | Product; first exact operator receipt |
