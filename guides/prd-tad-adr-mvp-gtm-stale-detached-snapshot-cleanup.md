---
title: "Stale detached main snapshot cleanup"
doc_type: PRD-TAD-ADR-MVP-GTM
version: 0.1.1
revision: 0.1.1
date: 2026-12-17
lang: en-US
frontmatter_contract: required
owner: agentic-os cleanup lifecycle
continuity_id: AOS-STALE-DETACHED-SNAPSHOT-CLEANUP-001
prd_revision: 0.1.1
tad_revision: 0.1.1
adr_revision: 0.1.1
mvp_revision: 0.1.1
gtm_revision: 0.1.1
load_policy: on-demand
local_rung: dev-proven
delivered_rung: undocumented
demand_status: unvalidated
lane: authoring
universal_scope: false
worktree_id: device-0232231d4a19--stale-detached-main-snapshot-cleanup
agent_id: codex
guideline_revision: 3.5.5
guideline_source: https://github.com/huijoohwee/huijoohwee.github.io/blob/0278b16ceca237aaf8265adadcf37174e7ad973e/guidelines/prd-tad-adr-mvp-gtm-guidelines.md
---
# Stale detached main snapshot cleanup

Status: source implementation merged; first operator cleanup remains pending; internal operator workflow only.
Owner: agentic-os cleanup lifecycle.

## PRD

A clean detached checkout created from an older protected-main revision remains recoverable from the current main history, but the local-snapshot cleanup plan currently accepts only a snapshot equal to current main. The operator cannot retire that redundant projection through the documented native path.

The repository maintainer is the operator and contributors are the beneficiaries. The current fallback is to leave the stale checkout mounted. Its frequency, time-to-value, and willingness to pay are unmeasured.

Allow cleanup only when the exact detached target commit is an ancestor of the exact current protected main commit. Keep all existing checks: canonical local and tracking refs agree with live remote main; canonical and target are clean; exact target and registration identities match; inventory is bounded and digest-bound; readers are stopped; apply rechecks policy and inventory; projection and registration are quarantined recoverably; branches, refs, and objects remain untouched. Divergent, unknown, dirty, aliased, stale, or changed targets remain blocked.

Acceptance: Given a clean detached target at an ancestor of current main, when the operator applies a fresh exact plan after stopping readers, then the projection and registration enter recoverable quarantine and refs and objects remain. Must: ancestry proof and recoverable quarantine. Won't: ref rewriting, object deletion, deployment, or production claims. Time-to-first-safe-cleanup has no measured baseline.

## TAD

Extend the existing `snapshotPolicy` owner in `bin/agentic-os-cleanup-recovery.mjs`. Keep the existing local snapshot plan/apply API and receipt schema. Bind both the target snapshot SHA and current canonical SHA; use Git ancestry only to establish that the target commit remains retained by current main. Do not advance, reset, merge, or rewrite the target checkout.

## ADR

Accept a detached snapshot only if its full commit SHA is an ancestor of current protected main. Reject unrelated and descendant commits. Preserve exact-head plan authorization, current remote-main verification, projection and registration inventories, stop acknowledgement, quarantine, and retained refs/object guarantees. This is not lane integration evidence or provider/deployment authority.

Shared-skill disposition: no-change — this cleanup plan changes no reusable portable skill source.

## MVP and acceptance

- A fixture whose detached target is an older ancestor of clean current main gets a valid plan and recoverable quarantine receipt.
- A detached target on a divergent commit is refused without moving bytes.
- Existing exact-current-main, dirty-target, stale-remote, alias, identity, and inventory-drift cases keep their behavior.
- Source PR #920 passed `test` and `budgets` on exact head `61eb5deb3478b46d6b962a460a74fc4373f252cf` in CI run `49867687179`.
- The first operator cleanup plan/apply remains pending; source integration does not prove runtime delivery.
- No dependencies, new runtime modules, always-load bytes, network calls beyond the existing single live-main observation, ref changes, deployment, or physical deletion.

## Bounds and rollback

Two Markdown paths, under 10 KiB authored, 30 active minutes, no runtime module or dependency increase. Roll back through a reviewed source revert. The blocked checkout remains mounted until a fresh plan authorizes its recoverable quarantine.

## Source closeout

PR #920 at head `61eb5deb3478b46d6b962a460a74fc4373f252cf` merged into `main` as `c070ce4303af0c885ea088daf2c1a67409493c07` on 2026-12-16. Its source checks passed; no detached checkout cleanup, deployment, or production proof is claimed here.

The earlier canonical draft is preserved byte-for-byte in [the 0.1.0 archive](archive/prd-tad-adr-mvp-gtm-stale-detached-snapshot-cleanup-plan-v0.1.0.md.txt), SHA-256 `54d50deb78a240d66e9c8a66b94695f4fb529ee72d78b5dd2682c442fb417c17`.

## C01–C16 coverage

| ID | Source@revision | Disposition and record | Owner; next check |
|---|---|---|---|
| C01 | PRD@0.1.1 | deferred — fallback is documented; frequency and willingness to pay are unmeasured | Product; first operator result |
| C02 | GTM@0.1.1 | deferred — no market segment or timing claim for this internal workflow | GTM; if externalized |
| C03 | GTM/ADR@0.1.1 | deferred — no offer, price, or alternatives study | GTM; before external offer |
| C04 | PRD/MVP@0.1.1 | covered — exact local CLI plan/apply journey; mobile UI is out of scope | Product; first operator run |
| C05 | TAD@0.1.1 | covered — existing `snapshotPolicy` owner, Git ancestry, and bounded inventories | Engineering; contract change |
| C06 | TAD/MVP@0.1.1 | covered — exact identity, stop, drift, and recovery gates; no AI or new dependency | Security; remote-data change |
| C07 | ADR@0.1.1 | covered — ancestry is required; divergent and descendant snapshots refuse | Engineering; policy change |
| C08 | MVP@0.1.1 | covered — source CI is green; the operator demo and delivered rung remain undocumented | Operations; first cleanup plan/apply |
| C09 | GTM@0.1.1 | deferred — no acquisition, conversion, or retention scope | GTM; before external launch |
| C10 | TAD/GTM@0.1.1 | deferred — support load and operator capacity are unmeasured | Operations; after first use |
| C11 | TAD/ADR@0.1.1 | not-applicable — no hiring, entity, contract, or jurisdiction change | Product; before distribution |
| C12 | GTM/TAD@0.1.1 | deferred — dependency spend is unchanged; operating cost is unmeasured | Finance; if usage costs arise |
| C13 | GTM/ADR@0.1.1 | not-applicable — no capital or fundraising decision | Product; if commercialization starts |
| C14 | Source closeout@0.1.1 | covered — PR #920 and exact CI run are recorded above; cleanup remains separate | ADLC operator; fresh cleanup plan |
| C15 | GTM@0.1.1 | not-applicable — no deck, business plan, or financial-model projection | Product; if an audience projection is requested |
| C16 | MVP/GTM@0.1.1 | deferred — no operator outcome exists to set a continue/pivot/stop threshold | Product; after first operator run |
