---
title: "Reference implementation — CI speed, reliability and cost"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.1.0"
revision: "0.1.0"
date: "2027-01-01"
lang: "en-US"
frontmatter_contract: "required"
owner: "CI maintenance"
continuity_id: "ADLC-CI-001"
prd_revision: "0.1.0"
tad_revision: "0.1.0"
adr_revision: "0.1.0"
mvp_revision: "0.1.0"
gtm_revision: "0.1.0"
local_rung: "dev-proven"
delivered_rung: "spec-complete"
lifecycle_status: "active"
demand_status: "unvalidated"
lane: "authoring"
universal_scope: false
load_policy: "on-demand"
guideline_revision: "3.6.0"
guideline_source: "https://github.com/huijoohwee/huijoohwee.github.io/blob/e487282a10066d70a33c319d4487c49764ba525a/guidelines/prd-tad-adr-mvp-gtm-guidelines.md"
source_docs:
  - "agentic-os@38a17efa229cae642d438e4b81da9c0558c21653:.github/workflows/ci.yml"
  - "agentic-os@38a17efa229cae642d438e4b81da9c0558c21653:test/impact-contracts.json"
  - "agentic-os@38a17efa229cae642d438e4b81da9c0558c21653:scripts/audit-suite-inputs.mjs"
  - "agentic-os@38a17efa229cae642d438e4b81da9c0558c21653:bin/agentic-os-pipeline.mjs"
  - "agentic-skills@7fd291a3708afc9a336e70137f6ee42588f1c234:skills/ci-economy/SKILL.md"
  - "agentic-graph@c3c3c9a1675e9c22243cef8782e0e8b4fdf7fa27:.github/workflows/integration.yml"
  - "GameXR@ef239f1f060950df437555985f19f381231af2e1:.github/workflows/integration.yml"
---

# Reference implementation — CI speed, reliability and cost

`ADLC-CI-001@0.1.0` joins the five roles for one outcome: a change waits only for the checks it can
affect, one round names every failure, and no check is lost on the way. This page owns the
requirements, findings and decision. Two guides own the mechanism: [selection, rounds and
audit](VALIDATION-ECONOMY-EXECUTION.md#affected-selection-and-complete-rounds-adlc-ci-001010) and
[run history](PIPELINE-WATCH.md#read-a-workflows-history).

## Decision record

| Item | Decision |
|---|---|
| Problem | Changes waited about five minutes on checks they mostly could not affect, and failures surfaced one round at a time |
| Chosen outcome | Median pull request wait of two minutes or less in agentic-os, with no suite left out that uses the change |
| Riskiest uncertainty | Whether the replayed saving holds on live runs |
| Cheapest test | [Run history](PIPELINE-WATCH.md#read-a-workflows-history) split at the merge; no model call, service or spend |
| Evidence window | 20 merges after 2026-12-31 |
| Stop or revisit | Revert the contract with its selector if a suite was wrongly skipped. Revisit [CI-A1](#ci-a1--shorten-ci-by-measured-cause-and-skip-a-suite-only-with-standing-proof) if the median is still above two minutes |
| Caps | USD 0, no dependency, no always-load byte, this page below 400 lines |

| PRD-TAD-ADR-MVP-GTM | CID | RAO | Updated Date |
|---|---|---|---|
| `ADLC-CI-001@0.1.0` | C: median wait 295.5 s in 40 pull request runs before the change · I: shorten the wait without losing a check · D: compare live waits before and after the merge, then rank the next cause | R: CI maintenance · A: maintainer measures live waits · O: verdict with both medians and run counts · check: `agentic-os pipeline history --split` | 2027-01-01 |

## PRD

### Problem and user

The user is a maintainer, human or agent, who cannot merge until required checks pass. The workaround
was to push again after each failure and wait again. The evidence is measured behavior in these
repositories. No outside user has been asked, so pain beyond them is unvalidated.

### Pain-to-feature mapping

| Pain | Hook | Break | Fix | Close | Reuse or build |
|---|---|---|---|---|---|
| CI-P1 Waiting | One small change, a five-minute wait | The selector ran suites that do not use the change | Select tests by what they use | Wait for what matters | Extend the selector and its contract |
| CI-P2 Repeated rounds | Fix one failure, meet the next | A run stopped at its first failure; one change took 16 rounds | Finish the run and list every failure | Repair once | Extend the runner |
| CI-P3 Silent gaps | Green, yet an affected test never ran | 104 code files reached too few suites | Compare selection with real file reads | Skip only with proof | One new audit script, existing weekly job |
| CI-P4 Guessed savings | A change "feels" faster | Nothing compared runs over time | Report waits, rounds and causes from run records | Show both medians | Extend the read-only pipeline command |

### Stories and verifiable conditions

| ID | Story | Verify [end state] by [check] with [constraint] | Priority |
|---|---|---|---|
| CI-V1 | As a maintainer I want unaffected tests skipped safely so that a merge means what it says | No checkable suite reads a file that would not select it, by the input audit, with every suite run | Must |
| CI-V2 | As a maintainer I want every failure at once so that I push one repair | One run names every broken suite in every stage, by the test-runner suite, with a cancelled run naming none | Must |
| CI-V3 | As a maintainer I want a long check beside the others without a weaker gate | The required gate passes only after the separate job passed, by its workflow suite and a live run, with seven result cases covered | Must |
| CI-V4 | As a maintainer I want a real saving so that the change is worth keeping | The verdict is `faster` and the median is 120 s or less, by run history split at the merge, with at least five pull request runs on each side | Must |
| CI-V5 | As a maintainer I want no duplicate run | Each browser suite runs once per pull request, by the run log, with the same suites named before and after | Should |
| CI-V6 | As an owner I want no new bill | No dependency or paid runner is added, by the package and workflow diff | Must |

### Success measures

| Metric | Baseline | Target | Current |
|---|---|---|---|
| Median pull request wait, agentic-os | 295.5 s, 40 runs | ≤ 120 s | 50.5 s, 4 runs; one run short of a verdict |
| Replayed test time, 226 merges | 813 min | Lower, no suite lost | 380 min; median 245 to 30 s |
| Checkable suites with an unselected read | 117 of 223 | 0 | 0 of 228; 15 more cannot be judged this way |
| Median pull request wait, agentic-graph | 836 s, 19 runs | Lower | 539 s, 4 runs; different changes, no verdict |
| Spatial browser runs per GameXR pull request | 2 | 1 | 1 |
| Readiness, local / delivered | spec-complete / undocumented | Every condition met, locally and on the provider | dev-proven / spec-complete |
| Time to value | No command existed | One command, two minutes | Command has a two-minute limit; clean-environment trial not done |
| Token cost and monthly cost | 0 / USD 0 | 0 / USD 0 | 0 / USD 0 |

Times are from run records read on 2027-01-01, except the replay, which applies the new rules to the merges
of 2026-12-17 to 2026-12-31 with recorded suite times. A replay is an estimate.

### Scope

**In:** selection, complete rounds, the weekly audit, run history, and one measured cause each in
agentic-graph and GameXR. **Out:** retries, longer limits, fewer tests, larger runners, build caches and
changes to merge protection. **Depends on:** the provider's run records and disk access times.

## TAD

### Codebase grounding

| ID | Owner at the revision in `source_docs` | Responsibility | Decision |
|---|---|---|---|
| CI-C1 | `bin/agentic-os-test-impact.mjs`, `test/impact-contracts.json` | Selector chooses suites | Extended |
| CI-C2 | `bin/agentic-os-tests.mjs` | Runner executes suites and reports failures | Extended |
| CI-C3 | `scripts/audit-suite-inputs.mjs` | Audit compares reads with selection | New: no component observed real reads |
| CI-C4 | `bin/agentic-os-pipeline.mjs` | History reports waits and causes | Extended |
| CI-C5 | agentic-graph `scripts/require-job-pass.sh` | Gate requires another job's pass | New: the gate had no way to wait for a job |
| CI-C6 | GameXR `.github/workflows/integration.yml` | Workflow runs the spatial tests once | Changed in place |
| CI-C7 | agentic-skills `skills/ci-economy` | Skill guides the same method elsewhere | New, portable, grants no rights |

### Findings

Measured at `9fd879ae28a2896d4acc9cd3f2a33e83d47faec1`, before the change: 600 CI runs of agentic-os, one week of
runs in 19 repositories, and a trace of every file each suite read. The older IDs come from the
[harness plan](prd-tad-adr-mvp-gtm-agentic-os.md), which now links here.

| ID | Finding | Change | Evidence |
|---|---|---|---|
| CI-R1 (MH-R14) | The selector followed imports only in `.mjs` files. One shared contract ran 21 suites while 110 load it; 17 of 28 suites could reuse an outdated local pass | Follow `.js` and `.cjs`, declare computed reads, audit weekly | File access times of 238 suites |
| CI-R2 (MH-R15) | It also ran too much: a routine catalog update ran about 120 suites | Name the real users of files loaded on demand; treat path lists as data | 226 merges replayed; full runs 53 to 23 |
| CI-R3 (MH-R16) | 15 of 23 follow-up failures were selected earlier but never started; in 10 of 69 failures a reuse check stopped the job before any suite | Finish the run, show what failed, list every failure last | 69 failed runs read |
| CI-R4 (MH-R17) | Two publishing workflows ran their tests in jobs that no rule required | Make them ordinary required suites | Workflow read, then run |
| CI-R5 (MH-R18) | In a lane, 79 Git calls ran around every local suite | One snapshot and one workflow check per suite | 79 to 23 calls |
| CI-R6 (MH-R19) | Savings were estimated by hand | Run history with a before and after test | Five repositories read |
| CI-R7 | agentic-graph ran its 223 to 368 s browser check after all others | Give it its own job for pull requests | Nine passing runs |
| CI-R8 | GameXR ran the same 15 browser tests twice in 22 of 22 full runs | Run them once, in the full check when it selects them | 22 logs; 64 to 104 s each on Linux |

### Flows

| Flow type | Applies | Reason |
|---|---|---|
| User workflow | Yes | Diagram CI-D1 |
| Data flow | Yes | Diagram CI-D2 |
| User journey | No | One actor and one stage, "wait for checks"; CI-D1 shows it |
| Agent or model flow | No | No model is called |
| Runtime topology | No | Provider runners are replaced after each job; no service is operated |

**Diagram CI-D1** · Class: User workflow · Notation: `sequenceDiagram` · Version: 1 — 2027-01-01
**Caption**: One push gives one complete list of failures, and a separate long check still binds the gate.

```mermaid
sequenceDiagram
  participant M as Maintainer
  participant G as Required gate
  participant S as Separate long check
  M->>G: push change
  M->>S: same push
  G->>G: select and run affected suites
  S-->>G: completed result
  alt every check passed
    G-->>M: mergeable
  else any failure or missing result
    G-->>M: one list of failed checks
  end
```

| Path | Steps | Result |
|---|---|---|
| Passing | Select, run, read the separate result | Gate passes |
| Broken suites | Remaining suites still run | Last line lists every failed suite |
| Separate check failed, cancelled, skipped, missing or unreadable | Gate stops before it seals evidence | Gate fails |

**Diagram CI-D2** · Class: Data flow · Notation: `flowchart LR` · Version: 1 — 2027-01-01
**Caption**: The weekly audit feeds missing inputs back into the contract that the selector reads.

```mermaid
flowchart LR
  diff["Changed files"] --> selector["Selector"]
  contract["Impact contract"] --> selector
  selector --> runner["Runner"]
  runner --> records["Run records"]
  records --> history["Run history"]
  audit["Weekly audit"] -->|"missing input"| contract
```

| Stage | Input | Output | On failure |
|---|---|---|---|
| Selector | Diff, contract, imports | Suites with reasons | Unknown file runs every suite |
| Runner | Suites | Results and failure list | Gate fails |
| Audit | One private run of every suite | Files that would not select their suite | Weekly job fails and names them |
| History | Provider run records | Waits, rounds, causes, verdict | Missing times are left out |

| Diagram | Projects | Nodes | Edges | Clusters |
|---|---|---|---|---|
| CI-D1 | no | 0 | 0 | 0 |
| CI-D2 | not checked on a canvas | 7 | 6 | 0 |

```text
within one pull request run | Runner | via selected suites | transforms changed files | delivers complete failure list | to Maintainer | checked by required gate | on failure repair every listed suite
```

### Quality, security and limits

| Attribute | Rule | Validation |
|---|---|---|
| Reliability | An unknown file, or any contract change, runs every suite | CI-V1 |
| Blind spot | 15 suites copy, pack or scan the repository, so their reads prove nothing. Inputs are declared by hand, and the weekly job still runs them | Audit output lists them as `unchecked` |
| Detection delay | A suite left out by a stale on-demand entry can stay unnoticed for up to a week | Accepted in CI-A1 |
| Security | The gate reads job results with a read-only token in its own step. Test commands receive no token | Workflow suite |
| Recovery | Revert the contract together with its selector. Without `readers` the selection only widens | Selector suite |

No deploy boundary is opened. These changes publish no site, package or service.

## ADR

### CI-A1 — Shorten CI by measured cause, and skip a suite only with standing proof

**Status:** Accepted; implemented 2026-12-31 (formerly MH-A12 in the harness plan). **Context:** waits, rounds and
hidden gaps had separate causes, and no record ranked them. **Decision:** take the largest measured cause
first, one per pull request. A suite may stay out only while the weekly audit shows that it reads none of the
changed files. The suites the audit cannot judge need declared inputs. A retry, a skip, a longer limit or fewer
tests is never a speed fix. The first revision joined several causes, each measured on its own before the merge.
**Alternatives:** (1) do nothing: USD 0, five-minute waits remain; (2) split the test job over several runners:
repeats wasted work and set-up; (3) cache installs: they take one second here; (4) larger runners: cost money.
**Existing tools:** the provider records runs, Git identifies tested content, the disk records reads. Only the
comparison was missing. **Positive:** shorter waits and proof that nothing is lost. **Negative:** the contract
needs care, with the delay stated above. **Revisit:** the median stays above two minutes after 20 merges.

### CI-A2 — Give one long check its own job, and keep one required gate

**Status:** Accepted for agentic-graph; implemented 2026-12-31. **Context:** the browser check uses more than two
processor cores, so running it beside others on one machine slows both. **Decision:** run it in a separate job for
pull requests and let the existing gate require its pass before sealing evidence. Other events run it in the gate.
**Alternatives:** (1) parallel checks on one machine: contention and time-sensitive tests; (2) a new required check:
changes merge protection and every record bound to its name; (3) load less in the test: weakens what it proves.
**Positive:** the gate does not wait for it in sequence. **Negative:** about one extra machine minute of set-up per
pull request. **Revisit:** if the gate regularly waits for that job.

Cost is the same for every option except larger runners: USD 0 on the free runners for public repositories.
Price of larger runners was not researched, because the constraint excludes spending.

## MVP

**Projects:** CI-V1 to CI-V6, CI-C1 to CI-C7, CI-A1 and CI-A2 at `ADLC-CI-001@0.1.0`.

| VCC | Evidence reference: check, result, surface | State |
|---|---|---|
| CI-V1 | `node scripts/audit-suite-inputs.mjs`: exit 0, 243 suites, 0 gaps, 15 unchecked; authoring, 2026-12-31, merge candidate. First weekly run with it is due 2027-01-04 | Met locally |
| CI-V2 | `node --test __tests__/test-runner.test.mjs`: 40 pass, 0 fail; authoring | Met locally |
| CI-V3 | `scripts/__tests__/ci-evidence-inputs.test.mjs`: 16 pass, 0 fail; authoring. [Run 53061827036](https://github.com/huijoohwee/agentic-graph/actions/runs/53061827036): separate check 396 s, gate waited 0 s; delivery | Met |
| CI-V4 | `agentic-os pipeline history --repo=huijoohwee/agentic-os --runs=90 --split=2026-12-31T15:38:47Z`: 295.5 s to 50.5 s, 4 runs after, `too-few-runs`; delivery | **Open** |
| CI-V5 | [GameXR run 52992940268](https://github.com/huijoohwee/GameXR/actions/runs/52992940268): spatial tests once, 76 s; own step 1 s; delivery | Met |
| CI-V6 | Package and workflow diff of the four merges: no dependency, no paid runner; authoring | Met |

Local readiness is `dev-proven`, because CI-V4 is open and CI-V1 has no scheduled run yet. Delivered readiness stays
`spec-complete`: some live results exist, but the next delivered level needs every condition met.

**Demo, 60 s:** Hook, show a five-minute wait (10 s). Probe, ask which suites use the change (10 s). Reveal CI-V4, run the
history command and read both medians (20 s). Inspect, open the longest step (10 s). Close, name the next cause (10 s).

### Merged increments

| Repository | Pull request | Increment |
|---|---|---|
| agentic-skills | [#109](https://github.com/huijoohwee/agentic-skills/pull/109) | CI-C7 |
| agentic-os | [#1156](https://github.com/huijoohwee/agentic-os/pull/1156) | CI-R1 to CI-R6 |
| agentic-graph | [#2599](https://github.com/huijoohwee/agentic-graph/pull/2599) | CI-R7 |
| GameXR | [#140](https://github.com/huijoohwee/GameXR/pull/140), [#141](https://github.com/huijoohwee/GameXR/pull/141) | CI-R8; keeps the evidence of failed browser tests |

### Roadmap

Ranked by evidence, then by time lost. Active time includes checks, not waits on the provider.

| # | Outcome | Evidence | Reuse and smallest change; owner | Start when; exit condition | Cap | Stop or recover |
|---|---|---|---|---|---|---|
| 1 | Verdict on the saving | CI-V4 is one run short | Run history; CI maintenance | Now; verdict and figures recorded here after 20 merges | 15 min, 0 code | Not `faster`: rank causes again |
| 2 | Steady GameXR browser set-up | Set-up took 23 to 97 s in 35 of the last 36 passing runs and 2,318 s in the other. Another attempt was stopped after 12 minutes without progress | Existing workflow step; GameXR | Cause compared with options; no run above 120 s in 20 | 60 min, 1 file | No safe option: keep the step, record the risk |
| 3 | Shorter agentic-graph gate | Its main step still takes 603 s at the median | Same method; agentic-graph | After 5 runs with CI-R7; a smaller median for similar changes | 90 min, USD 0 | Below 10% gain: stop |
| 4 | Fewer version-update runs | 54% of 8,558 run minutes in one week; updates are daily since 2026-12-30 | Run history per branch prefix; Fleet | After one full week; share measured again | 20 min, 0 code | Share below 25%: close |

**Won't (this increment):** continue the shared consumer runner after a failed check. Two agentic-graph failures in two
days hid no second one. Revisit when one does. **Won't:** larger or paid runners, without an owner's spending decision.

## GTM

**Segment now:** the maintainer of these repositories. **Payer:** none evidenced. **Offer:** free, as part of the existing
packages and the portable skill. **Alternatives:** change nothing, or use a provider's own run statistics.

| Stream | Segment exists now | Distance to first dollar | Mechanism | Demand | Collected |
|---|---|---|---|---|---|
| CI-S1 Free adoption through the skill | No outside user recorded | Not a revenue stream | Skill published | Unvalidated | None |
| CI-S2 Paid CI review, a hypothesis | No | 1 of 1; needs a named prospect first | Not proven | Unvalidated | None |

Monetization is deferred until CI-V4 has a verdict and one outside maintainer asks for the method. Experiments then
follow the [pipeline plan](PRD-TAD-ADR-MVP-GTM.md), not a second register here.

### Economics

| Item | Evidence | Limit |
|---|---|---|
| CI capacity | At least 3,140 workflow runs and 8,558 run minutes in 19 repositories in the week from 2026-12-24 | Provider records; runners are free for public repositories, and one private repository used 6 minutes |
| Build effort | Two sessions; active time and tokens were not recorded | Unknown, not zero |
| Revenue, retention, return | No evidence | No claim |

### Learning

| Observation | Consequence |
|---|---|
| The CI entry could not load the runner, and only the provider's run showed it | A suite now starts the real entry |
| The processor time recorded by the runner left out browser processes | Measure the whole process tree before sharing a machine |
| A workflow passed the local size check and failed after the commit | Test the committed state |
| Access times cannot show a file that must be absent | Suites that forbid files always run |

## Coverage record

| ID | Domain | Disposition | Evidence or gap; owner and next check |
|---|---|---|---|
| C01 | Purpose, customer, pain | covered | [PRD](#prd): measured internal pain; outside pain unvalidated. CI maintenance; roadmap 1 |
| C02 | Market and timing | deferred | No sizing or outside segment. GTM owner; first outside request |
| C03 | Offer and alternatives | covered | [GTM](#gtm) and [CI-A1](#adr): free offer, do-nothing compared. CI maintenance; roadmap 1 |
| C04 | Product and experience | covered | [Conditions](#stories-and-verifiable-conditions): terminal only; clean trial missing. CI maintenance; roadmap 1 |
| C05 | Architecture and data | covered | [TAD](#tad): owners, flows, exclusions. CI maintenance; any new component |
| C06 | Quality, security, AI | covered | [Limits](#quality-security-and-limits): stated blind spot; no model. CI maintenance; 2027-01-04 audit |
| C07 | Decisions and tradeoffs | covered | [Two decisions](#adr) with revisit conditions. CI maintenance; 20 merges |
| C08 | Smallest validated slice | covered | [MVP](#mvp): five of six conditions met. CI maintenance; CI-V4 |
| C09 | Acquisition through retention | deferred | No channel or outside user. GTM owner; first outside request |
| C10 | Business operations | covered | Weekly job and one accountable function. CI maintenance; a failed weekly job |
| C11 | Organization and obligations | not applicable | No entity, contract, hire or personal data is involved. Reviewed by CI maintenance; reopen with a paid offer |
| C12 | Financial viability | deferred | Capacity measured; effort and return unknown. Finance owner; before CI-S2 |
| C13 | Capital and milestones | not applicable | No funding is needed or asked. Reviewed by CI maintenance; reopen with CI-S2 |
| C14 | ADLC execution | covered | [Merged increments](#merged-increments) hold the receipts. ADLC owner; next lane |
| C15 | Audience projections | not applicable | No deck, plan or model is requested. Reviewed by CI maintenance; reopen at an audience handoff |
| C16 | Learning and next increment | covered | [Learning](#learning) and [roadmap](#roadmap). CI maintenance; 20 merges |

**Coverage:** 16/16 dispositioned; 10/13 applicable covered; 3 deferred; 3 not applicable. These are coverage decisions,
not readiness or demand proof.

## Open questions and risks

| ID | Question or risk | Owner | Next check |
|---|---|---|---|
| CI-Q1 | Does the live saving hold for larger changes? The four runs so far were small | CI maintenance | Roadmap 1 |
| CI-Q2 | Does the weekly job finish inside its 15-minute limit on the provider? It took 11 minutes on a busy workstation | CI maintenance | 2027-01-04 |
| CI-Q3 | Why did GameXR's drone panel not open in two runs? A forced drawing failure gives the same symptom and is repaired; the original cause is unproven | GameXR | The next such failure, now kept as evidence |

The main risk is a green merge that skipped an affected suite. Complete imports, the fallback to every suite and the
weekly audit limit it; the week between audits remains.
