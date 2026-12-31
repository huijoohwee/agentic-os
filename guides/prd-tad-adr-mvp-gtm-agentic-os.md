---
title: "Lean Git-native agentic harness: invariants only, ship what consumers run"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.6.0"
revision: "0.6.0"
date: "2026-12-31"
lang: "en-US"
frontmatter_contract: "required"
owner: "ADLC pipeline architecture"
continuity_id: "MINIMAL-HARNESS-001"
prd_revision: "0.6.0"
tad_revision: "0.6.0"
adr_revision: "0.6.0"
mvp_revision: "0.6.0"
gtm_revision: "0.6.0"
local_rung: "spec-complete"
delivered_rung: "undocumented"
lifecycle_status: "proposed"
demand_status: "unvalidated"
lane: "authoring"
universal_scope: false
load_policy: "on-demand"
supersedes: "ADOPTABLE-PIPELINE-001@0.2.1"
guideline_revision: "3.5.2"
guideline_source: "https://github.com/huijoohwee/agentic-gateway/blob/5f8f557393ff5dec011bfd207c4b7f96df17ceab/references/README.md#guidelineprd-tad-adr-mvp-gtm"
source_docs:
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:README.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:package.json"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:.gitattributes"
  - "agentic-os@4f8c63eed16184541a5c1793e8615f95f5e88e44:server.json"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:guides/PRD-TAD-ADR-MVP-GTM.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:guides/TECH-STACK.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:guides/LEAN-AUDIT.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:guides/COSTS.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:guides/SYSTEM-PROMPT-RUNTIME.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:docs/adlc-runtime-rules.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:docs/BUDGETS.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:docs/LANE.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:docs/GOVERNANCE.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:docs/EVIDENCE.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:docs/LIFECYCLE-COMPLETION.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:docs/RELEASE-WORKFLOW.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:guides/FORK.md"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:catalog/fleet-ownership.json"
  - "agentic-os@444f3dd758f05b10812f9f718c14a56e7cfc5b3e:audit/INSTRUCTION-ABLATION-RESULTS.md"
  - "agentic-os@9fd879ae28a2896d4acc9cd3f2a33e83d47faec1:.github/workflows/ci.yml"
  - "agentic-os@9fd879ae28a2896d4acc9cd3f2a33e83d47faec1:test/impact-contracts.json"
  - "https://github.com/huijoohwee/agentic-gateway/blob/5f8f557393ff5dec011bfd207c4b7f96df17ceab/references/README.md#guidelineprd-tad-adr-mvp-gtm"
  - "81rv10@7d2458c35cd664a122983b1857949684328ad5b9:package-lock.json"
  - "GameXR@33c4572e45f16361a43e7ab22457ee844f1a4049:package-lock.json"
  - "agentic-base@8cc35e690fc9af89c6d1e09aa63b5921ad14e5bb:package-lock.json"
  - "agentic-canvas-os@c49de34d3deee7ffe76c71e3dbb0f38caa0163d0:package-lock.json"
  - "agentic-commerce-os@2bbf12aaf350cecfb738706e55b16b89b18469a8:package-lock.json"
  - "agentic-data@40dbe6d5425707e578cad7135c81a4150f2ae755:package-lock.json"
  - "agentic-database@a96c8a5baf78f8023bd45b8e5180cd55ef8c43d8:package-lock.json"
  - "agentic-design-system@5375ce56b92aa132a9a6ee1569ff9ef49ba50d3e:package-lock.json"
  - "agentic-gateway@5f8f557393ff5dec011bfd207c4b7f96df17ceab:package-lock.json"
  - "agentic-geo@bb090ea2d0cf0efc7a7bb20872dad98f45c9d825:package-lock.json"
  - "agentic-graph@29aebbbd34504bbc7b967c4d336d92d6a4ef8a78:package-lock.json"
  - "agentic-sheets@1be4fe37b720c01a3b4ee26f5b9fc792073e5ef9:package-lock.json"
  - "agentic-skills@f02e0fc93430ea30585aa50bd0f2a0a73353a01b:package-lock.json"
  - "agentic-trading-platform@b55dd9a2af8169ac36efea87fda7278de29ce5a8:package-lock.json"
  - "huijoohwee@7bca46a25fb6688c4794be2ccbac09ed32462838:package-lock.json"
  - "huijoohwee.github.io@f1816974982643651a5dea2873e39fa6aba6a724:package-lock.json"
  - "joohwee@4edb0e8e7afa1fbfc979cd1caadc0a5c1bd3a012:package-lock.json"
  - "msme-launch@29ede493239df87a1f09a707aa91a37fc15bbfab:package-lock.json"
  - "singabldr@b411941da0a25865c84bad491df193592cb9f873:package-lock.json"
---

# Lean Git-native agentic harness: invariants only, ship what consumers run

This joined record replaces `ADOPTABLE-PIPELINE-001@0.2.1` with a narrower question: what package content can be removed or delivered more economically without weakening lifecycle guarantees? The first cut is done. Since 2026-12-26 the package no longer ships its own tests, each install is about a third smaller, and 17 registered consumers run that version. Two questions stay open: which invariants the harness adds beyond ordinary Git and host controls, and whether anyone outside this fleet wants them. No external demand, runtime speedup or unused-module claim is made.

**Invariant-only rule.** The harness is lean, Git-native, provider-agnostic, and interoperable. It enforces only what no existing tool reliably guarantees. For each requirement and decision below, the existing tool (Git, host rulesets and required checks, the model provider, the OS sandbox, or the package manager) is named. The harness declares and reads that guarantee and does not re-implement it. New enforcement needs a reproduced failure that the tool cannot catch. [LEAN-AUDIT](https://github.com/huijoohwee/agentic-os/blob/main/guides/LEAN-AUDIT.md) owns the test and the one KEEP list; this record does not restate that list.

## Decision record

| Rank | Outcome | Evidence and bound | State on 2026-12-29 |
|---|---|---|---|
| 1 | Triage installed package storage | Read-only inventory of pins, install paths and `du -sk`; no deletes or pin changes | **Done.** 19 physical installs, 158,832 KiB, two pins, no symlinks |
| 2 | Ship a smaller package | Every active consumer import resolves, required checks stay green, zero runtime dependencies, savings counted only after pin adoption | **Done for test files.** [PR 1072](https://github.com/huijoohwee/agentic-os/pull/1072) and [PR 1073](https://github.com/huijoohwee/agentic-os/pull/1073); no lifecycle code was cut |
| 3 | Reconcile consumers with exports | Classify every manifest and named import; at most 90 active minutes; $0 | **Partly done.** 109 of 177 subpath exports are named by a consumer; Markdown references and direct file paths are not reconciled |
| 4 | Fix the public package identity | No committed manifest here names a registry package this project does not control | **Done 2026-12-29** ([PR 1106](https://github.com/huijoohwee/agentic-os/pull/1106)). A publishable name is still to be chosen |
| 5 | Test whether each invariant adds a gap | One violating fixture per invariant against a named host baseline and the current harness; no core cut before the gate | **Open.** The 3-of-5 threshold and the baseline still need owner approval |
| 6 | Observe one outside adopter | One volunteer integrates a first change unaided, then a second within seven days; target at most 5 commands and 10 minutes | **Open.** Needs an authorized volunteer; otherwise the product stays internal |
| 7 | Make CI faster and more complete | Causes measured on this repository's own runs; no test removed, retried or given more time; $0 | **Implemented 2026-12-31** (MH-R14 to MH-R19). The live saving is still to be measured |

The thresholds for ranks 5 and 6 are proposals, not completed tests. The 3-of-5 threshold can retain only invariants that individually pass; it cannot justify retaining a failing row.

## Scope and precedence

This is a scoped product and package-distribution companion. The current pipeline PRD/TAD/ADR remains the lifecycle, evidence, release, and runtime source of truth. Its frontmatter at the inspected revision is 1.4.59; its identity section still names pipeline continuity 1.4.58. This record consumes those owner bytes and changes no pipeline transition. `TECH-STACK.md` owns repository composition and topology. A conflict is resolved at those owners.

This increment refreshes measurements, records what has shipped since 0.3.4 and corrects decisions that later work overtook. It changes no runtime, export, pin or package file. Every source move still requires an exact path inventory, an accepting destination owner, consumer impact evidence and a separate admitted lane.

The registered Gateway reference resolves to guideline 3.5.2. The website checkout `f1816974982643651a5dea2873e39fa6aba6a724` publishes 3.6.0, which Gateway has not registered; reconcile that pin before relying on 3.6.0-specific requirements.

## PRD

### Problem and intended user

Nineteen local repositories install the same lifecycle package. Pins used to drift across seven revisions, and each copy carried this repository's own tests, which about ten consumers also ran through `evals`. Automated pin updates and the test cut address both. A maintainer still needs to know which exports are required before narrowing the package further. Outside users have not validated this pain, and no willingness to pay is claimed.

| User | Job | Evidence state |
|---|---|---|
| Solo maintainer | Keep parallel agent changes bounded, reviewable, and recoverable | Current product use is evidenced; external demand is unvalidated |
| Consumer repository owner | Install an exact lifecycle revision without losing required imports or checks | Current owner contracts and pins are observable; replacement behavior is untested |
| Reviewer | Judge the exact candidate without confusing source checks, provider state, or delivery | Existing lifecycle contract; no new authority is proposed |

### Pain-to-feature mapping

| Pain | Evidence | Proposed response | Status |
|---|---|---|---|
| Repeated package bytes across local repositories | The ten installs measured on 2026-12-17 fell from 124,452 to 83,596 KiB (33%) after pin adoption | Exclude files that consumers do not run | Delivered for tests; buyer pain unvalidated |
| Consumer pins drift apart | Seven pins across ten installs on 2026-12-17; all 17 registered consumers shared one at the 2026-12-29 snapshot | Advance pins through protected pull requests from the owner's `main` | Delivered |
| Broad package export surface | 178 exports, down from 197; 64 are named only by Canvas, whose production Worker is retired | Map each export to an owner, import, check and package file before removal | Count verified; redundancy unproven |
| Instructions may load more text than a task needs | One ablation task opened 23 of 148 inventoried Markdown files; all nine diffs were empty and scored 0/10 | Keep optional guides on demand; use the existing prompt budget | Supports no quality claim or module deletion |
| Changes wait on CI, some of them many times | The median wait was 309 s in 59 pull request runs from 2026-12-28 to 2026-12-31, 94% of it in one test step. On 2026-12-17 one change needed 16 rounds, because each run stopped at its first failure | Select tests by what they really use, report every failure at once, and measure from run history | Implemented; live saving unmeasured |
| Default Git and host controls may leave a guarantee gap | Not compared by a bound fixture in this revision | Test each invariant independently before claiming differentiation | Hypothesis |

### Hypotheses and differentiation gate

| ID | Hypothesis | Test and proposed threshold | State |
|---|---|---|---|
| MH-H0 | At least three of the first five invariants are not provided by the named baseline but are enforced by the current harness | MH-G1, before any cut to lifecycle code | Unvalidated |
| MH-H1 | An outside builder can integrate a first change unaided | One volunteer; at most 5 commands and 10 minutes | Unvalidated |
| MH-H2 | The first use leads to a repeat change | One additional integration within 7 days | Unvalidated |
| MH-H3 | An outside builder wants these guarantees | Offer the current documented path to three builders; one volunteer is the threshold | Unvalidated; outreach needs separate authorization |
| MH-H4 | An adopter would pay for setup or support | Ask after repeat use; require an explicit signal | Unvalidated; monetization deferred |

**MH-G1.** For each of MH-N1 to MH-N5, run one violating fixture against a named baseline and the current harness, binding both results to the exact fixture and candidate. Pass only when at least three rows individually show that the baseline permits the violation and the harness refuses it. Only those passing rows may be claimed as differentiated. Fewer than three means stop the core-cut proposal and retain the current package. The host, fixture names, and 3-of-5 threshold still need owner approval; no G1 result or executable check exists.

### User stories and verifiable conditions

These conditions define evidence. Only MH-V6 and MH-V9 have a recorded observation, given in their rows; no automated check exists under these names.

| ID | Requirement | Verifiable condition |
|---|---|---|
| MH-V1 | Confine writes to the declared lane and paths (Git alone does not scope writes) | A violating path is refused by the harness even when a local hook is bypassed |
| MH-V2 | Bind checks and approval to the exact candidate (host required checks are the baseline) | A new commit makes prior evidence stale and integration is refused; where the host already refuses, record MOVE-TO-TOOL |
| MH-V3 | Keep evaluator and implementer roles distinct | An evaluator matching the author is refused; the limit of same-account assertions is stated |
| MH-V4 | Fail closed on absent, stale, or unknown evidence | Each unknown observation yields a typed refusal |
| MH-V5 | Retire only after exact integration proof (Git ancestry fails after squash) | Merge, squash, and rebase cases require content proof before cleanup |
| MH-V6 | Reduce delivered bytes without breaking consumers | Fewer delivered bytes; active consumer imports and required checks resolve. **Observed for the test cut:** the archive fell from 840 to 566 files when it landed, and 17 consumers merged the later pin through protected pull requests. GameXR's run on `main` afterwards failed because no hosted Mac runner was available |
| MH-V7 | Make adoption low effort | A volunteer integrates one change in at most 5 commands and 10 minutes; no result exists |
| MH-V8 | Load only admitted core modules by default | An import-closure check identifies optional modules; no 12-export ceiling is accepted without consumer evidence |
| MH-V9 | Triage installed storage before a package change | A read-only inventory binds each direct manifest and observed install path to its owner, exact lock pin, path type, and directory bytes; it distinguishes directory usage from reclaimable bytes. **Observed 2026-12-29** in the snapshot below |

### Success measures

| Measure | Baseline | Target | State |
|---|---|---|---|
| Delivered Git archive | 840 files, 11.89 MB before the test cut | Smaller, with owner checks unchanged | **Met:** 572 files, 7.80 MB uncompressed at `444f3dd7` |
| Installed directory per consumer | 12,445 KiB mean across ten installs on 2026-12-17 | Smaller after pin adoption | **Met:** 8,360 KiB |
| Distinct pins across registered consumers | Seven across ten installs on 2026-12-17 | One | **Met** at the 2026-12-29 snapshot; pins differ briefly while a new one rolls out |
| Export paths | 197 at `1853f17` | Derive from imports and owner contracts | 178; no target count accepted |
| Runtime dependencies | 0 | 0 | Current package manifest |
| CI test time per merged change | 245 s at the median; 813 minutes for the 226 merges from 2026-12-17 to 2026-12-31 | Shorter, with no suite left out that uses the change | 30 s and 380 minutes when the same merges are replayed. Live runs must confirm it |
| Suites that read a file which would not have selected them | 117 of 223 | 0 | **Met** for 228 suites in this revision's audit; checked weekly. 15 more copy or scan the repository, so their inputs are declared by hand |
| Model calls and spend | No model call or spend is part of this package change | 0 calls; USD 0 | Budget, not observed operating-cost evidence |
| Outside adopters / payer | 0 recorded / none evidenced | One volunteer; payment remains out of scope | Demand unvalidated |

## TAD

### Reference implementation grounding

| Owner surface | Inspected revision | Current responsibility and boundary |
|---|---|---|
| agentic-os | `444f3dd758f05b10812f9f718c14a56e7cfc5b3e` | Owns the ADLC lifecycle, provider-neutral records, package and shared agent runtime. The package has 178 exports, seven commands and no runtime dependencies. |
| agentic-canvas-os | `c49de34d3deee7ffe76c71e3dbb0f38caa0163d0` | Owns a read-only observability workspace and compatibility exports. It names 91 OS exports; its production Worker was removed on 2026-09-16. |
| agentic-graph | `29aebbbd34504bbc7b967c4d336d92d6a4ef8a78` | Owns the Markdown graph, product state and the shared Pages release. It names 29 OS exports. |
| agentic-commerce-os | `2bbf12aaf350cecfb738706e55b16b89b18469a8` | Owns commerce coordination, the admission provider and its releases. It names 30 OS exports. |
| Shared authoring guidance | Gateway reference `5f8f557393ff5dec011bfd207c4b7f96df17ceab` (registered v3.5.2); website `f1816974982643651a5dea2873e39fa6aba6a724` (v3.6.0) | The website owns PRD/TAD/ADR authoring; 3.6.0 is not yet the registered Gateway input. |
| Possible test destination | No agentic-testing checkout exists in the local workspace | Destination and owner are unverified; no test or runtime move is proposed. |

The fleet registry has 18 repository rows: this owner and 17 consumers. A workspace scan on 2026-12-29 found 21 manifests that pin the package. All use an archive URL at a full commit plus lockfile integrity, and every lockfile matches its manifest.

| Exact pin | Consumers | KiB each (`du -sk`) |
|---|---|---:|
| `444f3dd758f05b10812f9f718c14a56e7cfc5b3e` | All 17 registered consumers | 8,360 |
| `aca315522725d1cc73a715b578c43c6b4e3d4680` | agentic-data, singabldr | 8,356 |
| `b2966d88f57abfec7f4f1c0211c9740526a98c67` | MiaoXYZ | not installed |
| `93e08e7fed9d641682949063246d0a0006878534` | agentic-design-system-private-archive (frozen) | not installed |

The 19 installs total 158,832 KiB. The ten repositories measured on 2026-12-17 now use 83,596 KiB instead of 124,452. `du -sk` reports directory usage; filesystem deduplication was not measured. The last four repositories have no active registry row.

**What consumers receive.** npm installs the Git archive, so `.gitattributes` `export-ignore` decides the contents. At `444f3dd7` that is 572 files, 7,802,880 bytes uncompressed. `npm pack` follows `package.json` `files` instead, which still lists `__tests__`: 761 entries, 10,453,630 bytes unpacked. A registry publication would therefore ship the tests again unless `files` changes.

**What consumers name.** A scan of tracked non-Markdown files at each consumer's `main` found 109 of 177 subpath exports named by at least one consumer. Of the 109 `./agents/*` and `./agent-docs/*` exports, 84 are named; 28 of those are named outside Canvas and the generated mirror, including 10 by both Commerce and Graph. The unnamed remainder is mostly skills, agent documents, dictionaries and planning modules, which hosts may load by path or by Markdown link. This is not proof that any export is unused.

### Existing invariant owners

Each row names the tool that already guarantees part of the invariant and the residual the harness still enforces. A KEEP verdict needs an MH-G1 fixture; until then it is a hypothesis. The audit table (2026-12-18, agentic-os `616d147a`) is the source of verdicts.

| ID | Invariant | Existing tool guarantee | Harness residual and verdict |
|---|---|---|---|
| MH-N1 | Work stays in an isolated lane and declared paths | `git worktree` creates the checkout and does not make write scopes disjoint | KEEP the `--write` scope reservation; checkout creation is MOVE-TO-TOOL. Hook bypass (`--no-verify`) is a known limit; the remote ruleset is the backstop |
| MH-N2 | Checks and approvals apply to the exact candidate; protected branch takes changes only by reviewed PR | Host rulesets, required checks, and merge queue | MOVE-TO-TOOL: a read-only `doctor` diffs the live ruleset against the profile. KEEP exact-candidate binding only where the host cannot (stale evidence after a new commit) |
| MH-N3 | Evaluator differs from implementer | Host required approvals work for teams; the model provider cannot attest authorship | KEEP: report the actual reviewer identity and never infer independence. The README default lets a solo maintainer self-approve by turning on auto-merge, and this repository requires zero approvals, so the host does not enforce the separation here |
| MH-N4 | Missing, unknown, or stale evidence blocks; each effect has authority and its own receipt | Environment reviewers cover merge and deploy, not local cleanup or retire | KEEP the receipt shape and typed refusal; locally valid is never sufficient |
| MH-N5 | Cleanup requires exact integration proof and preserves recovery state | Git `branch -d` refuses unmerged; `update-ref -d <ref> <old>` is compare-and-delete; squash merge drops ancestry | KEEP exact-tree proof per changed path and quarantine of dirty worktrees. END removes rebuildable packages first, then the clean worktree with `git worktree remove`; branch mechanics are MOVE-TO-TOOL. Human authorization of retirement stays |
| MH-N6 | Spend is USD 0 and verified before an effect | Provider billing caps and quotas | MOVE-TO-TOOL: the provider enforces the cap. The harness keeps the `actual` or `null` record and refuses unknown cost. A metered plan qualifies only inside the [free allowance](./COSTS.md#free-allowance): every account meter at or below 50%. That margin lowers the risk of a bill; it is not a cap |
| MH-N7 | Clone-common trust anchor; human review above a risk threshold | None (Git has no notion of which clone supplies policy) | KEEP |
| MH-N8 | Consumer pin bump is a fast-forward of the owner's main | Package-manager lock integrity covers archive bytes; Git covers ancestry; host protection gates each pin pull request | KEEP only the two checks split between them: lock entry equals the pinned commit, and the pin is a descendant |
| MH-N9 | Sandbox containment of agent code | OS sandbox and container runtime | MOVE-TO-TOOL; declare and verify, do not re-implement |

Status view: the existing agentic-graph Agent Mission dashboard reads `agentic-os/workflow-observation-input/v1` workflow manifests. Reuse it; this record proposes no new UI, store, or observer.

### Package and module disposition

| Surface | Decision for this increment | Admission evidence before a future change |
|---|---|---|
| Installed package copies | Keep one exact install per consumer; the triage is complete | A new measurement that shows a material, realizable saving |
| Lifecycle state, guards, records, and cleanup proof | Keep with the current owner | Existing affected checks and unchanged receipts |
| Local and hosted provider adapters | Keep in the current package; load or invoke only on their declared trigger | Consumer import map and provider conformance fixtures |
| Agent runtime under `runtime/` | Keep in place; the agentic-canvas-os consumer documents this runtime owner | Named destination, two independent consumers, owner-approved migration, and exact pin plan |
| Tests, benchmarks, and fixtures | `__tests__` stays in source and out of the Git archive; `test/` still ships because consumers read its fixtures | A consumer import scan before excluding more |
| Skills, guides, and product/domain assets | Keep until a path-level owner and reader map exists | References, code/test imports, consumers, and accepting owner |
| Public exports | No change in this increment | Exact import graph, smaller archive, and all active consumer checks |
| Package `files` | Reconcile with the Git archive before any registry publication | `npm pack` and Git archive list the same intended content |

Do not classify a file as dead because it was not opened in one ablation run, because it adds lines, or because a name suggests a separate repository. No repository named `agentic-testing` is confirmed locally. Package splits and source moves remain deferred.

### Architecture and failure behavior

Keep one source repository and one package while the evidence is gathered. The Git archive is the delivery artifact, so measure candidates with `git archive` and per-consumer `du -sk`, not `npm pack` alone. A smaller archive saves nothing until a consumer adopts its exact pin; the pin publisher now proposes that adoption as a protected pull request per repository. Existing subpath imports stay exact and owner-bound.

For each candidate invariant, compare a violating fixture against (1) the named baseline controls and (2) the current harness. Record the exact host profile, candidate head, expected result, actual result, and check. Report five independent rows (MH-N1 to MH-N5); MH-N6 to MH-N9 are audit verdicts and need no differentiation claim. The draft 3-of-5 threshold is still a product-owner decision. If approved, only individually passing rows may remain as differentiation claims. If fewer than three pass, stop the core-cut proposal and retain current behavior.

Unknown consumer use, missing fixture input, host unavailability, or drift blocks the dependent decision. A local-only result does not prove hosted-provider parity. No new controller, background observer, database, model, paid service, or runtime dependency is proposed.

### Resource and security budgets

- Runtime dependencies: 0; new runtime modules: 0; model calls: 0; spend cap: USD 0.
- `guides/SYSTEM-PROMPT-RUNTIME.md` is 1,000 bytes against the 1,000-byte prompt limit. `docs/adlc-runtime-rules.md` is on demand and must not count toward the prompt; do not raise the cap to 4,096 bytes.
- Later evidence slices remain at most 90 active minutes, three alignment cycles, and one package-surface candidate each. Stop on drift or incomplete ownership.
- This file remains below 600 lines and 64 KiB. This revision changes the test selector, the test runner, one read-only command and four workflows. It adds no dependency, export or always-load byte.
- Local identity records do not authenticate a distinct human. Hosted authority, integration, cleanup, deployment, and rollback each retain their existing owner and receipt.

### Runtime findings and proposed increments, 2026-12-30

Read at `bb71395e0b12a5aca2cfebff42bb84e5504bac76`. *Run* means reproduced with a local script, *read* means confirmed in source, *audit* means reported by a source audit and not repeated. MH-R1, R2, R4, R7, R11, R12 and R13 are implemented by this revision or the lanes named in their rows, and take effect in each repository when that lane merges. Every other row needs approval and its own lane. No row adds a module, store, dashboard or dependency.

| ID | Finding | Smallest change in the existing owner | Evidence and state |
|---|---|---|---|
| MH-R1 | Several cost-record readers disagreed. An unknown cost was stored as USD 0, a paid amount in the output passed the free-only guard, and a stored pause without a cost could not resume | One reader and one total in `running-agent-contract.js`; unknown stays null | Run. **Implemented in this revision** |
| MH-R2 | The resume lease lasted 60 seconds, but the work may take 12 steps of 60 seconds, so an approved action ran twice. A failure after the approved step also handed the used approval back for a retry | Derive the lease from the step limits and refuse a shorter one; retire the pause once the resumed step has returned | Run, both paths. **Implemented** in lane `agent-step-limits`. A step that times out before it returns can still be retried, so its effect needs an execution receipt |
| MH-R3 | A history over its limit discards a completed answer and its token count, then locks the conversation | Record the cost first, give the limit its own reason and keep the last valid history | Run. Proposed |
| MH-R4 | A refused second call on a busy composed agent ended the first call. Two calls arriving together could both start, in the composed agent and, with a pause store, in the runner | Take the lock after the last wait and release only a lock that is held | Run. **Implemented**: composed agent in this revision, runner in lane `agent-step-limits` |
| MH-R5 | The CLI and MCP refuse the documented `run` query, trace, evaluate and compare | Add the four names in `agentic-os-argv.mjs` | Run. Proposed |
| MH-R6 | Blank provider prices count as 0 and ready, two functions price the same usage differently, and readiness shows a password placed in an address | One settings reader and one price function | Run for blank prices and the address; read for pricing. Proposed |
| MH-R7 | A step never saw what it had used or had left | Pass a frozen allowance to each step and to the model's input; limits stay outside the agent's control | Run. **Implemented** in lane `agent-step-limits`; the composed agent passes it on in this revision. Merged core measures 324,808 of 325,000 bytes |
| MH-R8 | `agent-workflow-graph.js` has no caller in six sibling repositories, passes a blocked agent on as success and can repeat a timed-out effect | Retire it (22,262 bytes) or repair both rules | Read for callers; audit for behaviour. Owner decision; the allowance fits without removing it |
| MH-R9 | Whether shorter instructions help depends on the model. The earlier ablation produced no edits, so it proves neither side | Compare two instruction sets per model with the existing cohorts, after MH-R5 | Read. Proposed |
| MH-R10 | The lifecycle skill asks for a plan edit END no longer needs, LAND prints the approval flag the release workflow says to ask for first, and agentic-graph starts lanes with plain Git | Correct each text at its owner | Read. The approval rule needs an owner decision |
| MH-R11 | agentic-graph recorded invented token counts, and USD 0 for a paid review without a price | Store null, count unreported runs beside the totals and hold later paid steps | Run. **Implemented** in agentic-graph lane `unreported-costs`. A gateway that reports no price now stops a live video run after its first paid batch. Land it after MH-R1 reaches agentic-graph's pin: with today's pin, a free model that reports no usage can pause but not resume |
| MH-R12 | The local documents server in agentic-graph answered any website | Reuse the host and origin checks exported by `agentic-os/mcp-http` | Run. **Implemented** in agentic-graph lane `local-docs-origin` |
| MH-R13 | agentic-canvas-os kept 22 full copies of runtime documents with a different status | Leave short pointers that keep only Canvas's own notes | Run. **Implemented** for 19 in agentic-canvas-os lane `runtime-doc-pointers`. Three stay: agentic-graph parses the live provider proof, and Canvas owns and tests the skill catalog and the agent-team invocation |

### CI findings, 2026-12-31

Measured at `9fd879ae28a2896d4acc9cd3f2a33e83d47faec1` from 600 CI runs of this repository (2026-12-17 to 2026-12-31), one week of runs in 19 repositories, and a trace of every file each suite read. All rows are implemented by this revision. [Pipeline history](./PIPELINE-WATCH.md#read-a-workflows-history) repeats the measurement; [Validation economy](./VALIDATION-ECONOMY-EXECUTION.md#affected-selection-and-complete-rounds-adlc-ci-001010) owns the mechanism.

| ID | Finding | Change in the existing owner | Evidence |
|---|---|---|---|
| MH-R14 | The test selector followed imports only in `.mjs` files. A change to `running-agent-contract.js` ran 21 suites while 110 load it; 104 code files had such a gap. For the same reason 17 of 28 suites could reuse an old local pass after a file they load had changed. One contract entry was lost because its key appeared twice | Follow `.js` and `.cjs`, declare computed reads, and compare the selection with real file reads every week | Run: file access times of all 238 suites in private clones |
| MH-R15 | The selector also ran far too much. A routine catalog update ran about 120 suites for five minutes; few of them use the file | Name the suites that use a few files which commands load on demand, treat path lists as data, and drop one accidental import of the test runner | Run: 226 merges replayed, 813 to 380 test minutes, full runs from 53 to 23, and no suite lost that uses a changed file |
| MH-R16 | A run stopped at its first failed suite, in alphabetical order. 15 of 23 follow-up failures were in suites that the previous round had selected but never started. In 10 of 69 failures a reuse check stopped the job before any suite ran | Finish the selected suites, also after a failed reuse check, print only what failed and list every failed suite last | Run: 69 failed runs read |
| MH-R17 | The fixtures of both publishing workflows ran in jobs that no rule required, so a broken one could merge | Make them ordinary suites of the required test job and remove both jobs | Read, then run |
| MH-R18 | Local checks could miss their nine-minute limit: in a lane, 79 Git calls ran around every suite, 17 for each of three workflow checks | One snapshot and one workflow check per suite, one Git read for the workflow settings, and the real Git instead of Apple's launcher | Run: 79 to 23 Git calls around a suite, 2.2 to 0.5 s on a busy Mac. START, LAND and END use the same read |
| MH-R19 | Nothing compared runs over time, so CI savings were estimated by hand | `agentic-os pipeline history` splits the wait, counts rounds, repeated passes and jobs without a machine, and tests a change before and after | Run on this repository, agentic-commerce-os, agentic-graph, GameXR and msme-launch |

## ADR

### MH-A1 — Triage installed storage before package pruning

**Status:** Accepted; triage complete 2026-12-29. **Decision:** measure exact consumers, installed paths, lock pins and directory bytes before cutting content, and count a saving only after the consumer adopts the pin. **Existing tool:** the package manager owns installs and lock integrity. **Alternative:** delete files from line counts, export counts, or summed `du` output. **Reason rejected:** these do not establish reachability, ownership or unused content. **Result:** package content was the cost, and excluding tests cut each install by about a third. **Revisit:** when another cut is proposed.

### MH-A2 — Keep lifecycle semantics with their current owner

**Status:** Proposed. **Existing tool:** Git and the host own history and merge control. **Decision:** this companion does not replace the governing pipeline PRD/TAD/ADR or duplicate its lifecycle rules. **Alternative:** create a separate controller or runtime repository. **Reason rejected:** the current owner already holds the lifecycle state machine and the known Canvas consumer points to the OS runtime. **Revisit:** only with a named destination and owner-approved migration.

### MH-A3 — Keep exact consumer pins and advance them automatically

**Status:** Accepted; implemented 2026-12-21 to 2026-12-25 ([PR 994](https://github.com/huijoohwee/agentic-os/pull/994), [PR 1001](https://github.com/huijoohwee/agentic-os/pull/1001)); once a day since 2026-12-30. **Existing tool:** the package manager lockfile and host branch protection. **Decision:** every consumer keeps its own full-commit pin. Once a day, or when started by hand, the owner's publisher proposes the next pin if shipped files changed, and each repository's required checks decide the merge. **Evidence:** a round after every merge cost more than the drift it removed. From 2026-12-26 to 2026-12-30, about 588 of 811 merged pull requests in this repository and its 17 enrolled consumers only moved this pin, and pin rounds took about 3,200 of 5,100 workflow minutes. **Alternative:** share one mutable package folder, bump pins by hand, or start a round after every merge. **Reason rejected:** a shared folder removes isolation; hand bumps left seven revisions in use; the evidence above. **Consequence:** a consumer can trail this `main` by a day or more, and a change it needs sooner takes a manual round. A round uses the newest revision with successful CI and keeps it while `main` moves, because a retry is a day away. It never moves a consumer back to an older one. A Sheets file that only copies this repository's command list no longer starts a catalog refresh, which would start the next round. **Revisit:** if consumers often need manual rounds.

### MH-A4 — Keep the existing prompt budget

**Status:** Proposed. **Existing tool:** none measures what a model loads at session start, so the cap is KEEP. **Decision:** retain the 1,000-byte prompt contract and load extra guidance on demand. **Alternative:** raise the cap to 4,096 bytes. **Reason rejected:** the proposal adds no evidence and miscounts on-demand runtime rules. **Revisit:** only through the prompt-budget owner with a measured need.

### MH-A5 — Enforce only invariants no existing tool guarantees

**Status:** Proposed. **Decision:** apply the LEAN-AUDIT invariant-only test to every requirement. Where Git, the host, the provider, the OS sandbox, or the package manager guarantees a rule, the harness declares it and reads it back; it adds enforcement only for a reproduced failure that tool cannot catch. Security, authority, recovery, and human-review safeguards stay, and the USD 0 cap stays verified before an effect. **Alternative:** keep re-implementing tool guarantees locally. **Reason rejected:** each copy adds code and conflicts without adding a guarantee. **Revisit:** when a fixture shows a tool guarantee fails.

### MH-A6 — Larger reductions move one lane at a time

**Status:** Partly overtaken; the rest is proposed. **Decision:** take one move per lane, each with a destination owner and consumer counts.

| Audit move | State on 2026-12-29 |
|---|---|
| Remove byte-identical skill copies; move domain skills to agentic-skills | Changed. agentic-skills owns `web-app`, `code-review`, `build-prd-core` and `build-prd-product`; this package ships digest-pinned copies so hosts can load them offline. Trading, ESP-IDF and Software Forensics remain here |
| Move the guideline-conformance audit engine out | Done 2026-12-19: `scripts/alignment-audit/` in `huijoohwee.github.io` ([PR 957](https://github.com/huijoohwee/agentic-os/pull/957)) |
| Split `runtime/` into its own package | Open. Commerce and Graph both import it, so the two-consumer condition is met; no destination is named |
| Replace the hard source-line cap with a report | Partly done 2026-12-18 for `src/` ([PR 950](https://github.com/huijoohwee/agentic-os/pull/950)); `bin/` and `runtime/` caps remain |
| Collapse four near-identical authority workflows | Open: `adlc-authority-{base,gamexr,graph,joohwee}.yml` |

**Reason not executed here:** each open move changes exports, workflows or consumer pins. **Revisit:** after MH-G1.

### MH-A7 — Ship only what consumers run

**Status:** Accepted; implemented 2026-12-26 ([PR 1071](https://github.com/huijoohwee/agentic-os/pull/1071), [PR 1072](https://github.com/huijoohwee/agentic-os/pull/1072), [PR 1073](https://github.com/huijoohwee/agentic-os/pull/1073)). **Existing tool:** Git `export-ignore`. **Decision:** keep owner tests and one internal plan in source and out of the archive. Consumer `evals` runs only checks that work from shipped files; `evals:source` runs the rest here. **Alternative:** a second package or a build step. **Reason rejected:** both add a release surface for the same result. **Sequence:** this landed before MH-G1, which earlier revisions placed ahead of any package cut; it removed test files only, and the gate still applies to lifecycle code. **Consequence:** a test-only commit no longer promotes a pin. PR 1073 reports that `stryfork` still imports the removed test exports and would fail if its pin moved. **Revisit:** when `package.json` `files` is reconciled for a registry release.

### MH-A8 — Name a registry package only when this project controls it

**Status:** Accepted; implemented 2026-12-29 ([PR 1106](https://github.com/huijoohwee/agentic-os/pull/1106)). **Observation:** npm `agentic-os` belongs to another publisher (0.0.2), while `server.json` told MCP hosts to install it. **Existing tool:** the registry decides who owns a name; Git cannot reserve one. **Decision:** the pinned Git archive is the only supported install, `server.json` declares no package, and a test keeps it that way. **Related owners:** MSME Launch removed its unregistered name ([PR 149](https://github.com/huijoohwee/msme-launch/pull/149)); Gateway adds its entry only after `npm publish` succeeds ([PR 239](https://github.com/huijoohwee/agentic-gateway/pull/239)). Commerce removed the unregistered name from its `agentic-msme-mcp` manifest ([PR 464](https://github.com/huijoohwee/agentic-commerce-os/pull/464)). **Alternative:** keep the entry and publish later. **Reason rejected:** a host that follows it would run someone else's package. **Revisit:** when the release owner chooses a name to publish under.

### MH-A9 — One cost record; unknown is never zero

**Status:** Accepted; implemented in this revision under the instruction to remove conflicting variants. **Decision:** the runtime contract owns reading and totalling a cost record. Adapters keep their own error codes and still refuse an unknown cost; free-only evaluation refuses it too. **Alternative:** keep per-adapter copies. **Reason rejected:** they disagreed on unknown cost, against the written rule. **Consequence:** local runs show an unknown cost where they showed USD 0. **Revisit:** when a record needs cached tokens or a price source.

### MH-A10 — Show the agent its allowance and match guidance by measurement

**Status:** Accepted for the allowance, implemented 2026-12-30; proposed for matching guidance. **Decision:** give each step a read-only view of its remaining limits, and choose shorter or longer instructions per model from recorded comparisons. Scope checks, reviews and receipts stay the same for every model. **Alternative:** one unrestricted command tool with no approval. **Reason rejected:** it breaks scoped writes and reviewed merges. **Revisit:** after MH-R9 has results.

### MH-A11 — Let commits be the archive of finished lanes

**Status:** Accepted; implemented 2026-12-31 ([PR 1131](https://github.com/huijoohwee/agentic-os/pull/1131), [PR 1144](https://github.com/huijoohwee/agentic-os/pull/1144), [PR 1145](https://github.com/huijoohwee/agentic-os/pull/1145)). **Existing tool:** Git keeps the branch and its objects; `git worktree remove` removes a clean checkout. **Decision:** END removes packages that a committed lockfile rebuilds, then removes a merged lane with nothing else left. It keeps a copy only for bytes Git does not hold. **Evidence:** whole copies of finished lanes grew by about 27 GiB a day. **Alternative:** sweep old copies on a timer. **Reason rejected:** age does not show whether bytes are unique, and the store had grown back within five days of a manual sweep. **Consequence:** build output left in a lane still causes a small copy. **Revisit:** if copies still accumulate once consumers run this version.

### MH-A12 — Shorten CI by measured cause, and skip a suite only with standing proof

**Status:** Accepted for this repository; implemented 2026-12-31. **Existing tool:** GitHub records every run, job and step, Git identifies tested content, and the disk records which files were read. **Decision:** pick CI work from run history, largest cause first, one cause per pull request. This first revision joins several, each measured on its own before the merge. A suite may stay out of a pull request only while the weekly audit shows that it reads none of the changed files. The 15 suites that copy or scan the repository cannot be shown this way: their inputs are declared by hand, the weekly run still executes them, and the `budgets` job repeats the checks of the whole repository on every change. A retry, a skip, a longer timeout or fewer tests is never a speed fix. **Evidence:** MH-R14 to MH-R19. **Alternative:** spread the test job over several runners, cache installs, or rent larger runners. **Reason rejected:** installs take one second here; several runners would repeat the wasted work and the set-up; larger runners cost money. **Consequence:** a new suite that uses a declared file only on demand belongs in the contract's `readers`. Until the next weekly audit, an omission is caught only by that audit. **Revisit:** if the median pull request wait is still above two minutes after 20 merges.

## MVP

The next slice gathers evidence; it is not a new harness implementation. Storage triage, the test cut and pin convergence are complete.

1. Before any npm publication, choose a name this project controls (MH-A8) and make `npm pack` and the Git archive carry the same intended content.
2. Finish the consumer map: classify the four manifests outside the registry, and reconcile Markdown and direct `node_modules/agentic-os/` references with the 68 subpath exports that no scanned file names.
3. Record one named host baseline and one fixture for each of MH-N1 to MH-N5. Record whether the named tool already refuses the violation; a refusing tool turns that row into MOVE-TO-TOOL. Keep an unknown result as unknown.
4. Only if MH-G1 passes, propose one further cut. Admit it when the archive is smaller, every required import resolves, the pin path is explicit and no existing check result changes.
5. Keep the current behavior if the gate fails or realizable savings do not justify migration and maintenance.
6. After 20 merges, run `agentic-os pipeline history` with `--split` at this revision's merge and replace the replayed CI numbers with measured ones.

The named MH-V checks do not exist as automated tests. The observations above are dated measurements, not a standing gate.

## GTM

### Offer, alternative, and demand

The proposed offer remains a free, FOSS, local-first lifecycle package with exact Git revisions and no model requirement. The comparison is the adopter’s own Git hooks, host protections, and CI configuration; their gap is a hypothesis to test, not a blanket claim about all providers. No paid plan, add-on, overage, public registry release, or sales motion is proposed.

The only evidenced user is the maintainer. There is no recorded outside adopter, buyer interview, willingness-to-pay evidence, revenue, or collected dollar. Do not contact potential adopters without separate authorization. One authorized volunteer can test first-change effort after the package and its publisher are ready.

### Economics and learning loop

| Item | Current observation | Limit |
|---|---|---|
| Repeated package storage | 158,832 KiB by `du -sk` across 19 installs; 8,360 KiB each at the current pin | Local workspace only; directory usage |
| Delivered package | 572 files, 7,802,880 bytes uncompressed as a Git archive at `444f3dd7` | Size measurement, not a performance benchmark |
| Realized storage reduction | 40,856 KiB (33%) across the ten installs measured on both dates | One workspace; no monetary value assigned |
| Retained checkouts | 107.3 GiB in 196 finished lanes on 2026-12-30, about 27 GiB a day; 194 (107.3 GiB) retired after merge proof by 2026-12-31 | One workspace; [Storage](STORAGE.md) owns the method; later growth not yet measured |
| Build and support time | Unmeasured | Record active time per evidence slice |
| CI capacity | At least 3,140 workflow runs and 8,558 run minutes in 19 repositories in the week from 2026-12-24; 54% of the minutes were version updates, which go out once a day since 2026-12-30 | Run time from GitHub's records. Runners are free for public repositories; agentic-data is private and used 6 minutes |
| Runtime dependency and model cost | Zero runtime dependencies; this plan makes no model call | Actual total ownership cost remains unknown |
| Revenue, conversion, retention, ROI | No evidence | Remain unvalidated; no commercial claim |

**Continue** only if the owner map is complete, each retained invariant has individual evidence, and a candidate yields measured, realizable package savings without consumer regressions. **Stop** if ordinary controls already cover the proposed gap, import ownership remains unknown, or migration and maintenance cost exceeds the verified reduction. Record actual time and results; do not report assumed savings.

## Coverage record

| ID | Domain | Disposition | Evidence or gap; owner and next check |
|---|---|---|---|
| C01 | Purpose, customer, pain | covered | Internal repeated bytes measured and reduced; outside pain unvalidated. Product owner; MH-H3. |
| C02 | Market and timing | deferred | No market sizing or external segment evidence. GTM owner; after an authorized adopter. |
| C03 | Offer and alternatives | covered | Current package and manual host controls are compared; differentiation open. Product owner; MH-G1. |
| C04 | Product and experience | covered | CLI/package path and proposed first-change target stated; usability untested. Product owner; MH-V7. |
| C05 | Architecture and data | covered | Current lifecycle/runtime/domain owners and no-move boundary recorded. Architecture owner; MH-V6. |
| C06 | Quality, security, and AI | covered | Fail-closed boundaries, no model calls, and same-account limit stated. ADLC owner; fixture results. |
| C07 | Decisions and tradeoffs | covered | Twelve ADRs include alternatives and revisit conditions; seven are accepted and MH-A10 in part. Product owner; resolve MH-Q1. |
| C08 | Smallest validated slice | covered | Storage triage and the test cut have dated observations; the invariant gate has none. Product owner; MH-G1. |
| C09 | Acquisition through retention | deferred | No channel, retention, or outreach evidence. GTM owner; after authorized pilot. |
| C10 | Business operations | deferred | Support capacity and incident process unmeasured. Operations owner; after repeated use. |
| C11 | Organization and obligations | deferred | No registry name is chosen and npm `agentic-os` is held by another publisher; jurisdictional review not checked. Product owner; before publication. |
| C12 | Financial viability | deferred | Storage saving measured; build cost and ROI not measured. Finance owner; after repeated use. |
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
| MH-Q3 | Classify the three pinned manifests outside the 19-row registry: singabldr, MiaoXYZ and the frozen Design System archive | Fleet owner | Read exact repository manifests and status; make no wildcard change |
| MH-Q4 | Specify an authenticated actor identity source beyond local configured names | Architecture owner | Before claiming human role separation |
| MH-Q5 | Name an accepting repository for any future runtime or test move | Product owner | No move until destination and consumer owners accept |
| MH-Q6 | Which npm name would this project use? `agentic-os` belongs to another publisher | Release owner | Only before a registry publication; none is planned |
| MH-Q7 | Closed 2026-12-29: installed bytes were reducible, and pin adoption realized a 33% cut | Fleet and package owners | Reopen with the next cut |
| MH-Q8 | Approve, reorder, or reject the open moves in MH-A6 and name each destination | Product and package owners | One move per later lane; none now |

Primary risk is breaking a consumer by removing an export or file that its exact revision uses. Mitigate with import mapping, exact source pins, and existing owner checks before any package mutation. Do not count package savings before exact consumers adopt the candidate pin. Other risks are treating an ablation as proof of quality, confusing local disk use with total fleet cost, and claiming provider parity from one host. All remain explicit unknowns.

Shared-skill disposition: updated — agentic-skills/skills/ci-economy/SKILL.md
