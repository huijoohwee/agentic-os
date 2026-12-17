---
title: Canonical sync with comment-only root ignore edits
doc_type: PRD-TAD-ADR-MVP-GTM
version: 0.1.0
revision: 0.1.0
date: "2026-12-17"
lang: en-US
frontmatter_contract: required
owner: agentic-os lifecycle
continuity_id: agentic-os.canonical-comment-only-ignore-sync
prd_revision: 0.1.0
tad_revision: 0.1.0
adr_revision: 0.1.0
mvp_revision: 0.1.0
gtm_revision: 0.1.0
lifecycle_status: active
demand_status: unvalidated
local_rung: dev-proven
delivered_rung: undocumented
lane: authoring
universal_scope: false
worktree_id: device-0232231d4a19--canonical-comment-only-ignore-sync
agent_id: codex
---

# Canonical sync with comment-only root ignore edits

## PRD

Canonical sync should accept a root `.gitignore` edit that changes only comments or blank lines when the ordered non-comment rules remain identical. Today such an edit is treated as ignore-rule drift whenever local ignored paths exist, even though the target keeps the same ignore behavior.

### Acceptance

- A changed root `.gitignore` with an identical ordered rule list may proceed through canonical planning.
- Local ignored bytes remain intact, and target collisions remain rejected by the existing check.
- Changed rule content or order, nested `.gitignore` changes, and other unsupported drift remain fail-closed.

## TAD

The bounded root-ignore comparison already reads tracked `.gitignore` blobs and excludes comment and empty lines. Return no ignore-path drift when the two resulting ordered rule lists are identical. Keep the later ignored-target collision check unchanged.

## ADR

Use the existing bounded rule parser and make the narrow equality check before the special globally ignored metadata rule. Do not normalize escaped patterns or reorder rules; those remain meaningful input and must continue to match exactly.

## MVP

- Add one regression case with ignored local data and a target containing only a comment and blank-line edit.
- Keep the existing changed-rule refusal and ignored-target collision cases.
- Run the focused canonical-sync test file, syntax checks, `git diff --check`, and protected CI on the exact candidate.
- Add no runtime dependencies, services, or always-load bytes.

## GTM and evidence boundary

This is owner maintenance for canonical source synchronization. Demand, pricing, production use, and deployment remain undocumented.

Shared-skill disposition: no-change: this guard changes no portable skill source or consumer contract.
