# Observe pipeline runs

`pipeline` watches one run. `pipeline history` reads many and shows
[where CI time goes](#read-a-workflows-history). Both only read.

## Watch an exact run

Use this lazy command while compilation, integration, runtime checks or CI are
running. It emits JSON Lines only on run/job changes and at the end of the
observation window. Independent work can use a completed platform's result while
other jobs continue. A job result does not establish artifact provenance or
release authority; verify the artifact and its source receipt before use.

```sh
agentic-os pipeline --repo=owner/repository --run=123 --head=<40-character-workflow-head-sha> --attempt=1 --timeout-ms=60000
```

Requires an authenticated `gh` executable and GitHub.com. No checkout or repository
profile is required for this read-only observation. The head binds the workflow
run; workflows that build another source revision need a separate source receipt.
Every poll reads the run, the exact attempt's jobs, then the run again. A changed
repository, run, attempt or SHA stops observation. More than 100 jobs or an
incomplete inventory fails explicitly; no partial inventory is called complete.

The first observation is immediate. A changed nonterminal state may be rechecked after 5 seconds;
the first unchanged observation returns control. One call makes at most 12 observations and lasts
at most 60 seconds, including provider reads. Each API call has a 15-second limit and an output cap
below 500 kB. Calls are sequential and waits cannot pass the observation deadline. `--timeout-ms`
defaults to 60 seconds; larger values fail before provider access. Use one observer per exact run.
The command itself does not rerun, cancel, download, merge or deploy.

Exit 0 means the bound run completed successfully; 1 means a failed run or an
observation error (inspect the event/error); 2 is `verified_wait`, meaning the
run is not proven terminal. It returns `continue_independent_work`, the exact run binding and a
minimum 60-second recheck delay. Follow a provider event or independent-work milestone after that
delay. If no covered work remains, report the dependency and yield; never loop fresh watch windows.
Use the [productive-wait policy](AUTONOMOUS-GOAL-PURSUIT.md#productive-external-waits). Output includes elapsed
monotonic time, poll count and `authority: false`. Even a green run does not replace
readiness, source integration, cleanup or deployment checks.

A deterministic unchanged-run test returns after two observations and one five-second wait.
Progress can be reported until a terminal result or the count/deadline bound; unchanged elapsed time
alone is not progress. These are executable limits, not claims of measured end-to-end savings.

`release-common complete` applies the same 60-second / 12-observation ceiling and unchanged-state
handoff to exact reviews. Its default is 60 seconds. Late merge observations cannot start closeout;
merged receipts still pass the existing independent cleanup and retirement checks.

## Read a workflow's history

Run this before changing a workflow and again once the change has landed. It answers three
questions: where does the wait go, what is spent without a result, and did the last change help?

```sh
agentic-os pipeline history --repo=owner/repository [--workflow=ci.yml] [--runs=60] [--branch=<prefix>] [--split=<ISO time>]
```

It makes one request per 50 runs and one per run, for at most 200 runs and two minutes. Times
that GitHub does not report are left out, never counted as zero.

| Field | Meaning |
|---|---|
| `wait` | Start of the run to the end of its last job, per event, for first attempts that passed |
| `slowestPath` | The longest job on the path that set the wait, split at its longest step: queue, before the step, the step, after it |
| `jobMinutes` | Machine time in total, and the part in failed, cancelled and repeated jobs. GitHub also cancels a job at its time limit. `unstarted` is time spent waiting for a machine that never came |
| `rounds` | Runs per pull request branch. Many failed rounds mean that a run reports too little at once |
| `passedOnRerun` | The longest job of a failed attempt that passed when repeated, without a new commit: a sign of an unreliable test or machine |
| `split` | Pull request waits before and after one moment, with a verdict |

The verdict needs five runs on each side. It stays `no-clear-change` while chance could explain the
difference. Runner speed alone moved the same 238 suites here between 250 and 432 seconds, so
compare one kind of change with itself: `--branch=agent/owner-catalog-` selects catalog updates.

### Fix the largest cause

Change one cause per pull request, starting with the largest measured part.

| Largest part | Look at first |
|---|---|
| Queue | Runs that continue after a newer push; many small jobs per change |
| Before the longest step | Repeated installs and set-up; separate checks that could run at the same time |
| The longest step | Checks the change cannot affect; the slowest suites; the order they start in |
| Unstarted | A machine type that is often unavailable: use one that is not |
| Rounds | Runs that stop at the first failure; checks that only CI can run |
| Passed on rerun | The test or its machine: repair the cause |

A retry, a longer timeout, a skipped test or fewer tests before a merge is not a speed fix. A larger
runner or a paid service is a spending decision for the owner. Afterwards compare the suites that
ran, not only the time: `agentic-os` CI prints them in its proof, and a weekly
[input audit](VALIDATION-ECONOMY-EXECUTION.md#affected-selection-and-complete-rounds-adlc-ci-001010)
shows that none is left out by mistake.
