---
title: "Coordinated repository work without repeated closeout"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.4.8"
revision: "0.4.8"
date: "2026-12-18"
lang: "en"
frontmatter_contract: "required"
continuity_id: "AGENTIC-OS-CROSS-REPO-ECONOMY-001"
owner: "ADLC execution lifecycle"
lane: "authoring"
universal_scope: false
local_rung: "spec-complete"
delivered_rung: "undocumented"
load_policy: "on-demand"
assumption_ids: ["A01", "A02", "A03", "A04"]
prd_revision: "0.4.8"
tad_revision: "0.4.8"
adr_revision: "0.4.8"
mvp_revision: "0.4.8"
gtm_revision: "0.4.8"
worktree_id: "device-0232231d4a19--end-skill-disposition-applicability"
---

# Coordinated repository work without repeated closeout

## PRD

**Pain.** Coordinated source work can repeat review and checks after drift, omit the current plan from
the candidate, or leave a reusable skill change without a recorded disposition. Operators closing
several repositories can widen scope into downstream pin refreshes or repeat completed END work. END
can also keep polling an open PR after authorization while protected checks are still running, even
when the repository supports an exact-head auto-merge or merge queue. A protected skill change can
be called complete before its automatic projection workflow finishes. An admitted lane base can lag
behind the exact PR base; treating those revisions as identical blocks a current reviewed candidate.
Moving the base validator into its owner module also requires the computed test-input contract to
declare that import so affected checks stay precise and complete.

**Outcome.** Material work keeps its bound planning record. Shared-skill disposition is conditional:
when an exact changed plan declares one, END validates it; otherwise a candidate with no changed
applicable PRD or portable `skills/<name>/SKILL.md` path derives `no-change` from the exact source diff. A candidate
that changes a portable skill source must bind one changed applicable PRD and one disposition. For
PRD validation, END may use the exact PR base after proving admitted-base → PR-base
→ candidate ancestry and confirming an open PR targets current protected `main` or a merged PR base
is integrated. END requires the exact protected source refresh only when that disposition is `updated`.
`no-change` is an explicit, auditable result and creates no synthetic skill edit or refresh wait. For
an authorized PR with pending checks, END arms provider auto-merge or a tested merge queue only when
live policy proves the exact required checks and ordering mode; it then returns for an event instead
of repeatedly polling. Direct merge remains bound to the exact reviewed head and green checks. For a
multi-repository END request, a bounded explicit manifest delegates sequentially to each native
repository status/END command through the clean, committed canonical Agentic OS CLI; the selected
repository is the process working directory, and its local CLI executable is never run. Complete lanes
are skipped, dirty lanes are preserved, and unrelated consumer pin work is never discovered or started.
Local archive cleanup explicitly quarantines one clean attached unpublished `archive/*` worktree only when
committed policy opts in; it binds current main, ref/head and inventory, retains bytes/refs/objects, and
grants no integration, claim-retirement, provider, or deployment authority.

**Users.** Repository maintainers and agents closing authorized source changes. The work reduces
avoidable rechecks and repeated wait polling; time savings, adoption, and willingness to pay remain
unmeasured hypotheses. TTV target: ≤1 minute to receive a local no-change disposition; a supported
pending PR returns an exact queued/armed state after one policy observation. Measure both from END
invocation.

Shared-skill disposition: no-change — this closeout applicability change edits no portable skill source; the exact candidate path diff now supplies the no-change result for unrelated work.

### Agent Toolkit bounded evaluation suites and stale reservations — AGENT-TOOLKIT-EVAL-001@0.1.7
PRD/TAD/ADR: Extend the existing Agent Toolkit evaluator to accept immutable digest-bound suite descriptors with 1–20 unique cases and a 64 KiB descriptor cap. Cap each case at 30,000 ms and the full suite at 10 minutes. Bind target, adapter, evaluator, dataset, and metric digests to the admitted run. Return deterministic per-case results with explicit passed, failed, blocked, unscored, error, timeout, or cancelled states; timeout and cancellation stop later evaluations. Expired reservations remain unknown and unscored and cannot enter comparisons or optimizer proposals. Reuse `runtime/agent-evaluation/suite.js`; add no dependency, provider, paid resource, or always-loaded bytes.
MVP/verification: `__tests__/agent-toolkit.test.mjs` covers descriptor and provenance validation, bounds, stale reservations, timeout, cancellation, and settlement. Require exact-head CI and independent review before source closeout. Runtime quality, deployment, demand, and revenue remain separate evidence.

| Pain-point field | Record |
|---|---|
| Pain point / hook | Closeout can repeat checks or omit a reusable update; an END request starts the flow. |
| Break / fix / close | Missing plan or stale proof blocks; record one disposition and gate refresh conditionally; close after exact evidence and cleanup. |
| Min-time-resource-max-value | Reuse current closeout and provider-ordering owners; observe ordering only for pending checks; no new service or model call; measure time only after use. |

### Acceptance criteria and VCCs

| ID | Priority | Acceptance criterion | VCC | Evidence reference |
|---|---|---|---|---|
| AC01 | Must | Material work keeps its bound START plan; shared-skill disposition follows exact candidate paths. | A no-skill candidate derives `no-change`; a changed skill source requires a changed applicable plan. | `completion-close.test.mjs`; required CI on reviewed head |
| AC02 | Must | Any declared shared-skill disposition is unique and valid, and skill source changes cannot omit it. | Parser accepts one `updated` path or one `no-change` reason, derives no-change for unrelated candidates, and rejects missing, duplicate, or malformed declarations. | `governance-contract.test.mjs`; required CI |
| AC03 | Must | `no-change` does not require or query protected skill-source evidence. | A no-change END records a disposition receipt and proceeds without a remote provider read. | `governance-contract.test.mjs`, `completion-close.test.mjs`; candidate check |
| AC04 | Must | `updated` names a portable skill present at protected source `main`. | The named path and blob resolve at the exact protected source SHA. | `governance-contract.test.mjs`; protected push workflow |
| AC05 | Must | An updated skill waits for source checks and refresh on the same current protected push run. | All required jobs succeed for one run/attempt/SHA, and `main` remains at that SHA across verification. | `governance-contract.test.mjs`; protected push workflow |
| AC06 | Must | Pending, failed, stale, or unbound refresh proof holds END before cleanup. | Cleanup is not called until the exact updated-source proof passes; a bounded wait can resume on the same run. | `completion-close.test.mjs`, `governance-contract.test.mjs`; required CI |
| AC07 | Must | Refresh evidence grants no generated-source merge, deployment, or rollback authority. | Source promotion and delivery remain separate owner workflows and receipts. | `RELEASE-WORKFLOW.md`; release contract checks |
| AC08 | Should | Coordinated work reuses valid checks and exact grants, then syncs and cleans each eligible lane once. | Independent effects retain separate receipts; conflicts preserve other lanes and bytes. | `completion-close.test.mjs`; required CI |
| AC09 | Must | END never polls repeatedly after an exact PR has been authorized and provider auto-merge or a tested merge queue is armed. | Pending checks select `auto` only when live repository identity, auto-merge, required-check names, and either strict fresh-base protection or the profile-selected queue plus merge-group CI are verified. The plan binds repository, PR, head, base, check run IDs, ordering evidence, and digest; apply requires the exact head authorization and preview. Unsupported, stale, failed, or incomplete observations remain waiting or blocked with no merge. Direct squash uses `--match-head-commit=<head>` only after current checks pass; queue submission uses the configured queue merge method and never bypasses it. | `source-promotion.test.mjs`, `completion-close.test.mjs`; exact-head PR checks |

| AC10 | Must | A cross-repository END manifest is bounded, explicit, sequential, resumable, and delegates every effect to each repository's native END. | Validate every repo/ref/expected-head/effects row before effects; preflight exact heads and clean observable lane state; use only the clean, committed canonical Agentic OS CLI with the selected repository as cwd; never execute a selected repo's CLI. Skip completed lanes; preserve dirty or unobservable lanes; continue independent rows; defer rows when its 5-minute pass budget expires. Reject authority fields and never pass `--authority-head`; exact owner approval remains a separate native promotion step after green checks. Reruns invoke only incomplete native lanes. The runner creates no authority, transaction, or second receipt ledger. | `cross-repo-end-contract.mjs`; native completion contracts |
| AC11 | Must | END scope stays limited to the exact selected worktrees. | Guidance forbids opening downstream pin or consumer lanes as a side effect of ending listed lanes. | `release-common-complete.test.mjs`; lifecycle workflow review |
| AC12 | Must | Before repository-owned imports execute, the canonical runner proves its runtime matches the protected commit. | Match runtime-root blobs and modes to Git, require a clean index with normal flags, and recheck before every CLI spawn. Bound verification to 2,048 files, 2 MiB each, and 32 MiB total. | `cross-repo-end-contract.mjs`; required CI |
| AC13 | Must | Explicit archive cleanup accepts one clean attached unpublished `archive/*` ref that is unmerged from current `main` and opted in by the committed profile. | Bind exact main, ref/head, remote absence, target and inventory; require stopped-writer acknowledgement; fail closed on dirty, integrated, published, drifted or policy-mismatched state; quarantine recoverably without deleting bytes, refs or objects or granting integration, claim-retirement, provider or deployment authority. `cleanup auto` never selects archive mode. | `user-cleanup-snapshot.test.mjs`; exact-head CI |

| AC14 | Must | A safe base advance does not reject a reviewed candidate or include unrelated current-base PRDs in its validation. | Use the live PR base only when the admitted lane base is its ancestor, the PR base is an ancestor of the exact candidate, and the open/merged PR base is current/integrated respectively; otherwise fail closed. The computed test-input contract declares the owner module loaded by the closeout fixture. | `completion-close.test.mjs`, `test-impact.test.mjs`; exact-head CI |

### Demo skeleton

| Beat | Target bound | Reveal / VCC |
|---|---:|---|
| Hook | 10 s | Start one exact END candidate. |
| Probe | 20 s | Show derived no-change for unrelated code or the exact disposition for changed skill work. |
| Reveal | 20 s | `no-change` avoids skill-source reads; `updated` binds a path and SHA. |
| Domain action | 30 s | Show exact-head authorization and one verified auto-merge/queue handoff, or the conservative wait fallback. |
| Close | 10 s | Show separate receipts, event recheck, and pending delivery boundary. |

### Product, pain, and economic boundary

The product is a headless closeout contract for local, device, and protected Git work. Offline use can
prepare the plan and run local checks; protected review and refresh proof pause until network access
returns. Pending checks use one additional bounded ordering observation only when needed; an armed
provider merge waits outside the local process and END resumes on a later event. No mobile interface
or edge runtime is claimed. Use existing portable text and provider adapters; add no model call, paid
service, runtime dependency, or background worker.

The nearest alternative is the existing per-repository closeout performed manually. The increment
adds conditional refresh evidence, explicit no-change recording, and an event-driven protected-merge
handoff to that path. Internal use is free
and FOSS only. No price, first-dollar path, demand, savings, or cash-cost result is claimed. If a
provider cannot prove zero-cost capacity or deny paid overage, the dependent protected effect remains
blocked.

## TAD

| Owner | Responsibility | Interface and boundary | VCC / evidence |
|---|---|---|---|
| Lifecycle runtime | Bind plans when applicable, derive no-change from exact paths for unrelated work, and gate skill refresh only for declared changes. | Local Git diff and existing provider adapter; no skill-source read for `no-change`; no ordering observation after checks have passed. | AC01–AC03, AC06, AC09 |
| Cross-repository END runner | Select an explicit bounded list of exact lanes and invoke status and END in order through the committed canonical Agentic OS CLI. | Absolute repo path, lane ref, expected head, effects and stopped-writer assertion; target repo is cwd but its executable is never run; no discovery, effect implementation, approval field, authority, transaction, receipt ledger or downstream pin refresh. | AC10–AC11 |
| GitHub merge owner | Arm auto-merge/queue for one exact head only after explicit authority and live policy proof. | Keep CLI argv ownership; use the 67-line `lib/source-promotion.mjs` helper for plan validation, safe ordering selection, and exact auto-merge request verification. Reuse monotonic check progress, squash preference, and exact `--match-head-commit`; queue policy controls queued merge method. | AC09 |
| Portable skill catalog | Own reusable operator guidance and validate its exact source revision. | A changed skill must exist at protected `main`; names use portable `skills/<name>/SKILL.md`. | AC04–AC05 |
| Projection owner | Run the automatic source comparison and expose its refresh result. | Refresh is required only for a changed reusable skill; resulting promotion is separate. | AC05, AC07 |
| Repository closeout | Merge, sync, and recoverably clean only with exact authorization and receipts. | Explicit archive cleanup reuses quarantine, binds the current profile and exact unpublished ref, and is never selected by `cleanup auto`; deploy stays closed. | AC06, AC08, AC13 |

### Flow and lifecycle classification

| Flow | Decision |
|---|---|
| User journey | Maintainer starts from canonical, inspects the exact candidate, and receives a closeout result. |
| Workflow | START → LAND → exact review/checks → END → sync → recoverable cleanup; deployment remains separate. |
| Data | Read plan text, source SHA, workflow/job outcomes, and owner receipts; never read secret values. |
| Orchestration / harness | Sequential owner workflow; one bounded provider-ordering read arms supported auto-merge/queue and returns for an event. No model or agent loop is added. |
| Topology | Local headless CLI plus provider read adapter; offline preparation resumes after network is available. No new `/`, `#`, or `@` route. |

### Cross-repository END runner

Run `node scripts/agentic-os-cross-repo-end.mjs --manifest=<absolute-json> [--timings]` from the
Agentic OS canonical checkout. Before local imports and each CLI spawn, it hashes tracked files under
`bin/`, `lib/`, `runtime/`, `scripts/`, and `src/` against protected Git blobs and checks the index,
hidden flags, metadata, and clean status. Bounds: 2,048 files and 32 MiB. In one 5-minute pass it
preflights rows, then invokes native status and END sequentially with each target as cwd; it never
runs target code and keeps receipts in their owner repositories.
Rows past the time budget are deferred. Rerun the same manifest after a blocker changes; native END
resumes from its own receipts. This is not a multi-repository transaction.

Manifest v1 rows require an absolute canonical `repository`, exact `ref`, lowercase 40-character
`expectedHead`, and explicit `effects`. Cleanup also requires `writersStopped: true`. The manifest
has no approval field and cannot pass `--authority-head`. If native END requires source-promotion
approval, the owner reviews and approves the exact head after its required checks pass, then runs
that repository's native END command. Rerunning this manifest observes and skips the completed lane.

```json
{
  "schema": "agentic-os/cross-repo-end-manifest/v1",
  "entries": [{
    "repository": "/absolute/path/to/repository",
    "ref": "agent/device/lane",
    "expectedHead": "0000000000000000000000000000000000000000",
    "effects": ["merge", "sync", "cleanup"],
    "writersStopped": true
  }]
}
```

Keep the plan, candidate diff, required checks, provider ordering evidence, merge/queue receipt,
canonical sync, and cleanup receipt bound to exact revisions. On drift, refresh only affected
evidence. The optional cross-repository runner validates its explicit manifest before effects, then
delegates one row at a time to each repo's native END. No multi-repo transaction, parallel ledger,
approval inference, or duplicated effect coordinator is introduced. END requests cover only selected
rows; downstream consumers and pins are outside scope. Consumers use their pinned Agentic OS owner
and do not copy merge logic.

### Budgets, TCO, and boundaries

| Model | Cost boundary | Current proof | State |
|---|---|---|---|
| Local/offline authoring | $0 cash and 0 model tokens by design; time is bounded per task. | Local check result; no external call required for `no-change`. | Available |
| Protected source verification | Existing free/FOSS capacity only; paid plans and overages are prohibited. | Exact provider quota and run evidence required for each effect. Pending checks add one bounded ordering observation; provider waits occur outside the process. | Unknown cost blocks the effect |
| Projection or deployment | No automatic deployment or projection merge. | Separate source PR, authority, and deploy receipt if later requested. | Closed by default |

Sprint target: 30 active minutes. Cap: 30 active minutes, 24 KiB changed text, five existing files
and 350 added lines, no new runtime dependency, 16k model tokens. Runtime verification is bounded to
2,048 files and 32 MiB. Manifest: at most 32 repositories and 64 KiB, with a
five-minute execution pass. Load detailed lifecycle guidance only when
needed. External waits state the blocker
and event that triggers recheck, not a completion ETA. These are planning caps, not measured actuals.

## ADR

Keep the existing closeout state machine and provider read adapter. Parse the disposition from the
candidate plan; skip remote skill-source proof for `no-change`; for `updated`, require the exact protected
skill blob and successful jobs from the exact push run. For a pending PR, reuse the existing provider
ordering and check-progress owners: permit auto mode only when the exact repository, auto-merge setting,
required checks, and strict fresh-base or selected tested-queue policy are live and valid. Bind the plan
to exact PR/head/base/check-run IDs and ordering evidence. Apply requires the normal exact-head grant or
authorization and review preview; use `--match-head-commit` for direct merges. After an auto-merge or
queue handoff, return a waiting receipt and let GitHub run checks; END resumes on a later event without
polling. If policy or identity is unknown, keep the existing fail-closed wait. Never use admin bypass,
rewrite a published head, or substitute branch names for commit identity. This preserves local/offline
closeout when no shared skill changed and protects the generated projection when one did. The runner
uses only built-in Node modules and repository-owned code; it verifies every tracked file under the
runtime roots before any repository import and rechecks before each CLI
spawn. It does not attest the host Node or Git executables. A separate state store or duplicated effect
coordinator would duplicate ownership without making independent
repository effects atomic. A thin sequential runner is permitted only as a manifest validator and
trusted canonical-command dispatcher; it never executes target-repository code. Recovery retains
dirty lanes and reruns the same manifest after exact evidence becomes current.
For an unmerged archive ref, reuse the shared quarantine owner through an explicit `local-archive` mode;
require an opted-in committed profile, clean current main, exact clean target, unmerged head and absent
remote ref. Reobserve these bindings at apply, preserve all bytes/refs/objects, and report no integration,
claim-retirement, provider, or deployment authority. Keep this route out of automatic cleanup.

## MVP

The smallest slice is: bind plans when applicable, derive no-change from exact candidate paths for
unrelated work, require one disposition for shared-skill changes, use protected-source proof only for
`updated`, exact-head auto-merge/queue handoff for pending checks when policy is observable, and an
explicit sequential manifest runner that delegates to each repo's native END only after exact runtime
blob and index verification. Checks cover supported ordering, unsupported fallback, progress drift,
exact-head authorization, manifest bounds, preflight, hidden-index rejection, runtime byte drift,
dirty-lane preservation, completion skipping, and retry after waits. Cleanup remains held until source
integration and applicable proof pass. The merged protected CI and refresh run are still required for
delivered readiness; the current candidate is not production or deployment evidence.
Archive-mode checks also cover unpublished branch eligibility, policy opt-in, drift refusal, content and
Git-data preservation, bounded replay, and explicit-only routing.

## GTM

### Roadmap

| Phase / outcome | Pain evidence / rank | Reuse / new delta / owner | Prerequisite / exit VCC | Bounds / wait | Stop, recovery / next check |
|---|---|---|---|---|---|
| Conditional shared-skill and protected-merge closeout | Repeated checks and missing dispositions are observed failure modes; polling savings are unmeasured. | Reuse completion, provider ordering, and check-progress owners; lifecycle owner. | AC01–AC12; exact candidate checks pass. | 20 active minutes, 24 KiB, three existing files and ≤350 added lines; runtime verification ≤32 MiB; wait outside END after exact auto-merge/queue handoff. | Stop on stale SHA or failed job; preserve lane and retry on a new event. |
| Exact unmerged archive cleanup | A clean unpublished archive worktree otherwise lacks a safe local closeout route. | Reuse inventory, peer/ref/object checks, quarantine and receipt owners; add only explicit archive admission. | AC13; focused cleanup contracts and exact-head CI. | One target; 15-minute plan; existing recovery caps; no new module, dependency, paid resource or always-load bytes. | Stop on dirty target, integrated/published head, current-main or profile drift; retain all bytes and Git data. |

### Monetization and rollback

This is an internal capability with no external buyer or paid package in this increment. A01: explicit
disposition reduces missed reusable updates. A02: conditional checks reduce unnecessary provider
waits. A03: exact run binding makes projection status reproducible. A04: event-driven auto-merge
reduces repeated END polling and base-refresh cycles when repository policy supports it. All are
hypotheses until measured over a bounded number of closeouts; no revenue, retention, or time-saved
claim is made.

Rollback through a reviewed source revert. Retain prior skill pins, open PRs, workflow runs, and
receipts. Never infer deployment or erase a lane to clear a failed proof.

## C01–C16 coverage

Counts: 16/16 dispositioned; 10/12 applicable covered; 2 deferred; 4 not applicable. Source revision
for this table is continuity `AGENTIC-OS-CROSS-REPO-ECONOMY-001@0.4.5`; evidence is limited to the
candidate and named checks until protected runs complete.

| ID | Disposition | Source / revision | Owner | Evidence or explicit gap | Next check |
|---|---|---|---|---|---|
| C01 Purpose, user, pain | covered | PRD@0.4.2 | Lifecycle product owner | Manual closeout/recheck pain; magnitude unmeasured. | Measure next 10 closeouts. |
| C02 Market and timing | not-applicable | GTM@0.4.2 | Lifecycle product owner | Internal workflow only; reviewed 2026-12-16. | Revisit if offered externally. |
| C03 Offer and alternatives | covered | PRD/GTM@0.4.2 | Lifecycle product owner | Existing manual closeout is the alternative; no paid offer. | Revisit on external buyer evidence. |
| C04 Product and experience | covered | PRD@0.4.2 | Lifecycle runtime owner | Headless local and protected flow; mobile UI not claimed. | Check offline and network resume. |
| C05 Architecture and data | covered | TAD@0.4.3 | Lifecycle runtime owner | Existing state machine plus exact Git blob checks; no new store. | Check affected contracts. |
| C06 Quality, security, and AI | covered | TAD/MVP@0.4.3 | Lifecycle runtime owner | Exact runtime blobs, index flags, SHA/jobs/order proof; no model call. | Require protected CI. |
| C07 Decisions and tradeoffs | covered | ADR@0.4.2 | Lifecycle runtime owner | Conditional verifier and exact-head ordering chosen; alternatives recorded above. | Revisit if owner contracts change. |
| C08 Smallest validated slice | covered | MVP@0.4.2 | Lifecycle runtime owner | Candidate contract checks; delivered rung remains undocumented. | Protected check on exact head. |
| C09 Acquisition through retention | deferred | GTM@0.4.2 | Lifecycle product owner | No external acquisition or repeat-use evidence; defer until external pilot. | Revisit at first external pilot. |
| C10 Business operations | covered | TAD/GTM@0.4.2 | Lifecycle maintainer | Existing checks, owner workflows, and receipts. | Review after first protected closeout. |
| C11 Organization and obligations | not-applicable | TAD@0.4.2 | Lifecycle owner | No new entity, hiring, or external data obligation; reviewed 2026-12-16. | Revisit before public service. |
| C12 Financial viability | covered | GTM@0.4.2 | Lifecycle product owner | No paid runtime; provider capacity and savings remain unknown. | Verify $0 cap before each effect. |
| C13 Capital and milestones | not-applicable | GTM@0.4.2 | Lifecycle owner | No funding ask or capitalization; reviewed 2026-12-16. | Revisit if monetized. |
| C14 ADLC execution | covered | TAD/MVP@0.4.5 | Lifecycle runtime owner | Exact review, pre-spawn checks, provider ordering, sync, and explicit recoverable archive cleanup. | Validate protected closeout receipts. |
| C15 Audience projections | not-applicable | GTM@0.4.2 | Lifecycle owner | No external deck, plan, or financial model; reviewed 2026-12-16. | Revisit before audience handoff. |
| C16 Learning and next increment | deferred | GTM@0.4.2 | Lifecycle product owner | No bounded-use observations yet. | Review after 10 closeouts. |

## Reference implementation

Non-binding repo paths and names are listed here so the contract remains portable. The lifecycle
runtime is `agentic-os`; its skill source is `agentic-skills`; the generated projection owner is
`agentic-gateway`. Relevant files are `lib/shared-skills-closeout.mjs`, `lib/dev-release.mjs`,
`lib/source-promotion.mjs`,
`docs/RELEASE-WORKFLOW.md`, and `skills/adlc-closeout/SKILL.md`. The protected push run requires
`check`, `test`, and `gateway-refresh`. The shared authoring contract uses Gateway reference
[`guideline/prd-tad-adr-mvp-gtm`](https://github.com/huijoohwee/agentic-gateway/blob/b7f09173f7d6178327ed4797a86166ede7559ad1/references/README.md#guidelineprd-tad-adr-mvp-gtm), pinned in this baseline to version `3.5.2`; the source guideline labels itself `3.5.5`, so updating the Gateway pin remains a separate owner task. Source baselines at START were
`agentic-os@e3d9ea02b7c3c40f9905b57db493fcd30751c9d2` and
`agentic-skills@1a5d559025ec909f16d62cbe486be3fca9339ba5`; candidate revisions remain subject to
their exact protected checks and owner approval.
