---
title: "Record acceptance for an exact restored lane"
doc_type: PRD-TAD-ADR-MVP-GTM
version: 0.1.0
owner: agentic-os
continuity_id: agentic-os.restored-lane-recovery-disposition
prd_revision: 0.1.0
tad_revision: 0.1.0
adr_revision: 0.1.0
mvp_revision: 0.1.0
gtm_revision: 0.1.0
date: 2026-11-28
load_policy: on-demand
---

# Record acceptance for an exact restored lane

## PRD

**Pain:** After a missing checkout is restored without an unrecoverable-byte disposition, the native lane record
remains unresolved. Recertification can record acceptance only when the record is absent, while restore has already
published the record. Cleanup then remains blocked even after the owner explicitly accepts the missing bytes.

**Outcome:** Add a guarded plan/apply rebind mode that records the owner's acceptance against one exact mounted
lane record without changing the worktree or any ref.

### Acceptance

- The plan requires an exact mounted registered lane with a published/integrated record already marked
  `unobservable-at-missing-path`, exact record head/ref/path identity, a clean checkout, and no pre-existing
  disposition.
- Apply requires the exact plan digest and stopped-writer acknowledgement; it rechecks the lane inventory, refs,
  checkout identity, and record under the existing lane rebind operation lock.
- The updated record carries `unrecoverable-accepted`, preserves checkout and ref, and sets cleanup/deployment
  authorization false.
- Receipt claims no provider, integration, cleanup, deployment, or ref authority; refs and checkout remain
  unchanged.
- CLI argument grammar, focused lane-rebind tests, and the existing affected checks cover both accepted and refused
  cases.

## TAD / ADR

Extend the existing lane rebind plan/apply owner. Keep the historical missing-byte state and add the existing
disposition schema only after explicit operator invocation. Do not add a cache editor, cleanup shortcut, provider
read, branch operation, dependency, or new cleanup authority.

## MVP / verification

Modify only the lane rebind runtime, its CLI argument contract, its existing test suite, and its recertification
guide. Verify exact identity, dirty and drift refusals, stopped-writer enforcement, ref preservation, receipt
boundaries, and command grammar through the existing affected checks.

## GTM / rollback

This closes a local recovery usability gap. It does not recover missing bytes or prove source integration or
delivery. Rollback is a protected revert; existing lane records and refs remain intact.
