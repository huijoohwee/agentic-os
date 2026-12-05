---
title: "Agentic Goal Completion Runtime"
graphId: "md:agentic-os-goal-completion-runtime"
doc_type: "Runtime Contract"
date: "2026-09-22"
lang: "en-US"
schema: "agentic-os-goal-completion-runtime/v1"
frontmatter_contract: "required"
status: "source-migrated"
owner: "runtime/planning/goal-completion-runtime-contract.mjs"
delivered_rung: "undocumented"
runtime_readiness_policy: "fail-closed"
runtime_scope: "one read-only advance decision over one declared goal and its recorded outcomes"
runtime_claim: "deterministic planning and heuristic derivation; no dispatch, no mutation, no authority"
runtime_proof: "__tests__/goal-completion-runtime.test.mjs"
publish_policy: "Dev-only; no protected integration, Production, or Cloudflare authority"
invocation:
  action: "/goal.advance"
  semantics: ["#goal-completion"]
  bindings: ["@goal-plan"]
source_docs:
  - "COORDINATION-SCHEDULER.md"
  - "INTEGRATION-ORDER.md"
  - "AGENT-SWARM.md"
  - "PROJECT-RULES.md"
---
<!-- Responsibility: Derive the next non-blocking advance decision for one goal without owning readiness, dispatch, or authority. -->

# Goal Completion Runtime

This runtime answers one question: given a goal, its units, and what happened on previous attempts, what should run next and may the goal continue at all. It is adaptive because priority comes from recorded outcomes rather than a caller guess, and non-blocking because a blocked unit bounds only itself and its dependents.

## Ownership Boundary

This file adds a composition layer. It owns no capability another document already owns, and it introduces no second scheduler, ledger, or authority.

| Concern | Owner | This runtime |
|---|---|---|
| Readiness, dependency waves, blocker localization to dependents, write-set disjointness | `COORDINATION-SCHEDULER.md` | Composes it; never reimplements it |
| Unit state classification and canonical frontier order | `INTEGRATION-ORDER.md` | Consumes the same unit vocabulary |
| Concurrent execution of ready work | `AGENT-SWARM.md` | Emits the ready set; dispatches nothing |
| Waiting for a condition to become true | Pinned `agentic-os` runtime prompt | Emits `stalled`; owns no timer, sleep, retry, or lifecycle authority |
| Digests, canonical JSON, write-set normalization | `runtime/planning/coordination-scheduler-contract.mjs` | Imports them; computes no digest of its own design |
| Claims, integration, release | pinned `agentic-os` ADLC guideline/start/release owners | Reads nothing and grants nothing |

## Contract

| Rule | Requirement |
|---|---|
| Read-only | Every record carries `mutation: false`. No filesystem write, network call, model call, git operation, lane touch, or dispatch. |
| Deterministic | Integer arithmetic only, no clock, no randomness. Byte-identical input yields an identical `receiptDigest`. |
| Heuristics rank, never admit | A learned weight may reorder the ready set. It cannot admit, gate, unblock, or retire a unit. |
| Gates fail closed | A unit with `gate: true` is refused until `authorizations` names that exact unit. An absent authorization is a refusal, never an assumed yes. |
| Non-blocking | A blocked unit bounds itself and its dependents. The goal stays `continuable` while any unit is ready. |
| Bounded | At most 128 units and 512 recorded outcomes per goal; the scheduler's own capacity bound still applies. |

## Goal Input

`acos-goal-completion-goal/v1` binds `goalId`, `capacity`, `units`, optional `authorizations`, and optional `outcomes`.

Each unit binds `id`, `kind`, `state` (`pending`, `done`, or `abandoned`), optional `gate`, `dependencies`, `declaredWriteSet`, `authorityState`, and optional `findings`. A dependency on a terminal unit is dropped before scheduling, because a completed dependency is no longer a constraint.

A pending unit may carry the scheduler's optional `externalWait` record:
`dependencyId`, `condition`, `observationDigest`, and `recheckTrigger`.
This retains an exact CI, review or owner dependency while other work proceeds.
The scheduler validates the record and preserves its reservation; this layer
does not duplicate admission. A terminal unit with a live wait is invalid.
Remove a wait only after its owner supplies new evidence, then revalidate the
candidate, prerequisites and authority. Time passing never resolves it.

Each outcome binds `kind`, `result` (`success` or `failure`), and optional `retries`. Outcomes are observations of past runs; the runtime never fabricates one.

## Heuristic Derivation

`acos-goal-completion-heuristics/v1` groups outcomes by `kind` and derives one integer weight per kind:

```text
weight = clamp(0, 1000, floor(1000 * successes / attempts) - 50 * floor(retries / attempts))
```

A kind with no recorded history receives the neutral prior `500`, so an unproven kind is neither favoured nor buried. A kind that keeps failing or keeps needing retries sinks toward zero but is never removed, because ranking is not admission. The derivation is order-independent: reversing the outcome list yields the same `heuristicsDigest`.

Self-improvement is therefore auditable rather than opaque. Every applied weight ships in the receipt with its attempt and success counts, so any ordering change can be explained and replayed from the same inputs.

## Advance Decision

`acos-goal-completion-receipt/v1` reports `state`, `continuable`, `progress`, `nextUnitIds`, `waves`, `blockedUnits`, `waitingUnits`, `nonBlockingAttention`, `appliedWeights`, and the joined `goalDigest`, `heuristicsDigest`, `scheduleDigest`, and `receiptDigest`.

| State | Meaning |
|---|---|
| `continuable` | At least one unit is ready. Blocked or waiting peers do not stop the goal. |
| `stalled` | Nothing is ready but something is waiting on capacity, write-set contention, or a successor. |
| `blocked` | Nothing is ready and nothing is waiting. Every remaining unit needs an upstream resolution. |
| `complete` | Every unit is terminal. No schedule is produced. |

`nextUnitIds` is ordered by wave, then by descending learned weight, then by id. `progress.completedPermille` keeps progress exact under integer arithmetic.

`nextAction` makes continuation explicit. With eligible work, its id is
`continue_independent_work` and `unitIds` contains only the first wave, within
capacity and disjointness limits. `nextUnitIds` retains the complete projected
order for compatibility. Replan after actual outcomes; later waves are not
permission to skip prerequisites. When nothing eligible remains, the action is
`wait_for_dependency`, `resolve_blocker`, or `complete`, with no unit ids.
`waitingUnits` retains each root's external wait evidence and recheck trigger.

Overlapping eligible write sets serialize into separate sequential waves.
A waiting owner retains its reservation and excludes overlaps until refreshed
owner input releases it. Independent work continues without re-requesting
already covered task permission. Existing runtime resource, scope and cost
caps still apply outside this read-only planner.

## Invocation

```text
/goal.advance #goal-completion @goal-plan
```

```sh
node ./runtime/planning/goal-completion-runtime.mjs plan --input=<goal.json> [--json]
```

The command exits zero when the goal is `continuable` or `complete`, and one when it is `stalled` or `blocked`. A blocked unit elsewhere in the goal never fails the run while a ready unit remains. Exit two is a usage error.

Human output includes `action`, the bounded `advance now` set, retained
waiting reasons and recheck triggers. JSON carries the same decision and digests.
No command, model, network request, extra worker, timer or queue is started.

## Proof

`node --test __tests__/goal-completion-runtime.test.mjs` runs the transferred original cases. The native affected check also validates the OS documentation and module budgets.

Proven: neutral prior for unseen kinds, weight rise and fall with recorded results, retry penalty, zero floor, order-independent digests, learned reordering of the ready set, dependent blocking localization, terminal-dependency release, gate refusal and authorized admission, unknown-authorization rejection, wave serialization under overlap, stalled and blocked states, all-terminal completion, receipt determinism, frozen records, and fail-closed rejection of malformed goals and dependency cycles.

Not proven: live concurrent dispatch of the ready set, provider execution, and any protected integration or deployment effect. Those remain owned and gated elsewhere.

Productive-wait regression scope: waiting-owner path overlap and dependent
exclusion, independent continuation, exact wait-evidence retention and digest
invalidation, malformed input refusal, first-wave capacity, gate preservation
after a wait clears, and the native CLI's continuing/waiting exit behavior.
Implementation cap: eight existing files / 24 KiB; no dependency, always-load
guidance, catalog, parallel controller or deployment change.

## VCC

Given one declared goal, its unit set, and its recorded outcomes, when the goal completion runtime plans an advance, then it performs no mutation, network, model, or dispatch action; derives every weight deterministically from recorded outcomes with a neutral prior for unseen kinds; refuses every unauthorized gated unit; bounds each blocked unit to itself and its dependents; reports `continuable` whenever a ready unit remains; and emits one frozen digest-bound receipt whose `receiptDigest` is identical for byte-identical input.

Migrated native source owner: agentic-os. Historical `/coordination.schedule` and
`/goal.advance` spellings above describe the original command vocabulary; the
explicit package CLI exports are the supported invocation paths until catalog
registration. Caller-supplied authority labels grant no effect authority.
