---
title: "Canonical sync with a globally ignored macOS metadata rule"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.1.0"
revision: "0.1.0"
date: "2026-12-17"
lang: "en-US"
frontmatter_contract: "required"
owner: "agentic-os lifecycle"
continuity_id: "agentic-os.canonical-global-ds-store-ignore"
prd_revision: "0.1.0"
tad_revision: "0.1.0"
adr_revision: "0.1.0"
mvp_revision: "0.1.0"
gtm_revision: "0.1.0"
local_rung: "dev-proven"
delivered_rung: "undocumented"
lifecycle_status: "active"
demand_status: "unvalidated"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--canonical-ignore-rule-sync"
agent_id: "codex"
---

# Canonical sync with a globally ignored macOS metadata rule

## Join and evidence boundary

This record covers the canonical synchronization guard in
`src/canonical-resources.mjs`. The change handles one root `.DS_Store` ignore-rule
addition at any position when Git's effective global excludes file already
ignores both root and nested `.DS_Store` files, provided all prior non-comment
rules keep their order. Other ignore-rule drift and ignored-target collisions
remain guarded.

The source candidate adds this check to `__tests__/canonical-sync.test.mjs` and
contains a manual guard observation with temporary global Git configuration.
Protected CI, canonical synchronization, cleanup, deployment and rollback each
remain distinct evidence. No user study, production use or demand evidence is
claimed.

Shared-skill disposition: no-change — this canonical sync guard changes no portable skill source.

## PRD — Problem, users and outcome

### Problem statement

A repository may add `.DS_Store` to its root `.gitignore` while the operator's
effective Git global excludes file already ignores `.DS_Store` at the root and
in nested directories. Canonical synchronization currently treats the resulting
ignored-path inventory difference as ignore-rule drift. END then stops before
sync even though the host already ignores that metadata.

The opportunity is a narrow exception that preserves fail-closed handling for
other ignore changes and still checks for target collisions before writing.

### Persona and journey

The persona is a repository maintainer running the normal protected closeout.
The journey is review the exact lane head, merge through the repository owner,
synchronize canonical state, and receive cleanup evidence. The exception lets
that journey proceed when the only relevant change is the globally covered
`.DS_Store` rule.

### Must stories and acceptance criteria

| ID | Story | Acceptance |
|---|---|---|
| DS-1 | As a maintainer, I want closeout to accept a `.DS_Store` rule already enforced by my effective global excludes file. | With one root `.DS_Store` rule added anywhere in `.gitignore` and every prior non-comment rule preserved in order, Git proves the effective global file ignores `.DS_Store` and `nested/.DS_Store`; canonical planning does not report this rule as drift. |
| DS-2 | As a maintainer, I want the guard to fail when that host-level proof is absent. | A missing global rule, empty `git check-ignore` output, a repository-local rule, or a different ignore source does not satisfy the exception; canonical planning keeps its existing fail-closed result. |
| DS-3 | As a maintainer, I want unrelated ignore changes to retain their existing protection. | Other changed ignore paths, directory rules, and multi-rule changes remain blocked unless the existing scoped-directory reconciliation accepts them. |
| DS-4 | As a maintainer, I want ignored target collisions to stay protected. | A target path colliding with ignored data is refused before recovery or overwrite; the exception does not weaken collision checks. |

### Success measures

| Measure | Target | Evidence boundary |
|---|---|---|
| Safe `.DS_Store` rule | Accepted only with exact global-source proof for root and nested paths | Focused canonical sync checks and protected CI |
| Other ignore drift | Refused by existing guard | Existing canonical sync checks |
| Data collision | Refused before writes | Existing collision checks |
| Local / delivered readiness | dev-proven / undocumented | Source and checks only; no deployment claim |
| Demand and economics | Unvalidated / unmeasured | No buyer, price, savings or ROI claim |

### Scope and exclusions

The MVP is the `.DS_Store` exception in canonical synchronization, including an
insertion between existing rules when their non-comment order is unchanged. It does not
ignore arbitrary host rules, accept `node_modules/` drift, rewrite repository
ignore files, alter cleanup policy, or route plan artifacts. Plan-file routing
has a separate owner and lane. No paid service or runtime dependency is added.

The bound is one existing source module and one focused test module, with no new
runtime package. The source module stays below 600 lines; this PRD stays below
600 lines and 40,960 bytes. The implementation target is one bounded lane and
one protected PR. External CI waits are blockers to recheck, not schedule
estimates.

## TAD — Architecture and trust boundary

`assertIgnoredProjectionSafe` continues to own the canonical-sync safety check.
When exactly one new root rule is `.DS_Store`, a helper verifies that removing
it from any position restores the previous non-comment rule order, then asks
Git to explain the source of the effective global ignore rule for `.DS_Store`
and `nested/.DS_Store`. The helper accepts only the configured global excludes
file or Git's standard XDG fallback, and only supported `.DS_Store` patterns.
No `git check-ignore` output is an unproven host rule and stays fail-closed.

If that observation is missing, malformed or from another ignore source, the
existing drift refusal remains. The normal ignored-target collision check still
runs after the narrow exception. The implementation makes no network call and
uses no new package.

| Flow | Boundary |
|---|---|
| User | Runs the existing END and canonical sync commands. |
| Data | Reads Git trees, ignored paths and effective ignore-source metadata. |
| Control | Canonical sync owner decides whether the exact projection is safe. |
| Effects | No authority is granted; merge, synchronization and cleanup keep separate receipts. |
| Delivery | Local source and protected CI only; deployment is out of scope. |

## ADR — Decision and alternatives

Decision: recognize one root `.DS_Store` rule added at any position when Git
proves the effective global excludes file covers the root and nested paths and
all previous non-comment rules keep their order. Missing proof, including no
`git check-ignore` output, stays fail-closed. This keeps the exception small and
preserves the existing safety checks.

Rejected alternatives are disabling ignored-path checks, accepting every
globally ignored path, or copying machine-specific rules into each repository.
Those alternatives broaden trust or make repository state depend on host
configuration. Revisit only if another exact, portable ignore case has its own
tests and owner evidence.

## MVP — Smallest validated slice and rollback

The slice is one guarded helper, one rule-specific path through the existing
canonical sync owner, and focused tests for preserved-order insertion with and
without global proof. Required proof includes a global-source success case, a
missing or non-global rule case, unchanged unrelated-drift refusal, collision
refusal, and green protected CI on the exact published head.

Rollback reverts the narrow `.DS_Store` exception and its helper. The general
ignore-drift and target-collision guards remain in place. Any rollback must use
the repository's protected release workflow and bind its own exact head.

Current local checks cover the focused canonical sync suite, insertion between
existing ignore rules, and temporary global-config guard observations with both
matching and absent rules. Hosted CI must be green on the final PR head before
integration. The deployed rung remains undocumented.

## GTM — Audience and economics

The audience is maintainers whose global Git configuration already ignores
macOS Finder metadata. This is an internal reliability improvement, not a
priced product. No external user, willingness-to-pay, conversion, retention or
revenue evidence exists. No incremental paid service or runtime dependency is
required; machine and maintenance costs have not been measured.

No `$1` offer is proposed: this change has no separately identified buyer or
commercial unit, so pricing would invent demand rather than test it.

## Learning and next increment

Close this increment after exact-head CI, protected integration, canonical sync
and eligible recoverable cleanup each have their own evidence. Revisit only if
another reproducible canonical-sync blocker has a narrow owner-level rule and a
test that proves both its safe and refused cases.
