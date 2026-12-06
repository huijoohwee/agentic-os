---
schema: agentic-os/adlc-guidelines/v1
title: ADLC Runtime Rules
doc_type: guidelines
version: 1.4.8
owner: agentic-os
universal_scope: false
supersedes: agentic-sdlc
runtime_contract: enforced
runtime_evaluator: npm run evals
execution_policy: lean-time-bound-budget-driven-sprints
load_policy: lazy-beyond-always-load
integration_policy: minimal-diff-protected-merge
runtime_policy: fail-closed
lifecycle_status: active
---
# ADLC Runtime Rules

- Global repo/worktree: USD 0/effect/budget; FOSS/free; verified license; no paid/add-ons/overages/upgrades.
- Each effect needs exact current provider proof: hard $0 cap or deny at quota exhaustion.
  Free allowances/snapshots/alerts fail; unknown cost/headroom blocks. Emit actual/null cost fields per effect.
- Core: START → finish authorized work → check → LAND/publish → END. Reuse one PR and exact current evidence.
- Bind a Mission for material or coordinated work; routine scoped work stays standalone.
- END uses [RELEASE](RELEASE-WORKFLOW.md); selected [DEPLOY](../guides/DEPLOY-WORKFLOW.md).
- Changes require [review](../guides/REVIEW-PREVIEW.md); evaluator != implementer, no self-graded verdict.
  Dev: protected push CI; served SHA is read back.
- Minimize time-to-production: smallest useful diff; fix owners, remove replacements.
- Reject forks and overrides per [fleet rules](../guides/prd-tad-adr-mvp-gtm-fleet-registry.md#operator-rules).
- Sprint: TTP ETA+time/byte/module caps; refresh on drift. External: blocker/condition/recheck, no ETA.
- One owner/candidate/effect; disjoint work; reuse proof/event waits.
  Stale checks: `../guides/VALIDATION-ECONOMY-EXECUTION.md`.
- Shared UI: [ownership](../guides/DESIGN-SYSTEM-OWNERSHIP.md).
- Batch material PRD/TAD/ADR/MVP/GTM updates; no per-turn records. Shared owners: [DOCUMENTS](../DOCUMENTS.md).
- Prompt: LF UTF-8 <=1KB; code points secondary; tokens advisory.
- Declare always-load deltas; replace/lazy-load/reject.
- Root/upstream `npm run evals` runs continuously in CI; consumers reference, never copy.
- On demand: `../guides/AUTONOMOUS-GOAL-PURSUIT.md`.
- Exact head; separate receipt per proof, retire, cleanup, sync, deploy and rollback. Current owner approves target.
- Canonical read-only; disjoint paths; exact reserved diffs land by protected merge.
