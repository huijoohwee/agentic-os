# ADLC START to END end-to-end time, resource and performance audit

Date: 2026-12-09. Device `device-0232231d4a19`. Node v22.22.3 (`~/.local/bin/node`). Canonical `main` at
`055aea054c221a1f185435bd9c08b412d3dfabec`, clean tree, one pre-existing open lane.
Lane: `agent/device-0232231d4a19/adlc-e2e-economy-audit`, reservation `audit/adlc-e2e-start-end-economy.md`.
Plan: `.local-plans/adlc-e2e-economy-audit-2026-12-09.md` (untracked draft, working-tree snapshot).

## Method and limits

- Measured locally with `/usr/bin/time -l` plus a private `PATH` shim outside the repository that logs every
  `git` and `gh` invocation and `exec`s the real binary. No repository byte was changed by instrumentation.
- Shim overhead calibrated twice: 200 direct `git rev-parse HEAD` calls 3.858 s versus 5.460 s through the shim
  (8.0 ms/call); `doctor` 6.03 s raw versus 7.49 s instrumented at 129 calls (11.3 ms/call). Instrumented wall
  times below therefore overstate cost by roughly 8-11 ms per counted subprocess.
- No publication, merge, sync, cleanup, deployment or provider mutation was executed. LAND and END figures are
  static source reads plus previously retained receipts, not fresh measurements.
- Token, model and cash cost remain unknown. No measured value here is an actual-cost receipt.

## 1. Measured on this run

| Command | Wall (instrumented) | CPU user+sys | Max RSS | git procs | gh procs | Network |
|---|---|---|---|---|---|---|
| `npm run lane -- <scope> --write --plan` (START) | 11.19 s | 5.46 + 3.30 s | 121 MB | 310 | 0 | 1 `git fetch` |
| `agentic-os status` | 5.83 s (4.9 s raw) | 1.04 + 0.69 s | 85 MB | 36 | 8 | 8 GitHub API/PR reads |
| `agentic-os doctor` | 7.49 s (6.03 s raw) | 2.08 + 1.30 s | 76 MB | 129 | 0 | provider facts |
| `npm run check:plan` (empty diff) | 3.34 s | 2.28 + 0.70 s | 159 MB | 40 | 0 | none |
| `npm run preevals` | 0.62 s | 0.35 + 0.12 s | 66 MB | 0 | 0 | none |
| `npm run evals` | 7.93 s | 5.14 + 1.95 s | 129 MB | 35 | 0 | none |
| `agentic-os workflow targets` | 0.59 s | 0.32 + 0.16 s | n/a | 18 | 0 | none |
| `agentic-os completion status --ref=<lane>` | 2.51 s | 1.30 + 0.73 s | n/a | 70 | 0 | none |

Net START after removing shim overhead is approximately 7.8-8.7 s, of which one blocking `git fetch` against
github.com is the only provider effect. START cost is dominated by subprocess count, not by CPU or memory:
peak RSS is ~121 MB and CPU is ~8.8 s of a ~11 s wall.

`completion status` refuses from the lane worktree (`blocked-canonical-required`) and must be rerun from the
canonical checkout; the refusal itself cost 16 git calls before failing.

### Affected validation for this one-file change

The only authored path is `audit/adlc-e2e-start-end-economy.md`. The impact selector still selected 22 of 262
suites (240 skipped), because 13 suites are bound by `opaque-test-inputs`, 5 by
`contract:runtime-and-document-contracts` and 4 by `safety-sentinel`. A Markdown-only diff cannot narrow below
that floor today.

| Run | Wall | CPU user+sys | Max RSS | git procs | Reusable checks |
|---|---|---|---|---|---|
| `npm run check` (cold) | 121.62 s | 67.82 + 63.06 s | 161 MB | 3676 | 0 |
| `npm run check` (cold, same selection, later run) | 63.84 s | 61.15 + 50.46 s | n/a | n/a | 0 |
| `npm run check` (same env, reused) | 16.86 s | 9.84 + 4.78 s | n/a | ~484 | 23 of 23 |
| `npm run check` (one env var changed) | 109.06 s | 81.59 + 79.51 s | n/a | 3676 | 0 |

Cold runs of the identical selection ranged from 63.8 s to 121.6 s, so single-run wall time on this host is
not stable enough to compare across days without a controlled cohort.

Stage detail from the retained receipt (23 stages, concurrency 4, stage sum 228.8 s against 121.6 s wall):
`storage.test.mjs` 53.7 s elapsed and 39.6 s CPU, `native-skill-harness-proposer` 18.0 s,
`governance-contract` 14.5 s, `portable-skills` 14.4 s, `composition-architecture` 12.6 s, evaluators 7.6 s and
7.0 s CPU. The plan's own estimate was ~76 command-seconds against 228.8 s observed, so the first-run estimate
understated cost by about 3x before the economy owner relearned it.

Two economy facts follow. Local reuse is real and large: an unchanged rerun with an identical environment
reuses all 23 checks and finishes in 16.86 s instead of ~100-122 s. It is also brittle: changing a single
unrelated environment variable between runs dropped reuse to zero and cost a full ~109 s rerun, because the
receipt binds an environment digest.

## 2. START subprocess redundancy (measured histogram, 310 calls)

| Repeats | Command |
|---|---|
| 54 | `git rev-parse --path-format=absolute --git-common-dir` |
| 35 | `git config --local --get-all agentic-os.workspaceRoot` |
| 25 | `git config --local --get-all agentic-os.workflow-owner-<digest>` |
| 22 | `git symbolic-ref --quiet refs/agentic-os/cache/lanes-v1` |
| 15 | `git ls-tree <base> -- .local-plans/<plan>.md` |
| 13 | `git rev-parse --show-toplevel` |
| 12 | `git rev-parse <base>^{tree}` |

About 176 of 310 calls (57%) are repeats of seven distinct reads inside one process. Source sites:
`src/git.mjs:25` (`commonDir`) is re-executed by every `acquireOperationLock` (`src/git.mjs:27`) and by
`bin/agentic-os-admission.mjs:144`, `bin/agentic-os-workflow.mjs:103,528`, `src/canonical-sync.mjs:259`,
`bin/agentic-os-completion-close.mjs:173`; workflow config reads at `bin/agentic-os-workflow.mjs:22` are called
six times (`:144,145,148,193,533,551`); lane-cache `symbolic-ref` runs three times per `load()`
(`src/lane-records.mjs:209,216,258`), and `load()`/`get()` is invoked about forty times across `bin/` and `src/`.
`src/git-tracked.mjs:92-127` execs unconditionally; the only in-repo caching primitive is
`bin/agentic-os-memory.mjs:195`, which these paths do not use. No memoization helper exists for git identity,
config or ref reads.

## 3. Historical end-to-end evidence (read-only, retained archives)

Storage `.workspace/.artifacts/workflows/ab7f004d1868499b301c87bd` (this repository's digest), observed
2026-09-17 to 2026-10-29:

| Fact | Value |
|---|---|
| Manifests | 3798 (2737 group roots, 1061 child archives) |
| Child archives with zero phase receipts | 1052 of 1061 (99.2%) |
| `boundary` | `start` 2722, `end` 4 |
| Archive status | 1061 of 1061 `running`; 0 terminal |
| Archives carrying traces | 0 |
| Span timing coverage | 362 of 1427 spans (25.4%) |
| Span CPU / peak-memory coverage | 69 of 1427 (4.8%) each |
| Span token / cost coverage | 0 (0%) |
| Non-zero `costUsd` spans | 0 |

Phase receipt presence against the seven phases every archive declares as expected:

| Phase | Present / expected |
|---|---|
| preparation | 0 / 1061 (0.0%) |
| checks | 4 / 1061 (0.4%) |
| ci | 6 / 1061 (0.6%) |
| integration | 4 / 1061 (0.4%) |
| cleanup | 8 / 1061 (0.8%) |
| synchronization | 6 / 1061 (0.6%) |
| runtime | 0 / 1061 (0.0%) |

Where spans do exist: root workflow span n=7, p50 282.2 s, max 2688.3 s; `agent:ci` p50 141 s (max 177 s);
`check:Run npm run check:ci` p50 133 s (max 171 s); `agent:checks` 244.6 s.

Consequence: the native lifecycle observer cannot currently answer "what does one START to END cycle cost",
because 99.2% of collected archives carry no phase receipts, none is terminal, and token/cash fields are
never populated. The economy is unmeasured rather than cheap.

## 4. Documented measurements retained in the repository (not re-measured here)

- Full `npm run check`: 640/640 tests in 284.6 s plus evaluators (`guides/COMMERCE-EFFICIENCY.md:48`);
  624 tests in 201.3 s (`guides/COMMERCE-PERFORMANCE-AUDIT.md:104`).
- Observed Graph check block 794.72 s (`guides/VALIDATION-ECONOMY.md:13`); an 11-plan Graph run 1347.8 s
  (`guides/VALIDATION-ECONOMY.md:586`).
- Cleanup: three Graph lane cleanups, ~85,000 recovery entries and 1.66-1.87 GB projections each,
  120-123 s plan-to-receipt including operator handling (`guides/USER-CLEANUP.md:437`).
- Post-cleanup CI observation: Graph 20.2 min, Agentic OS 4.9 min (`guides/USER-CLEANUP.md:439`).
- Local affected-check measurement on agentic-graph: PR 27.6 s elapsed / 24.8 s CPU / 186 MB peak versus
  same-tree main reuse 11.1 s / 3.4 s CPU / 70 MB
  (`.workspace/.artifacts/end-retention-deploy-20261001/ci-partition-timing-comparison.json`).
- Remote reads are bounded: `ls-remote` 15 s and 64 KiB (`bin/agentic-os-git-read.mjs:7,18-25`), after a
  previously observed 75 s connection-error wait (`guides/REMOTE-READ-DEADLINES.md:34`).

## 5. Static LAND and END surface (source read, not executed)

LAND (`npm run land`, `bin/agentic-os-publication.mjs:20`) runs fifteen ordered blocking stages with no retry:
lane binding guard, lane-cache load, workflow effect guard and flight requirements, review-body validation,
remote transport, reserved commit and workflow rebind, second cache load, blocking `gitFetch`, profile and
fleet checks, queue observation (`gh repo view`, repo API, rulesets, branch protection, `pr list`), exact-ref
push with two `ls-remote` reads, post-push ref recheck, PR create/update with two further queue observations,
cache write, and a best-effort review-preview probe (`bin/agentic-os.mjs:80-87`). Bounds: `gh` 15 s
(`src/github-provider.mjs:91`), `ls-remote` 15 s, browser probes 15 s / fetch 3 s.

END (`npm run end` = `release-common complete-adlc --apply --timeout-ms=300000`) defaults to effects
`merge, sync, cleanup` and runs observe, merge (promote plan then apply), observe, sync, integrate,
dev-release verification, cleanup, allocation release. Backoff is 5 s rising by 5 s to a 15 s cap; retries occur
only for `wait-required-review-checks` and the protected-push CI wait. `--timings` emits
`agentic-os/closeout-timing/v1` per phase. Exit 2 is a state, not a failure, with seven distinct `nextAction`
values: `authorize-merge`, `wait-required-review-checks`, `authorize-sync`, `verify-dev-release`,
`authorize-cleanup`, `cleanup-refused`, `verify-cleanup-receipt`. The non-apply watcher polls at most twelve
times within 60 s.

Human gates in one cycle, in order: shared exact-head candidate review; GitHub required reviews and protected
environment; `--authority-head` merge authorization; review-preview verification; a running Dev preview on a
loopback port; `--stopped` cleanup authorization; production authorization, which is separate entirely.

Receipts per successful cycle: about twenty distinct artifacts, including start-admission, git-provision,
git-fetch, workflow manifest, lane record, git-publication, publication-tracking, provider handoff,
review-preview proof, CI evidence and check proof, promotion plan, merge-grant journal, canonical-sync plan and
receipt, user-cleanup plan and receipt, quarantine artifacts, dev-release, allocation release, closeout timing,
progressive-completion summary, completion status and closeout verdict.

## 6. Is the end-to-end interface too complicated?

Operator surface is small: `npm run lane`, author, `npm run land`, `npm run end`. That is three commands, and
`npm run end` already collapses merge, sync and cleanup into one invocation. On that axis it is not too
complicated.

Cost and evidence are the problem, not the command count:

1. Local cycle cost is subprocess-bound. START spends ~57% of its git calls repeating seven reads; a
   one-file Markdown change still selects 22 of 262 suites and costs ~2 minutes and ~3.7k git subprocesses on
   a cold run; a full `npm run check` is minutes and CI waits dominate elapsed time (20.2 min observed after
   one cleanup).
2. The E2E evidence trail is effectively empty. 99.2% of archives carry no phase receipt, all are `running`,
   only four END boundaries were ever collected, and token/cash coverage is 0%. An E2E economy audit today
   cannot be answered from native receipts; it has to be re-measured by hand, as this report did.
3. State semantics are wide. Seven exit-2 next actions, checkout affinity (`completion status` refuses
   outside canonical), and a `nextAction` that currently recommends
   `git config --local agentic-os.userCleanup quarantine-recovery` even though standing policy forbids manual
   git config mutation, all add operator decisions that are not visible in the three-command surface.
4. Local reuse is powerful but environment-fragile: one changed environment variable turns a 16.9 s reused
   run into a ~109 s full rerun.

## 7. Bounded proposals (not implemented in this lane)

1. Memoize git identity, config and lane-cache ref reads for the lifetime of one command process
   (`commonDir`, `agentic-os.workspaceRoot`, workflow-owner config, `refs/agentic-os/cache/lanes-v1`
   symbolic-ref, repeated `ls-tree`/`^{tree}`). Expected effect: remove roughly 150 of 310 START subprocesses,
   about 1.2-1.7 s. Trade-off: the cache must be process-scoped and must fail closed on ref or config change;
   `guides/VALIDATION-ECONOMY.md` already forbids cross-call evidence caches, so this cannot become a
   persistent cache.
2. Either populate phase receipts at the existing boundaries or stop declaring seven expected phases that are
   never produced. Today the observer advertises completeness it does not have.
3. Emit one comparable per-cycle timing record for START and checks, matching the existing
   `closeout-timing/v1` shape from END, so a cycle yields one joinable record instead of hand measurement.
4. Make `completion status` lane-aware, or have the refusal print the exact canonical command.
5. Replace the `nextAction` that asks for a manual `git config` mutation with the native authorized cleanup
   path, so the observer stops contradicting governance rules.
6. Narrow the impact selector for documentation-only diffs. Thirteen suites are currently selected through
   `opaque-test-inputs` for a change that touches no source; declaring their real input edges would let a
   Markdown-only lane select near zero suites. Trade-off: narrowing must not weaken the safety sentinels or
   the runtime-and-document contracts, and an unknown edge must still broaden.
7. Report reuse eligibility explicitly. When the environment digest differs, the runner should say which
   input drifted instead of silently reporting `0 reusable checks` and paying a full rerun.

Follow-up lane `read-economy` (2026-12-09) implemented proposals 1 and 7, with one correction each.
Proposal 1 excludes the lane-cache `symbolic-ref` reads: `src/lane-records.mjs:208-219` reads
`refs/agentic-os/cache/lanes-v1` before and after hydration on purpose, so memoizing it would delete a
concurrent-writer race check rather than save one. What is memoized is process-scoped and confined to
content-addressed forms, whose bytes cannot change at all: complete-object-id `rev-parse`, its `^{tree}`
peel, and `ls-tree` of a complete object id. Repository-path and `config --local` reads stay observable
because a lock-integrity proof depends on Git being invoked inside its own lock
(`__tests__/operation-lock-integrity.test.mjs:381`); memoizing them silenced that proof in CI, where
temporary paths are already canonical, while macOS `/var` aliasing kept it green locally. Any invocation
that is not provably read-only clears the whole memo before it runs.
Proposal 7 names the drifted bound input (`reuse-ineligible: environmentDigest`) without changing what
the environment digest hashes; narrowing that digest would trade legibility for stale reuse after a
toolchain change. Collapsing the repeated LAND and END observations was investigated and rejected:
one `queue.observe` pass already issues each provider read exactly once
(`src/queue.mjs:53-113`), and LAND's three passes at `bin/agentic-os-publication.mjs:118,178,207` are
current-proof reads around the push and enqueue effects, cross-checked by `remoteUrlDigest`.

## 8. Unknown and out of scope

- No merge, sync, cleanup, deployment or production effect was performed or authorized by this audit.
- LAND and END wall times were not measured; their stage counts and bounds are static reads.
- Token usage, model cost and cash remain unknown, not zero. Every effect in this audit stayed within the
  USD 0 constraint; the only provider effect was one `git fetch` and read-only GitHub API reads.
- Publication of this report is a separate authorization.
