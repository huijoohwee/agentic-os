---
title: "START uses the canonical checkout and shared workspace PRD drafts"
doc_type: PRD-TAD-ADR-MVP-GTM
version: 0.4.0
continuity_id: AGENTIC-OS-START-DRAFT-PLAN-001
owner: agentic-os
date: 2026-12-17
local_rung: implementation-candidate
delivered_rung: undocumented
load_policy: on-demand
upstream: PRD-TAD-ADR-ADLC-PIPELINE-001@1.4.52
prd_revision: "0.4.0"
tad_revision: "0.4.0"
adr_revision: "0.4.0"
mvp_revision: "0.4.0"
gtm_revision: "0.4.0"
---

# START uses the canonical checkout and shared workspace PRD drafts

## PRD

**Pain:** Independent scratch clones add another clone state and lane registry,
or an alternate-object dependency to maintain. They increase stale-checkout and
cleanup risk without helping a task that can use a registered worktree.
Requiring a committed planning record for every bounded local task would still
add friction. Loose drafts in canonical roots and repository-specific ignore
gaps create cleanup work and leave macOS metadata visible in status.

**Outcome:** START admits new source work only from the primary canonical
checkout and creates or reuses a registered linked worktree in the shared
`.worktrees/<repository>/<device>--<lane>` registry. It can still bind a selected
explicit draft from shared `.workspace/.artifacts/plans/` to the freshly fetched
protected base and store immutable planning bytes for resume and successor
operations. Canonical source stays read-only. START also requires an effective,
repository-wide `.DS_Store` ignore rule.

### Acceptance

- **AC-1 — Checkout identity:** START accepts the primary checkout whose name
  matches the path-qualified committed repository identity, regardless of Git
  host. It rejects identities without a checkout name, independent scratch
  clones, auxiliary, worktree, archive and mismatched roots before fetch or lane
  mutation. A lane is a registered linked worktree under the shared repository
  registry; it shares the canonical clone's object store and refs.
- **AC-2 — Draft admission:** `--plan=<path>` accepts a protected repository-
  relative PRD or one explicit untracked PRD at
  `.workspace/.artifacts/plans/<name>.md`. The workspace path maps to the sibling
  configured shared workspace (sibling `.workspace` by default), rather than the
  repository root. A draft must be regular, non-symlink Markdown, no larger than
  128,000 bytes, and absent from the exact
  fetched protected tree. START binds repository, fetched revision, path and
  SHA-256 of exact bytes, retaining those bytes in the immutable workflow root.
  Untracked plans elsewhere in the canonical checkout are refused; source
  documents being authored for the task stay in their registered owner lane.
  Existing drafts and archived workflow snapshots are preserved and remain readable.
- **AC-3 — Resume and drift:** Resume and successors read the stored snapshot,
  never a mutable checkout copy. A changed explicit draft may rebind only one
  clean unpublished lane at the fetched base with the same ref, path and exact
  write reservation. The prior workflow remains readable; any binding drift
  refuses the rebind.
- **AC-4 — Existing gates:** Canonical identity and the clone-wide lock precede
  protected fetch and mission checks, including reuse/refusal. Local `main` does
  not advance; fetch updates tracking only. A planning snapshot grants no commit, push, merge,
  publish, deploy, rollback, cleanup or remote-ref authority.
- **AC-5 — Resource limits:** Reuse existing owners and contracts. Add no runtime
  module, dependency, service, paid resource or always-load instruction. Keep all
  files below 600 lines, the always-load set below 40 KiB, and the diff below
  500 KiB.
- **AC-6 — Repository-wide macOS ignore:** Before effects, START requires an
  effective `.DS_Store` rule that matches root and nested paths, supplied by the
  clean committed root `.gitignore` or Git's global `core.excludesfile` (configured
  or at the XDG default path).
  Clone-local `.git/info/exclude` alone does not satisfy the contract. Existing
  tracked files stay owner-managed because ignore rules do not untrack them.

### TAD and ADR

Reuse `repositoryCheckoutLocation` to identify and diagnose scratch clones, but
make only the primary canonical checkout eligible for START. Keep worktree
provisioning in the shared `.worktrees/<repository>` registry. Reuse START
admission for lock/fetch/reservation and workflow collection for plan validation,
snapshot digests, resume and successor copying. Map only the explicit
`.workspace/.artifacts/plans/` namespace through the configured workspace root;
keep tracked PRDs repository-relative. Never auto-discover drafts or stage/commit
draft bytes during START. Require a portable repository-owned or global ignore
rule and verify root and nested `.DS_Store` paths through Git. Only allow a changed
plan to rebind when the full
clean-lane/base/ref/path/reservation tuple
matches; otherwise fail closed and preserve both authored bytes and prior roots.

Existing scratch clones remain diagnosable and preservable during cleanup but
cannot start new lanes. An explicit draft is planning evidence, not an effect
grant. Existing publication, integration, product delivery, cleanup and rollback
owners remain unchanged.

## MVP and verification

Scope: existing checkout admission, workflow planning validation, related
operator/specification documents, and the regression fixtures. CI fixes cover
the affected startup/adoption fixtures for the committed `.DS_Store` policy.
Budget: 16 existing paths, zero new
modules or dependencies, under 24 KiB, 25 active minutes, USD 0 spend. The
START guide drops 43 bytes (1,551 to 1,508); the always-load total drops from
36,149 to 36,106 bytes and remains below 40,960 B, as checked by
__tests__/runtime-budgets.test.mjs.

Shared-skill disposition: no-change — this lane changes START planning and
workflow fixtures, not portable skill files.

Verify canonical admission, scratch-clone refusal before fetch, shared worktree
placement, protected and workspace-draft plan admission, rejection of other
untracked plans, exact snapshot capture, repository-wide ignore checks, drift
handling, resume/successor preservation, docs/module budgets, and required CI on
the exact PR head. No
deployment or production-readiness claim is part of this source task. Product
delivery stays open until its owner records exact applicability evidence.

## GTM and rollback

This reduces local planning friction; customer demand and time saved remain
unmeasured. The CLI and all source controls remain Free/FOSS with no paid plans,
services or spend. Roll back through a protected revert of the exact source
candidate, retaining workflow snapshots and release/effect receipts.
