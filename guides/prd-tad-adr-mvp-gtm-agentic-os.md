---
title: "Adoptable gated pipeline: a deterministic software factory for one developer and several agents"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.2.1"
revision: "0.2.1"
date: "2026-11-30"
lang: "en-US"
frontmatter_contract: "required"
owner: "ADLC pipeline architecture"
continuity_id: "ADOPTABLE-PIPELINE-001"
prd_revision: "0.2.1"
tad_revision: "0.2.1"
adr_revision: "0.2.1"
mvp_revision: "0.2.1"
gtm_revision: "0.2.1"
local_rung: "dev-proven"
delivered_rung: "undocumented"
lifecycle_status: "active"
demand_status: "unvalidated"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--adoptable-pipeline-pilot"
agent_id: "codex"
guideline_revision: "3.5.1"
load_policy: "on-demand"
source_docs:
  - "https://github.com/huijoohwee/agentic-gateway/blob/c30bef19c05589ebe7b8dd7eb116f6a836db9a2b/references/README.md#guidelineprd-tad-adr-mvp-gtm"
  - "huijoohwee.github.io@1325c9635b841be8f63d628ad9fffc1d731cf6cb:guidelines/prd-tad-adr-mvp-gtm-templates.md"
  - "huijoohwee.github.io@1325c9635b841be8f63d628ad9fffc1d731cf6cb:guidelines/prd-tad-adr-mvp-gtm-verification.md"
  - "huijoohwee.github.io@1325c9635b841be8f63d628ad9fffc1d731cf6cb:guidelines/prd-tad-adr-mvp-gtm-diagram-guidelines.companion.md"
  - "huijoohwee.github.io@1325c9635b841be8f63d628ad9fffc1d731cf6cb:guidelines/codebase-neutrality-guidelines.md"
  - "agentic-os@78993d7e9b15376e62ecf082a49be0fb72926bae:README.md"
  - "agentic-os@78993d7e9b15376e62ecf082a49be0fb72926bae:package.json"
  - "agentic-os@78993d7e9b15376e62ecf082a49be0fb72926bae:.agentic-os.json"
  - "agentic-os@78993d7e9b15376e62ecf082a49be0fb72926bae:docs/LANE.md"
  - "agentic-os@78993d7e9b15376e62ecf082a49be0fb72926bae:guides/FORK.md"
  - "agentic-os@78993d7e9b15376e62ecf082a49be0fb72926bae:lib/dev-release.mjs"
  - "agentic-os@78993d7e9b15376e62ecf082a49be0fb72926bae:bin/agentic-os-hook-runtime.mjs"
  - "agentic-os@78993d7e9b15376e62ecf082a49be0fb72926bae:catalog/features.json"
  - "PRD-TAD-ADR-ADLC-PIPELINE-001@1.4.54"
---

# Adoptable gated pipeline: a deterministic software factory for one developer and several agents

A developer who runs several coding agents at once needs every change to pass the same fixed steps: open an isolated workspace, do the work, pass the checks, get a person's approval, merge, clean up. The harness described here already does this for its author's own repositories. At baseline on 2026-11-30, all four documented first commands failed in a new repository. The packed distribution now takes three fresh repository shapes through local integration. This companion records that adoption contract and its evidence.

This artifact is one joined record at `ADOPTABLE-PIPELINE-001@0.2.1`. Product, repository, provider, registry and competitor names appear only in the sections labelled reference implementation.

## Scope and join

- **Companion and stated split.** This artifact joins the governing as-built pipeline artifact `PRD-TAD-ADR-ADLC-PIPELINE-001@1.4.54`, which owns the lane state machine, records and release workflow. That file measures 599 lines against a limit of fewer than 600, so this scope cannot be added to it without removing content. The split is by scope: the governing artifact describes the pipeline as built; this one describes how a new repository adopts it.
- **Conflict rule.** Where a statement here disagrees with the governing artifact or an owner's published contract, the owner governs and this artifact is revised.
- **Deterministic.** The order of stages comes from the existing state machine and the repository's profile. No agent, prompt or plan can reorder or skip a stage.
- **Gated.** A stage is passed by a named check or by a person. Each result is bound to the exact content it judged.
- **Bring your own agent.** The pipeline runs no model. It opens a workspace and states the write scope; any agent or person does the work inside it.
- **Adoptable as shipped.** A repository with no prior setup reaches one merged change using only the published package and its own files.
- **0.** The pipeline is used by one author across 15 enrolled repositories. The baseline trial could not open a lane. Outside demand, willingness to pay and market size are unknown.
- **1.** The four `Must` conditions AP-V1 to AP-V4 hold on the protected branch, each with its own Evidence Reference, with every existing check result unchanged.
- **Not in scope.** A hosted service, a desktop or web interface, running or selecting a model, an agent runtime, deployment of adopters' products, payment, and any change to how existing enrolled repositories pin the harness.

## Decision record (ranked next outcome)

| Rank | Next outcome | Riskiest uncertainty | Cheapest sufficient test | Threshold / window | Stop / revisit | Bounds |
|---|---|---|---|---|---|---|
| 1 | Make the verified package available | Whether the exact tested bytes reach the registry | Rebuild and verify the retained archive; after AP-G3, publish it and read back the digest | Registry integrity and downloaded bytes match the approved archive | Stop on missing authority or a digest mismatch | 30 active minutes for release preparation; one guide under 600 lines; $0 |
| 2 | Find one outside adopter who integrates unaided | Whether the five-command path works for someone new | Offer the verified package to three builders who run agents and observe one volunteer | AP-H3 then AP-H1, in one sitting | Zero volunteers: keep it internal. Blocked first run: fix the first observed obstacle and retest | No feature work; $0; wait for authorized outreach and a volunteer |
| 3 | See the same adopter integrate a second change | Whether first use carries into ordinary work | Read one additional integration receipt with the adopter's consent | AP-H2 within seven days of AP-H1 | No repeat: ask what stopped them. Repeat: interview for AP-H4 | One read at day seven; $0 |

## PRD

### Problem statement

Running several agents in parallel moves the bottleneck from writing code to landing it safely. Large companies answer with internal pipelines that fix the steps and place people at gates. Products on sale mostly hand a task to an agent and let it decide the steps. A solo developer or a small team can buy the second kind and cannot build the first. The harness is a pipeline of the first kind that costs nothing to run, but only its author can use it: first use needs a profile that cannot be created, a single hosting provider, and knowledge spread across documents. The opportunity is the same fixed, gated pipeline, adoptable in minutes by someone who has never seen it.

### Personas and journey stage

| Persona | Job to be done | Journey stage addressed |
|---|---|---|
| Solo builder | Land agent-written changes without reviewing every step by hand | Adopt; land a first change |
| Small-team lead | Give every agent and teammate the same steps and the same gates | Adopt; read the pipeline |
| Working agent (any model or client) | Do bounded work in a workspace it cannot escape | Author inside a lane |
| Approver (may be the solo builder) | Approve exactly what will merge | Gate |
| Harness maintainer | Ship upgrades that do not break adopters | Upgrade |

### Pain-point-to-feature mapping

No outside user trial is recorded. AP-P1, AP-P2, AP-P5 and AP-P6 are behaviours measured in baselines AP-B3 to AP-B8; that an outside user feels them as pain is `unvalidated` for all six.

| Pain | Hook | Break | Fix | Close | Reuse or build |
|---|---|---|---|---|---|
| AP-P1 A new repository cannot start (`unvalidated`) | "Can I try it on my repository?" | The profile generator only rewrites an existing valid profile | AP-F1 | A first profile is generated from the repository's own facts | Extend the existing profile generator |
| AP-P2 A hosting provider is required even to rehearse (`unvalidated`) | "Does it work offline?" | Profile identity and integration assume one provider | AP-F2 | A lane reaches integration against a local remote | New adapter in the existing provider slot |
| AP-P3 A solo developer has no approval gate, only checks (`unvalidated`) | "Who approved this merge?" | One account cannot approve its own change at the provider | AP-F3 | An approval record bound to the exact head | Use the separate approval record in AP-A6 |
| AP-P4 The steps are spread across profile, documents and provider settings (`unvalidated`) | "What will my change have to pass?" | No single read lists stages and gates | AP-F5 | One read prints the pipeline for this repository | Reuse the state machine and profile; new read view |
| AP-P5 Upgrades need manual repair (`unvalidated`) | "Why does the health check fail after an update?" | The installed hook runtime no longer matches the installed package | AP-F7 | One command after an upgrade restores health | Extend the existing setup path |
| AP-P6 The package carries far more than the pipeline (`unvalidated`) | "What am I installing?" | One package exposes the pipeline, an agent runtime, domain instructions and the author's repository list | AP-F6 | A publishable surface limited to the pipeline | Narrow the existing manifest; no second codebase |

### User stories, acceptance criteria and VCCs

| ID | Priority | Story | Acceptance | VCC |
|---|---|---|---|---|
| AP-F1 | Must | As a solo builder I want a first profile generated for my repository so that I can start | Given a repository with no profile, when the generator runs, then it prints a complete profile whose fields are detected or most restrictive | **AP-V1** Verify a repository holding no profile receives a complete, valid profile on standard output by the `first-profile` check exiting 0, with every field read from the repository or set to its most restrictive value, nothing written to disk and no trust created |
| AP-F2 | Must | As a solo builder I want the pipeline to work without a hosting provider so that I can rehearse and work offline | Given a profile selecting the host-free provider, when a lane is opened, published and integrated, then each transition succeeds against a local remote | **AP-V2** Verify one lane passes from opened to integrated against a remote that is a local path by the `host-free-lane` check exiting 0, with zero network calls and every existing hosting-provider test result unchanged |
| AP-F3 | Must | As an approver I want my approval tied to the exact content so that nothing merges that I did not see | Given a profile declaring a human gate, when integration is requested, then it is refused without an approval record for the exact lane head | **AP-V3** Verify integration is refused without an approval record for the exact lane head, succeeds with one, and is refused again after any new commit by the `approval-gate` check exiting 0, with the record appended and never edited |
| AP-F4 | Must | As a solo builder I want to land a first change in a few commands so that adoption costs minutes | Given a fresh repository and the packed package, when the documented commands run, then one change is integrated | **AP-V4** Verify a fresh repository installed from the packed package bytes reaches one integrated change in at most five commands by the `adoption-path` check exiting 0, with no network access, no edit to harness files and no profile copied from another repository |
| AP-F5 | Should | As a small-team lead I want to read my pipeline in one place so that the steps are not folklore | Given a repository with a profile, when the view is read twice, then it lists stages, checks and gates identically | **AP-V5** Verify one read prints the repository's ordered stages, required checks and gates, byte-identical across two runs, by the `pipeline-view` check exiting 0, with no network call and no second configuration file |
| AP-F6 | Should | As a solo builder I want to install only the pipeline so that I can review what I depend on | Given the publishable package, when it is inspected, then it exposes the pipeline surface only | **AP-V6** Verify the publishable package exposes at most 12 export paths, contains zero test files and zero consumer names outside the single account attribution in the unchanged license by the `published-surface` check exiting 0, with every existing consumer import still resolving from a source install |
| AP-F7 | Should | As a harness maintainer I want upgrades to need one step so that adopters stay healthy | Given a repository set up at one version, when the next version is installed and one command runs, then the health check passes | **AP-V7** Verify a repository set up at one package version passes the health check after installing the next version and running one command by the `upgrade-path` check exiting 0, with no edit to any hand-maintained list of recognized runtimes |
| AP-F8 | Could | As a small-team lead I want a second hosting-provider adapter and extra declared gates so that the pipeline fits my host | Given an owner contract for each, when it is admitted, then its own VCC is stated | Stated at the revision that admits each |

The [reference implementation](#role-bindings--reference-implementation) binds each verification condition to an executable check and identifies the packed fixtures used for local evidence.

### Success metrics

Baselines come from [Baseline observations](#baseline-observations--reference-implementation).

| Metric | Baseline | Target | Timeline |
|---|---|---|---|
| Documented first commands that succeed in a fresh repository | 0 of 4 | 4 of 4 | Phase 4 |
| Time-to-value (TTV steps): commands to a first integrated change | Unreachable; no lane was created | At most 5 | Phase 4 |
| Time-to-value (TTV elapsed) | Unmeasured | At most 10 minutes on a clean machine | Phase 4 |
| Reaches integration with no hosting provider | No | Yes | Phase 3 |
| Contract items present | 4 of 12 | 9 of 12 after Phase 4 (adds AP-C1 to AP-C4 and AP-N3); 12 of 12 after Phase 7 | Phases 4 and 7 |
| Export paths in the publishable package | 185 | At most 12 | Phase 6 |
| Shipped non-test files naming the author's account | 77 | One mandatory license attribution, zero elsewhere | Phase 6 |
| Packed size | 2,339,491 bytes in 736 files | A bound set from the first narrowed pack | Phase 6 |
| Enrolled checkouts passing the health check | 1 of 10 checked | 10 of 10 after one command each | Phase 7 |
| Outside adopters | 0 | 1 | Phase 8 |
| Existing check results changed | 0 | 0 | Every phase |
| New runtime dependencies | 0 | 0 | Every phase |
| Readiness rung (local / delivered) | spec-complete / undocumented | dev-proven / undocumented | After Phase 4 |
| Token cost / month | 0; the pipeline makes no model call | 0 | Every phase |
| Monthly TCO | 0 | 0 | Every phase |
| ROI score | Unscored | Unscored until the economics owner's template is applied | Before baseline |

### MoSCoW priority and min-viable scope

- **Must:** AP-F1 to AP-F4. Together a stranger starts, works offline, approves exact content, and lands one change.
- **Should:** AP-F5 to AP-F7. Each improves reading, installing or upgrading and none blocks a first change.
- **Could:** AP-F8; a one-command wrapper that generates the profile and runs setup; stage timing in the pipeline view.
- **Won't (this increment):** a hosted service; a user interface; running a model; a workflow language or executable content in the profile; a second controller; a new repository for the pipeline; moving existing enrolled repositories off their current pins.
- **Min-viable scope:** the four `Must` conditions with the host-free provider.

### Out of scope, dependencies and open questions

- **Out of scope:** judging the quality of an agent's work. Checks and the approver do that; the pipeline orders them.
- **Dependencies:** the existing lane state machine, profile schema, provider slot, integration request record and setup path, all owned by the governing artifact.
- **Ecosystem outcome:** a solo builder gets a fixed process without building one. Value exchanged is avoided review and recovery effort; payer evidence is absent.

| ID | Decision or remaining question | Decision owner |
|---|---|---|
| AP-Q1 | Selected name in the reference binding. Public registry release and clearance remain open. | Product owner |
| AP-Q2 | Accepted one source and at most 12 public exports. Extraction requires two outside consumers. | ADLC pipeline architecture |
| AP-Q3 | Accepted observed identity and branch, retain-all cleanup and zero effect grants. A person reviews and commits before setup creates trust. | ADLC pipeline architecture |
| AP-Q4 | Explicit approval in the canonical checkout records the configured operator identity. Any process sharing that account can attest. | ADLC pipeline architecture |
| AP-Q5 | Accepted an exact version with a matching lock entry and verification of the actual archive digest. | ADLC pipeline architecture |
| AP-Q6 | Registered on 2026-11-30 by the product owner's instruction to implement the recommendations. The GTM table pins AP-H1 to AP-H3 before recruitment or observation. | Product owner |
| AP-Q7 | Accepted a separate append-only record binding the operator, scope, profile, base and published head. | ADLC pipeline architecture |

## TAD

### Overview

Seven additions to existing owners and no new controller: a first-profile generator, a host-free provider adapter, an approval record, an adoption check with fixtures, a pipeline read view, a narrowed publishable surface, and a one-step upgrade path. The state machine, records, hooks and cleanup are reused unchanged. Workflow observations accept hosted repository slugs or canonical local file identities; local identities carry no provider authority, and exported profiles replace the filesystem path with its SHA-256 identity.

### Pipeline contract

**Stages.** The order is fixed. The states named are the existing ones.

| Stage | State after | Passed by | Refused when |
|---|---|---|---|
| Open | `active` | The operator's command naming a scope and write paths | The base cannot be observed; the profile or trust is absent |
| Author | `active` | Any agent or person, inside the lane's workspace | A write targets the canonical branch or a path outside the declared scope |
| Check | `active` | Each required check named in the profile | A required check has no binding, fails or is unknown |
| Publish | `published` | The operator's command on a clean lane with commits | The lane is dirty or its commits are not on the remote lane reference |
| Approve | `published` | A person, for the exact lane head, when the profile declares a human gate | No approval record matches the head |
| Integrate | `integrated` | The provider, or the harness under the host-free provider | Integration proof is absent |
| Close | terminal | The operator's command after integration proof | Content is not proven integrated; nothing is deleted |

**Invariants.** A profile cannot switch these off.

| ID | Invariant |
|---|---|
| AP-N1 | Stage order comes from the state machine. An undefined transition returns a typed refusal. |
| AP-N2 | Work happens only in a lane's workspace and declared write paths, never on the canonical branch. |
| AP-N3 | A check result or approval is bound to the exact lane head. Any new commit voids it. |
| AP-N4 | A missing, unknown or stale observation blocks the dependent transition. Unknown never passes. |
| AP-N5 | Every transition leaves a record. Cleanup removes nothing without integration proof. |

**Provider seam.** The pipeline needs seven things from a provider: identify the repository, observe the canonical branch, publish a lane reference, observe required checks, observe approval, integrate or observe integration, and observe branch protection. The host-free adapter answers all seven from local version control: checks are local command receipts for the exact head, approval is the approval record, and integration is performed by the harness from the canonical checkout.

**Profile additions.** Two fields extend the existing profile and no second configuration file is added: the provider selector accepts the host-free adapter, and a gate list names which stages need a person. Each required check name binds to a command the repository declares in its own manifest.

### Component specifications and reuse record

Paths and revisions are in [Role bindings](#role-bindings--reference-implementation).

| Component | Responsibility | Decision and smallest delta | Runtime boundary | VCC | Evidence Reference | Local / delivered rung |
|---|---|---|---|---|---|---|
| AP-C1 First-profile generator | Generator prints a profile for a repository that has none | Extend the existing generator: accept an absent profile; detect repository identity and canonical branch; restrictive values elsewhere | Local command; standard output only | AP-V1 | `first-profile` (local fixture) | dev-proven / undocumented |
| AP-C2 Host-free provider adapter | Adapter answers the provider seam from local version control | New adapter in the existing provider slot; existing adapter unchanged | Local; no network | AP-V2 | `host-free-lane` (local fixture) | dev-proven / undocumented |
| AP-C3 Approval record | Record binds a person's approval to a lane head | Record approval separately using the exact candidate binding (AP-Q7) | Append-only local record | AP-V3 | `approval-gate` (local fixture) | dev-proven / undocumented |
| AP-C4 Adoption check and fixtures | Check runs the documented path in a temporary repository | Extend the existing fresh-clone test pattern; three fixture repository shapes | Test only | AP-V4 | `adoption-path` (local fixture) | dev-proven / undocumented |
| AP-C5 Pipeline read view | View prints stages, checks and gates | New read derived from the state machine and profile | Read-only; no network | AP-V5 | `pipeline-view` (local fixture) | dev-proven / undocumented |
| AP-C6 Publishable surface | Manifest limits what a registry install exposes | Narrow the existing manifest through a generated publish manifest; source install unchanged | Build step | AP-V6 | `published-surface` (local fixture) | dev-proven / undocumented |
| AP-C7 Upgrade path | Setup restores the hook runtime from the installed package | Extend the existing setup path; derive the expected runtime from installed bytes | Local command | AP-V7 | `upgrade-path` (local fixture) | dev-proven / undocumented |

**Dependency order.** Profile schema, then provider adapters, then state machine guards, then commands, then the read view. The host-free adapter imports no hosting-provider module. The publishable surface is derived from the same source by declared export, never by copying.

**Invocation join.** No `/`, `#` or `@` route is added. The command surface gains one approval command and one read; the profile generator keeps its existing name.

**Compatibility cases.** A repository with no package manifest. A repository whose canonical branch has another name. A repository whose directory name differs from its repository name. A profile with no required checks. The hosting-provider adapter refuses protected work with a local approval gate. Its native review policy continues to govern existing hosted profiles. A registry consumer upgrading its locked package can repair hooks with one setup command.

**Migration and recovery.** Every change is additive. Existing profiles select the existing adapter and behave as before. Removing the host-free selector from a profile restores provider behaviour. No persisted record changes shape; the approval record is a new append-only entry.

### Applicable flows

| Flow type | Applicable? | View / reason |
|---|---|---|
| User journey | yes | AP-D1 |
| Workflow | yes | AP-D2 |
| Data flow | yes | AP-D3 |
| Orchestration / harness | yes | AP-D4. The agent loop is outside the pipeline; the diagram shows where its work is bounded. |
| Topology | not applicable | No runtime component, hosted surface or residency boundary is added. Registry publication is a boundary in the Deploy Boundary Register. |

The diagrams show the local path. The integration receipt proves the bare canonical ref. The generated cleanup policy retains local worktrees and refs.

**Diagram AP-D1** · Class: Journey stage map · Notation: flowchart LR · Version: 1 — 2026-11-30
**Caption**: A stranger installs the package, generates a profile, opens a lane, lets any agent work, approves the exact result and lands it, in five commands.

```mermaid
flowchart LR
  J1["Install<br/>Actor · solo builder"] -->|"sync request"| J2["Generate profile and set up<br/>Executor · harness"]
  J2 -->|"sync request"| J3["Open a lane<br/>Executor · harness"]
  J3 -->|"sync request"| J4["Author and check<br/>Producer · any agent"]
  J4 -->|"sync request"| J5["Approve the exact head<br/>Actor · approver"]
  J5 -->|"sync request"| J6["Integrate and retain<br/>Executor · harness"]
```

**Diagram AP-D2** · Class: User workflow · Notation: sequenceDiagram · Version: 1 — 2026-11-30
**Caption**: Under the host-free provider the harness integrates only after checks and an approval record both match the lane head; a new commit voids both.

```mermaid
sequenceDiagram
  participant OP as Operator (Actor · solo builder)
  participant HA as Harness (Executor · state machine)
  participant AG as Agent (Producer · any model or client)
  participant PR as Provider adapter (Observer · host-free)
  OP->>HA: sync request · open lane with scope and write paths
  HA-->>AG: event stream · workspace path and write scope
  AG->>HA: sync request · commits on the lane
  OP->>HA: sync request · publish
  HA->>PR: sync request · check receipts for the exact head
  PR-->>HA: sync response · pass, fail or unknown
  OP->>HA: sync request · approval for the exact head
  HA->>PR: sync request · integrate and prove
  PR-->>HA: sync response · integration proof
  HA-->>OP: sync response · integrated, refused or blocked
```

**Diagram AP-D3** · Class: Data flow · Notation: flowchart LR · Version: 1 — 2026-11-30
**Caption**: The profile and the state machine are the only inputs that decide order; records are the only output; nothing about the adopter's product enters from harness code.

```mermaid
flowchart LR
  D1["Repository facts<br/>Producer · version control"] -->|"read-only"| D2["Profile<br/>Store · committed data"]
  D2 -->|"read-only"| D3["State machine<br/>Executor · fixed order"]
  D4["Check receipts and approval record<br/>Store · append-only"] -->|"read-only"| D3
  D3 -->|"batch"| D5["Transition records<br/>Store · append-only"]
  D5 -->|"read-only"| D6["Pipeline view<br/>Consumer · read"]
```

**Diagram AP-D4** · Class: Orchestration / harness flow · Notation: flowchart LR · Version: 1 — 2026-11-30
**Caption**: Any agent runtime works only inside a lane; the harness observes each transition, and an unknown or missing result falls back to the operator instead of proceeding.

```mermaid
flowchart LR
  O1["Agent runtime<br/>Dispatcher · any model or client"] -->|"sync request · bounded by write scope"| O2["Lane workspace<br/>Executor · isolated worktree"]
  O2 -->|"sync request"| O3["State machine and gates<br/>Observer · harness"]
  O3 -->|"batch · cost log, 0 model tokens"| O4["Transition records<br/>Store · append-only"]
  O3 -->|"fallback · refused or unknown"| O5["Operator<br/>Consumer · person"]
  O3 -->|"sync response"| O1
```

| Diagram | Node | Role · type | Status | Spec join |
|---|---|---|---|---|
| AP-D1 | J1 Install | Actor · solo builder | existing | AP-F4 |
| AP-D1 | J2 Generate profile and set up | Executor · harness | existing | AP-F1 |
| AP-D1 | J3 Open a lane | Executor · harness | existing | AP-N2 |
| AP-D1 | J4 Author and check | Producer · any agent | existing | AP-N2 |
| AP-D1 | J5 Approve the exact head | Actor · approver | existing | AP-F3 |
| AP-D1 | J6 Integrate and retain | Executor · harness | existing | AP-F2 |
| AP-D2 | OP Operator | Actor · solo builder | existing role | AP-F4 |
| AP-D2 | HA Harness | Executor · state machine | existing | AP-N1 |
| AP-D2 | AG Agent | Producer · any model or client | outside the pipeline | AP-N2 |
| AP-D2 | PR Provider adapter | Observer · host-free | existing | AP-C2 |
| AP-D3 | D1 Repository facts | Producer · version control | existing | AP-C1 |
| AP-D3 | D2 Profile | Store · committed data | existing | AP-C1 |
| AP-D3 | D3 State machine | Executor · fixed order | existing | AP-N1 |
| AP-D3 | D4 Check receipts and approval record | Store · append-only | existing | AP-C3 |
| AP-D3 | D5 Transition records | Store · append-only | existing | AP-N5 |
| AP-D3 | D6 Pipeline view | Consumer · read | existing | AP-C5 |
| AP-D4 | O1 Agent runtime | Dispatcher · any model or client | outside the pipeline | AP-N2 |
| AP-D4 | O2 Lane workspace | Executor · isolated worktree | existing | AP-N2 |
| AP-D4 | O3 State machine and gates | Observer · harness | existing | AP-N3 |
| AP-D4 | O4 Transition records | Store · append-only | existing | AP-N5 |
| AP-D4 | O5 Operator | Consumer · person | existing role | AP-N4 |

### Failure behavior, budgets and quality attributes

| Failure | Behavior |
|---|---|
| No profile | The generator prints one; every other command refuses and names the generator |
| Repository fact cannot be detected | The generator stops and names the missing fact; it never guesses |
| Required check has no local binding | The check is unknown; integration is refused |
| Approval record absent or for another head | Integration is refused; the refusal names the expected head |
| New commit after approval | Checks and approval are void; both are needed again |
| Remote unreachable under the hosting-provider adapter | The transition is blocked as unknown, as today |
| Installed package and hook runtime differ | The health check names one command that repairs it |

**Budgets.** Model tokens: 0. Spend: 0. Network calls under the host-free provider: 0. Each agentic loop belongs to the adopter's agent and is outside this contract; the pipeline's own loops are bounded by the existing per-command timeouts. Per-feature ceilings: 90 active minutes per slice, three alignment cycles. Each authored file stays under the owner's line and byte caps. Latency is unmeasured and no target is set before a first measurement.

**Neutrality.** The original license retains its one required copyright attribution. Every other shipped path and file is checked for consumer names. The provider is selected by profile. Validation uses three fixture repository shapes: no package manifest, a package manifest with scripts, and a non-default canonical branch name.

**Determinism.** The same profile and the same repository state give the same stage order, the same refusals and a byte-identical pipeline view.

**Independence.** Checks are a different mechanism from the agent that authored the change. The approver is a person. On one machine the harness cannot prove that a command came from a person and not from an agent using the same shell; the approval gate prevents accidental merges and records who acted, and that limit is stated as AP-Q4.

**Privacy and security.** No credential is stored by the pipeline. A generated profile creates no trust until the adopter commits it and runs setup. A registry name that resembles another publisher's package is a supply-chain risk and is recorded in the risk register.

### Deployment strategy and Deploy Boundary Register

| Gate | Condition | State |
|---|---|---|
| AP-G0 Harness | The health check exits 0 in the canonical checkout | passed at admission |
| AP-G1 Lane | A lane is admitted with declared write paths and this file as its plan | admitted with a scoped write set |
| AP-G2 Owner decisions | AP-Q3 and AP-Q7 are decided before Phases 2 and 4 | accepted |
| AP-G3 Name and publication | Product owner confirms name clearance, the free public publishing route and publisher, and authorizes the exact version and archive digest | closed; candidate verified locally |

| Boundary | From lane | To lane | Evidence Reference | Operator instruction | Rollback statement | State |
|---|---|---|---|---|---|---|
| Draft to tracked source | Authoring (untracked draft) | Authoring (admitted lane) | START receipt at the admitted base | Source implementation requested | Retain the original local draft | admitted |
| Source to protected branch | Authoring | Mirror | [Protected merge and push checks](#release-candidate) | Owner authorized integration of the green candidate | Revert the change; rerun the bound checks | integrated and verified |
| Protected branch to package registry | Mirror | Delivery | [Local archive and digest](#release-candidate); registry readback pending | AP-G3 pending | Deprecate the exact version and publish a corrected successor if necessary | closed |

Human gates are stated: each approval record, each open question, lane admission and every promotion. No authoring-lane step in this artifact changes a mirror or delivery surface.

## ADR

### ADR AP-A1: Fix adoption inside the existing harness; add no second controller
**Status**: Implemented in the admitted lane · **Context**: the pipeline exists and works for one author; a stranger cannot start it. · **Decision**: close the adoption gaps by extending the existing generator, provider slot, request record and setup path. · **Alternatives**: build a new orchestrator application (rejected: a second controller with no measured need); wrap a third-party agent manager (rejected: those hand the steps to the agent, which removes the fixed order); do nothing (rejected: zero outside adopters). · **Rationale**: the state machine and its typed refusals are the asset; only the entrance is missing. · **Reuse compatibility**: every existing profile, record and command keeps its contract. · **TCO**: $0; engineering time per slice. · **Consequences**: the harness keeps its current size until AP-A3 narrows what is published. · **Revisit**: if AP-V4 cannot be met in three alignment cycles.

### ADR AP-A2: A host-free provider adapter; the harness integrates locally only behind a human gate
**Status**: Implemented in the admitted lane · **Context**: one hosting provider is assumed for identity, checks, approval and integration. · **Decision**: add a second adapter that answers the provider seam from local version control. Under it the harness performs the integration from the canonical checkout, and the generated profile declares a human gate at Approve by default. · **Alternatives**: keep requiring the hosting provider (rejected: no offline rehearsal, AP-P2); add a second hosting provider first (deferred: it proves the seam but not offline use); integrate on green checks alone (rejected: AP-P3). · **Rationale**: the cheapest second adapter is the one with no network, and it makes the adoption check runnable anywhere. · **Reuse compatibility**: the existing adapter and its tests are unchanged. · **TCO**: $0; one adapter to maintain. · **Consequences**: local integration has no host-side protection, so the human gate is the only barrier; AP-Q4 states its limit. · **Revisit**: when a second hosting-provider adapter is requested.

### ADR AP-A3: One source, a narrowed publishable surface; a separate repository is deferred
**Status**: Implemented in the admitted lane · **Context**: the package exposes far more than the pipeline and names the author's repositories. · **Decision**: generate a publish manifest from the same source that exposes the pipeline only. Existing consumers keep installing from source with the full surface. · **Alternatives**: rename the existing package (rejected: breaks every enrolled repository's pin and deep imports); start a new repository now (rejected: two codebases and no outside consumer; an extraction needs two concrete consumers); publish everything as is (rejected: AP-P6). · **Rationale**: existing owner before new package. · **Reuse compatibility**: source installs resolve every current import. · **TCO**: $0; one build step and one check. · **Consequences**: the agent runtime and domain instructions remain in the repository and outside the publishable surface. · **Revisit**: when two outside adopters depend on the publishable package.

### ADR AP-A4: Declare gates by extending the profile; no pipeline file and no workflow language
**Status**: Implemented in the admitted lane · **Context**: stages are fixed by the state machine; what varies per repository is the provider, the required checks and which stages need a person. · **Decision**: add a provider selector value and a gate list to the existing profile. · **Alternatives**: a separate pipeline file (rejected: a second store for the same decision); a workflow language (rejected: executable content in configuration, and the order would no longer be fixed). · **Rationale**: adopters choose gates, not order. · **Reuse compatibility**: the profile digest and trust rules already cover the file. · **TCO**: $0. · **Consequences**: a repository cannot add a custom stage in this increment (AP-F8). · **Revisit**: on the first evidenced need for a custom stage.

### ADR AP-A5: A registry version with a lockfile integrity value is an exact pin
**Status**: Accepted for exact registry versions with verified integrity (AP-Q5) · **Context**: enrolled repositories pin exact source revisions, and the health check fails after most upgrades. · **Decision**: for registry installs, accept version plus lockfile integrity as identifying the audited bytes. Source-revision pins remain valid. · **Alternatives**: source-revision pins only (rejected for adopters: no registry install); version ranges (rejected: bytes are not identified). · **Rationale**: an integrity value identifies bytes as exactly as a revision does. · **Reuse compatibility**: the existing pin check keeps its current forms and gains one. · **TCO**: $0. · **Consequences**: release cadence becomes a maintainer decision instead of every commit. · **Revisit**: if the governing owner rejects the pin form.

### ADR AP-A6 · Provider boundary and approval evidence

**Status** Accepted by the owner at the Phase 3 stop. The baseline's single provider slot does not cover the effect path. Setup binds only hosted identity, the provider selector recognizes one adapter, doctor has a hosted-only audit, publication refuses checks on other providers, and completion observes hosted reviews. START also enforces a directory-name binding. A standalone adapter cannot implement AP-V2 within the three-owner limit.

Keep admission, publication and completion in their current owners. Bind each operation to the same observed local bare remote and canonical ref. Only a no-network transport can serve a local profile. For integration, atomically verify the published lane and expected base before advancing the target. Require current checks, scope and approval for the reviewed head. An unsigned coordination request is insufficient as authority under the existing contract. AP-Q7 uses a distinct append-only local approval bound to the scope, profile, base, lane, head, checks and operator. AP-Q4 limits same-account approval to an explicit operator attestation. Cross-account authentication requires a separate trust mechanism.

**Owner decisions.** AP-Q3 permits observed identity and canonical branch, retain-all cleanup and zero effect grants. The operator must review and commit the profile before setup creates trust. AP-Q5 accepts an exact registry version with verified lockfile integrity alongside the existing source pins. The owner approved the wider provider boundary and a scoped module-budget change.

## MVP

**Projects:** PRD `Must` features AP-F1 to AP-F4 · TAD components AP-C1 to AP-C4 · ADR AP-A1, AP-A2 and AP-A4 at `ADOPTABLE-PIPELINE-001@0.2.1`.

| Feature | VCC | Evidence Reference | Local rung | Delivered rung |
|---|---|---|---|---|
| AP-F1 | AP-V1 | `first-profile` (packed fixture) | dev-proven | undocumented |
| AP-F2 | AP-V2 | `host-free-lane` (packed fixture) | dev-proven | undocumented |
| AP-F3 | AP-V3 | `approval-gate` (packed fixture) | dev-proven | undocumented |
| AP-F4 | AP-V4 | `adoption-path` (packed fixture) | dev-proven | undocumented |

**Demo Skeleton** — budget 600 seconds.

| Beat | Bound | Content |
|---|---|---|
| Hook | 60 s | "Can someone who has never seen this land one change today?" |
| Probe | 120 s | In an empty repository, install the package and read the generated profile and the pipeline view |
| Reveal = AP-V4 | 120 s | Run the adoption check; one change reaches integration in five commands with the network off |
| Land one change | 240 s | Open a lane, let an agent edit one file, publish, try to integrate without approval and watch the refusal, approve the exact head, integrate |
| Close | 60 s | Add one commit after approval and show that the approval is void |

"Land one change" is the product's own domain action. No device, channel, model or provider is assumed.

### Roadmap

**Owner and join:** ADLC pipeline architecture · `ADOPTABLE-PIPELINE-001@0.2.1`. These rows sequence this companion's increments; on admission they join the product roadmap owned by the governing artifact. Time figures are unmeasured estimates. Spend cap is 0 and model-token cap is 0 in every phase.

| Phase / outcome | Pain evidence / rank | Reuse / new delta / owner | Prerequisite / exit VCC | Bounds / wait condition | Stop, recovery / next check |
|---|---|---|---|---|---|
| 0 Harness healthy and lane admitted | Preflight blocker | Existing setup path; no source change | Owner instruction / health check exits 0 | One command / waits on the owner | Stop if findings remain; report to the governing owner |
| 1 Adoption check exists and fails | AP-P1 measured in a trial; demand `unvalidated` / first: it makes every later phase checkable | Existing fresh-clone test pattern / one test and three fixtures | Phase 0 / the check reproduces AP-B3 | 60 active minutes; tests only | Stop if a documented path succeeds; correct the baseline |
| 2 First profile | AP-P1 / second: nothing else can start without it | Existing generator / accept an absent profile | Phase 1; AP-Q3 / AP-V1 | 90 active minutes / waits on AP-Q3 | Stop if trust rules forbid it; record the owner decision |
| 3 Host-free provider | AP-P2 measured; demand `unvalidated` / third | Existing provider slot / one adapter | Phase 2 / AP-V2 | 90 active minutes | Stop if more than three modules assume one provider; write an ADR |
| 4 Approval gate and adoption path | AP-P3 `unvalidated` / fourth | Existing request record / approver and head digest | Phase 3; AP-Q7 / AP-V3 then AP-V4 | 90 active minutes / waits on AP-Q7 | Stop if an existing integration test changes; remove the gate field |
| 5 Pipeline view | AP-P4 `unvalidated` / fifth | State machine and profile / one read | Phase 2 / AP-V5 | 60 active minutes | Stop if the view needs a second configuration file |
| 6 Publishable surface and name | AP-P6 measured; demand `unvalidated` | AP-V6 passed; exact archive reproduced from protected source | AP-G3 / registry and downloaded archive agree with the approved digest | Wait for product-owner clearance and authority, then recheck the publication preconditions | Stop on missing authority, consumer breakage, or a digest mismatch |
| 7 One-step upgrade | AP-P5 measured; demand `unvalidated` / seventh | Existing setup path / derive the runtime from installed bytes | AP-Q5 / AP-V7 | 90 active minutes / waits on AP-Q5 | Stop if trust is weakened; keep the current list |
| 8 One outside adopter | AP-H1 to AP-H3 | No code / one observed adoption and one retention check | Registry readback passes and outreach is authorized; AP-Q6 registered | One sitting, then recheck seven days after AP-H1 | Apply the GTM stop rules before adding features |

**Deferred ideas.** A hosted dashboard; a desktop interface; a second hosting-provider adapter; custom stages; a separate repository for the pipeline. Reason: no evidenced need. Owner: ADLC pipeline architecture. Revisit after Phase 8.

### Planning record

| PRD-TAD-ADR-MVP-GTM | CID | RAO | Updated Date |
|---|---|---|---|
| `ADOPTABLE-PIPELINE-001@0.2.0` | C: 0 of 4 documented first commands succeed in a fresh repository · I: adoption is a named, repeatable check · D: add the adoption check and three fixtures; record the expected failures | R: ADLC pipeline architecture · A: owner adds the check · O: the check reproduces AP-B3 · check: adoption-path | 2026-11-30 |
| `ADOPTABLE-PIPELINE-001@0.2.0` | C: the generator refuses an absent profile and the provider slot has one adapter · I: a stranger lands one change offline behind an approval · D: extend the generator, add the host-free adapter and the approval record | R: ADLC pipeline architecture · A: owner extends existing owners · O: AP-V1 to AP-V4 hold · check: adoption-path | 2026-11-30 |
| `ADOPTABLE-PIPELINE-001@0.2.1` | C: [Protected merge and archive](#release-candidate) establish technical readiness · I: test outside adoption and repeat use · D: register AP-Q6 before outreach and retain the exact release candidate | R: Product owner · A: clear name and authorize distribution and outreach · O: one outside adopter integrates twice · check: AP-H1 to AP-H3 | 2026-11-30 |

## GTM

All hypotheses are unvalidated. The only evidenced user is the author. No buyer, payment or demand is claimed. The governing artifact's payer hypothesis remains unscheduled until one of its value hypotheses passes; AP-H4 joins it and adds no second payer test.

**Offer and alternatives.**

| Alternative | What the builder gets | What it lacks for this segment |
|---|---|---|
| Do nothing: branches, reviews and checks by hand | Full control | Nothing enforces the order when several agents work at once |
| The hosting provider's own protection and queue | Enforced checks and ordering | One account cannot approve its own change; nothing works offline |
| Agent-manager applications | Parallel agents in isolated workspaces | The agent decides the steps; gates are attention, not rules |
| Enterprise pipeline platforms | Fixed steps, audit and control | Priced and deployed for large organizations |
| An in-house pipeline | Exactly the wanted steps | A solo builder or small team cannot afford to build one |
| This offer | Fixed order, a local human gate, any agent, no hosting provider needed, $0 | Unproven outside its author; no interface; no support |

| ID | Hypothesis | Cheapest test | Pass threshold | Window | Stop / revisit |
|---|---|---|---|---|---|
| AP-H1 | An outside builder integrates a first change unaided | Observe one volunteer follow the published instructions offline | One integration receipt in at most 5 commands and 10 minutes, with no help | One sitting, after verified publication and opt-in | Missed: fix the first observed obstacle and retest |
| AP-H2 | The adopter lands a second change without being asked | Check for another receipt with the adopter's consent | One further integrated lane initiated by the same adopter without prompting | Within 7 days of AP-H1 passing; check on day 7 | None: ask what stopped them. Repeat: consider AP-H4 |
| AP-H3 | Someone outside the author wants a fixed, gated pipeline | Offer the published package to three outside builders who run coding agents | At least one named volunteer opts in with a repository to try | After verified publication and authorized outreach | No volunteers from the three invitations: keep the pipeline internal |
| AP-H4 | A solo builder or small team would pay for setup, support or a hosted view | Interview adopters; no charge | An explicit signal | After AP-H2 | No signal: monetization stays deferred |

**Pilot protocol.** Before the session, record tool and local remote preparation and archive acquisition time separately. Start the clock when the adopter opens the five-step instructions with the verified archive and a clean primary checkout tracking a local bare remote. Stop at the first integration receipt. Count install and workflow commands, including retries and diagnostics. Time spent reading, editing and navigating counts toward elapsed time. Record the volunteer and their consent privately, archive digest, elapsed times, command count, first obstacle, any help and each integrated head. Recheck existing evidence on day seven without prompting a second change.

**Monetization.** `mechanism-proven`: not applicable, since no payment mechanism exists. `demand-validated`: unvalidated. Monetization is deferred. Ordered by distance to a first dollar, using the owner's existing offer catalog: a bounded repository audit built on the existing health report; paid setup and support for adopters; a hosted multi-repository view. None has a named payer. Recognized revenue and collected cash are $0 and unclaimed.

**Economics.** Unit economics and TCO are unknown and labelled unknown. Serving cost is 0 model tokens and $0 by design. Build cost is engineering time, bounded per slice and unmeasured.

**Venture Snapshot.**

| As of · stage | Customer / payer · offer / channel | Last outcome · evidence | Delivery owner · next business outcome | Riskiest H-id · threshold / window | Cash / time bound · source | Next decision · trigger |
|---|---|---|---|---|---|---|
| 2026-11-30 · discover | Solo builder or small team running agents; no payer · fixed, offline gated pipeline · registry unopened | Three packed fixtures reached integration in five commands; [protected merge and verified archive](#release-candidate) | Product owner · observe one outside developer integrate twice | AP-H1/AP-H2 · unaided first integration in five commands and ten minutes; repeat within seven days | $0 · one pilot sitting and one day-seven check | AP-G3 · recheck registry preconditions on owner approval; recruit after verified publication and outreach approval |

## Coverage record

**Join**: `ADOPTABLE-PIPELINE-001@0.2.1` · **As of**: 2026-11-30 · **Owner**: ADLC pipeline architecture
**0**: a working pipeline for one author; a fresh repository cannot start; outside demand unknown · **1**: `Must` conditions AP-V1 to AP-V4 hold, one slice each

| Domain ID | Decision | Source section@revision | Evidence / gap | Owner | Next check / trigger |
|---|---|---|---|---|---|
| C01 Purpose, customer, pain | covered | PRD@0.2.1 | Four behaviours measured; pain `unvalidated`; one evidenced user | Product | AP-H3 |
| C02 Market and timing | deferred | Market observations@0.2.1 | Dated observations of comparable products; no sizing | GTM | After AP-H3 |
| C03 Offer and alternatives | covered | GTM offer table, ADR AP-A1@0.2.1 | Alternatives recorded; differentiation unproven | Product, ADR | AP-H1 |
| C04 Product and experience | covered | Stories, metrics, AP-D1@0.2.1 | Five commands in fresh local fixtures; no interface by design | Product | Demo Skeleton run |
| C05 Architecture and data | covered | TAD@0.2.1 | Contract, components, flows | TAD | Phase 3 |
| C06 Quality, security, AI | covered | Failure table, independence@0.2.1 | No model call; AP-Q4 limit stated | TAD | AP-V3 |
| C07 Decisions and tradeoffs | covered | ADR AP-A1 to AP-A6@0.2.1 | Decisions recorded, including the Phase 3 extension | ADR | Owner review |
| C08 Smallest validated slice | covered | MVP@0.2.1 | Three packed repository fixtures | MVP | Phase 4 exit |
| C09 Acquisition–retention | deferred | GTM@0.2.1 | Channel unopened; AP-H1 and AP-H2 untested | GTM | Phase 8 |
| C10 Business operations | deferred | — | No support process; none needed before an outside adopter | TAD, GTM | Phase 8 |
| C11 Organization and obligations | covered | Role bindings@0.2.1 | License stated; name clearance open (AP-Q1) | TAD, ADR | Before Phase 6 |
| C12 Financial viability | deferred | Economics@0.2.1 | Unknown; $0 scope | GTM | AP-H4 |
| C13 Capital and milestones | not-applicable | — | $0; no funding sought; reviewer: ADLC pipeline architecture | GTM | If funding is sought |
| C14 ADLC execution | covered | Gates, handoff@0.2.1 | Protected source and archive verified; registry and pilot pending | ADLC | AP-G3 |
| C15 Audience projections | deferred | — | No deck or model needed for an owner decision | Venture | Audience handoff |
| C16 Learning and next increment | covered | Decision record, roadmap@0.2.1 | Ranked outcomes with stop conditions | MVP, GTM | Each phase exit |

**Coverage**: 16/16 dispositioned; 10/15 covered; 5 deferred; 1 not applicable.

## Role bindings — reference implementation

The harness is `agentic-os` (license MIT, version 0.1.0), observed at protected `main` `78993d7` on 2026-11-30. The version-control tool is Git, the hosting provider is GitHub and the package registry is npm.

| Role | Repository | Revision | What this artifact consumes | What it must not do |
|---|---|---|---|---|
| Harness and governing artifact | `agentic-os` | `78993d7` | State machine, profile, provider slot, records, setup path; `guides/PRD-TAD-ADR-MVP-GTM.md` at 1.4.54 | Add a second controller or a second product roadmap |
| Planning-guideline owner | `huijoohwee.github.io` | `1325c96` | Guidelines 3.5.1 and templates | — |
| Enrolled consumers | 15 repositories with a profile and a pin | 7 distinct harness revisions | Nothing; they must keep working unchanged | Be required to change their pin form |

**Stages and the existing commands.**

| Stage | Existing command | Note |
|---|---|---|
| Open | `npm run lane -- <scope> --write=<paths>` | State `planned` to `active` in `docs/LANE.md` |
| Publish and hand off | `npm run land -- --message=<commit>` | Commits, publishes the exact head and opens the provider review |
| Integrate | Provider merge after required checks | README: solo maintainers use a pull request and green CI with required approvals set to zero |
| Close | `npm run release:common -- complete --ref=<lane>` | Removes a clean integrated worktree; retains branch and objects |
| Health | `npm run doctor`, `npm run setup` | `setup` installs the hook runtime |

**Implemented component paths**

| Component | Existing owner | Implemented change |
|---|---|---|
| AP-C1 | `profile init`, parsed in `bin/agentic-os-argv.mjs`; identity check in `src/github-provider.mjs`; digest and schema in `src/governance.mjs` | Accept an absent `.agentic-os.json`; detect the remote and canonical branch |
| AP-C2 | `adapters.provider` in the profile; `src/github-provider.mjs`; the provider id is compared to `'github'` in `src/branch-retirement.mjs` | New `src/local-provider.mjs`; provider checks read the adapter id from the profile |
| AP-C3 | The four request operations `claim`, `continue`, `integrate`, `retire` exported from `src/governance.mjs`; guards in `src/lane-state.mjs` | Separate immutable approval and check records in `src/local-provider.mjs` |
| AP-C4 | `__tests__/clonability.test.mjs` (fresh clone and fork bootstrap) | New `__tests__/adoption-path.test.mjs` and three fixture shapes |
| AP-C5 | `docs/LANE.md` state table; the existing `pipeline` command takes a repository and a run identifier and is not this view | `status --pipeline` projects the executable state table and committed profile |
| AP-C6 | `package.json` `exports` and `files`; `lib/dev-release.mjs` holds the repository list | A generated publish manifest; the repository list stays out of it |
| AP-C7 | `bin/agentic-os-hook-runtime.mjs`, a hand-maintained list of recognized runtime digests | Derive the expected runtime from installed bytes |

**Executable checks.** Run `npm run adoption-path` once for AP-V1 through AP-V5. The individual aliases run the same installed-package trial for first profile, host-free lane, approval, adoption and pipeline view. `npm run published-surface` scans the generated archive and checks the source exports. `npm run upgrade-path` exercises two offline registry archives and one setup repair. The three suites participate in affected and full validation. The package scan also runs in `npm run evals`.

All four companion diagrams parsed and rendered to SVG with Mermaid 12.2.0 in a local headless browser on 2026-11-30.

**Local observations.** Three unrelated repository shapes use fresh bare Git remotes and the packed `airvio` executable. The check verifies the installed path, review digest, published and integrated object IDs, missing and stale approvals, and a repeatable pipeline view. The upgrade fixture uses two distinct locally assembled release archives with exact npm lock integrity. No fleet upgrade or outside adoption is established by these fixtures.

**Registry name** (AP-Q1; observed 2026-11-30, not a legal clearance).

| Name | Observation |
|---|---|
| `agentic-os` | Taken on npm by another publisher at version 0.0.2. A bare install by this name fetches unrelated code. |
| `airvio` | Registry returns 404; a scope search for `@airvio` returns no packages; scope ownership not confirmed because npm is not logged in on this machine. The owner selected airvio for the pipeline. The graph product is outside this naming decision. A search found two unrelated trademarks: air-sterilisation equipment in Japan and hospitality in India. |

### Release candidate

[PR #767](https://github.com/huijoohwee/agentic-os/pull/767) integrated the reviewed candidate `5f8a9ef75c0bd96b3c756ae2795b6d5cd10571f5`. Its tree matches protected commit `912a254cedf843a7aaaabcde7e63d3189925a529`. [Protected push CI](https://github.com/huijoohwee/agentic-os/actions/runs/46361162198) passed and canonical doctor passed.

The candidate `airvio@0.1.0` is 284,035 bytes in 74 files, with four exports and zero test files. From a clean checkout of that protected revision, run `npm run --silent pack:pipeline -- --destination=<existing-directory>` (verified with Node 22.22.3 and npm 10.9.8). The rebuilt `airvio-0.1.0.tgz` matched the retained archive byte-for-byte. Pack integrity is `sha512-W/zwB4UR2wBDBQiNmzVX76kZ6cr4a+J9Z+V4A75jk30etFVBqAwNsPbnINxcuZv2huDu7VB2JfjguG6UhpCqvg==`. The [five-step instructions](./FORK.md#first-change-with-a-local-git-remote) start after archive acquisition and environment preparation.

The public npm registry returned HTTP 404 for `airvio` and `npm whoami` returned `ENEEDAUTH` on 2026-11-30. Recheck both after the owner confirms the name and selects and authenticates the publisher. After AP-G3 approval, publish the verified archive to the public npm registry. Compare the registry's `dist.integrity` for `airvio@0.1.0` to this digest, download that exact version with `npm pack airvio@0.1.0 --ignore-scripts --registry=https://registry.npmjs.org/` and verify its bytes before offering it. Stop on a mismatch. Retain the source revision, published version, registry integrity, downloaded archive digest and readback time as the release receipt. [npm publication and integrity](https://docs.npmjs.com/cli/v11/commands/npm-publish/#description)

## Baseline observations — reference implementation

All observations were read-only on tracked source, made on 2026-11-30, surface: authoring. They are baseline measurements, not Evidence References for any VCC. Statuses come from a targeted read and one trial, not a full audit.

| Contract item | Status | Observation |
|---|---|---|
| AP-N1 Fixed order | Present | `docs/LANE.md` defines states, legal transitions and typed refusals such as `blocked-illegal-transition`. Not re-tested here. |
| AP-N2 Lane-only writes | Present | Lanes take `--write` paths; `blocked-canonical-authoring` refuses the canonical worktree. Not re-tested here. |
| AP-N3 Result bound to exact head | Partial | Exact-head publication and provider handoff receipts exist. No approval record exists. |
| AP-N4 Unknown blocks | Present | The trial returned `blocked-fetch-result-unknown` and a health finding of `unknown` for unobservable provider facts. |
| AP-N5 Records; no deletion without proof | Present | `blocked-not-integrated` and retained-operation records. Not re-tested here. |
| AP-C1 First-profile generator | Absent | See AP-B3 and AP-B4. |
| AP-C2 Host-free provider | Absent | See AP-B5. |
| AP-C3 Approval record | Absent | The solo path relies on checks with zero required approvals. |
| AP-C4 Adoption check | Partial | A fresh-clone and fork test exists; no test installs the package into an unrelated repository. |
| AP-C5 Pipeline view | Absent | Stages are in `docs/LANE.md`, checks in the profile, protection at the provider. |
| AP-C6 Publishable surface | Absent | See AP-B7. |
| AP-C7 Upgrade path | Partial | `setup` installs the runtime; see AP-B2 and AP-B8. |

Count: 4 present, 3 partial, 5 absent of 12.

| ID | Named check | Recorded result | Revision |
|---|---|---|---|
| AP-B1 | `git rev-parse HEAD origin/main`; `npm run status` | Both `78993d7`. One active lane on this device, held by another writer; 46 open pull requests observed. | `78993d7` |
| AP-B2 | `npm run doctor` in the canonical checkout | Exit 1; 16 failures from one cause: the configured hook runtime is not the one the current source expects. | `78993d7` |
| AP-B3 | Trial A: packed package installed into a new repository; `setup`, `profile init`, `doctor`, `start` | 0 of 4 succeed. `setup`: `blocked-repository-profile-missing`. `profile init`: `ENOENT` on the absent profile. `doctor` and `start`: `blocked-repository-trust-missing`. | `78993d7` |
| AP-B4 | Trial B: a hand-written profile | Refused: `profileDigest mismatch`. The generator needs an already valid profile. | `78993d7` |
| AP-B5 | Trial C: a valid profile copied from the harness, with a local-path remote | `profile init` refused: `blocked-provider-repository-identity`. | `78993d7` |
| AP-B6 | Trial D: the same with a GitHub-shaped remote URL | `profile init` and `setup` succeed. `doctor` exits 1, asking for provider workflows, manifest scripts and provider observation. `start` refuses a checkout directory named differently from the repository, then `blocked-fetch-result-unknown`. No lane was created. | `78993d7` |
| AP-B7 | `npm pack`; `package.json` | 2,339,491 bytes, 736 files, 10.7 MB unpacked, including 304 test files. 185 export paths: 86 agent runtime, 23 test files, 21 agent documents. 52 scripts, 6 binaries. The owner's account name appears in 77 shipped non-test files, 25 of them code. | `78993d7` |
| AP-B8 | `npm run doctor` in ten enrolled checkouts; pins read from each manifest | 9 of 10 exit 1 with the hook-runtime cause; 1 passes. 15 consumers hold 7 distinct harness revisions, 0 to 399 commits behind. The latest protected commit adds one entry to the recognized-runtime list. | `ca562fc`, list read at `78993d7` |
| AP-B9 | Hosting-provider metadata | 0 stars, 1 fork, no release. 626 merged pull requests, median 5 minutes from open to merge; 760 of 762 by one author. | 2026-11-30 |
| AP-B10 | `npm run evals`; `wc -l -c` on this file | `evals` exits 0. This file is under 600 lines and under 128,000 bytes. Diagrams AP-D1 to AP-D4 were not rendered; no diagram tool is installed. `npm run check` and `npm run check:all` were not run. | `ca562fc` |

## Market observations — reference implementation

Read on 2026-11-30 from each publisher's own page or the cited survey. They are context for C02 and C03, not market sizing.

| Product | What it sells | Source |
|---|---|---|
| Conductor | A free desktop application that runs agents in isolated worktrees for review and merge; raised a $22M Series A in March 2026 | [conductor.build](https://www.conductor.build/blog/series-a) |
| Factory | An enterprise platform with governed multi-agent work; raised $200M at a $5B valuation in September 2026 | [factory.com](https://factory.com/news/5-billion-valuation) |
| Graphite, Mergify, Aviator, Trunk | Merge queues and stacked changes at roughly $20 to $50 per developer per month | [Graphite](https://graphite.com/docs/billing-plans), [Mergify](https://mergify.com/pricing), [Aviator](https://www.aviator.co/pricing), [Trunk](https://www.trunk.io/pricing) |
| GitHub Enterprise AI Controls | Agent audit logs, policies and session tracking inside the enterprise plan | [GitHub changelog](https://github.blog/changelog/2026-02-26-enterprise-ai-controls-agent-control-plane-now-generally-available/) |
| Survey of sixteen orchestrators | Deterministic pipelines with human gates are almost all internal builds; products on sale mostly hand off to the agent | [jackkora.com](https://jackkora.com/p/mapping-the-ai-coding-orchestrator) |

**Risk register.**

| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| The approval gate is passed by an agent using the operator's shell | unknown | a merge nobody approved | State the limit (AP-Q4); record who acted; prefer provider-side approval where a second account exists | TAD |
| A generated profile is trusted without being read | medium | wrong repository identity or gates | The generator prints only; trust needs a commit and setup | TAD |
| Local integration bypasses host protection | medium | unprotected canonical branch | Human gate declared by default under the host-free provider (ADR AP-A2) | TAD |
| The narrowed surface breaks an existing consumer | low | consumer build failure | Source installs keep the full surface; AP-V6 checks existing imports | TAD |
| A similar registry name leads users to another publisher's package | medium | supply-chain exposure | AP-Q1 before publication; instructions always name the exact package | Product |
| The host provides the same gates natively | medium | no differentiation | AP-H3 before further investment | GTM |
| This join goes stale when the governing artifact is revised | medium | broken reference | Refresh the join at the next revision | Product |
| Readiness is overclaimed | low | unproven-claim | Track local fixture evidence, protected integration, public distribution and outside adoption independently | Product |

**Git handoff.** The original lane starts at `e215762`. See the [release candidate](#release-candidate) for the protected merge and package evidence. Registry delivery and volunteer observations are pending.
