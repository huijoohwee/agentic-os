---
title: "Lifecycle assets: keep what the development life cycle reads, give the rest one owner"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.4.2"
revision: "0.4.2"
date: "2026-12-18"
lang: "en-US"
frontmatter_contract: "required"
owner: "ADLC pipeline architecture"
continuity_id: "ADLC-ASSET-001"
prd_revision: "0.4.2"
tad_revision: "0.4.2"
adr_revision: "0.4.2"
mvp_revision: "0.4.2"
gtm_revision: "0.4.2"
local_rung: "dev-proven"
delivered_rung: "undocumented"
lifecycle_status: "proposed"
demand_status: "unvalidated"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--aos-skills-consumer-cutover"
agent_id: "codex"
guideline_revision: "3.5.1"
load_policy: "on-demand"
source_docs:
  - "https://github.com/huijoohwee/agentic-gateway/blob/c30bef19c05589ebe7b8dd7eb116f6a836db9a2b/references/README.md#guidelineprd-tad-adr-mvp-gtm"
  - "https://github.com/huijoohwee/agentic-gateway/blob/c30bef19c05589ebe7b8dd7eb116f6a836db9a2b/references/README.md#guidelinepd-bp-fm"
  - "https://github.com/huijoohwee/agentic-gateway/blob/c30bef19c05589ebe7b8dd7eb116f6a836db9a2b/references/README.md#guidelineadlc"
  - "huijoohwee.github.io@1325c9635b841be8f63d628ad9fffc1d731cf6cb:schema/agentic-rag/README.md"
  - "huijoohwee.github.io@1325c9635b841be8f63d628ad9fffc1d731cf6cb:scripts/check-prd-tad-adr-mvp-gtm-guideline.mjs"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:docs/adlc-runtime-rules.md"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:AGENTS.md"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:catalog/fleet-ownership.json"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:catalog/invocation.json"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:catalog/composition-source-lock.json"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:catalog/prompt-preset-source.json"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:catalog/dictionaries/DICTIONARY-COMMAND.md"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:runtime/agents/docs/SKILLS.md"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:scripts/check-fleet-reuse.mjs"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:bin/agentic-os-fleet.mjs"
  - "agentic-os@99f7fe39b17915f56e9a191a8edec514a2c8fd5c:bin/agentic-os-doc-budget.mjs"
  - "agentic-gateway@c30bef19c05589ebe7b8dd7eb116f6a836db9a2b:catalog/PROMPT-PRESETS.md"
  - "PRD-TAD-ADR-ADLC-PIPELINE-001@1.4.54"
  - "fleet-registry@1.0.3"
---

# Lifecycle assets: keep what the development life cycle reads, give the rest one owner

A lifecycle harness collects assets around its commands: rules, registers, guidelines, schemas, prompts, dictionaries, agent definitions and skills. An audit on 2026-11-30 sorted these into twelve families. A lifecycle stage reads four of them. A fifth, the planning guideline, is read before a change is opened. The other seven describe products or process, and no lifecycle stage reads them. At the audit baseline, the harness lacked a workflow skill and two different rule documents shared a title. This artifact tracks the changes that give an agent one skill for the workflow, each rule document its own title, and every shared asset its recorded consumers and one owner.

This artifact is one joined record at `ADLC-ASSET-001@0.4.2`. Product, repository, host, registry and tool names appear only in the sections labelled reference implementation.

## Scope and join

- **Companion and stated split.** This artifact joins the governing as-built pipeline artifact `PRD-TAD-ADR-ADLC-PIPELINE-001@1.4.54`. That file measures 599 lines against a limit of fewer than 600, so this scope cannot be added to it. The split is by scope: the governing artifact describes the pipeline; this one describes the assets around it.
- **Upstream rules it does not change.** `fleet-registry@1.0.3` owns the ownership register, the reuse proof and the rule that a pin behind its owner is listed and refused only on request. This artifact adds fields and coverage under those rules and changes none.
- **Sibling drafts.** The unadmitted adoption draft `ADOPTABLE-PIPELINE-001@0.1.0` owns the adoption path and the publishable surface. This artifact supplies the lifecycle skill that path reads and the asset moves that surface needs, and restates neither. The unadmitted fleet draft `fleet-centralization-neutrality@0.1.0` owns automatic detection of an unenrolled dependency; this artifact only records known consumers in the existing shape.
- **Conflict rule.** Where a statement here disagrees with an upstream artifact or an owner's published contract, the owner governs and this artifact is revised.
- **Asset family.** A set of files with one purpose and one owner, such as the rules, the skills or the prompt presets.
- **Lifecycle use.** A stage between opening a change and closing it reads the asset, and the stage's outcome can differ because of it.
- **Disposition.** One of `keep`, `shrink`, `merge`, `move` or `park`. It is a decision about where an asset lives, never a readiness rung.
- **0.** Twelve families were audited once and their dispositions are recorded in this artifact. The harness has no lifecycle skill, and one title is shared by two rule documents. Outside demand is unknown.
- **1.** The two `Must` conditions AS-V2 and AS-V3 hold on the protected branch, each with its own Evidence Reference, with every existing check result unchanged.
- **Not in scope.** Deleting any asset; changing what a product does at runtime; a new guideline module; a new package or repository; a hosted catalog; any change to the ownership register's schema or validator; any change to the stale-pin rule at the per-change gate.
- **Decided at this revision.** AS-Q1 and AS-Q7 by operator instruction and AS-Q3 by delegated policy selection on 2026-11-30; see [Decisions recorded](#decisions-recorded) and ADR AS-A1 and AS-A6.

## Decision record (ranked next outcome)

No outside user has reported any of these as pain, so the rank is by proximity to what is built and by distance to a first outside adopter.

| Rank | Next outcome | Riskiest uncertainty | Cheapest sufficient test | Threshold / window | Stop / revisit | Bounds |
|---|---|---|---|---|---|---|
| 1 | The harness ships one skill that describes its own workflow | A skill may restate rules and drift from them | Write the skill from the stage table and check each named command against the executable list | AS-V2 holds. One slice. | If the skill needs more than 120 lines, cut content before raising the bound | 60 active minutes; one file and one test; $0 |
| 2 | The short rules carry their own title and no universal claim | Something other than the frontmatter contract and its fixture may read the title | Change the title and scope key in the document, the contract and the fixture, then run the existing evaluation | AS-V3 holds. One slice. | If the evaluation fails for another reader, restore the three files and record the reader | 30 active minutes; three files in one repository |
| 3 | Each consumer of the harness dictionaries is listed with a reuse proof | An existing proof kind may not fit a consumer that reads through a package export | Add one consumer and one proof to the existing row and run the reuse check for that consumer | AS-V1 holds. One slice. | If the validator refuses every proof kind, record the gap for the sibling fleet draft and stop | 60 active minutes; data only; no schema change |

## PRD

### Problem statement

Assets accumulate because adding one is cheap and nobody is asked who reads it. Over time the harness package carries product vocabulary and domain instructions, the same catalog exists in several places, and a session cannot tell which of two same-titled rule documents to load. The cost is paid at every session: an agent loads text that changes nothing, and a newcomer cannot tell what the package is for. The opportunity is a short, legible set: the rules, the commands, one skill, and a register that says who owns everything else.

### Personas and journey stage

| Persona | Job to be done | Journey stage addressed |
|---|---|---|
| Working agent (any model or client) | Learn the workflow from what it is given, without searching prose | Open; author |
| Harness maintainer | Know which assets the lifecycle reads before changing or shipping them | Check; release |
| Evaluating adopter | See in minutes what the package contains | Adopt |
| Product owner of a consuming repository | Own the product's vocabulary, prompts and domain instructions | Author; release |
| Planning author | Trust that a passing planning check read the artifact itself | Check |

### Pain-point-to-feature mapping

Each pain below is a behaviour measured in [Baseline observations](#baseline-observations--reference-implementation). That any outside user feels it as pain is `unvalidated` for all seven.

| Pain | Hook | Break | Fix | Close | Reuse or build |
|---|---|---|---|---|---|
| AS-P1 Shared assets have consumers the register does not list (`unvalidated`) | "Who breaks if I change this?" | Harness-owned rows list no consumer although consumers read the files | AS-F1 | Each consumer is listed with a reuse proof and appears in the reuse check | Reuse the existing register shape and proof kinds |
| AS-P2 An agent learns the workflow only from prose (`unvalidated`) | "How do I land a change here?" | No skill describes the workflow; no host command file exists | AS-F2 | One skill lists the stage commands and their refusals | New file in the existing skills folder |
| AS-P3 Two rule documents share a title and both claim universal scope (`unvalidated`) | "Which rules do I load?" | Same title, different owners, versions and content | AS-F3 | The short rules are retitled in place; only the longer document is universal | Edit one existing document and its contract |
| AS-P4 A recorded pin can stay behind its owner with no bound (`unvalidated`) | "Is this lock current?" | One lock is outside the stale listing; nothing bounds age at release | AS-F4 | Every pin is listed with its distance; a release refuses beyond a bound | Extend the existing reuse check |
| AS-P5 The same catalog is maintained in more than one place (`unvalidated`) | "Which copy is right?" | One consumer keeps its own copy with its own status | AS-F5 | Every copy is a verified projection of the owner | Reuse the existing projection script |
| AS-P6 The harness ships product vocabulary and domain instructions (`unvalidated`) | "Why is this in a lifecycle tool?" | Dictionaries and skills were centralized without a lifecycle reader | AS-F6 | The harness carries only what its own commands execute | Move files to existing owners |
| AS-P7 A passing planning check has not read the product's artifacts (`unvalidated`) | "Does green mean my plan conforms?" | The checker validates the guideline's own structure | AS-F7 | Rung values are checked in the artifacts themselves | Extend the existing checker |

### User stories, acceptance criteria and VCCs

| ID | Priority | Story | Acceptance | VCC |
|---|---|---|---|---|
| AS-F1 | Should | As a harness maintainer I want each consumer of a harness-owned asset listed with a reuse proof so that the reuse check covers it | Given a consumer that reads a harness-owned asset, when the reuse check runs for that consumer, then the binding is in its checked list | **AS-V1** Verify each consumer that reads a harness-owned dictionary or skill is listed on that asset's register row with a reuse proof by the existing reuse check reporting the binding in its checked list for that consumer, with the register schema and validator unchanged and no new check added |
| AS-F2 | Must | As a working agent I want one skill that describes the workflow so that I can run it without searching | Given the skill, when it is read, then it lists each stage command in order with the refusals it can return | **AS-V2** Verify the lifecycle skill lists every stage command in stage order with its refusal codes by the `lifecycle-skill` check exiting 0, with the skill at most 120 lines, each named command present in the executable invocation list, each refusal code present in the state machine source, and no command, token or authority defined by the skill |
| AS-F3 | Must | As a working agent I want each rule document to have its own title so that I load the right one | Given the rule documents a session can load, when titles are compared, then no two with different content share one | **AS-V3** Verify no two documents loadable as lifecycle rules share a title while their content differs by the `rule-identity` check exiting 0, with each naming one owner, at most one declaring universal scope, the directives of the short rules unchanged, and no document path or schema identifier changed |
| AS-F4 | Should | As a harness maintainer I want every recorded pin listed with its distance so that staleness has a bound | Given a pin behind its owner, when the reuse check runs, then the pin is listed; when a release runs, then a pin beyond the bound is refused | **AS-V4** Verify every recorded source pin, including the composition lock, is listed with its distance behind the owner whenever it is behind, and a release run refuses a pin beyond the declared bound, by the `pin-age` check exiting 0, with the per-change gate's existing tolerance unchanged and no network call |
| AS-F5 | Should | As a product owner I want one prompt-preset source so that copies cannot diverge | Given a consumer's copy, when it is compared with a projection of the owner at the recorded revision, then the bytes are equal | **AS-V5** Verify each prompt-preset catalog outside its owner is byte-identical to a projection generated from the owner at a recorded revision and digest by the `preset-projection` check exiting 0 in each consumer, with zero separately maintained copies and no preset added, removed or reworded |
| AS-F6 | Should | As an evaluating adopter I want the harness to carry only lifecycle content so that I can review it | Given the harness package, when its dictionaries and skills are listed, then each belongs to a command the harness executes | **AS-V6** Verify the harness package carries dictionary rows only for tokens in its executable invocation list and skills only for the lifecycle by the `harness-surface` check exiting 0, with every moved row and skill present at its receiving owner at the same content digest, every consumer pin advanced, and every existing consumer test result unchanged |
| AS-F7 | Should | As a planning author I want rung values checked in my artifacts so that green means conformant | Given a repository's tracked planning artifacts, when the check runs, then every rung value is on the ladder | **AS-V7** Verify every tracked planning artifact in a repository states rung values from the ladder by the `artifact-conformance` check reporting zero `unknown-status` findings, with the check read-only and templates excluded by their declared document type |
| AS-F8 | Could | As a harness maintainer I want the schema folder split into a neutral core and product configuration, and unused business assets parked | Given an owner decision for each, when it is admitted, then its own VCC is stated | Stated at the revision that admits each |

The check identifiers are bound in [Role bindings](#role-bindings--reference-implementation). Authoring evidence and reproduction commands appear in the implementation handoff.

### Success metrics

Baselines come from [Baseline observations](#baseline-observations--reference-implementation).

| Metric | Baseline | Target | Timeline |
|---|---|---|---|
| Observed consumers of harness dictionaries and skills listed with a reuse proof | 1 of 3 | 3 of 3 | Phase 3 |
| Skills that describe the harness's own workflow | 0 | 1 | Phase 1 |
| Time-to-value (TTV steps): files an agent must be given to name the stage commands in order | Unmeasured; no single file lists them for an agent host | 2: the instruction file and the skill | Phase 1 |
| Time-to-value (TTV elapsed) | Unmeasured | One session reaches a published lane with no other harness document read (AS-H1) | Phase 9 |
| Rule-document pairs sharing a title with different content | 1 | 0 | Phase 2 |
| Recorded pins outside the stale listing | 1 lock of 3 repositories | 0 | Phase 4 |
| Preset catalogs maintained separately from the owner | 1 | 0 | Phase 5 |
| Executed tokens found in the shipped dictionaries | 7 of 39 | 39 of 39 | Phase 6 |
| Dictionary bytes in the harness package | 224,448 | A bound set from the first reduced pack | Phase 6 |
| Skills in the harness package that are not about the lifecycle | 4 of 4 | 0 | Phase 6 |
| Rung values outside the ladder in tracked planning artifacts | 4 delivered, 9 local | 0 | Phase 7 |
| Contract items present | 0 of 12 | 3 of 12 after Phase 3; 12 of 12 after Phase 7 | Phases 3 and 7 |
| Existing check results changed | 0 | 0 | Every phase |
| Readiness rung (local / delivered) | spec-complete / undocumented | dev-proven / undocumented | After Phase 2 |
| Token cost / month | 0; no model call is added | 0 | Every phase |
| Monthly TCO | 0 | 0 | Every phase |
| ROI score | Unscored | Unscored until the economics owner's template is applied | Before baseline |

### MoSCoW priority and min-viable scope

- **Must:** AS-F2 and AS-F3. An agent can learn the workflow from one file, and a session loads the right rules.
- **Should:** AS-F1 and AS-F4 to AS-F7. AS-F1 is data only and needs no other owner. Each of the others needs a decision from another owner. None blocks the `Must` set.
- **Could:** AS-F8; a host command file generated from the skill; a single report joining the register and the stale listing.
- **Won't (this increment):** deleting an asset; a second register; new register fields or a schema version; a skill registry; a new finding type; a new guideline module; rewriting the planning guideline; changing the per-change stale-pin rule.
- **Min-viable scope:** the two `Must` conditions, both inside the harness: one new skill file with its check, and one retitle across three files.

### Out of scope, dependencies and open questions

- **Out of scope:** judging whether a product's prompts, vocabulary or schemas are good. Their owners do that; this artifact decides where they live.
- **Dependencies:** the ownership register and reuse check owned by `fleet-registry@1.0.3`; the stage table owned by the governing artifact; the planning checker owned by the planning-guideline owner.
- **Ecosystem outcome:** an agent and a newcomer both read a smaller set. Value exchanged is session load and review time avoided; payer evidence is absent.

| ID | Open question | Decision owner |
|---|---|---|
| AS-Q4 | Does an agent host load the skill from the installed package path, or does setup copy it? | ADLC pipeline architecture |
| AS-Q5 | Does the planning checker read product artifacts in each repository, and who runs it? | Planning-guideline owner |
| AS-Q6 | Which schema files form the neutral core, and which belong beside the product that reads them? | Schema owner |
| AS-Q8 | Which pass thresholds are registered for AS-H1 and AS-H2 before the first observation? | Product owner |

#### Decisions recorded

The authoring record includes the original operator decisions, the delegated migration decision and the release-pin policy.

| ID | Question | Decision | Basis |
|---|---|---|---|
| AS-Q1 | Which of the two rule documents keeps the shared title, and which may declare universal scope? | The longer, neutral document keeps the title and universal claim. The short rules get a new title and declare no universal scope; the `agentic-os/adlc-guidelines/v1` schema stays. The original no-path-change decision was superseded when Agentic OS PR #770 renamed the short file; current bindings use `docs/adlc-runtime-rules.md`. | Retitling and scope binding touched the owner contract; the later path-only migration preserves the schema and moved the file in place. Historical observations retain their predecessor revisions. See AS-B3, AS-E8 and ADR AS-A6. |
| AS-Q2 | Do receiving owners accept staged moves of domain skills and product dictionary rows? | Yes. Stage each receiver first; accept a move only at the exact owner revision with matching bytes, passing receiver checks, and consumer pins advanced in their own lanes. Keep each unaccepted asset in the harness. | Operator authorized staged migrations on 2026-11-30. The Trading skill receiver and owner pin are integrated at the exact revisions in AS-E6; this does not accept other receivers or rows. |
| AS-Q7 | May the ownership register gain three fields? | No. Dispositions stay in this artifact. Consumers and completed moves are recorded in the register's existing fields. | The validator refuses unknown fields; the file changes often; a disposition is plan state; freshness already exists as reuse proofs. See AS-B7 and ADR AS-A1. |
| AS-Q3 | How stale may an asset release pin be? | Permit up to 128 owner commits behind when the registered source bytes and modes match. Refuse any changed source or unknown distance. Retain the composition lock and refresh verified owner inputs together. | The busiest measured owner advanced 116 commits in seven days. The release-only bound allows roughly one such week between reviews. |

## TAD

### Overview

Seven changes to existing owners and no new controller, registry, package or schema: one skill, one retitle in place, consumer proofs in the existing register shape, wider stale listing, a verified preset projection in one more consumer, a reduced harness surface, and a wider planning check. Every move between owners follows the reuse order: owner contract and checks, compatible export, exact consumer pin, projection, affected conformance.

### Asset contract

**Dispositions.**

| Disposition | Applies when | What happens |
|---|---|---|
| `keep` | A lifecycle stage reads the asset | It stays with its owner; a noted defect is fixed |
| `shrink` | Part of the asset is read and part is not | The unread part moves or is parked; the read part stays |
| `merge` | Two stores answer the same question | One owner remains; the other becomes a verified projection or is removed with its replacement |
| `move` | The content belongs to a product, not the lifecycle | The product owner receives it at the same digest; consumers advance their pins |
| `park` | No stage and no consumer reads it, and no payer depends on it | It stays in place; no further work is scheduled until the stated trigger |

**Invariants.**

| ID | Invariant |
|---|---|
| AS-N1 | Each asset family has one owner. Any other copy is a projection generated from the owner at a recorded revision and digest. |
| AS-N2 | The harness package carries an asset only when one of its own stages or commands reads it. |
| AS-N3 | A pin behind its owner is always listed with its distance. A release refuses a pin beyond the declared bound. Unknown never passes. |
| AS-N4 | A skill or dictionary describes commands that exist. It defines no command and grants no authority. |
| AS-N5 | No asset moves or is removed without the receiving owner's recorded acceptance and a digest match at the destination. |

**Stage use.** The rules and the instruction file are read at Open. The skill is read at Open and Author. The register and the reuse check are read at Check. Agent definitions and prompt presets are read by products at runtime and by no lifecycle stage. The planning guideline is read before Open, when a plan is written.

### Component specifications and reuse record

Paths and revisions are in [Role bindings](#role-bindings--reference-implementation).

| Component | Responsibility | Decision and smallest delta | Runtime boundary | VCC | Evidence Reference | Local / delivered rung |
|---|---|---|---|---|---|---|
| AS-C1 Consumer proofs | Register rows list each consumer of a harness-owned asset with a reuse proof | `reuse`: existing fields and proof kinds; no field, schema version or validator change | Committed data; read by the existing reuse check | AS-V1 | AS-E1 | dev-proven / undocumented |
| AS-C2 Lifecycle skill | Skill lists stage commands, order and refusals | `extend-owner`: one file in the existing skills folder, in the existing skill shape | Static text; read-only | AS-V2 | AS-E2 | dev-proven / undocumented |
| AS-C3 Rule identity | The short rules have their own title and no universal claim | `extend-owner`: title and scope key in the document, its frontmatter contract and one fixture; schema identifier stays, current path is `docs/adlc-runtime-rules.md` after the owner rename | Authoring only | AS-V3 | AS-E3, AS-E8 | dev-proven / undocumented |
| AS-C4 Pin distance | Reuse check lists every pin with its distance; release applies a bound | `extend-owner`: add the composition lock to the checked set; add a bound to the existing refusal option | Local check; no network | AS-V4 | AS-E4 | dev-proven / undocumented |
| AS-C5 Preset projection | Each consumer copy is generated and verified from the owner | `reuse`: the existing projection script and pin record, applied in one more consumer | Build-time check | AS-V5 | None yet | spec-complete / undocumented |
| AS-C6 Harness surface | Package carries lifecycle dictionaries and skills only | `extend-owner` at the receivers; the harness keeps rows for executed tokens | Package content | AS-V6 | None yet | spec-complete / undocumented |
| AS-C7 Artifact conformance | Planning check reads rung values in tracked artifacts | `extend-owner`: one pass in the existing checker | Read-only check | AS-V7 | None yet | spec-complete / undocumented |

**Dependency order.** The skill and the retitle first; neither needs another owner. Consumer proofs next, because later moves change the rows they sit on. Then pin distance, preset projection, harness surface and artifact conformance, each after its owner decision.

**Invocation join.** No `/`, `#` or `@` route, tool or command is added. The skill names existing commands under their existing capability identities. Agent-platform dimensions in scope are discovery and invocation; every read stays at zero token cost.

**Compatibility cases.** A consumer that ships a harness skill by digest in its own build. Consumer tests that read the harness dictionaries by path. A consumer copy of the preset catalog that carries its own status. A register validator that refuses unknown fields; none is added. A consumer that reads the dictionaries through a package export at a pinned revision. A consumer that holds byte-identical dictionary projections. A planning template whose rung is a placeholder. A session that loads the rules by title.

**Migration and recovery.** The skill, the retitle and the consumer proofs are additive. A move adds the asset at the receiver, advances each consumer pin, and only then removes the harness copy; a shim stays only with named callers and a retirement trigger. Recovery is the reverse: restore the harness copy from the recorded revision and return the pins.

### Applicable flows

| Flow type | Applicable? | View / reason |
|---|---|---|
| User journey | yes | AS-D1 |
| Workflow | yes | AS-D2 |
| Data flow | yes | AS-D3 |
| Orchestration / harness | not applicable | No model call or agent loop is added. The skill is text an existing agent reads; AS-D1 shows where. |
| Topology | not applicable | No runtime component, hosted surface or residency boundary is added. |

Convention for all diagrams: a solid edge is a runtime call or read. A node whose label ends in "(planned)" is not built.

**Diagram AS-D1** · Class: Journey stage map · Notation: flowchart LR · Version: 1 — 2026-11-30
**Caption**: A session reads three small assets and then runs the stage commands; nothing else in the package is needed to land a change.

```mermaid
flowchart LR
  J1["Start a session<br/>Actor · working agent"] -->|"read-only"| J2["Instruction file and short rules<br/>Store · committed text"]
  J2 -->|"read-only"| J3["Lifecycle skill<br/>Store · committed text (planned)"]
  J3 -->|"sync request"| J4["Stage commands<br/>Executor · harness"]
  J4 -->|"sync response"| J5["Receipt or typed refusal<br/>Consumer · working agent"]
```

**Diagram AS-D2** · Class: User workflow · Notation: sequenceDiagram · Version: 2 — 2026-11-30
**Caption**: An asset moves only after the receiver holds the same bytes and every consumer has advanced its pin; the harness copy is removed last.

```mermaid
sequenceDiagram
  participant HM as Harness maintainer (Actor · source owner)
  participant RO as Receiving owner (Producer · product owner)
  participant CO as Consumer (Consumer · pinned repository)
  participant RG as Ownership register (Store · committed data)
  HM->>RO: sync request · asset bytes and content digest
  RO-->>HM: sync response · accepted at a protected revision
  HM->>RG: sync request · owner, source and consumers updated
  CO->>RO: sync request · advance pin to the accepted revision
  CO-->>HM: sync response · consumer checks unchanged
  HM->>RG: sync request · harness copy removed, recorded
```

**Diagram AS-D3** · Class: Data flow · Notation: flowchart LR · Version: 1 — 2026-11-30
**Caption**: One owner source feeds every projection through a recorded pin; the reuse check reads the pins and reports distance, and nothing else leaves it.

```mermaid
flowchart LR
  D1["Owner source<br/>Producer · protected branch"] -->|"read-only"| D2["Pin record<br/>Store · revision and digest"]
  D2 -->|"batch"| D3["Projection in a consumer<br/>Store · generated copy"]
  D2 -->|"read-only"| D4["Reuse check<br/>Observer · harness"]
  D5["Ownership register<br/>Store · committed data"] -->|"read-only"| D4
  D4 -->|"batch"| D6["Stale listing with distance<br/>Consumer · maintainer (planned)"]
```

| Diagram | Node | Role · type | Status | Spec join |
|---|---|---|---|---|
| AS-D1 | J1 Start a session | Actor · working agent | existing role | AS-F2 |
| AS-D1 | J2 Instruction file and short rules | Store · committed text | existing | AS-F3 |
| AS-D1 | J3 Lifecycle skill | Store · committed text | planned | AS-C2 |
| AS-D1 | J4 Stage commands | Executor · harness | existing | AS-N4 |
| AS-D1 | J5 Receipt or typed refusal | Consumer · working agent | existing | AS-V2 |
| AS-D2 | HM Harness maintainer | Actor · source owner | existing role | AS-N5 |
| AS-D2 | RO Receiving owner | Producer · product owner | existing role | AS-Q2 |
| AS-D2 | CO Consumer | Consumer · pinned repository | existing | AS-V6 |
| AS-D2 | RG Ownership register | Store · committed data | existing; no new field | AS-C1 |
| AS-D3 | D1 Owner source | Producer · protected branch | existing | AS-N1 |
| AS-D3 | D2 Pin record | Store · revision and digest | existing | AS-N3 |
| AS-D3 | D3 Projection in a consumer | Store · generated copy | existing in one consumer; planned in another | AS-C5 |
| AS-D3 | D4 Reuse check | Observer · harness | existing | AS-C4 |
| AS-D3 | D5 Ownership register | Store · committed data | existing | AS-C1 |
| AS-D3 | D6 Stale listing with distance | Consumer · maintainer | listing exists; distance planned | AS-V4 |

### Failure behavior, budgets and quality attributes

| Failure | Behavior |
|---|---|
| A consumer reads a harness-owned asset without a proof | The reuse check does not list the binding and AS-V1 is unmet. Automatic detection of an unenrolled dependency belongs to the sibling fleet draft. |
| The skill names a command that no longer exists | The `lifecycle-skill` check fails and names the command |
| The short rules carry the shared title again | The `rule-identity` check fails and names the title |
| A pin is behind its owner | The pin is listed with its distance; the per-change gate still passes |
| A pin is beyond the bound at release | The release is refused and names the pin |
| A pin's owner cannot be read | The result is unknown and the release is refused |
| A receiver holds different bytes | The move stops before any consumer pin changes |
| A consumer test changes after a move | The move is reversed from the recorded revision |

**Budgets.** Model tokens: 0. Spend: 0. Network calls: 0. No agentic loop is added. Per-feature ceilings: 90 active minutes per slice, three alignment cycles. Always-load text stays within the execution owner's caps; the skill is loaded on demand and is at most 120 lines. Each authored file stays under the owner's line and byte caps.

**Neutrality.** Harness bytes name no product, sector or consumer after AS-V6. The skill names commands and refusals only. Each move preserves the receiving owner's wording.

**Determinism.** The same register and the same pins give the same listing and the same refusals.

**Independence.** Each check is a different mechanism from the agent or person who edits the asset. Acceptance at a receiver is that owner's protected integration, not the harness maintainer's statement.

**Privacy and security.** No credential or private record is read. A skill is text and can mislead an agent if it drifts; AS-V2 binds it to the executable list and the state machine source.

### Deployment strategy and Deploy Boundary Register

| Gate | Condition | State |
|---|---|---|
| AS-G0 Harness | The health check exits 0 in the canonical checkout | passed in canonical at admission |
| AS-G1 Lane | A lane is admitted with declared write paths and this file as its plan | admitted at the recorded source base |
| AS-G2 Owner decisions | AS-Q3 before Phase 4; AS-Q2 before Phase 6; AS-Q5 before Phase 7. AS-Q1, AS-Q2, AS-Q3 and AS-Q7 are decided; AS-Q4, AS-Q5, AS-Q6 and AS-Q8 remain open. | open |
| AS-G3 Consumer pins | Each affected consumer advances its pin in its own lane | closed |

| Boundary | From lane | To lane | Evidence Reference | Operator instruction | Rollback statement | State |
|---|---|---|---|---|---|---|
| Draft to tracked source | Authoring (untracked draft) | Authoring (admitted lane) | AS-E0 | START and IMPLEMENT on 2026-11-30 | Recover the admitted draft from its workflow snapshot. | admitted |
| Source to protected branch, per owner | Authoring | Mirror | none | none | Revert the change in that owner; rerun its bound checks | closed |
| Protected branch to consumer pins | Mirror | Delivery | none | none | Return each consumer pin to its recorded predecessor | closed |

Human gates are stated: each open question, each receiver's acceptance, lane admission and every promotion. No authoring-lane step in this artifact changes a mirror or delivery surface.

## ADR

### ADR AS-A1: Use the ownership register as it is; dispositions stay in this artifact
**Status**: Decided by operator instruction on 2026-11-30 (AS-Q7); implemented in the authoring lane · **Context**: the register validates an exact set of fields per row and is edited often. A disposition is true only until its move is done. · **Decision**: add no field and no schema version. Keep the twelve dispositions in this artifact. Record each consumer with a reuse proof in the existing shape, and record each completed move in the existing owner, source and consumer fields. · **Alternatives**: three new fields (rejected: a validator change, a schema version, fixture updates and a backfill of every row, on a frequently edited file); a new asset catalog (rejected: a second store for the same question); do nothing (rejected: AS-P1; real consumers stay outside the reuse check). · **Rationale**: plan state belongs in the plan. The register records what is, and its reuse proofs already express freshness. · **Reuse compatibility**: schema, validator and every reader are unchanged. · **TCO**: $0; data-only edits. · **Consequences**: dispositions are not machine-checked and expire as moves complete. · **Revisit**: if a second artifact needs the same dispositions.

### ADR AS-A2: One skill describes the workflow; it defines nothing
**Status**: Implemented in the authoring lane · **Context**: an agent host learns the workflow from prose across several documents, and no host command file is tracked in any repository. · **Decision**: ship one skill in the existing skills folder that lists stage commands, order and refusals, checked against the executable list. · **Alternatives**: a command file per agent host (rejected: one file per host to keep in step); a longer always-load instruction file (rejected: it spends the always-load budget in every session); the tool server alone (rejected: it needs a running server and lists tools without order). · **Rationale**: a skill is loaded on demand and is read by more than one host. · **Reuse compatibility**: the skill adds no route; the Invocation Register is unchanged. · **TCO**: $0; one file and one check. · **Consequences**: the skill must change when a stage command changes; AS-V2 fails until it does. · **Revisit**: if AS-H1 shows agents still read other documents.

### ADR AS-A3: Product vocabulary and domain skills move to the products that use them
**Status**: Staged migrations authorized by operator instruction on 2026-11-30 (AS-Q2); each receiving revision still requires exact byte, check and pin evidence · **Context**: the register names the harness as owner of the shared dictionaries and skills, yet the harness executes few of the listed tokens and none of the domain skills. One consumer reads the dictionaries at runtime through the harness package, and another holds byte-identical projections. · **Decision**: move each domain skill to the product that uses it. Move dictionary rows for product tokens only when the receiving owner accepts and both consumers repoint; until then they stay with the harness, with their consumers recorded under AS-F1. The harness keeps rows for its executed tokens. · **Alternatives**: keep them centralized (rejected: AS-N2; the harness carries what it does not use); delete them (rejected: consumer tests and one consumer build read them); split a second package (rejected: no second concrete consumer for an extraction). · **Rationale**: an owner should be the party that changes the content. · **Reuse compatibility**: consumers keep reading by declared path at an advanced pin; bytes are equal at the move. · **TCO**: $0; one lane per owner. · **Consequences**: the register's owner rows change; one consumer that ships a harness skill by digest must repin; a dictionary move changes a runtime read path in one consumer and a projection source in another. · **Revisit**: if a receiving owner declines.

### ADR AS-A4: Staleness is listed everywhere and bounded at release, not at the per-change gate
**Status**: Release bound selected under AS-Q3 and implemented in the authoring lane · **Context**: the upstream rule lists a pin behind its owner and refuses it only when asked. One lock is outside the listing. · **Decision**: keep that rule; add the uncovered lock to the listing; add a distance bound that a release applies. · **Alternatives**: fail every change on any stale pin (rejected: it blocks unrelated work and contradicts the upstream rule); refresh pins automatically (rejected: it changes consumed bytes without review); leave it (rejected: AS-P4). · **Rationale**: a release is the moment a consumer's users receive the pinned bytes. · **Reuse compatibility**: the gate's result for existing pins is unchanged. · **TCO**: $0. · **Consequences**: a release can be refused for a pin nobody touched; the refusal names it. · **Revisit**: if refusals exceed one per release wave.

### ADR AS-A5: Park unused business assets; schedule no new guideline module
**Status**: Proposed; needs the planning-guideline owner · **Context**: the investor-projection module, the offer catalog and the cost register have no instantiated projection, named payer or reported cost. · **Decision**: leave them in place and schedule no work on them until one planning artifact has verified runtime evidence and a named prospective payer. Add no guideline module in the same period. · **Alternatives**: delete them (rejected: they are correct and may be needed); keep extending them (rejected: no reader); move them (rejected: no better owner). · **Rationale**: a rule earns its place by being checkable and load-bearing. · **Reuse compatibility**: nothing changes on disk. · **TCO**: $0; time not spent. · **Consequences**: the cost register stays unreported until the trigger. · **Revisit**: at the first named prospective payer.

### ADR AS-A6: The longer rules document keeps the shared title; the short rules are retitled in place
**Status**: Decided by operator instruction on 2026-11-30 (AS-Q1), implemented in the authoring lane · **Context**: two rule documents share one title and both declare universal scope. The short one carries house policy and is loaded by path; the longer one is the neutral specification and is linked by its title from other guideline documents. · **Decision**: the longer document keeps the title and the universal claim. The short rules get a new title and declare no universal scope. Its path and schema identifier stay as they are. · **Alternatives**: retitle the longer document (rejected: link labels in ten files change or go stale); rename the short file's path (rejected: every referencing consumer would have to change and repin); change only the scope key (rejected: the title collision remains); do nothing (rejected: AS-P3). · **Rationale**: the smallest diff that removes the collision, with no consumer change. · **Reuse compatibility**: every path reference resolves as before; the frontmatter contract is edited in the same change as the document. · **TCO**: $0; three files in one repository. · **Consequences**: a neutrality check that reads the scope key may behave differently for the short rules; the existing evaluation run decides. · **Revisit**: if that evaluation fails for a reader other than the contract and its fixture.

## MVP

**Projects:** PRD `Must` features AS-F2 and AS-F3 · TAD components AS-C2 and AS-C3 · ADR AS-A2 and AS-A6 at `ADLC-ASSET-001@0.4.0`.

| Feature | VCC | Evidence Reference | Local rung | Delivered rung |
|---|---|---|---|---|
| AS-F2 | AS-V2 | AS-E2 | dev-proven | undocumented |
| AS-F3 | AS-V3 | AS-E3 | dev-proven | undocumented |

**Demo Skeleton** — budget 480 seconds.

| Beat | Bound | Content |
|---|---|---|
| Hook | 60 s | "What does an agent need to read to land a change here?" |
| Probe | 90 s | List the rule documents a session can load; each has its own title and only one claims universal scope |
| Reveal = AS-V2 | 90 s | Run the `lifecycle-skill` check; every command the skill names is in the executable list |
| Run one stage from the skill | 180 s | Give an agent the instruction file and the skill only; it opens a lane and names the next command and its refusals |
| Close | 60 s | Rename one command in a fixture and show the check fail and name it |

"Run one stage from the skill" is the product's own domain action. No device, channel, model or host is assumed.

### Roadmap

**Owner and join:** ADLC pipeline architecture · `ADLC-ASSET-001@0.4.2`. These rows sequence this companion's increments; on admission they join the product roadmap owned by the governing artifact. Time figures are unmeasured estimates. Spend cap is 0 and model-token cap is 0 in every phase.

| Phase / outcome | Pain evidence / rank | Reuse / new delta / owner | Prerequisite / exit VCC | Bounds / wait condition | Stop, recovery / next check |
|---|---|---|---|---|---|
| 0 Harness healthy and lane admitted | Preflight blocker | Existing setup path; no source change | Owner instruction / health check exits 0 | One command / waits on the owner | Stop if findings remain; report to the governing owner |
| 1 Lifecycle skill | AS-P2 measured; demand `unvalidated` / first: nearest to an outside adopter and needs no other owner | Existing skills folder and stage table / one file and one test | Phase 0 / AS-V2 | 60 active minutes | Stop at 120 lines; cut content first |
| 2 Rule identity | AS-P3 measured; demand `unvalidated` / second: decided, three files | Existing short rules, frontmatter contract and fixture / one title and one scope key | Phase 0; AS-Q1 decided / AS-V3 | 30 active minutes | Stop if the existing evaluation fails; restore the three files |
| 3 Consumer proofs | AS-P1 measured; demand `unvalidated` / third: data only, no schema change | Existing register and proof kinds / consumers and proofs on one row | Phase 0; AS-Q7 decided / AS-V1 | 60 active minutes | Stop if the validator refuses every proof kind; record the gap for the sibling fleet draft |
| 4 Pin distance | AS-P4 measured; demand `unvalidated` / fourth | Existing reuse check / lock coverage and a bound | AS-Q3 / AS-V4 | 90 active minutes / waits on the upstream owner | Stop if the per-change gate result changes; revert |
| 5 Preset projection | AS-P5 measured; demand `unvalidated` / fifth | Existing projection script / one more consumer | Preset owner's cutover / AS-V5 | 60 active minutes per consumer / waits on the preset owner | Stop if any preset text changes; restore the copy |
| 6 Harness surface | AS-P6 measured; demand `unvalidated` / sixth | Existing receivers / moved skills, and dictionary rows if accepted | AS-Q2; Phase 3 / AS-V6 | 90 active minutes per receiver / waits on receivers | Stop if a consumer test changes; restore from the recorded revision |
| 7 Artifact conformance | AS-P7 measured; demand `unvalidated` / seventh | Existing planning checker / one pass | AS-Q5 / AS-V7 | 60 active minutes / waits on the planning-guideline owner | Stop if templates are flagged; exclude by document type |
| 8 Schema core and parked assets | AS-F8 hypothesis / eighth | Existing schema folder / file moves only | AS-Q6 / VCC stated at admission | 90 active minutes / waits on the schema owner | Stop if a code reference breaks; restore the path |
| 9 One observed session | AS-H1 and AS-H2 / last: needs Phases 1 and 6 | No code / one observation | Phase 1; AS-Q8 / thresholds met | One sitting / waits on a volunteer | Below threshold: revise the skill before adding assets |

**Deferred ideas.** A host command file generated from the skill; a catalog page; automatic pin refresh; an asset usage report across repositories. Reason: no evidenced need. Owner: ADLC pipeline architecture. Revisit after Phase 9.

### Planning record

| PRD-TAD-ADR-MVP-GTM | CID | RAO | Updated Date |
|---|---|---|---|
| `ADLC-ASSET-001@0.4.0` | C: no skill describes the workflow · I: an agent can run the stages from one file · D: add the lifecycle skill and its check | R: ADLC pipeline architecture · A: owner adds the skill · O: AS-V2 holds · check: lifecycle-skill | 2026-11-30 |
| `ADLC-ASSET-001@0.4.0` | C: two rule documents share a title; the dictionary row lists no consumer · I: a session loads the right rules and the reuse check covers real consumers · D: retitle the short rules in place; add consumers and reuse proofs in the existing shape | R: ADLC pipeline architecture · A: owner edits three files and one register row · O: AS-V3 and AS-V1 hold · check: rule-identity | 2026-11-30 |

## GTM

All hypotheses are unvalidated. The only evidenced user is the author. No buyer, payment or demand is claimed. This artifact adds no payer test; the adopter hypothesis of the sibling adoption draft is the nearest one and is not restated here.

**Offer and alternatives.**

| Alternative | What the builder gets | What it lacks |
|---|---|---|
| Do nothing | Every asset stays where it is | Nobody can say what is read; the package stays large |
| Delete what is unread | A small package at once | Breaks consumers that read moved content; loses correct material |
| A separate catalog product | A browsable index | A second store with no reader |
| This offer | One skill, distinct rule titles, recorded consumers, single owners | Unproven outside its author; later items need decisions from other owners |

| ID | Hypothesis | Cheapest test | Threshold (proposed; AS-Q8 registers) | Window | Stop / revisit |
|---|---|---|---|---|---|
| AS-H1 | An agent given only the instruction file and the skill completes one lane | One session in a fixture repository; read the transcript | Stage commands issued in order; zero other harness documents read | After Phase 1 | Missed: revise the skill; add no asset |
| AS-H2 | A reader new to the package can say what it contains | One outside reader and a ten-minute limit | Names the rules, the commands and the skill unprompted | After Phase 6 | Missed: reduce the surface further |

**Monetization.** `mechanism-proven`: not applicable, since no payment mechanism exists. `demand-validated`: unvalidated. Monetization is deferred and no stream is ordered here; the owner's existing offer catalog remains the only list and has no named payer. Recognized revenue and collected cash are $0 and unclaimed.

**Economics.** Unit economics and TCO are unknown and labelled unknown. Serving cost is 0 model tokens and $0 by design. Build cost is engineering time, bounded per slice and unmeasured.

**Venture Snapshot.**

| As of · stage | Customer / payer · offer / channel | Last outcome · evidence | Delivery owner · next business outcome | Riskiest H-id · threshold / window | Cash / time bound · source | Next decision · trigger |
|---|---|---|---|---|---|---|
| 2026-11-30 · discover | Maintainer and working agent; no payer · a legible asset set; no channel | Audit: twelve families, four read by a lifecycle stage · AS-B2 to AS-B12 | ADLC pipeline architecture · lifecycle skill, Phase 1 | AS-H1 · stage commands in order with no other document, after Phase 1 | $0; 90 active minutes per slice · this artifact | AS-Q2 · before Phase 6 |

## Coverage record

**Join**: `ADLC-ASSET-001@0.4.0` · **As of**: 2026-11-30 · **Owner**: ADLC pipeline architecture
**0**: twelve audited families; no lifecycle skill; one shared title; outside demand unknown · **1**: `Must` conditions AS-V2 and AS-V3 hold, one slice each

| Domain ID | Decision | Source section@revision | Evidence / gap | Owner | Next check / trigger |
|---|---|---|---|---|---|
| C01 Purpose, customer, pain | covered | PRD@0.3.0 | Seven behaviours measured; pain `unvalidated`; one evidenced user | Product | AS-H1 |
| C02 Market and timing | deferred | — | No sizing; the sibling adoption draft holds the dated market observations | GTM | After AS-H2 |
| C03 Offer and alternatives | covered | GTM offer table, ADR AS-A1@0.3.0 | Alternatives recorded; differentiation unproven | Product, ADR | AS-H2 |
| C04 Product and experience | covered | Stories, metrics, AS-D1@0.3.0 | TTV unmeasured; no interface by design | Product | Demo Skeleton run |
| C05 Architecture and data | covered | TAD@0.3.0 | Contract, components, three flows | TAD | Phase 1 |
| C06 Quality, security, AI | covered | Failure table, independence@0.3.0 | No model call; skill drift bound by AS-V2 | TAD | AS-V2 |
| C07 Decisions and tradeoffs | covered | ADR AS-A1 to AS-A6@0.3.0 | Two decided, four proposed; three of the four need other owners | ADR | Owner review |
| C08 Smallest validated slice | covered | MVP@0.3.0 | Defined; not run | MVP | Phase 2 exit |
| C09 Acquisition–retention | deferred | GTM@0.3.0 | No channel; joins the sibling adoption draft | GTM | Phase 9 |
| C10 Business operations | deferred | — | No support process; none needed before an outside adopter | TAD, GTM | Phase 9 |
| C11 Organization and obligations | covered | Role bindings@0.3.0 | Owners named per family; license terms of moved files to be confirmed by each receiver (AS-Q2) | TAD, ADR | Before Phase 6 |
| C12 Financial viability | deferred | Economics@0.3.0 | Unknown; $0 scope | GTM | First named prospective payer |
| C13 Capital and milestones | not-applicable | — | $0; no funding sought; reviewer: ADLC pipeline architecture | GTM | If funding is sought |
| C14 ADLC execution | covered | Gates, handoff@0.3.0 | AS-E0 records the healthy preflight and admitted lane | ADLC | Release preflight |
| C15 Audience projections | deferred | ADR AS-A5@0.3.0 | Parked by decision; no audience action depends on them | Venture | First named prospective payer |
| C16 Learning and next increment | covered | Decision record, roadmap@0.3.0 | Ranked outcomes with stop conditions | MVP, GTM | Each phase exit |

**Coverage**: 16/16 dispositioned; 10/15 covered; 5 deferred; 1 not applicable.

## Role bindings — reference implementation

All revisions are local protected `main` on 2026-11-30. The version-control tool is Git, the hosting provider is GitHub and the package registry is npm.

| Role | Repository | Revision | What this artifact consumes | What it must not do |
|---|---|---|---|---|
| Harness; register and skills owner | `agentic-os` | `99f7fe3` | `catalog/`, `skills/`, `docs/adlc-runtime-rules.md`, `AGENTS.md`, `scripts/check-fleet-reuse.mjs` | Add a second register or controller |
| Planning-guideline and schema owner | `huijoohwee.github.io` | `1325c96` | `guidelines/`, `schema/agentic-rag/`, `scripts/check-prd-tad-adr-mvp-gtm-guideline.mjs` | — |
| Prompt-preset owner | `agentic-gateway` | `c30bef1` | `catalog/PROMPT-PRESETS.md`, `catalog/index.json`, `catalog/bodies/` | — |
| Composition surface owner | `agentic-canvas-os` | `857150d` | `docs/PROMPT-PRESETS.md`, `docs/DICTIONARY-*.md` | — |
| Consumers of dictionaries and skills | `agentic-graph` `bf8812a`, `agentic-trading-platform` `675bc7c` | as stated | Tests and one build that read harness assets by path | Be required to change before a receiver accepts |

**Asset families and proposed dispositions.** This table is the record of dispositions under AS-Q7; no register field holds them.

| Family | Owner and source | Stage that reads it | Proposed disposition |
|---|---|---|---|
| Short rules | `agentic-os` `docs/adlc-runtime-rules.md` | Open | `keep`; retitled in place with `universal_scope: false` (ADR AS-A6) |
| Commands | `agentic-os` `bin/`, `catalog/invocation.json` | Every stage | `keep` |
| Ownership and reuse registers | `agentic-os` `catalog/fleet-ownership.json`, `owner-reuse.json`, `design-consumer-matrix.json`, `prompt-preset-source.json`, `content-security-policy-consumers.json` | Check | `keep` |
| Agent instruction files and definitions | `AGENTS.md` per repository; `agentic-os` `runtime/adapters/agent-definitions.js`; `agentic-graph` `data/config/agents/` | Open (instruction file only) | `keep` |
| Planning guideline | `huijoohwee.github.io` `guidelines/prd-tad-adr-mvp-gtm-guidelines.md` and 18 family files | Before Open | `shrink`: check artifacts, add no module |
| Dictionaries | `agentic-os` `catalog/dictionaries/` | none | Both dictionary consumers are enrolled (AS-E1); `move` rows for product tokens to `agentic-canvas-os` only under AS-Q2 |
| Skills | `agentic-os` `skills/canvas`, `esp-idf`, `software-forensics`, `trading` | none | `move` to the product that uses each; the lifecycle skill ships on demand (AS-E2) |
| Prompt presets | `agentic-gateway` `catalog/PROMPT-PRESETS.md` | none | `merge`: one owner, verified projections |
| Schema folder | `huijoohwee.github.io` `schema/agentic-rag/` | none | `shrink` to a neutral core |
| Commercial registers | `agentic-os` `catalog/features.json`, `feature-roadmap.json`, `costs.json`, `composition-source-lock.json` | none | `merge` the roadmap into the product roadmap; lock under AS-Q3; rest `park` |
| Prompt templates | `huijoohwee.github.io` `template/prompt-template.md` | none | `park` |
| Investor-projection module | `huijoohwee.github.io` `guidelines/pd-bp-fm-guidelines.md` | none | `park` |

**Component paths.** The handoff identifies the implemented components. Later rows describe owner-gated work.

| Component | Existing owner | Proposed delta |
|---|---|---|
| AS-C1 | `catalog/fleet-ownership.json`; `validateOwnershipPolicy` in `bin/agentic-os-fleet.mjs` checks exact keys; proof kinds are manifest and package, entry and specifier, pin and projection, snapshot, archive, and document | On the `invocation-dictionaries` row, add `agentic-graph` and `agentic-canvas-os` to `consumers` with one proof each; no new field |
| AS-C2 | `skills/*/SKILL.md` with `name` and `description`; stage table in `docs/LANE.md`; executable list in `catalog/invocation.json` | New `skills/lifecycle/SKILL.md` |
| AS-C3 | `docs/adlc-runtime-rules.md`; the frozen frontmatter contract in `bin/agentic-os-doc-budget.mjs`; the fixture in `__tests__/runtime-budgets.test.mjs` | The owner renamed the short file in place under PR #770, with the same bytes and `schema: agentic-os/adlc-guidelines/v1`. Its title is "ADLC Runtime Rules" and `universal_scope: false`; the separate universal guideline at `huijoohwee.github.io` stays unchanged. |
| AS-C4 | `scripts/check-fleet-reuse.mjs`: `stale` listing and the `--fresh` refusal | Read `catalog/composition-source-lock.json`; report commits behind; a bound for `--fresh` |
| AS-C5 | `scripts/sync-prompt-presets.mjs`, `catalog/prompt-preset-source.json`, `npm run presets:check` | The same pin and check in `agentic-canvas-os` |
| AS-C6 | `catalog/dictionaries/`, `skills/`, `package.json` `files` | Rows and skills moved; `runtime/agents/docs/SKILLS.md` no longer states that the dictionaries own invocation tokens |
| AS-C7 | `huijoohwee.github.io` `scripts/check-prd-tad-adr-mvp-gtm-guideline.mjs` | One pass over tracked artifacts whose `doc_type` is `PRD-TAD-ADR-MVP-GTM` |

**Check bindings.** AS-V1 uses the existing `node scripts/check-fleet-reuse.mjs --root=<consumer>`. The portable-skills and composition-architecture suites contain the named `lifecycle-skill` and `pin-age` tests. The runtime-budget suite owns the `rule-identity` assertion and `npm run evals` enforces the frontmatter. The proposed `harness-surface` test belongs to Phase 6. `preset-projection` is `npm run presets:check` in each consumer. `artifact-conformance` is a proposed pass in `npm run guideline:check` at the planning-guideline owner.

## Baseline observations — reference implementation

All observations were read-only on tracked source, made on 2026-11-30, surface: authoring. They are baseline measurements, not Evidence References for any VCC. Statuses come from a targeted read, not a full audit.

| Contract item | Status | Observation |
|---|---|---|
| AS-N1 One owner; copies are projections | Partial | The harness preset copy verifies against its pin, and the composition-surface dictionary files are byte-identical projections. The composition-surface preset copy carries its own date and status. |
| AS-N2 Harness carries only what it reads | Absent | See AS-B5 and AS-B6. |
| AS-N3 Behind is listed; bounded at release | Partial | `stale` lists and `--fresh` refuses. The composition lock is outside the checked set; no distance bound exists. |
| AS-N4 Skills and dictionaries define nothing | Partial | The dictionaries declare `metadata-only`, while `SKILLS.md` states they own invocation tokens. |
| AS-N5 No move without acceptance and digest | Not exercised | No asset has moved. |
| AS-C1 Consumer proofs | Partial | The trading-skill and preset rows carry consumers and proofs. The dictionary row lists no consumer. See AS-B7 and AS-B8. |
| AS-C2 Lifecycle skill | Absent | See AS-B5. |
| AS-C3 Rule identity | Absent | See AS-B3. |
| AS-C4 Pin distance | Partial | See AS-B8 and AS-B9. |
| AS-C5 Preset projection | Partial | See AS-B10. |
| AS-C6 Harness surface | Absent | See AS-B5 and AS-B6. |
| AS-C7 Artifact conformance | Absent | See AS-B11. |

Count: 0 present, 6 partial, 5 absent, 1 not exercised of 12.

| ID | Named check | Recorded result | Revision |
|---|---|---|---|
| AS-B1 | `git rev-parse HEAD`; `npm run doctor` (run earlier the same day) | `78993d7`. `doctor` exits 1 from one cause: the configured hook runtime is not the one the current source expects. | `78993d7` |
| AS-B2 | `wc -l -c AGENTS.md docs/adlc-guidelines.md guides/SYSTEM-PROMPT-RUNTIME.md`; `npm run evals` | Pre-rename baseline: 68 lines and 3,894 bytes across the three always-load files; the short-file path was renamed by #770 (AS-E8). `evals` exits 0. | `78993d7` |
| AS-B3 | Frontmatter of both rule documents; reference search across 8 repositories | Pre-rename baseline: both titled "ADLC Guidelines" with `universal_scope: true`. Harness: 38 lines, 1.4.6, `active`. Planning-guideline owner: 587 lines, 2.3.2, `proposed`. Content differs. The short file's title, scope and version were pinned by `bin/agentic-os-doc-budget.mjs` and a fixture in `__tests__/runtime-budgets.test.mjs`. At the planning-guideline owner the title appears in 20 files, 11 times as a link label in 10 of them. Sessions loaded the short file by path (`AGENTS.md` in two repositories), and 35 files in five repositories referenced that path. PR #770 later renamed the short file; see AS-E8. | `78993d7`, `1325c96` |
| AS-B4 | `catalog/invocation.json`; `package.json`; tracked host configuration files | 39 entries: 27 commands, 5 semantics, 7 bindings. 6 binaries, 52 scripts. 8 tool names matched in `src/mcp-server.mjs`; the server was not started. No repository of 7 checked tracks a host command, skill or rule file. `AGENTS.md` is tracked in 3 of 8. | `78993d7` |
| AS-B5 | `skills/*/SKILL.md`; host skill folders on this machine; consumer references | 4 skills of 62 to 116 lines with valid `name` and `description`. None describes the lane workflow. None is installed in any of four host skill folders. `agentic-trading-platform` ships `skills/trading/SKILL.md` in its build and checks its digest; `agentic-canvas-os` and `agentic-gateway` reference skills in 3 files each. | `78993d7` |
| AS-B6 | `catalog/dictionaries/*.md` | 224,448 bytes, 1,592 lines. About 539 distinct token rows (240 commands, 162 semantics, 137 bindings); the frontmatter states 436. Status `metadata-only`; source root `agentic-canvas-os/docs`. 7 of the 39 executable tokens appear. In `agentic-graph`, 13 non-test code and configuration files name the dictionary files; it installs the harness at a pinned revision. `agentic-canvas-os` holds byte-identical projections of all three, generated by `scripts/dictionary-projections.mjs` from the package export `agentic-os/dictionaries/`. | `78993d7` |
| AS-B7 | `catalog/fleet-ownership.json`; `validateOwnershipPolicy` in `bin/agentic-os-fleet.mjs`; `git log` on the file | 27 responsibility rows over 13 owners. Row keys are `id`, `owner`, `source`, `consumers` and optional `discovery`, `reuse`, `dispositions`; the validator refuses any other key. 8 rows list no consumer, 6 of them harness-owned, including `invocation-dictionaries`. 17 commits changed the file since 2026-09-01, the latest on 2026-11-29. | `78993d7` |
| AS-B8 | `npm run fleet:reuse`; `npm run presets:check`; `node scripts/check-fleet-reuse.mjs --root=<consumer>` for two consumers | All exit 0. The harness run checked 2 bindings and lists 1 stale: the preset pin at gateway `cdb0009`; `presets:check` verifies the projection against that pin. `agentic-graph`: 11 bindings checked, 3 stale. `agentic-canvas-os`: 5 checked, 0 stale. Neither checked list contains `invocation-dictionaries`. | `78993d7`, `bf8812a`, `857150d` |
| AS-B9 | `catalog/composition-source-lock.json`; `git rev-list --count` in each locked repository | Last changed 2026-09-09. Locked revisions are 68, 210 and 644 commits behind `agentic-canvas-os`, `agentic-commerce-os` and `agentic-graph`. Read by `bin/composition-source-lock.mjs`; absent from the reuse check's list. | `78993d7` |
| AS-B10 | `wc -c`; `cmp`; frontmatter of the three preset catalogs | Owner: 22 presets, 36,007 bytes, status `source-migrated-consumer-cutover-pending`, title naming another product. Harness projection: 30,299 bytes. Composition-surface copy: 32,882 bytes, dated 2026-10-09, with a self-reported runtime readiness label. All three differ. | `c30bef1`, `78993d7`, `857150d` |
| AS-B11 | `npm run guideline:check`; frontmatter rung values across 8 repositories | Exit 0, no findings; its output states that source bytes are not read and maturity is 0 of 4 assessed. 139 guideline documents, 29,198 lines. Of 393 files stating a delivered rung, 382 say `undocumented`, 3 `production-verified`, and 4 use values outside the ladder. 9 files state a local rung outside the ladder. `demand_status` appears in 5 files, all `unvalidated`. | `1325c96` |
| AS-B12 | JSON parse and reference search of `schema/agentic-rag`; `doc_type` search; `catalog/features.json`, `costs.json`, `feature-roadmap.json` | 44 files, about 900 kB; 40 JSON files parse; 12 of 38 top-level schema files are referenced by code; 18 files name a product or vendor. No tracked document declares a pitch deck or business plan; one financial model exists and holds structure only. 5 offers with no named prospective payer; every cost actual `unreported`; the roadmap catalog cites plan 1.4.7 against 1.4.54. | `1325c96`, `78993d7` |
| AS-B13 | `wc -l -c` on this file | Under 600 lines and under 128,000 bytes. Diagrams AS-D1 to AS-D3 were not rendered; no diagram tool is installed. `npm run check` was not run. | `78993d7` |

**Risk register.**

| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| The skill drifts from the commands | medium | an agent runs a command that refuses | AS-V2 binds the skill to the executable list and state machine source | TAD |
| A move breaks a consumer that reads by path | medium | consumer build or test failure | Receiver first, pins next, removal last; reverse from the recorded revision | TAD |
| An owner declines a move | medium | the item stays as is | Record the decision; `Should` items do not block the `Must` set | Product |
| Dispositions in this artifact go stale as moves complete | medium | a reader acts on an old plan | Update the table at each phase exit; the register's owner and source fields hold the outcome | Product |
| A release is refused for a pin nobody touched | low | delayed release | The refusal names the pin; the bound is an owner decision (AS-Q3) | TAD |
| This join goes stale when an upstream artifact is revised | medium | broken reference | Refresh the join at the next revision | Product |
| Readiness is overclaimed | low | unproven-claim | Rungs derive from evidence only; each implemented VCC requires its own source evidence | Product |

## Implementation handoff — reference implementation

Shared-skill disposition: no-change — This lane refreshes only the owner-local Skills catalog projection and its migration metadata; no portable `skills/<name>/SKILL.md` changed, so shared-skill source refresh is not required.

| Evidence | Authoring check and observation |
|---|---|
| AS-E0 | Canonical `npm run doctor` exited 0. START admitted `agent/device-0232231d4a19/adlc-lifecycle-assets` at `e2157627d778de7100485a76f9e9a4d7589328df` with the exact 65,409-byte draft (SHA-256 `a4dc267d6b6a493eae3d0f5e5ddd9f4e6cd9aaa2911698e374809f99fb6e6457`). |
| AS-E1 | Run `node scripts/check-fleet-reuse.mjs --root=<consumer>`. The checked list includes `invocation-dictionaries` at Graph `bf8812a671e18ec88002bdcbe224107193c0c64d` and Canvas `857150d110b4b4693b6c88ae92b3be5f92838e7b`. A second Graph audit at `bcddd6e0b5b762dd08cffd42cbf71106cd532c2e` again checked all 12 bindings. Each proof binds the package and lockfile to a static import in the consuming module. |
| AS-E2 | `node --test __tests__/portable-skills.test.mjs` checks the ordered commands and refusal codes against the catalog, CLI and state machine, rejects a renamed command, and resolves the same 63-line skill from the offline installed package. The published-surface test matches the neutral archive export byte for byte. Host installation remains AS-Q4. |
| AS-E3 | `node --test __tests__/runtime-budgets.test.mjs` checks the short document’s title, owner, scope and schema against the pinned identity of the universal guidelines. The evaluator rejects the previous title and scope. Direct comparison with the protected predecessor confirms that every directive after the heading is identical. |
| AS-E4 | `node --test __tests__/composition-architecture.test.mjs` checks commit distance, changed bytes, the 128/129 boundary and unknown or conflicting lineage. The explicit offline audit lists all registered pins behind their cached owner tips. The `--fresh` release option refuses a changed source or excess distance. START, LAND and hosted substitution qualification retain their per-change policy. |
| AS-E5 | Operator direction: retain the current Gateway preset projection until its owner completes cutover. No preset text is changed; AS-V5 remains gated on that owner revision. |
| AS-E6 | `agentic-os#772` exact head `ab4df773715446285c14e901d55395fd8d7abd68` merged at `99f7fe39b17915f56e9a191a8edec514a2c8fd5c`; Trading receiver PR #148 exact head `60f2e2052c5425a7f9ac3b2b0f0b76825634a66f` merged at `438b623007716284a164dbc7c8526cf06b7f7d2a`. These prove one staged skill projection; no other receiver is inferred. |
| AS-E7 | Planning owner website PR #350 exact head `684d22243f348d8a440b89b2a36d02328c1459d2` merged at `45b9384c3b3f8994d0ad4325efc1b9b39ab37c38`. Its opt-in audit found four missing rung values in two documents; the check remains opt-in and AS-V7 is not satisfied. |
| AS-E8 | Agentic OS PR #770 renamed `docs/adlc-guidelines.md` to `docs/adlc-runtime-rules.md` at `3e53d35faff15a75f78b6ec6713a3e18d98c5f1b`; the current owner source is `99f7fe39b17915f56e9a191a8edec514a2c8fd5c`. The schema identifier and document bytes stayed unchanged. Internal Agentic OS references were updated by the owner; consumer pins and active bindings are tracked in their own successor lanes. External universal-guideline references keep their separate website owner and path. |
| AS-E9 | The AOS Skills asset refreshes its source metadata from Canvas `docs/SKILLS.md` at `ea1e92e3c974f79b92218fdd4b1e563c7d02c5fa` (source SHA-256 `9374636586330212598a5e0c31df1adcf698010aa93c42242d0c50240c6de811`; resulting asset SHA-256 `db6950f1f6cb7bbd1832a4347fc4e6da9672b9a681c72d669d0a65dc3c926fba`). It preserves AOS ownership, pending status, generated indexes, and the narrower capability inventory; the migration manifest retains the original migration binding and records this projection source plus the resulting asset digest. This updates one package asset only; the broader document consumer cutover remains pending. |

The native four-repository composition check reads the lock. At inspection, the Canvas, Commerce and Graph pins trailed their cached protected tips by 68, 210 and 645 commits. All five Commerce inputs and both Graph inputs retained their locked blobs and modes. Those two revisions and trees were refreshed together. The native source-lock inspector matched all owner trees and artifact blobs at lock digest `452a55ea917e7ca567a757e2d3324b6e45ed81d3dcfcc5bd9fbe1ec7e9be7cf0`. Canvas now forwards its admission contract to the Commerce package, while the native verifier requires the original full-file blob. Keep its proven predecessor until the composition owner validates the forwarding path and implementation at their exact pins. The Gateway preset drift also requires owner cutover before a fresh asset release.

Source review, protected integration, Dev readback and consumer delivery retain separate evidence. Phase 5 waits on Gateway owner cutover. Phase 6 is staged; AS-E6 records one accepted receiver and AS-E9 records one bounded AOS Skills asset refresh, with remaining moves behind their exact owner checks. Phase 7 remains opt-in with AS-V7 findings. Phase 8 waits on schema owner AS-Q6. Phase 9 waits on product owner AS-Q8 and an adopter observation. Roll back the source change by reviewed revert and recover the previous lock from its parent commit.
