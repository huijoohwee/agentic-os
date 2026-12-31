---
schema: agentic-os/adlc-guidelines/v1
title: ADLC Runtime Rules
doc_type: guidelines
version: 1.4.9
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

## Start once

- Fix the [owner](../guides/prd-tad-adr-mvp-gtm-fleet-registry.md#operator-rules). Minimize the diff.
- Set ETA and time/byte/module caps. Refresh on drift. For waits give the blocker and recheck, no ETA.
- [START](START-WORKFLOW.md) from canonical. Edit disjoint reserved paths only in the lane.
- Bind a Mission for material or coordinated work. Routine work stays standalone.
- Batch material [PRD/TAD/ADR/MVP/GTM](../DOCUMENTS.md) changes. Skip per-turn records.

## Check and hand off

- One owner per effect. Pin its protected revision. Remove replaced code. Reject forks and overrides.
- Reuse [checks](../guides/VALIDATION-ECONOMY-EXECUTION.md) on exact inputs and scope. Check gaps once.
- Repair every failed check before pushing. A retry, skip or longer timeout is no repair.
- Speed up CI from [its history](../guides/PIPELINE-WATCH.md), largest cause first.
- LAND one PR per scope. Get independent [review](../guides/REVIEW-PREVIEW.md) and green CI on the exact head.
- [END](RELEASE-WORKFLOW.md) from canonical. Reuse valid grants. Ask only for uncovered effects.
- Clear build output before END. Commits are the archive, not [copies](../guides/STORAGE.md).
- Verify protected push CI and any served revision. Resume on events.
- Pass ref, diff, checks, risk and next action. [Deploy](../guides/DEPLOY-WORKFLOW.md) separately.
- Require authority and receipts per merge, sync, retirement, cleanup, deploy and rollback.

## Limits

- Spend USD 0 per effect and budget. Verify FOSS licenses. No paid plans, upgrades, add-ons or overages.
- Prove a hard $0 cap, deny at quota, or [free allowance](../guides/COSTS.md#free-allowance): every account meter ≤50%.
- Unknown cost or headroom blocks. Record actual cost or null per effect.
- Prompt ≤1,000 UTF-8 bytes, LF. Code points secondary, tokens advisory.
- Declare always-load byte changes. Replace, defer or reject.
- CI runs upstream `npm run evals`. Consumers reference it and never copy it.
- Load [shared UI](../guides/DESIGN-SYSTEM-OWNERSHIP.md) and [autonomy](../guides/AUTONOMOUS-GOAL-PURSUIT.md) on demand.
