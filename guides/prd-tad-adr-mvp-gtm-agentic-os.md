---
title: "Lean Git-native agentic harness: invariants only, storage triage before trimming"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.3.4"
revision: "0.3.4"
date: "2026-12-18"
lang: "en-US"
frontmatter_contract: "required"
owner: "ADLC pipeline architecture"
continuity_id: "MINIMAL-HARNESS-001"
prd_revision: "0.3.4"
tad_revision: "0.3.4"
adr_revision: "0.3.4"
mvp_revision: "0.3.4"
gtm_revision: "0.3.4"
local_rung: "spec-complete"
delivered_rung: "undocumented"
lifecycle_status: "proposed"
demand_status: "unvalidated"
lane: "authoring"
universal_scope: false
load_policy: "on-demand"
supersedes: "ADOPTABLE-PIPELINE-001@0.2.1"
guideline_revision: "3.5.2"
guideline_source: "https://github.com/huijoohwee/agentic-gateway/blob/b7f09173f7d6178327ed4797a86166ede7559ad1/references/README.md#guidelineprd-tad-adr-mvp-gtm"
source_docs:
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:README.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:package.json"
  - "agentic-os@ac8d0a9badb09713f121813d896757fbb42634dd:package.json"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:guides/PRD-TAD-ADR-MVP-GTM.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:guides/TECH-STACK.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:guides/SYSTEM-PROMPT-RUNTIME.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:docs/adlc-runtime-rules.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:docs/BUDGETS.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:docs/LANE.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:docs/GOVERNANCE.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:docs/EVIDENCE.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:docs/LIFECYCLE-COMPLETION.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:docs/RELEASE-WORKFLOW.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:guides/FORK.md"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:catalog/fleet-ownership.json"
  - "agentic-os@1853f17fa1efdf48b6cd2232f1640285a14df31b:audit/INSTRUCTION-ABLATION-RESULTS.md"
  - "https://github.com/huijoohwee/agentic-gateway/blob/b7f09173f7d6178327ed4797a86166ede7559ad1/references/README.md#guidelineprd-tad-adr-mvp-gtm"
  - "agentic-canvas-os@f6c10c7b0fc4ae047685273267742f341f4dc51a:README.md"
  - "agentic-canvas-os@f6c10c7b0fc4ae047685273267742f341f4dc51a:package.json"
  - "agentic-canvas-os@f6c10c7b0fc4ae047685273267742f341f4dc51a:package-lock.json"
  - "agentic-graph@52319b1978331516654b6c0a1ad28e3a862ac5b7:README.md"
  - "agentic-commerce-os@a2f9c9a7d23e8b427148225c860e20b60b3deccb:README.md"
  - "agentic-base@7a54ded04623886965d23806dfbe004c78456b04:package-lock.json"
  - "agentic-skills@d63025ea9c734012bc6240fe0c86376f2177edd7:package-lock.json"
  - "huijoohwee.github.io@0898020241633989bd243ba17b58c1ca4de332ee:package-lock.json"
  - "agentic-graph@75ab3dbd3c668c09fe76026d346db8b0729c4f0f:package-lock.json"
  - "agentic-gateway@b82bd0b9618a1a7c0d47c63e3a1b55f48117c6e1:package-lock.json"
  - "singabldr@35fccaf4c6cae614b4ffd4fa560e4407c72a0918:package-lock.json"
  - "agentic-database@4c865c41a06489d578972a5a6c22bb16975d83b6:package-lock.json"
  - "joohwee@ffb09d15831b30110efe638e07be929f7508a809:package-lock.json"
  - "agentic-commerce-os@a2f9c9a7d23e8b427148225c860e20b60b3deccb:package-lock.json"
  - "agentic-design-system@df68a51b26772cbc4ec68b0aef8f22852b0016a7:package-lock.json"
---

# Lean Git-native agentic harness: invariants only, storage triage before trimming

This joined record replaces `ADOPTABLE-PIPELINE-001@0.2.1` with a narrower question: what package content can be removed or delivered more economically without weakening lifecycle guarantees? Start with a read-only storage triage; consider package reduction only if the exact consumer pins show that package bytes are a material, realizable cost. Current measurements justify that triage, not a package cut, buyer pain, runtime slowdown, or an unused-module claim.

**Invariant-only rule.** The harness is lean, Git-native, provider-agnostic, and interoperable. It enforces only what no existing tool reliably guarantees. For each requirement and decision below, the existing tool (Git, host rulesets and required checks, the model provider, the OS sandbox, or the package manager) is named. The harness declares and reads that guarantee and does not re-implement it. New enforcement needs a reproduced failure that the tool cannot catch. [LEAN-AUDIT](https://github.com/huijoohwee/agentic-os/blob/main/guides/LEAN-AUDIT.md) owns the test and the one KEEP list; this record does not restate that list.

## Decision record

| Rank | Next outcome | Cheapest sufficient evidence | Threshold and bound | Stop condition |
|---|---|---|---|---|
| 1 | Triage installed package storage | Reconcile direct manifests, exact lock pins, installed paths, symlinks, and per-path `du -sk`; the 2026-12-17 snapshot found 10 physical installs totaling 124,452 KiB across 7 pins, plus one symlink | Read-only; at most 30 active minutes; $0; no deletes, pin changes, or package edits | Unknown owner, pin, path type, or storage attribution: preserve all installs and stop package pruning |
| 2 | Reconcile package consumers | Compare the active fleet registry, direct pin manifests, imported subpaths, and owner checks | All active registry rows classified; at most 90 active minutes; $0; no writes | Any unknown owner or input drift: retain the package as-is |
| 3 | Test whether each invariant adds a gap | One violating fixture per invariant against a named host baseline and the current harness | Record each result separately; the proposed 3-of-5 threshold remains open; no code before the gate | Fewer than 3 differential results: no core cut; revisit the product question |
| 4 | Prove a smaller package candidate | Dry-run the candidate archive, compare installed bytes at exact consumer pins, and resolve every active consumer import | Packed and unpacked bytes decrease; projected savings account for required pin adoption; all existing checks stay green; zero runtime dependencies | Any missing import, unclassified file, unchanged check result, or unrealized savings: retain the current package |
| 5 | Observe one outside adopter | One volunteer integrates a first change unaided, then a second within seven days | Proposed target: at most 5 commands and 10 minutes for the first change | No authorized volunteer: keep the product internal |

The thresholds are proposals, not completed tests. The 3-of-5 threshold can retain only invariants that individually pass; it cannot justify retaining a failing row.

## Scope and precedence

This is a scoped product and package-distribution companion. The current pipeline PRD/TAD/ADR remains the lifecycle, evidence, release, and runtime source of truth. Its frontmatter at the inspected revision is 1.4.59; its identity section names pipeline continuity 1.4.58. This record consumes those owner bytes and changes no pipeline transition. `TECH-STACK.md` owns repository composition and topology. A conflict is resolved at those owners.

The invariant-only planning increment changed one document. This increment clarifies the portable software-forensics instructions and references for trusted instruction roots, evidence preflight, snapshot rechecks, and reconstruction parity. It updates the local owner-reuse pin. It claims no runtime implementation, external consumer adoption, deployment, or package publication. Every source move requires an exact path inventory, an accepting destination owner, consumer impact evidence, and a separate admitted lane.

The supplied 0.3.1 archive was working material only, not a committed output. The registered Gateway reference resolves to guideline 3.5.2. The website checkout `5f67e1c5c1bc284fb4ec3e226f8d82f3313ef679` reports 3.6.0 with a proposed active/archive pair that Gateway has not registered; reconcile the pin before relying on 3.6.0-specific requirements.

Shared-skill disposition: updated — skills/software-forensics/SKILL.md restricts repository instructions to operator-trusted roots; its references clarify evidence preflight, snapshot rechecks, and reconstruction parity.

## PRD

### Problem and intended user

Several repositories install the same lifecycle package at independent revisions. Local measurements show a repeated disk cost and a package with many exports. A maintainer needs to know which bytes and exports are required before narrowing the distribution. Outside users have not validated this pain, and no willingness to pay is claimed.

| User | Job | Evidence state |
|---|---|---|
| Solo maintainer | Keep parallel agent changes bounded, reviewable, and recoverable | Current product use is evidenced; external demand is unvalidated |
| Consumer repository owner | Install an exact lifecycle revision without losing required imports or checks | Current owner contracts and pins are observable; replacement behavior is untested |
| Reviewer | Judge the exact candidate without confusing source checks, provider state, or delivery | Existing lifecycle contract; no new authority is proposed |

### Pain-to-feature mapping

| Pain | Evidence | Proposed response | Status |
|---|---|---|---|
| Repeated package bytes across local repositories | 2026-12-17 scan: 10 physical install directories, 124,452 KiB by `du -sk`, seven exact pins, and one symlink | Triage which bytes are package-owned and realizable before considering a package cut | Workspace-only directory usage; reclaimable bytes and buyer pain unvalidated |
| Broad package export surface | 197 entries in the current export map | Map each export to an owner, import, check, and package file before removal | Count verified; redundancy unproven |
| Instructions may load more text than a task needs | One ablation task opened 23 of 148 inventoried Markdown files; all nine diffs were empty and scored 0/10 | Keep optional guides on demand; use the existing prompt budget | Supports no quality claim or module deletion |
| Default Git and host controls may leave a guarantee gap | Not compared by a bound fixture in this revision | Test each invariant independently before claiming differentiation | Hypothesis |

### Hypotheses and differentiation gate

| ID | Hypothesis | Test and proposed threshold | State |
|---|---|---|---|
| MH-H0 | At least three of the five invariants are not provided by the named baseline but are enforced by the current harness | MH-G1, before any package cut | Unvalidated |
| MH-H1 | An outside builder can integrate a first change unaided | One volunteer; at most 5 commands and 10 minutes | Unvalidated |
| MH-H2 | The first use leads to a repeat change | One additional integration within 7 days | Unvalidated |
| MH-H3 | An outside builder wants these guarantees | Offer the current documented path to three builders; one volunteer is the threshold | Unvalidated; outreach needs separate authorization |
| MH-H4 | An adopter would pay for setup or support | Ask after repeat use; require an explicit signal | Unvalidated; monetization deferred |

**MH-G1.** For each of MH-N1 to MH-N5, run one violating fixture against a named baseline and the current harness, binding both results to the exact fixture and candidate. Pass only when at least three rows individually show that the baseline permits the violation and the harness refuses it. Only those passing rows may be claimed as differentiated. Fewer than three means stop the core-cut proposal and retain the current package. The host, fixture names, and 3-of-5 threshold still need owner approval; no G1 result or executable check exists.

### User stories and verifiable conditions

No new executable check is admitted in this documentation revision. The following conditions define future evidence; they are not passing results.

| ID | Requirement | Verifiable condition |
|---|---|---|
| MH-V1 | Confine writes to the declared lane and paths (Git alone does not scope writes) | A violating path is refused by the harness even when a local hook is bypassed |
| MH-V2 | Bind checks and approval to the exact candidate (host required checks are the baseline) | A new commit makes prior evidence stale and integration is refused; where the host already refuses, record MOVE-TO-TOOL |
| MH-V3 | Keep evaluator and implementer roles distinct | An evaluator matching the author is refused; the limit of same-account assertions is stated |
| MH-V4 | Fail closed on absent, stale, or unknown evidence | Each unknown observation yields a typed refusal |
| MH-V5 | Retire only after exact integration proof (Git ancestry fails after squash) | Merge, squash, and rebase cases require content proof before cleanup |
| MH-V6 | Reduce delivered bytes without breaking consumers | Candidate archive has fewer packed and unpacked bytes; all active consumer imports and required checks resolve |
| MH-V7 | Make adoption low effort | A volunteer integrates one change in at most 5 commands and 10 minutes; no result exists |
| MH-V8 | Load only admitted core modules by default | An import-closure check identifies optional modules; no 12-export ceiling is accepted without consumer evidence |
| MH-V9 | Triage installed storage before a package change | A read-only inventory binds each direct manifest and observed install path to its owner, exact lock pin, path type, and directory bytes; it distinguishes directory usage from reclaimable bytes |

### Success measures

| Measure | Baseline | Target | State |
|---|---|---|---|
| Packed archive | 2,755,438 bytes; 816 entries at AOS main `ac8d0a9` on 2026-12-17 | Smaller candidate with all owner checks unchanged and storage triage showing realizable savings | Candidate not built |
| Unpacked archive | 10,806,066 bytes at AOS main `ac8d0a9` on 2026-12-17 | Smaller candidate with all active imports intact | Candidate not built |
| Installed package copies | 10 physical directories; 124,452 KiB by `du -sk`; seven exact pins; one Canvas symlink | Report per-pin before/after directory bytes; count savings only after an exact consumer adopts the candidate pin | Local workspace observation; physical reclaimable bytes unknown |
| Export paths | 197 at 1853f17 | Derive from imports and owner contracts | No target count accepted |
| Runtime dependencies | 0 | 0 | Current package manifest |
| Model calls and spend | No model call or spend is part of this package change | 0 calls; USD 0 | Budget, not observed operating-cost evidence |
| Outside adopters / payer | 0 recorded / none evidenced | One volunteer; payment remains out of scope | Demand unvalidated |

## TAD

### Reference implementation grounding

| Owner surface | Inspected revision | Current responsibility and boundary |
|---|---|---|
| agentic-os | 1853f17fa1efdf48b6cd2232f1640285a14df31b | Owns the ADLC lifecycle, provider-neutral records, package, and agent runtime. The package has 197 exports and no runtime dependencies. |
| agentic-canvas-os | f6c10c7b0fc4ae047685273267742f341f4dc51a | Owns its Canvas observability workspace; its README consumes the OS runtime while retaining existing agent and lifecycle owners. |
| agentic-graph | 52319b1978331516654b6c0a1ad28e3a862ac5b7 | Owns Markdown/frontmatter graph and product state; projections and stores remain supporting surfaces. |
| agentic-commerce-os | a2f9c9a7d23e8b427148225c860e20b60b3deccb | Owns commerce coordination and its release; upstream discovery, graph state, authoritative money, settlement, and payout retain their owners. |
| Shared authoring guidance | Gateway reference `b7f09173f7d6178327ed4797a86166ede7559ad1` (registered v3.5.2); website checkout `5f67e1c5c1bc284fb4ec3e226f8d82f3313ef679` (observed v3.6.0) | The website owns PRD/TAD/ADR authoring. The website revision is not yet the registered Gateway input; its active/archive output pair is proposed, not an adopted validator contract. |
| Possible test destination | No agentic-testing checkout exists in the local workspace | Destination and owner are unverified; no test or runtime move is proposed. |

The pinned fleet registry contains 16 repository rows. A top-level local workspace scan on 2026-12-17 found 20 direct package-pin manifests and 11 direct `node_modules/agentic-os` paths: ten physical directories and one Canvas symlink to the canonical checkout. Four local manifests are not active rows in that pinned registry. These observations are not a fleet receipt; classify owners and exact imports before changing any pin.

The initial source package at `1853f17` contains 891 tracked files and measured 816 archive entries, 2,767,906 packed bytes, and 10,844,813 unpacked bytes. A refreshed `npm pack --dry-run --ignore-scripts --json` on 2026-12-17 at AOS main `ac8d0a9badb09713f121813d896757fbb42634dd` measured 816 entries, 2,755,438 packed bytes, and 10,806,066 unpacked bytes. The local install snapshot is:

| Consumer repository | Exact lockfile pin | `du -sk` KiB |
|---|---|---:|
| agentic-base | `f847f8173c046a93a2eb07c63a4dd25da8016afc` | 12,528 |
| agentic-skills | `dbe90f8c3c761100b4a1a1fa7b18c405f15e6641` | 12,536 |
| huijoohwee.github.io | `bf32aa358cd7e41b9337d0c4550a0f1b596c1087` | 12,552 |
| agentic-graph | `dbb30da22295f3ce99e1699c774a472a8cf5c492` | 12,552 |
| agentic-gateway | `f847f8173c046a93a2eb07c63a4dd25da8016afc` | 12,528 |
| singabldr | `0e07d01664df51240bcc018893af18fa19a8dea4` | 13,104 |
| agentic-database | `a48fdadae946041e52c8b79329814ade083c4af2` | 12,348 |
| joohwee | `b1c7ec9f31d66d5fe0514c49bdc82a7b179b675e` | 11,248 |
| agentic-commerce-os | `f847f8173c046a93a2eb07c63a4dd25da8016afc` | 12,528 |
| agentic-design-system | `f847f8173c046a93a2eb07c63a4dd25da8016afc` | 12,528 |
| agentic-canvas-os | `24622c839d24af4ba5ca7b0aad6b28a8920aff05`; symlink to canonical checkout | excluded |

The ten physical directories sum to 124,452 KiB (about 121.5 MiB) across seven exact pins. `du -sk` reports directory usage; filesystem deduplication and bytes actually reclaimable were not measured. The Canvas lockfile records pin `24622c839d24af4ba5ca7b0aad6b28a8920aff05`, but its local `node_modules/agentic-os` path is a symlink to the canonical AOS checkout, not an installation of that locked pin; exclude it from the physical package total. These observations do not show that any file or install is unused. Export count does not mean every export is loaded at runtime, and exact pins provide per-repository reproducibility.

### Existing invariant owners

Each row names the tool that already guarantees part of the invariant and the residual the harness still enforces. A KEEP verdict needs an MH-G1 fixture; until then it is a hypothesis. The audit table (2026-12-18, agentic-os `616d147a`) is the source of verdicts.

| ID | Invariant | Existing tool guarantee | Harness residual and verdict |
|---|---|---|---|
| MH-N1 | Work stays in an isolated lane and declared paths | `git worktree` creates the checkout and does not make write scopes disjoint | KEEP the `--write` scope reservation; checkout creation is MOVE-TO-TOOL. Hook bypass (`--no-verify`) is a known limit; the remote ruleset is the backstop |
| MH-N2 | Checks and approvals apply to the exact candidate; protected branch takes changes only by reviewed PR | Host rulesets, required checks, and merge queue | MOVE-TO-TOOL: a read-only `doctor` diffs the live ruleset against the profile. KEEP exact-candidate binding only where the host cannot (stale evidence after a new commit) |
| MH-N3 | Evaluator differs from implementer | Host required approvals work for teams; the model provider cannot attest authorship | KEEP: report the actual reviewer identity and never infer independence; a shared local account cannot prove distinct people |
| MH-N4 | Missing, unknown, or stale evidence blocks; each effect has authority and its own receipt | Environment reviewers cover merge and deploy, not local cleanup or retire | KEEP the receipt shape and typed refusal; locally valid is never sufficient |
| MH-N5 | Cleanup requires exact integration proof and preserves recovery state | Git `branch -d` refuses unmerged; `update-ref -d <ref> <old>` is compare-and-delete; squash merge drops ancestry | KEEP exact-tree proof per changed path and quarantine of dirty worktrees; branch mechanics are MOVE-TO-TOOL. Human authorization of retirement stays |
| MH-N6 | Spend is USD 0 and verified before an effect | Provider billing caps and quotas | MOVE-TO-TOOL: the provider enforces the cap. The harness keeps the `actual` or `null` record and refusal on unknown cost |
| MH-N7 | Clone-common trust anchor; human review above a risk threshold | None (Git has no notion of which clone supplies policy) | KEEP |
| MH-N8 | Consumer pin bump is a fast-forward of the owner's main | Package-manager lock integrity covers archive bytes; Git covers ancestry | KEEP only the two checks split between them: lock entry equals the pinned commit, and the pin is a descendant |
| MH-N9 | Sandbox containment of agent code | OS sandbox and container runtime | MOVE-TO-TOOL; declare and verify, do not re-implement |

Status view: the existing agentic-graph Agent Mission dashboard reads `agentic-os/workflow-observation-input/v1` workflow manifests. Reuse it; this record proposes no new UI, store, or observer.

### Package and module disposition

| Surface | Decision for this increment | Admission evidence before a future change |
|---|---|---|
| Installed package copies | Triage exact owner, pin, path type, and directory bytes before considering removal or package reduction | A read-only per-consumer inventory; no shared mutable install or inferred reclaimable bytes |
| Lifecycle state, guards, records, and cleanup proof | Keep with the current owner | Existing affected checks and unchanged receipts |
| Local and hosted provider adapters | Keep in the current package; load or invoke only on their declared trigger | Consumer import map and provider conformance fixtures |
| Agent runtime under `runtime/` | Keep in place; the agentic-canvas-os consumer documents this runtime owner | Named destination, two independent consumers, owner-approved migration, and exact pin plan |
| Tests, benchmarks, and fixtures | Keep with current owner | Prove the destination can run the checks without creating a second check owner |
| Skills, guides, and product/domain assets | Keep until a path-level owner and reader map exists | References, code/test imports, consumers, and accepting owner |
| Public exports and package `files` | No change in this increment | Exact import graph, smaller dry-run archive, and all active consumer checks |

Do not classify a file as dead because it was not opened in one ablation run, because it adds lines, or because a name suggests a separate repository. No repository named `agentic-testing` is confirmed locally. Package splits and source moves remain deferred.

### Architecture and failure behavior

Keep one source repository and one package while the evidence is gathered. Triage installed storage first: distinguish package directories from symlinks, caches, and unrelated workspace data, and record exact owner, lock pin, and per-path bytes without deleting or rewriting anything. The current `du -sk` sum is not proof of reclaimable physical bytes. A smaller package candidate is lower priority and proceeds only if the triage attributes a material, realizable saving to package content. Measure packed, unpacked, and installed bytes at exact consumer pins; a smaller upstream archive does not save the current installs until consumers separately adopt its exact pin. It does not move code or add an adapter. Existing subpath imports stay exact and owner-bound.

For each candidate invariant, compare a violating fixture against (1) the named baseline controls and (2) the current harness. Record the exact host profile, candidate head, expected result, actual result, and check. Report five independent rows (MH-N1 to MH-N5); MH-N6 to MH-N9 are audit verdicts and need no differentiation claim. The draft 3-of-5 threshold is still a product-owner decision. If approved, only individually passing rows may remain as differentiation claims. If fewer than three pass, stop the core-cut proposal and retain current behavior.

Unknown consumer use, missing fixture input, host unavailability, or drift blocks the dependent decision. A local-only result does not prove hosted-provider parity. No new controller, background observer, database, model, paid service, or runtime dependency is proposed.

### Resource and security budgets

- Runtime dependencies: 0; new runtime modules: 0; model calls: 0; spend cap: USD 0.
- `guides/SYSTEM-PROMPT-RUNTIME.md` is 1,000 bytes against the 1,000-byte prompt limit. `docs/adlc-runtime-rules.md` is on demand and must not count toward the prompt; do not raise the cap to 4,096 bytes.
- Storage triage: at most 30 active minutes, read-only, and USD 0. Later evidence slices remain at most 90 active minutes, three alignment cycles, and one package-surface candidate each. Stop on drift or incomplete ownership.
- This file remains below 600 lines and 64 KiB. No code chunk or dependency changes are included.
- Local identity records do not authenticate a distinct human. Hosted authority, integration, cleanup, deployment, and rollback each retain their existing owner and receipt.

## ADR

### MH-A1 — Triage installed storage before package pruning

**Status:** Proposed. **Decision:** first produce a read-only inventory of exact consumers, installed paths, lock pins, and directory bytes. Retain the distribution unless that inventory shows package content is a material, realizable storage cost and an exact-pin adoption path exists. **Existing tool:** the package manager owns installs and lock integrity. **Alternative:** delete package files or installs from line counts, export counts, or summed `du` output. **Reason rejected:** these measures do not establish reachability, ownership, unused content, or reclaimable bytes; an upstream package cut alone does not update consumer installs. **Revisit:** after MH-V9, the consumer map, and MH-G1.

### MH-A2 — Keep lifecycle semantics with their current owner

**Status:** Proposed. **Existing tool:** Git and the host own history and merge control. **Decision:** this companion does not replace the governing pipeline PRD/TAD/ADR or duplicate its lifecycle rules. **Alternative:** create a separate controller or runtime repository. **Reason rejected:** the current owner already holds the lifecycle state machine and the known Canvas consumer points to the OS runtime. **Revisit:** only with a named destination and owner-approved migration.

### MH-A3 — Retain exact consumer pins

**Status:** Proposed. **Existing tool:** the package manager lockfile. **Decision:** do not update or collapse consumer pins in this scope. **Alternative:** share one mutable package folder across repositories. **Reason rejected:** each repository pins an exact revision; a shared mutable install would remove that isolation. **Revisit:** only after the fleet owner publishes a tested pin transition.

### MH-A4 — Keep the existing prompt budget

**Status:** Proposed. **Existing tool:** none measures what a model loads at session start, so the cap is KEEP. **Decision:** retain the 1,000-byte prompt contract and load extra guidance on demand. **Alternative:** raise the cap to 4,096 bytes. **Reason rejected:** the proposal adds no evidence and miscounts on-demand runtime rules. **Revisit:** only through the prompt-budget owner with a measured need.

### MH-A5 — Enforce only invariants no existing tool guarantees

**Status:** Proposed. **Decision:** apply the LEAN-AUDIT invariant-only test to every requirement. Where Git, the host, the provider, the OS sandbox, or the package manager guarantees a rule, the harness declares it and reads it back; it adds enforcement only for a reproduced failure that tool cannot catch. Security, authority, recovery, and human-review safeguards stay, and the USD 0 cap stays verified before an effect. **Alternative:** keep re-implementing tool guarantees locally. **Reason rejected:** each copy adds code and conflicts without adding a guarantee. **Revisit:** when a fixture shows a tool guarantee fails.

### MH-A6 — Larger reductions are proposed, not executed

**Status:** Proposed; MVP-later. **Decision:** record, without acting, the audit's ranked moves: delete three byte-identical skill copies and move seven domain skills to agentic-skills; move the guideline-conformance audit engine out of this package; split `runtime/` into its own package; replace the hard source-line cap with a report; collapse four near-identical authority workflows. **Alternative:** execute them here. **Reason rejected:** each changes exports or consumer pins and needs a destination owner, consumer counts (unmeasured), and its own lane. **Revisit:** after MH-V9 and MH-G1, one move per lane.

## MVP

The 0.3.2 MVP is an evidence-gathering slice, not a new harness implementation:

1. Run the read-only storage triage: classify the 20 direct manifest pins and 11 observed install paths by owner, exact SHA, physical-directory or symlink type, and directory bytes. Do not delete installs or change pins. Stop package pruning if package bytes are not a material, realizable source of savings.
2. Reconcile all 16 active fleet rows with exact package pins and actual imports; classify the four extra local manifests without changing them.
3. Record one named host baseline and one fixture for each of MH-N1 to MH-N5. Keep an unknown result as unknown.
4. If MH-G1 passes and storage triage supports the cut, prepare one candidate that narrows package contents without moving files. Compare exact packed, unpacked, and per-pin installed bytes, and run existing required checks for every affected consumer.
5. Admit a package change only when the candidate is smaller, every required import resolves, the consumer pin path is explicit, and no existing check result changes. Count savings as projected until the exact pin changes are separately authorized and installed.
6. For each retained invariant, make the MH-G1 fixture also record whether the named tool already refuses the violation; a refusing tool turns that row into MOVE-TO-TOOL.
7. Keep the current behavior if the gate fails, the inventory is incomplete, or realizable savings do not justify added migration and maintenance.

The named MH-V checks do not currently exist under those names. No test result or implementation status is claimed by this plan.

## GTM

### Offer, alternative, and demand

The proposed offer remains a free, FOSS, local-first lifecycle package with exact Git revisions and no model requirement. The comparison is the adopter’s own Git hooks, host protections, and CI configuration; their gap is a hypothesis to test, not a blanket claim about all providers. No paid plan, add-on, overage, public registry release, or sales motion is proposed.

The only evidenced user is the maintainer. There is no recorded outside adopter, buyer interview, willingness-to-pay evidence, revenue, or collected dollar. Do not contact potential adopters without separate authorization. One authorized volunteer can test first-change effort after the package and its publisher are ready.

### Economics and learning loop

| Item | Current observation | Limit |
|---|---|---|
| Repeated package storage | 124,452 KiB by `du -sk` across ten physical directories, seven exact pins; Canvas is a symlink | Local workspace only; directory usage, not reclaimable bytes |
| Packed and unpacked package | 2,755,438 / 10,806,066 bytes at AOS main `ac8d0a9` on 2026-12-17 | Dry-run measurement, not a performance benchmark or installed-size saving |
| Realizable storage reduction | Unknown | Confirm exact consumer pin adoption and per-pin installed bytes before claiming savings |
| Build and support time | Unmeasured | Record active time per evidence slice |
| Runtime dependency and model cost | Zero runtime dependencies; this plan makes no model call | Actual total ownership cost remains unknown |
| Revenue, conversion, retention, ROI | No evidence | Remain unvalidated; no commercial claim |

**Continue** only if the storage triage and owner map are complete, each retained invariant has individual evidence, and a candidate yields measured, realizable package savings without consumer regressions. **Stop** if package content is not the material storage cost, ordinary controls already cover the proposed gap, import ownership remains unknown, or migration and maintenance cost exceeds the verified reduction. Record actual time and results; do not report assumed savings.

## Coverage record

| ID | Domain | Disposition | Evidence or gap; owner and next check |
|---|---|---|---|
| C01 | Purpose, customer, pain | covered | Internal repeated bytes measured; outside pain unvalidated. Product owner; MH-H3. |
| C02 | Market and timing | deferred | No market sizing or external segment evidence. GTM owner; after an authorized adopter. |
| C03 | Offer and alternatives | covered | Current package, manual host controls, and storage triage before any package trimming are compared; differentiation open. Product owner; MH-V9 and MH-G1. |
| C04 | Product and experience | covered | CLI/package path and proposed first-change target stated; usability untested. Product owner; MH-V7. |
| C05 | Architecture and data | covered | Current lifecycle/runtime/domain owners and no-move boundary recorded. Architecture owner; MH-V6. |
| C06 | Quality, security, and AI | covered | Fail-closed boundaries, no model calls, and same-account limit stated. ADLC owner; fixture results. |
| C07 | Decisions and tradeoffs | covered | Four proposed ADRs include alternatives and revisit conditions. Product owner; resolve MH-Q1. |
| C08 | Smallest validated slice | covered | Read-only storage triage precedes the evidence-only package gate; no VCC has passed. Product owner; MH-V9 and MH-G1. |
| C09 | Acquisition through retention | deferred | No channel, retention, or outreach evidence. GTM owner; after authorized pilot. |
| C10 | Business operations | deferred | Support capacity and incident process unmeasured. Operations owner; after repeated use. |
| C11 | Organization and obligations | deferred | Registry name/publisher and jurisdictional review not checked. Product owner; before publication. |
| C12 | Financial viability | deferred | Build cost, savings, and ROI not measured. Finance owner; after package comparison. |
| C13 | Capital and milestones | deferred | No funding case for a free internal-first package. Product owner; if demand changes. |
| C14 | ADLC execution | covered | One path, lane, $0 cap, checks, and separate release authority stated. ADLC owner; current lane evidence. |
| C15 | Audience projections | not applicable | No investor or public-audience projection is requested. Reassess at audience handoff. |
| C16 | Learning and next increment | covered | G1 stop rule and next evidence slice recorded. Product owner; at each phase exit. |

Counts: 16/16 dispositioned; 9/15 applicable covered; 6 deferred; 1 not applicable. These are coverage decisions, not readiness or demand proof.

## Open questions and risks

| ID | Question or risk | Owner | Next check |
|---|---|---|---|
| MH-Q1 | Confirm the companion join while the parent frontmatter is 1.4.59 and its identity section states 1.4.58 | Pipeline owner | Resolve at the parent; this page does not choose a replacement revision |
| MH-Q2 | Approve or reject the proposed 3-of-5 threshold and name the host baseline | Product owner | Before building MH-G1 fixtures |
| MH-Q3 | Classify direct pins outside the 16-row active fleet registry | Fleet owner | Read exact repository manifests and status; make no wildcard change |
| MH-Q4 | Specify an authenticated actor identity source beyond local configured names | Architecture owner | Before claiming human role separation |
| MH-Q5 | Name an accepting repository for any future runtime or test move | Product owner | No move until destination and consumer owners accept |
| MH-Q6 | Confirm package publisher and public registry status | Release owner | Before any publication; no registry state is claimed here |
| MH-Q7 | Do the installed directory bytes represent meaningful reclaimable storage after exact pin adoption? | Fleet and package owners | Repeat the read-only inventory and clean-install comparison before any package cut; do not delete installs |
| MH-Q8 | Approve, reorder, or reject the proposed moves in MH-A6 and name each destination | Product and package owners | One move per later lane; none now |

Primary risk is breaking a consumer by removing an export or file that its exact revision uses. Mitigate with import mapping, exact source pins, and existing owner checks before any package mutation. Do not mistake summed directory usage for reclaimable storage, or count package savings before exact consumers adopt the candidate pin. Other risks are treating an ablation as proof of quality, confusing local disk use with total fleet cost, and claiming provider parity from one host. All remain explicit unknowns.
