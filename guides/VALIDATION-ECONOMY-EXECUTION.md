# Validation execution economy

On-demand companion to [Validation economy](VALIDATION-ECONOMY.md). These existing
contracts retain their identities and scope; source scanning is documented in the parent.

## Event-bound shallow CI snapshots (ADLC-SC-001@0.1.0)

Use one checkout and one event baseline per required test job. Depth two exposes the PR merge
parents. The shared owner-reuse step fetches only missing protected and audited commits at depth
one. The test runner checks the event, parent pair and exact committed delta. Missing baseline
objects or mismatched identities block validation. Local checks use the merge base. The full
canary checks out depth one and uses HEAD as its base.

Build the filename index once per dependency graph. Keep all same-name matches, the union of old
and new edges, opaque loaders and safety sentinels. Compare plans and per-suite inputs on the
same snapshot when changing the selector.

A successful protected push observation starts the job check. Read the run again after the jobs
and reject a changed run, attempt or revision. Pending checks use the existing bounded wait.
Recovery inventories and quarantine manifests each reuse one read buffer per scan. They still
hash all bytes and recheck file identity. No digest or authority carries over to another scan.

Rollback by reverting the affected owner change and restoring the last verified consumer pin.
Keep protected push, Dev readback, deployment and rollback evidence separate.

## Affected selection and complete rounds (ADLC-CI-001@0.1.0)

The `test` job runs the suites that a change can affect, and one round reports every broken suite.
[Pipeline history](PIPELINE-WATCH.md#read-a-workflows-history) measures the result, and the
[CI plan](prd-tad-adr-mvp-gtm-ci.md) owns the requirements, findings and decisions.

**Selection.** `bin/agentic-os-test-impact.mjs` follows imports and quoted paths through `.mjs`, `.js`
and `.cjs` files. `test/impact-contracts.json` corrects it where text misleads:

| Entry | Use |
|---|---|
| `sentinels` | Suites that run for every change: the safety core, those that check which files may exist, and the selector's own test |
| `dependencies` | Files a suite or module reads through a computed path |
| `readers` | A file that modules load on demand, with the suites that use it that way. Modules that always import it still count; the others are not followed |
| `inert` | Quoted paths that are data. `"all"` keeps only the imports of a file |
| `rules`, `broad` | Folders tied to named suites, or to every suite |
| `slowSeconds` | Usual CI time of the longest suites. They start first; it never decides whether a suite runs |

A file that no import, quoted path or entry reaches still selects every suite, and so does any change to
the contract itself. A module that names a suite does not depend on it. Publishing fixtures are ordinary
suites, so the required `test` check covers them and the publishing workflows need no pull request jobs.

**Input audit.** A selector that skips work must keep proving that it may. Each week the canary runs
`node scripts/audit-suite-inputs.mjs`: every suite runs once in a private clone, and file access times
show what it read, including through child processes. A read that would not select the suite fails the
canary and names the file; add it to the contract. A suite that copies, packs or scans the repository
reads a fifth of it or more, so its reads do not show use. The audit runs these suites too but lists them
as `unchecked`: declare by hand what they use on purpose. The required `budgets` job repeats the checks of
the whole repository (document and module sizes, readiness claims, packed files) for every change. A file
that must not exist leaves no access time either, so a suite that forbids files belongs in `sentinels`.
After adding `readers`, commit and run the audit by hand: it measures the last commit.

**Complete rounds.** A failed suite no longer stops the others, in any stage, and a failed reuse check
in the `test` job no longer hides them. The first eight failed suites print their failing tests and what
the file reported itself; the last line lists every failed suite, ready for `node --test`. A failed
evaluator still stops a local run before the suites. A cancelled run starts nothing more and does not list
what it interrupted. Fix all listed suites before pushing again.

**Local cost.** The runner proves the source and the workflow once per finished suite, which also serves
the next one. Workflow settings come from one Git read, and a plan at a fixed commit stays in process
memory (at most 16 plans; a commit ID and path never change meaning).

Roll back by reverting the contract with its selector. Without `readers` the selection only widens.

## Diagnostic escalation economy

The [repository validation owner](REPOSITORY-VALIDATION.md) binds V09. Before another expensive
diagnostic, inspect the retained failure receipt and bounded log once. State the question the next
run can answer and the missing evidence that makes it necessary. A timeout without a compiler
diagnostic proves incomplete execution; it does not identify a compiler error or expensive source type.
Before a rerun can overwrite mutable aggregate/per-command receipts or logs, retain their bounded
content-bound predecessor through the existing diagnostic export and private handover owners.
If a failed workflow has no stage receipt, export a bounded `unavailable` marker that binds the
observed source and names the missing relative receipt path; keep the root cause unknown. This lets
the existing failure artifact step succeed without treating missing instrumentation as a pass or
replacing the original gate output.
For a large-object assertion, evaluate the same identity/equality condition as a Boolean and report
a concise custom failure message with bounded useful scalar context instead of rendering an entire
object or DOM tree. Preserve exact assertion semantics and parent-owned timeout/output/teardown limits.
Pass Boolean operands to the assertion, for example
`assert.equal(Object.is(actualNode, expectedNode), true, boundedMessage)` for identity equality.
A custom message alone need not prevent an assertion formatter from inspecting the original objects.
An oversized diagnostic is a resource risk, not evidence of a termination cause without its receipt.

Use the existing executor, locks, process-group teardown and private artifacts. Bind source/tree,
working bytes, runner/configuration/environment, command, cache behavior and predecessor receipt.
Bind actual helper/compiler/dependency bytes where consumed; a lockfile alone is insufficient.
Declare the deadline, output and artifact byte bounds, observation cadence and stop condition before
launch. Separate a hard enforced limit from a sampled cutoff: sampling can overshoot between reads.
Record the actual stop, elapsed time and retained bytes; retain measured partial CPU/RSS values with
their coverage, and mark unavailable accounting unknown.
Preserve the original gate deadline and every required check. Diagnostic results grant no gate parity.
Charge sequel runs cumulatively against the sprint's time and artifact allowances; per-run limits do
not reset them. Verify owned process teardown and lock release before retry. A crashed START lock
may be recovered only through the exact, operator-attested procedure in `docs/START-WORKFLOW.md`;
the command reports process ownership as unverified. No age-based, PID-inferred, or generic lock
deletion is allowed.

Choose the cheapest observation that answers the question: retained log and receipt first, existing
phase/progress metadata next, then a bounded targeted diagnostic. Escalate a partial trace only when
its observed phase coverage explains what additional evidence the next run should collect. A larger
trace cap, renamed command or new turn alone is no retry reason. A concrete changed input or newly
observed limitation must justify the incremental work; stop when that question is answered or its cap
is reached. Keep forced/cold-cache and tracing overhead explicit instead of comparing them with a
normal warm gate. Do not clear caches, raise deadlines or rerun the aggregate to erase a failure.

For partial traces, retain complete-event counts, open events, unobserved phases and truncation. Inclusive
parent/child, file/expression and type-relation durations overlap; do not sum them into total cost or
treat one open event at cutoff as the cause. Measured savings require compatible before/after inputs.
Record the next decision and its retained evidence rather than generating another trace by default.
Distinguish observer-triggered cancellation from compiler failure. Equal cache snapshots prove byte
stability at those observations, not absence of intermediate deletion or normal-gate cache validity.

This is agent execution policy, not automatic stage caching or a new artifact monitor. Raw consumer
stages have no declared input contracts; unchanged Git source does not prove unchanged generated,
external or provider inputs. Keep their fresh execution semantics and required CI. Deterministic
checks use the existing declared-input failure guard; diagnostic retries retain their failed evidence.
No new module, dependency, always-load instruction or background observer is introduced.

## Coordination economy (ADLC-OBS-007@0.1.0)

PRD: end status-only coordination; retain scope/evidence. Savings are unmeasured.

TAD: one owner/candidate/effect binds source/budget/decision; delegate decision-changing disjoint
work once. Reuse bound proof; no duplicate audits/checks.
Use completion/attention events or blocking waits with independent covered work. State blocker,
condition and recheck boundary once. Stale delivery permits one bounded status check at that boundary
before lease/deadline expiry, then new action or waiting. Another check needs a changed condition or
owner decision; turns/replies/renames reset no budget. No unchanged-state follow-up loop.
Batch material scope/design/decision/evidence/state and handoff updates in the implemented five-role
owner. Unchanged turns create no book/audit duty; keep native receipts. Never falsely complete,
block or pause the objective. Refresh on drift; reuse covered grants; verify each protected effect's authority.
Stat/select ranges first. Track cumulative source/captured-output bytes before emission, including
combined/escaped text where measurable. Truncation erases no consumption. Missing accounting or
breach stops expansion: qualify the limit and replan, without cap inflation or another reader.

ADR: material/handoff updates replace per-turn records. Detail stays on demand; no new modules,
dependencies, observers, ledgers or weaker checks.
MVP: eight existing files, 12 KiB additions; runner repair slice six active minutes. Prompt stays 999 LF UTF-8 bytes.
Always-load net delta: -30 bytes; zero new modules/dependencies. Run native
checks/evaluators; retain exact handoff evidence and bounded stale rechecks. Source checks prove
neither enforcement nor adoption; integration/delivery authority and proof remain separate.
GTM: free/FOSS pilot; savings need comparable evidence. Checked revert preserves receipts/work.

Local affected validation accepts `npm run check -- --concurrency=1` (integers 1–8)
through the existing pool when contention warrants fewer workers; cost/receipts report the actual width.
By default the local width is the machine's cores less four, at least 4 and at most 8.
CI rejects any width except 4; fast/git accept no options. Existing timeouts, input/cache bindings
and required checks stay intact. An isolated pass suggests contention but proves neither cause nor full green.

## Planning-bound startup evidence (WORKFLOW-OBS-006)

Pass `--plan=<repository-relative-prd-tad-adr-mvp-gtm.md>` for a committed PRD, or
`--plan=.workspace/.artifacts/plans/<name>.md` for an untracked draft in the configured shared workspace,
to `agentic-os start`. The workspace namespace defaults to the sibling `.workspace`; START captures the
initial immutable group root after preflight/context hydration and before worktree provisioning. A
committed path must name a regular planning document at the fetched base revision; a workspace draft must
be regular Markdown, non-symlink, and no larger than 128,000 bytes. The draft path, fetched base, and exact
draft digest are bound separately from the protected source tree. Mixed-case committed filenames are
accepted. No path or plan is guessed. Calls without this option retain their existing behavior. A local
non-host-qualified profile cannot opt into this GitHub-bound collector. Use the returned `workflow` JSON's
`manifest` locator directly.

The initial child contains every expected lifecycle phase as missing and unreported resources as
unknown. It is a planning snapshot, not a successful preparation/admission receipt. If provisioning
fails, its printed root survives with that same incomplete meaning. Identical inputs reuse exact
bytes. There is no mutable latest file. Continue via existing `workflow collect`: retain the root's
workflow/worktree identity, collect actual phase receipts at their original revisions, and bind
`previous` when collecting its successor group. Existing JSON/SSE export and recommendations read
these roots immediately. Production targets remain incomplete until separate deployment/runtime
receipts are captured and independently verified by their owners. No stream polling is installed.

Acceptance: initial root exists before provisioning; committed planning digest matches its fetched tree
entry, workspace draft digest matches its immutable `planning.md` snapshot, and the protected source tree
matches the fetched base; all absent phases and release evidence remain incomplete; repeated start capture
reuses its root; invalid, absent or symbolic-link planning input fails before capture. Test: workflow
collection suite.
Rollback: omit `--plan` or revert startup integration; preserve all already collected evidence.


## Native execution exclusion (ADLC-OBS-004)

PRD: the release operator needs one bounded execution of each selected command, without recursive
wrappers, aliases repeating a stage, or simultaneous processes competing for the same clone resources.
Preserve source-bound reuse, failure evidence, required provider checks and independent disjoint work.

TAD: extend the existing command executor and receipt lock owner. Before launching a child (including
its optional accounting probe), claim a command-digest lock in the clone-common private artifact scope.
The same command/arguments in sibling worktrees conflict even if their sources differ; command identity
is deliberately conservative, not proof of semantic equivalence. An inherited, bounded ancestry of
opaque digests rejects recursive cycles and depth beyond 16. Stage preflight rejects the same command
under different IDs before executing any stage. `node` and the running Node executable share identity.
Release the exact lock after process teardown, including timeout, cancellation and spawn failure.
A crashed owner leaves a blocking lock; never infer that deleting it or killing another process is safe.

### Input isolation and cancellation repair (ADLC-OBS-004@0.2.0)

PRD: unrelated lane tracking metadata must not discard a valid long-running check. Cancelling a
nested check must stop its owned children, retain failure evidence and release only its own locks.
The observed failures are unnecessary input invalidation and a supervisor exiting before nested cleanup.

TAD/ADR: exclude only other branches' `remote`, `merge` and `pushRemote` configuration from the
validation digest. Bind the current branch and retain its tracking, all other configuration, exact
selected revisions, authored bytes, execution environment and provenance. Fail on branch observation
drift. The existing accounting supervisor catches group termination while waiting for its child;
exec children retain normal signal behavior. Keep repeated parent interrupts handled through teardown.
The existing 250 ms force timer still bounds uncooperative children; no deadline or memory cap increases.
Hard-killed/crashed owners remain blocked until the clone operator stops all START writers and uses
the exact START-lock plan/apply procedure below. It does not infer process ownership or recover
other locks.

## Crashed START lock recovery

An empty `.git/agentic-os-start.lock` has no owner metadata, so age and process scans cannot prove
that its writer stopped. First stop all START writers for the clone and preserve their logs. From
canonical `main`, inspect one exact lock:

```sh
npm run release:common -- start-lock-recovery plan
npm run release:common -- start-lock-recovery apply \
  --plan-digest=<digest-from-plan> \
  --authorize=agentic-os:start-lock-recovery:<digest-from-plan> --stopped
```

The plan binds the canonical checkout, Git common directory, branch, HEAD and lock inode/metadata.
Apply requires the exact digest and explicit stopped-writer acknowledgement. It atomically replaces
only the empty lock with a recovery marker, then moves that marker to a digest-named archive under
the Git common directory. An interrupted marker is recognized and can be finalized with a new plan.
Nonempty, changed, missing, or unrecognized locks refuse. The receipt states
`processOwnershipVerified:false`; this is operator-attested recovery, not proof from a PID or lock
age, and grants no lane, integration, release, or deployment authority. Retain the emitted receipt
with the task evidence.

MVP: reproduce the two invalidation failures and SIGINT/SIGTERM nested-stage lock leaks before repair.
Verify fresh cancellation receipts, no surviving owned leaf, preserved live foreign command/lock,
repeated interrupts, replacement-lock refusal, bounded forced teardown and unchanged relevant guards.
Run focused regressions then native affected validation; publication and protected integration remain
separate. Sprint: six code/test modules plus this plan, 17 KiB patch and 25 active minutes;
the CI accounting assertion repair adds a five-minute light-test window. Timeout remains a failure
even when drained accounting is measured; validate the full metrics contract and missing-frame case.
No dependencies, paid capacity, always-load instruction bytes or additional background observers.

GTM: free/FOSS existing consumer pilot. Avoided invalidation and orphan work are behavioral results;
CPU, time and cash savings remain unmeasured. Roll back through a checked source revert retaining receipts.

Cache retention follow-up: the existing snapshot readers prune working entries against each fresh
inventory and evict absent tracked files. Consumer immutable revision trees retain at most four
entries, matching the OS reader. Nanosecond file identities, full hashes, byte limits and fresh
configuration/environment/ref/index checks remain unchanged; caches stay invocation-local.
Acceptance: removed/untracked and missing tracked entries disappear, warm file/tree objects remain
reusable, old trees rebuild after eviction, and earlier snapshots remain intact. Use the existing
input/source-economy tests. Budget: two runtime owners, two tests and this guide; 10 KiB incremental,
26 KiB cumulative, 5 KiB net additions, ten active minutes, unchanged CLI cap. Verification costs stay inside
the existing gate budget after planning; no persistent hash trust, new cache or savings claim is added.

ADR: reuse existing locks, input-bound check receipts and CI observation. No daemon, new result ledger,
paid capacity, weakened gate or automatic retry. This guards cooperating native executors in one clone;
it cannot prove arbitrary shell-command equivalence or exclude direct shell/provider execution. Release
preflight still owns cross-host/CI conflicts. Consumer stages without declared input contracts do not
gain unsafe result caching; the affected-check owner remains responsible for valid proof reuse.
Expanded aggregate receipts store repeated suite metadata as explicit defaults, preserving every
obligation and measurement within the existing byte cap; regression coverage reconstructs 232 results.

MVP: verify duplicate-stage preflight, cross-process/worktree exclusion, allowed distinct commands,
recursive rejection, timeout and spawn-error cleanup with real tiny process fixtures. Run affected OS
checks and required CI once after batching repairs. Budget: seven files (including the release-contract assertion), 30 KB and 20 active minutes;
external provider waiting is separate. No changed always-load module or dependency is introduced;
release-routing prose changes only in its existing workflow document.

GTM: use the current release loop as the free pilot. Report prevented executions and measured timing
separately from provider waits; no CPU, token, cash or savings claim without compatible observations.
Rollback is a checked source revert; preserve failed runs and private receipts.


## CI gate allocation (ADLC-OBS-005@0.1.0)

PRD: execute Agentic OS readiness/doc/module evaluators once per CI run. The required `budgets`
job owns them; `test` owns affected behavior and packaging. Both statuses remain required. Avoid
serializing the jobs, another runner, artifact transfer, cache, or an unchanged second evaluator.

TAD/ADR: `check:ci` binds the event checkout and verifies the exact existing budgets workflow contract,
current test job, workflow ref, run and attempt before allocating evaluator coverage. Contract drift
blocks the test job. The native receipt/export records that separate gate as `not-observed`; this is
allocation, never proof of a passed gate or permission to merge. Local `check` retains evaluators first.

MVP: reject missing/changed ownership and wrong revisions; prove one behavior execution without the
second evaluator, local evaluator failure propagation, and honest exported coverage. Run the affected
checks and protected `test` plus `budgets` gates. Roll back through a source revert preserving receipts.

GTM: compare compatible CI observations before claiming elapsed or cash savings. This removes one
known evaluator invocation, not a measured number of seconds. Bound this slice to seven files, 30 KB
and 20 active minutes; external CI wait is separate. No always-loaded prompt or required gate changes.

## Protected source release continuation — 2026-10-04

The operator authorized proceeding with the OS lanes and placed Graph deployment KIV.
PR328 remains immutable. Its native `coordination-source-release` successor includes
protected main `f2061114fa0209bbf9a8ca73bad8e650ed53c17c` so the authority issuer can
bind the current base. The join preserved every diagnostic executable and planning blob;
only the three already-released artifact guides arrived from main. Criteria and runtime
design remain unchanged. Fresh successor validation and protected checks own release proof;
provider integration, retirement, recoverable cleanup and canonical sync retain separate
receipts in workspace artifact `end-adlc-four-worktrees-20261004`. No Prod runtime binding
or measured buyer outcome is introduced. This continuation adds zero runtime modules.

## Instruction audit replay (ADLC-HARNESS-001@0.4.0)

Recheck the exact rule text before skipping a previously audited claim. A passing behavior test
can coexist with a stale source reference. In #881 the placement tests passed after a rewrite,
but row 17 of `audit/instruction-audit.jsonl` still described the first commit.

From a clone with both objects, run the following offline. Use the source commit as the candidate
for the positive control. The later candidate below should return `reopen` and exit 1.

```sh
npm run --silent instruction-audit -- --replay=17 \
  --source=9b3c060e79b8cb084850d0e5198a857d176ee258 \
  --candidate=750eb7c86c7b7a8b516313619c719cc34b602865
```

Replay checks one unchanged log row and one contiguous Markdown range, including original line endings.
Missing objects, edited rows, unsupported ranges and ambiguous text require review. A byte match alone
grants no verification. Preserve older rows. After reviewing changed text, append a new source binding
and reference its private check result. Flagged rules remain outside this pilot.

Run `npm run --silent instruction-audit -- --tokens` for the file breakdown. The MIT-licensed
`agentic-os/lexical/v1` tokenizer in `scripts/instruction-audit.mjs` counts lossless UTF-8 text per file.
One token is a maximal ASCII word (letters, digits and underscores), a run of spaces and tabs,
or one other Unicode code point. No normalization or separators are added. At `255beedb` the
always-load list plus the runtime prompt measured 37,161 bytes and 13,194 tokens. The separate
byte gates remain in force. This metric cannot estimate billed usage.

The existing local and CI selectors run `node --test __tests__/evidence-doc.test.mjs` for these inputs.
It checks the active placement row and the token ceiling even on shallow CI checkouts.
In the reserved lane, run `npm run --silent instruction-audit -- --admit=adlc-harness-001-placement`
to validate the task and scope before running its behavior check. Preserve stray files and request
explicit readmission for any scope change. Admission never starts an agent or approves a release.

After the scoped checks pass, the candidate commit must carry the same `Task:` trailer as the new
row's `receipt_id`. In that clean lane, capture and review the placement result with the same environment.

```sh
npm run --silent instruction-audit -- --verify=adlc-harness-001-placement
npm run --silent instruction-audit -- --review=adlc-harness-001-placement
```

The private validation directory contains `instruction-<id>.json` and the native check receipts
and logs it references. Compare the candidate and base with the review request. A local
`verified` result covers only the three placement tests on those inputs. The current base here
is the lane's cached protected ref. LAND must still refresh it. Required CI and independent review
remain separate. The pilot runs no model and makes no provider request. Unobserved costs stay null.

After a lost reply use `--review`. Repeating `--verify` returns the existing outcome. Only
`--retry=<id>` after a confirmed failure can start a second attempt. A partial attempt, missing
evidence, changed input or expired check blocks reuse. Preserve the files for recovery.
The two-attempt limit applies to the same private task record. The check timeout is 30 seconds.
Each task ends at handoff. No command here grants merge, cleanup, deployment or rollback authority.
