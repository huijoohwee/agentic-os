---
schema: agentic-os/lean-audit/v1
title: Lean Audit
doc_type: guide
version: 1.1.0
date: 2026-12-18
owner: agentic-os
load_policy: on-demand
lifecycle_status: proposed
---

# Lean Audit

## Purpose and boundary

Use this guide to find the smallest safe, evidence-supported reduction in complexity, instruction
load, dependencies, or resource use. It routes audits through the current owner workflows and
checks; it does not create a second lifecycle or grant authority.

The always-load contract is [SYSTEM-PROMPT-RUNTIME](./SYSTEM-PROMPT-RUNTIME.md).
[ADLC runtime rules](../docs/adlc-runtime-rules.md) own admission, execution, and handoff.
[Validation economy](./VALIDATION-ECONOMY.md) owns check selection and receipt reuse.
[DOCUMENTS](../DOCUMENTS.md) routes shared sources and owners.

## Prepare a bounded audit

- Name the repository owner, exact source revision, concern, and authorized read or write paths.
- Start from canonical with [START](../docs/START-WORKFLOW.md). For a write, use the registered
  lane and its reserved paths.
- Set an ETA plus active-time, changed-byte, and module caps at admission. Keep work within those
  limits; re-scope and refresh evidence when inputs or heads drift.
- Load only the owner sources, code, checks, and receipts that answer the audit question. Keep
  optional analysis on demand.
- Respect the USD 0 budget. Use FOSS and existing local capabilities; do not use paid plans,
  add-ons, or overages. Block an external effect without the cost proof in [COSTS](COSTS.md#free-allowance).
- For a wait, record the blocker and recheck condition. Do not estimate an external wait.

## Compare and decide

Ground each candidate in current owner bytes and evidence. Record the exact file or mechanism,
source revision, and observed failure, cost, or duplication that motivates the change.

- Keep security, authority, recovery, legal, and human-process safeguards unless their owner
  approves a source correction.
- Remove or retire material only when it is shown to be obsolete, duplicated, or replaced by an
  existing owner mechanism. An unknown benefit is not evidence that the material has no value.
- Prefer a smaller change at the true owner. Do not add consumer patches, aliases, or compatibility
  layers to hide a source defect.
- Prefer an existing native check over new abstractions, dependencies, schemas, or workflows.
  Propose new enforcement only for a reproduced failure the current owner mechanism cannot catch.
- Keep source integration, runtime evidence, deployment, and rollback claims separate.

### Invariant-only test

For each rule, name the existing tool that already guarantees it: Git, the host's branch protection
and CI, the model provider, the OS sandbox, or the package manager. If one does, record MOVE-TO-TOOL
and have the harness declare and read that guarantee instead of re-implementing it. If none does,
record KEEP. Record CUT for a rule that is not a lifecycle invariant. Apply the reproduced-failure rule above
before adding enforcement. Cost and cap rules sit in [runtime rules](../docs/adlc-runtime-rules.md);
the provider enforces the cap, and the harness keeps only the actual-or-null field and refusal on unknown.

- KEEP: disjoint lane write scopes; canonical-checkout write guard; exact-tree integration proof after a
  squash merge; independent evaluator with the reviewer's actual identity; per-effect authority with a
  separate receipt; clone-common trust anchor; quarantine of dirty worktrees; always-load byte cap;
  impact-based check selection ([validation economy](./VALIDATION-ECONOMY.md)); human review gate.
- MOVE-TO-TOOL: worktree creation, required checks and review ordering, branch compare-and-delete,
  spend caps, and sandbox containment. Verify them read-only; do not rewrite them.
- Cut byte-identical copies across sibling repositories (`cmp`) before anything else.

For an instruction audit that changes standing rules, record each decision in the existing
[instruction audit ledger](../audit/instruction-audit.jsonl), using its current fields for source,
hash, verdict, evidence, and validation. Do not create another decision log.

## Validate the proposed change

Use the owner-selected check on exact inputs. In this repository, [check planning](../bin/agentic-os-tests.mjs)
shows affected suites before [check](../package.json) executes them. Reuse a result only when its
base, head, tree, and selected inputs still match; drift requires fresh owner evidence.

Use deterministic owner checks for machine-verifiable claims and independent review for protected
integration. A bounded check proves only its selected scope. Do not weaken a check, call a skipped
suite green, or treat an audit author's judgment as a runtime receipt.

Measure resource claims with comparable before and after inputs. Record observed bytes, elapsed
time, reported tokens, and actual cost only when the owner can provide them. Use unknown or
unmeasured when data is missing; do not estimate cost from quota or infer savings from a small test.

## Report and hand off

Report:

- Owner, exact base and candidate revisions, paths, and scope.
- Decisions and their source evidence; protect items excluded from the diff.
- Exact checks, results, and coverage limits.
- Before and after resource values when measured; otherwise unknown or unmeasured.
- Remaining risks, blockers, and the next owner action.

Follow [RELEASE-WORKFLOW](../docs/RELEASE-WORKFLOW.md) for source integration and closeout.
Require exact authority and receipts for each protected effect. Use
[DEPLOY-WORKFLOW](./DEPLOY-WORKFLOW.md) separately for delivery. An audit or green source check
does not establish production readiness, deployment, buyer demand, or rollback.

## Stop conditions

Stop when the authorized scope or a declared cap is reached, evidence is stale, a required owner
check is unavailable, or an effect lacks authority. Preserve the candidate and report the blocker,
evidence, risk, and exact condition needed to resume.
