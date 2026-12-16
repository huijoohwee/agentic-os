---
doc_type: PRD-TAD-ADR-MVP-GTM
version: 0.1.0
owner: agentic-os
continuity_id: AOS-STALE-DETACHED-SNAPSHOT-CLEANUP-001
prd_revision: 0.1.0
tad_revision: 0.1.0
adr_revision: 0.1.0
mvp_revision: 0.1.0
gtm_revision: 0.1.0
load_policy: on-demand
universal_scope: false
---
# Stale detached main snapshot cleanup

Status: bounded implementation plan; internal operator workflow only.
Owner: agentic-os cleanup lifecycle.

## PRD

A clean detached checkout created from an older protected-main revision remains recoverable from the current main history, but the local-snapshot cleanup plan currently accepts only a snapshot equal to current main. The operator cannot retire that redundant projection through the documented native path.

Allow cleanup only when the exact detached target commit is an ancestor of the exact current protected main commit. Keep all existing checks: canonical local and tracking refs agree with live remote main; canonical and target are clean; exact target and registration identities match; inventory is bounded and digest-bound; readers are stopped; apply rechecks policy and inventory; projection and registration are quarantined recoverably; branches, refs, and objects remain untouched. Divergent, unknown, dirty, aliased, stale, or changed targets remain blocked.

## TAD

Extend the existing `snapshotPolicy` owner in `bin/agentic-os-cleanup-recovery.mjs`. Keep the existing local snapshot plan/apply API and receipt schema. Bind both the target snapshot SHA and current canonical SHA; use Git ancestry only to establish that the target commit remains retained by current main. Do not advance, reset, merge, or rewrite the target checkout.

## ADR

Accept a detached snapshot only if its full commit SHA is an ancestor of current protected main. Reject unrelated and descendant commits. Preserve exact-head plan authorization, current remote-main verification, projection and registration inventories, stop acknowledgement, quarantine, and retained refs/object guarantees. This is not lane integration evidence or provider/deployment authority.

Shared-skill disposition: no-change — this cleanup plan changes no reusable portable skill source.

## MVP and acceptance

- A fixture whose detached target is an older ancestor of clean current main gets a valid plan and recoverable quarantine receipt.
- A detached target on a divergent commit is refused without moving bytes.
- Existing exact-current-main, dirty-target, stale-remote, alias, identity, and inventory-drift cases keep their behavior.
- Full affected cleanup snapshot suite and required Agentic OS CI pass on the exact candidate.
- No dependencies, new runtime modules, always-load bytes, network calls beyond the existing single live-main observation, ref changes, deployment, or physical deletion.

## Bounds and rollback

One existing source module, one existing cleanup test suite, this plan, and the owner guidance; under 10 KiB authored, 30 active minutes, no module or dependency increase. Roll back through a reviewed source revert. The blocked checkout remains mounted until the exact merged cleanup behavior is available and a fresh plan authorizes its recoverable quarantine.
