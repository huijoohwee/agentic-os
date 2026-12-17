---
title: "Version-bound local review evaluation"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.1.0"
revision: "0.1.0"
date: "2026-12-17"
lang: "en-US"
frontmatter_contract: "required"
owner: "agentic-os product"
continuity_id: "agentic-os.local-review-evaluation"
prd_revision: "0.1.0"
tad_revision: "0.1.0"
adr_revision: "0.1.0"
mvp_revision: "0.1.0"
gtm_revision: "0.1.0"
local_rung: "dev-proven"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--local-review-evaluation"
agent_id: "codex"
---

# PRD–TAD–ADR–MVP–GTM: Version-bound local review evaluation

## Join and evidence boundary

This joined record describes the evaluator implemented by scripts/agentic-os-review-evaluate.mjs and its reuse of src/local-review.mjs. Its source contract is also described in [Local source review](LOCAL-REVIEW.md). The evaluator is local and advisory. It grants no authority, does not replace independent review, and is not a merge, deployment, or production gate.

Evidence references: source behavior and contract tests are present at agentic-os revision ce041f91524b8d89918de619182d69f2c20a387a in scripts/agentic-os-review-evaluate.mjs, src/local-review.mjs, and __tests__/model-providers.test.mjs. The passing test check for PR #917 at that source revision is run 49948839739. No operator dataset, real model profile, quality run, performance run, buyer interview, or deployment evidence is included.

Shared-skill disposition: no-change — this lane adds a local evaluator and documentation only; no portable skill source changed.

## PRD — Problem, users, and outcome

### Problem statement

An operator can request one local advisory source review, but without a supplied and version-bound evaluation set there is no measured evidence that the chosen local profile detects known defects while limiting findings on clean changes. The smallest opportunity is a repeatable local measurement that exposes exact inputs and thresholds without turning the result into authority.

This is an internal operator capability. No external customer pain or willingness-to-pay evidence has been collected.

### Persona and journey

The persona is an agentic-os maintainer who controls an isolated FOSS model/runtime profile and a private labeled corpus. The journey is prepare inputs → invoke the evaluator → inspect the bounded receipt → decide whether to keep testing that profile. Model setup remains operator-managed and outside this feature.

### Must stories

- As an operator, I can bind every case to repository, plan digest, criteria, base and head so a result cannot silently drift.
- As an operator, I can measure the existing advisory review API against ten known-defect and ten clean cases.
- As an operator, I can see a passed, failed, or blocked receipt without persisting the dataset, prompt, diff, or findings.

### Acceptance criteria and VCCs

- Given a canonical dataset with exactly twenty unique cases, ten in each class, and an unchanged supported profile, when the evaluator completes all cases sequentially, then it emits a receipt bound to dataset and profile SHA-256 values.
- Given completed cases, when at least eight known defects are detected and no more than one finding is produced across clean cases, then status is passed; otherwise status is failed.
- Given malformed, unsafe, changed, unbound, unsupported, timed-out, or cancelled inputs, when validation or evaluation detects the condition, then status is blocked and no authority is granted.
- Verify these outcomes with evaluator contract tests using fake adapters; the CI test check passed at the source revision cited above. A real quality claim requires a separately supplied corpus and verified profile run.

### Success measures

| Measure | Baseline | Target | Window |
|---|---|---|---|
| Input and receipt binding | Contract is implemented; no operator run | Every receipt binds the exact dataset and profile | Each invocation |
| Defect detection | No measured corpus result | At least 8 of 10 known-defect cases | One 20-case evaluation |
| Clean-case findings | No measured corpus result | At most 1 finding across 10 clean cases | Same evaluation |
| Runtime bound | No measured operator run | At most two hours total; lower limit may be selected | Each evaluation |
| Local / delivered readiness | dev-proven / undocumented | Keep separate | Source evidence only |
| Time, model cost, and TCO | Unmeasured | Record only from a real run; no spend claim | Before any operating-cost claim |

### Must scope and exclusions

The Must scope is strict input validation, exact version binding, sequential reuse of the current local review API, deadline and cancellation handling, and a bounded local receipt. Excluded are a shipped dataset or profile, a default model, remote inference, automatic model selection or tuning, quality guarantees, review gating, and any approval or merge authority.

### Agent experience

The capability uses an AI review adapter, but no agent-experience rubric or real-profile assessment has been recorded. Owner: agentic-os product. Next check: assess only after an operator supplies a verified profile and records one complete evaluation.

## TAD — Architecture, data, and safety

### Owner and flow

scripts/agentic-os-review-evaluate.mjs owns dataset validation and measurement. It calls the existing read-only reviewLocalDiff owner in src/local-review.mjs. The CLI reads operator-owned dataset and profile files, validates their bytes and filesystem identities, invokes each exact case sequentially, and writes the bounded receipt to standard output. It stores no corpus, prompt, diff, or finding.

| Flow | Applicability and boundary |
|---|---|
| User workflow | Local CLI only; one operator supplies all inputs. |
| Data | Local files only; dataset is capped at 512,000 bytes and must be canonical JSON with 20 unique bound cases. |
| Orchestration | One bounded sequential loop; no agent delegation, server, or tool-call chain. |
| Interface | CLI and the existing in-process review API; no browser or network API. |
| Delivery topology | Authoring/source artifact only; deployment and hosted service are out of scope. |

### Trust and failure cases

Paths must be canonical absolute paths to regular, single-link files with no group or other write permission; the owner write bit is allowed. File identity and metadata are checked around reads. Case bindings include repository identity, plan path and digest, criteria, and full base/head IDs. The reused review report must match each binding and the exact model/runtime/procedure digests. Invalid inputs, drift, timeout, cancellation, unsupported artifacts, or threshold failure do not create positive evidence. Receipts state authorizesEffects false and independentReview false.

The review guide requires verified FOSS artifacts and license checks. No package, weight, or paid service is included or fetched by this evaluator. Compute, hardware, and setup costs have not been measured; unknown cost blocks any cost or savings claim.

## ADR — Decision and tradeoffs

Decision: measure through the existing local review owner using operator-supplied immutable inputs. Alternatives were to ship a corpus/profile, call a hosted model, or treat unmeasured advisory output as evidence. The selected option keeps private data local, avoids a new runtime owner and paid service, and makes the result reproducible. It also depends on an operator having a compatible profile and representative corpus, neither of which is supplied. Revisit only after a real evaluation receipt or a change to the review contract.

## MVP — Smallest validated slice and readiness

The MVP accepts one valid 20-case corpus and one verified profile; it emits only bounded measurement metadata and status. A passing result requires the implemented 8/10 detection and at-most-1 clean-finding thresholds within the two-hour ceiling. Contract tests support the local dev-proven rung for the evaluator path. No delivered runtime, model quality, user benefit, cost, or production evidence exists; delivered readiness remains undocumented.

## GTM — Audience and economics

The audience is currently the internal operator role. There is no priced offer, acquisition channel, buyer, conversion, retention, revenue, or willingness-to-pay evidence. Do not assign a $1 offer or project TAM/SAM/SOM from this internal capability. The software path makes no paid-service call; total cost remains unknown until measured hardware, setup, and compute inputs exist. A commercial decision is deferred.

## Learning and next increment

Continue to a quality claim only after a real operator-supplied run passes both thresholds with stable model, runtime, procedure, dataset, and profile bindings. A blocked or failed run keeps the profile unvalidated and triggers corpus/profile review; it does not authorize deployment or model tuning. Owner: agentic-os product. Successor context: agentic-os.local-review-evaluation@0.1.0.

## C01–C16 coverage

| Domain ID | Decision | Source section@revision | Evidence / gap | Owner | Next check / trigger |
|---|---|---|---|---|---|
| C01 | covered | PRD Problem and users@0.1.0 | Internal operator job is stated; external pain evidence is absent. | agentic-os product | Collect operator observations before an audience claim. |
| C02 | deferred | GTM Audience and economics@0.1.0 | Market size, timing, and segment data are absent. | agentic-os product | Revisit if an external buyer segment is proposed. |
| C03 | deferred | ADR Decision@0.1.0 | No offer, price, or alternative-selection evidence. | agentic-os product | Revisit with buyer evidence. |
| C04 | covered | PRD Must stories@0.1.0 | Local CLI journey and measurable thresholds are specified. | agentic-os product | Observe a real operator run. |
| C05 | covered | TAD Owner and flow@0.1.0 | Reuses the existing local review API and local files. | agentic-os engineering | Recheck when either owner contract changes. |
| C06 | covered | TAD Trust and failure cases@0.1.0 | Path, drift, timeout, license, and authority boundaries are recorded; real-model evidence is absent. | agentic-os security | Review after a real profile or runtime change. |
| C07 | covered | ADR Decision and tradeoffs@0.1.0 | Local operator-supplied evaluation is selected with explicit alternatives and revisit trigger. | agentic-os architecture | Revisit if remote or shipped artifacts are proposed. |
| C08 | covered | MVP Smallest validated slice@0.1.0 | Contract tests pass; real quality corpus and profile remain gaps. | agentic-os product | Run the bound corpus before any quality claim. |
| C09 | deferred | GTM Audience and economics@0.1.0 | No acquisition, conversion, support, or retention evidence. | agentic-os product | Revisit after buyer discovery. |
| C10 | deferred | TAD Owner and flow@0.1.0 | External delivery and support capacity are not established. | agentic-os operations | Revisit before offering this capability to others. |
| C11 | deferred | GTM Audience and economics@0.1.0 | No organization, jurisdiction, contract, or hiring decision is in scope. | agentic-os governance | Review before external use or data transfer. |
| C12 | deferred | GTM Audience and economics@0.1.0 | Hardware, setup, compute, and unit economics are unmeasured. | agentic-os finance | Measure actual cost before any viability claim. |
| C13 | deferred | GTM Audience and economics@0.1.0 | No funding request or capital milestone is proposed. | agentic-os product | Revisit only if a funded offer is proposed. |
| C14 | covered | Join and evidence boundary@0.1.0 | Source revision and passing source test run are bound; merge, cleanup, deploy, and rollback receipts remain separate. | agentic-os ADLC | Refresh receipts at source closeout and any deployment. |
| C15 | deferred | GTM Audience and economics@0.1.0 | No deck, plan, financial model, or external audience claim exists. | agentic-os product | Revisit when an audience handoff is requested. |
| C16 | covered | Learning and next increment@0.1.0 | Pass thresholds and failure response are defined; actual run is pending. | agentic-os product | Continue only after the exact evaluation receipt passes. |

**Coverage**: 16/16 dispositioned; 8/16 applicable domains covered; 8 deferred; 0 not applicable. **Local / delivered readiness**: dev-proven / undocumented.
