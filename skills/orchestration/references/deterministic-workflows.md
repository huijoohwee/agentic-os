# Deterministic code workflows

Use deterministic code workflows when the orchestration structure itself is programmatic: loops
over discovered items, bounded parallel fan-out followed by deterministic aggregation, sequential
multi-stage pipelines, or structured review-fix-verify cycles. When the host exposes no dedicated
workflow runner, execute the same stages serially or via bounded local scripts without introducing
untrusted dynamic code evaluation (`$0` posture, `authority: false`).

## Composable primitives and schema enforcement

Express multi-step orchestration through explicit, lazy/awaitable primitives with hard bounds on
concurrency, turns, execution time, and serialized payload size:

- **`phase(name)`**: partition logs, telemetry spans, and child runs into named stages so failures
  and timings remain attributable without re-reading raw transcripts.
- **`agent(prompt, schema, role, workspace)`**: declare a scoped run that starts only when awaited
  or invoked and must return output validated against an explicit **JSON Schema**. Any run ending
  without schema-valid output fails closed rather than passing free-form prose downstream.
- **`parallel(items, fn)`**: execute bounded concurrent branches and return outputs in **exact
  input item order**. Select settlement rules explicitly:
  - *Fail-fast cancellation*: cancel sibling branches immediately when any branch failure
    invalidates the aggregate deliverable.
  - *Fail-soft typed settlement*: for independent read-only inspections or probes, settle failed,
    timed-out, or oversized items into sanitized typed error records so completed sibling reads
    remain usable.
- **`pipeline(items, fn)`**: run stages strictly one at a time in item order when later steps
  consume earlier outputs or touch shared resources that cannot overlap safely.

Keep child prompts self-contained with only the bounded input slice required for that item, and
title each role clearly for auditability. Child runs see neither the orchestrator source nor
sibling runs' private scratch state. Select lighter model tiers for high-fan-out mechanical checks
only when authorized by the host configuration; never infer capability from model family names.

## Stateful multi-turn role reuse

Separate single-shot awaited runs from **stateful multi-turn instances** preserved across linked
verification phases:

1. Create a stateful `reviewer` role with standing domain criteria and invoke turn 1 to produce a
   schema-checked defect list (`defects = await reviewer(auditPrompt, defectArraySchema)`).
2. Fan out independent fixes across isolated workspaces (`patches = await parallel(defects, fix)`).
3. Invoke turn 2 on the **same** `reviewer` instance (`verified = await reviewer(checkPrompt,
   verdictSchema)`) so it checks each patch against its original findings without re-scanning
   unchanged files.
4. Explicitly dispose of the stateful instance once the loop settles so idle contexts do not leak
   across later phases.

Serialize turns on each stateful instance (`concurrency = 1` per instance); a failed turn surfaces
a typed error while preserving prior turn state for bounded diagnosis or disposal.

## Direct-call gates vs programmatic tool routing

Use programmatic tool or workflow routing **only** when multiple predictable, **read-only,
idempotent** calls can collapse noisy intermediate outputs into a smaller structured result.

Keep all high-impact operations on the **direct-call path**:

- Repository publication, branch mutations, external writes, credentialed calls, spend-bearing
  actions, human-approval decisions, and final native-artifact validation never inherit automatic
  programmatic eligibility.
- Every tool invocation inside a workflow must still pass the host gateway's argument schema,
  caller-lineage check, risk classification, and permission enforcement.

**Typed non-interactive permission boundary**: background workflow scripts cannot ask the user
interactive approval questions mid-flight. Any call requiring ungranted interactive approval fails
immediately as a typed permission denial (`denied: true`), kept distinct from execution failures
(`denied: false`) so workflows can skip optional unapproved reads cleanly while halting on genuine
tool errors. Log or print only compact summaries; intermediate tool payloads stay out of parent
context unless explicitly returned.

## Bounded failure-trace slicing and session hygiene

Before re-running a failed build, test suite, or multi-step command, inspect bounded prior
execution steps (`status == ERROR` across recent tool calls) and extract only the actionable slice:
exit status, failing target, and the first compiler/assertion error block or stack trace (`<= 80`
lines). Pass only that bounded slice into repair agents instead of dumping megabyte logs or
blindly repeating deterministic failures.

When in-memory step outputs have been evicted (`CLEARED`), read the compact session index or
`transcript.jsonl` summary first, locate the exact step line, and expand only that single record
from the full log.

Maintain strict separation between top-level user/background sessions and ephemeral workflow child
runs: top-level sessions separate immutable creation `metadata` (`createTime`, `projectId`,
`parentSessionId`, `rootSessionId`), mutable user `annotations` (`title`, `tags`, `pinned`,
`starred`, `archived`, `groupId`), and derived runtime `state` (`summary`, `runState`). Prefer
reversible `archived: true` over permanent session deletion unless explicitly instructed.
