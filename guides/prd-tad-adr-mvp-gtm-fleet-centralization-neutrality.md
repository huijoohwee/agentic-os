---
title: "Fleet centralization and neutrality enforcement"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.1.0"
revision: "0.1.0"
date: "2026-11-29"
lang: "en-US"
frontmatter_contract: "required"
owner: "Lifecycle governance"
continuity_id: "fleet-centralization-neutrality"
prd_revision: "0.1.0"
tad_revision: "0.1.0"
adr_revision: "0.1.0"
mvp_revision: "0.1.0"
gtm_revision: "0.1.0"
local_rung: "undocumented"
delivered_rung: "undocumented"
lifecycle_status: "proposed"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--fleet-centralization-neutrality"
agent_id: "cursor-agent"
upstream: "fleet-registry@1.0.3"
guideline_revision: "3.5.1"
source_docs:
  - "huijoohwee.github.io@c6d923bd7ff76ba30531afa95cc1d5c8b932414f:guidelines/prd-tad-adr-mvp-gtm-guidelines.md"
  - "huijoohwee.github.io@c6d923bd7ff76ba30531afa95cc1d5c8b932414f:guidelines/prd-tad-adr-mvp-gtm-templates.md"
---

# Fleet centralization and neutrality enforcement

A maintainer of several products that share source owners must be able to trust one answer to two questions: is every shared capability consumed from its single owner, and can a new product adopt those owners without the owners changing for it. Today the ownership registry answers the first on paper while most of the fleet is never checked, and three owners carry knowledge of their consumers.

This artifact is one joined record at `fleet-centralization-neutrality@0.1.0`. Product and repository names appear only in the sections labelled reference implementation.

## Scope and join

- **Upstream.** `fleet-registry@1.0.3` owns the operator rules, the registry and the reuse-proof design. This artifact adds no operator rule and changes none. It closes gaps in how those rules are enforced and removes consumer knowledge from owners.
- **Conflict rule.** Where a statement here disagrees with the upstream artifact or with an owner's published contract, the upstream or the owner governs and this artifact is revised.
- **0.** One read-only audit on 2026-11-29 found the enforcement gaps listed in [Baseline observations](#baseline-observations--reference-implementation). Buyer pain, willingness to pay and market size are unknown.
- **1.** The four `Must` conditions FCN-V1 to FCN-V4 hold on the protected branches of the registered repositories, each with its own Evidence Reference, observed over one release wave of each affected owner.
- **Not in scope.** New shared capabilities, a hosted registry, product behavior, and any production delivery.

## PRD

### Problem statement

Shared-owner rules exist, yet a maintainer cannot tell from a green gate whether the fleet obeys them. The real ownership scan fails while the gate that should run it passes on fixtures. Most repositories pass the reuse audit with an empty check list. A shared style profile reads names that only one consumer defines. Adding a consumer requires edits to owner code. The impact is silent divergence: a second implementation, a stale pin or a private override can ship behind a passing check. The opportunity is to make the existing checks tell the truth for every registered repository, at zero spend, before more consumers arrive.

### Personas and journey stage

| Persona | Job to be done | Journey stage addressed |
|---|---|---|
| Maintainer | Know whether a change obeys single ownership before publishing it | Check candidate |
| Consumer integrator | Adopt shared owners in a new product without asking owners to change | Enroll proof |
| Source owner | Change shared semantics once and see which consumers are affected | Repair at owner |
| Release operator | Advance consumer pins knowing each pin is on the owner's protected branch | Release pin |

### Pain-point-to-feature mapping

Evidence status for every pain below is measured behavior from the single audit named above. It is scoped problem evidence for one fleet, not validated buyer pain.

| Pain | Hook | Break | Fix | Close | Reuse or build |
|---|---|---|---|---|---|
| FCN-P1 The gate is green while the real ownership scan fails | "Is main really conformant?" | The scan runs only against fixtures | FCN-F1 | The gate result equals the real-fleet result | Reuse the existing scan; extend with a single-repository mode |
| FCN-P2 A repository with owner dependencies passes with nothing checked | "Zero findings" means zero checks | Dependency coverage is skipped when a repository has no bindings | FCN-F2 | Every registered repository is inspected | Extend the existing reuse checker |
| FCN-P3 Lifecycle code and the registry disagree on which repositories exist | One repository is released by the tool but absent from the registry | Two lists of repositories | FCN-F3 | One repository set | Reuse the registry; add one entry or one recorded exclusion |
| FCN-P4 A consumer can restyle shared controls without touching the owner | A shared control looks different in one product | The shared profile falls back to consumer-private names | FCN-F4 | Shared profile reads only shared names | Extend the shared UI owner; consumers map in their own adapter |
| FCN-P5 Onboarding a consumer needs owner code changes | "Add a row for my product" | Consumer facts are hard-coded in lifecycle code | FCN-F5 | A consumer onboards with its own profile and registry data | Extend the existing repository profile |
| FCN-P6 A support repository cannot release without a product | Owner release waits for a consumer | Support-to-consumer and same-tier pins | FCN-F6 | Release order is derivable and acyclic | Reuse the registry graph; owners decide each inversion |
| FCN-P7 A gate-tool pin points at a commit outside the protected branch | The pinned commit can disappear | Pin reachability is not checked for the gate tool | FCN-F7 | Every tool pin is on the protected branch | Extend the existing consumer release check |

Ranking follows proximity to what is built: FCN-F1 to FCN-F3 need only existing checkers and data; FCN-F4 needs one owner change plus consumer adapters; FCN-F5 to FCN-F7 need design decisions by several owners.

### User stories, acceptance criteria and VCCs

| ID | Priority | Story | Acceptance | VCC |
|---|---|---|---|---|
| FCN-F1 | Must | As a maintainer I want the integration gate to run the real ownership scan so that green means conformant | Given the registered repository roots at their protected revisions, when the ownership scan runs, then it reports success with zero findings, and the lifecycle owner's required check runs the same rules on real content | **FCN-V1** Verify the scan reports `ok: true` with zero findings by the ownership-scan command exiting 0 over every registered root, with no scan rule relaxed, no planning document deleted to pass, and historical exclusions added only by exact path and digest |
| FCN-F2 | Must | As a consumer integrator I want every owner dependency checked so that an unenrolled dependency cannot pass | Given a registered repository with zero bindings, when its manifest declares a dependency on a registered owner, then the explicit reuse audit fails and names the dependency | **FCN-V2** Verify a seeded unregistered owner dependency in a zero-binding repository is refused by the reuse checker's qualification run, with every currently accepted binding still accepted and every declared consumer edge carrying a proof or an explicit registry disposition |
| FCN-F3 | Must | As a release operator I want one set of repositories so that tooling and registry agree | Given the registry and lifecycle release data, when their repository identities are compared, then the sets are equal or each difference is a recorded exclusion with a reason | **FCN-V3** Verify the two sets are equal by a set-comparison check exiting 0, with no second registry file created |
| FCN-F4 | Must | As a source owner I want the shared profile to read only shared names so that no consumer can restyle shared controls privately | Given the published shared profile, when its style references are counted, then none is outside the shared namespace and each enrolled consumer's design check still passes | **FCN-V4** Verify the count of consumer-private names in the shared profile is 0 by a pattern count at the candidate revision and by the existing design conformance check passing for every consumer in the design consumer matrix, with rendered token values unchanged for those consumers |
| FCN-F5 | Should | As a consumer integrator I want to onboard with my own profile so that owners do not change for me | Given a fixture consumer, when it adds its profile and registry data, then it becomes checkable and releasable with zero lifecycle code changes | **FCN-V5** Verify lifecycle code outside catalogs and tests names zero consumer identities by a search count of 0, with every currently supported consumer's existing verification still passing |
| FCN-F6 | Should | As a source owner I want an acyclic release order so that I never wait on a product | Given the registry and committed manifests, when the build and release graph is derived, then it has no cycle and no edge from a lower tier to a higher tier | **FCN-V6** Verify the derived graph is acyclic and tier-ordered by a graph check exiting 0, with runtime request and reply relationships described separately and not counted |
| FCN-F7 | Should | As a release operator I want every tool pin on the protected branch so that a pin cannot be orphaned | Given a consumer's lifecycle tool pins, when each is resolved, then each is reachable from the lifecycle owner's protected branch | **FCN-V7** Verify zero tool pins are unreachable by the consumer release check at the candidate revision, with pins remaining full commit identifiers |

### Success metrics

Baselines come from [Baseline observations](#baseline-observations--reference-implementation).

| Metric | Baseline | Target | Timeline |
|---|---|---|---|
| Real-fleet ownership scan result | Fails; 1 conflict confirmed by the tool, 13 documents by replication | Passes with zero findings | Phase 1 |
| Registered repositories whose reuse audit inspects at least one dependency or records none exist | 4 of 14 | All registered | Phase 2 |
| Declared consumer edges with a proof or explicit disposition | 20 of 44 | 44 of 44 | Phase 2 |
| Consumer-private names read by the shared profile | 32 | 0 | Phase 3 |
| Lifecycle code files naming a consumer product | 8 | 0 | Phase 4 |
| Support-to-consumer or same-tier pins | 4 | 0, or each justified by an owner decision | Phase 5 |
| Gate-tool pins outside the protected branch | 1 commit, pinned by 6 repositories | 0 | Phase 2 |
| Readiness rung (local / delivered) | undocumented / undocumented | dev-proven / undocumented | After Phase 3 |
| Time-to-value (TTV steps) | 16 invocations plus manual analysis | At most 2 steps | Phase 2 |
| Time-to-value (TTV elapsed) | Unmeasured; one uncontrolled session took about 17 minutes | At most 10 minutes on a prepared checkout | Phase 2 |
| Token cost / month | 0; the checks make no model call | 0 | Every phase |
| Monthly TCO | 0 | 0 | Every phase |
| ROI score | Unscored | Unscored until the economics owner's template is applied | Before baseline |

### Agent experience assessment

Unassessed at `fleet-centralization-neutrality@0.1.0`. No maturity rubric revision was loaded and no user study exists. Gap owner: Product. Next check: one timed, uncoached run of the Demo Skeleton.

### MoSCoW priority and min-viable scope

- **Must:** FCN-F1, FCN-F2, FCN-F3, FCN-F4. Each removes a way for a passing check to hide a violation of an existing rule.
- **Should:** FCN-F5, FCN-F6, FCN-F7. Each needs a decision by more than one owner.
- **Could:** a single read-only fleet report that joins the scan, the reuse audits and pin staleness.
- **Won't (this increment):** one fleet-wide revision per owner; splitting vendor connectors out of the gateway owner's package; moving product theme profiles out of the shared UI owner; moving the shared UI owner's delivery route out of the product that hosts it; a hosted registry.
- **Min-viable scope:** the four `Must` conditions on protected branches. Nothing from the lower tiers is included.

### Out of scope, dependencies and open questions

- **Out of scope:** semantic equivalence of rewritten code, provider access, product data and any deploy.
- **Dependencies:** the upstream artifact's registry and reuse checker; each affected repository's own protected integration; the shared UI owner's design ownership contract.
- **Ecosystem outcome:** a maintainer learns the fleet's conformance in one sitting. Value exchanged is avoided rework; payer evidence is absent. Joins the TAD Ecosystem Contract at this revision.
- **Reuse outcome:** consumers are three products and eleven support repositories. Observed drift is in the baseline. Integration time, repeated actions and support cost are unmeasured.

| ID | Question or recorded decision | Decision owner |
|---|---|---|
| FCN-Q1 | Repair the five-role join at each owner. Retain dated evidence and reconcile additional family conflicts found by the full scan. | The document's source owner |
| FCN-Q2 | Register the archive repository as a reference member. | Lifecycle governance |
| FCN-Q3 | Retire consumer-private fallback names in the shared profile. Consumers provide shared inputs. | Shared UI owner |
| FCN-Q4 | Do development-tool pins and the lifecycle owner's content pins count as release-order edges? | Lifecycle governance |
| FCN-Q5 | Record a reason and owning contract for each non-byte edge. Check every package dependency against its owner. | Lifecycle governance |
| FCN-Q6 | Does the existing consumer release check already test pin reachability? A search for an ancestry test found none; `source=unverified`. | Lifecycle governance |

## TAD

### Overview

**From registry data and committed candidate objects to a gate result.** The existing checkers read the registry, the candidate's manifests, pins and planning frontmatter, and owner bytes at the pinned revision, then report accepted checks or a typed refusal. This artifact changes which inputs are always read and where consumer facts live. It adds no component.

### Journey to system mapping

| Journey stage | Workflow | Data flow | Orchestration / harness flow | Topology node | Component |
|---|---|---|---|---|---|
| Discover owner | N/A: unchanged from upstream | Registry to discovery result | N/A: deterministic lookup, no AI pipeline | N/A: one local process | FCN-C1 |
| Enroll proof | FCN-D2 | FCN-D3 | N/A: no AI pipeline | N/A: one local process | FCN-C1, FCN-C4 |
| Check candidate | FCN-D2 | FCN-D3 | N/A: no AI pipeline | N/A: one local process or one gate job | FCN-C2, FCN-C3, FCN-C7 |
| Repair at owner | FCN-D2 | N/A: owner edits its own source | N/A: no AI pipeline | N/A: no runtime placement | FCN-C5 |
| Release pin | N/A: unchanged from upstream | N/A: unchanged from upstream | N/A: no AI pipeline | N/A: no deploy in scope | FCN-C6, FCN-C7 |

Flow-type classification: user journey applies (FCN-D1); workflow applies (FCN-D2); data flow applies (FCN-D3); orchestration or harness flow is not applicable because every check is deterministic and makes no model call; runtime topology is not applicable because checking runs as one local process or one gate job with no network placement. Build and release structure is drawn as a component topology (FCN-D4).

### Component specifications and reuse record

Every row reuses or extends an existing owner. Paths and revisions are in [Role bindings](#role-bindings--reference-implementation).

| Component | Responsibility | Decision and smallest delta | Runtime boundary | VCC | Evidence Reference | Local / delivered rung |
|---|---|---|---|---|---|---|
| FCN-C1 Ownership registry | Registry declares one owner per capability | Reuse; add the missing repository entry or exclusion; admit an edge disposition if FCN-Q5 resolves yes | Pure data | FCN-V2, FCN-V3 | None yet | undocumented / undocumented |
| FCN-C2 Ownership scan | Scan rejects conflicting planning authority | Extend owner: a single-repository mode that applies the same frontmatter rules, callable from each repository's required check; the cross-repository join stays on demand | Reads local objects; no network | FCN-V1 | None yet | undocumented / undocumented |
| FCN-C3 Reuse checker | Checker rejects unenrolled owner dependencies | Extend owner: run dependency coverage when a repository has zero bindings | Reads committed objects; executes no candidate code | FCN-V2 | None yet | undocumented / undocumented |
| FCN-C4 Baseline catalog | Catalog binds each consumer's audited baseline | Reuse; add an entry only if FCN-Q2 resolves to membership | Pure data | FCN-V3 | None yet | undocumented / undocumented |
| FCN-C5 Shared UI profile | Profile defines shared control tokens | Extend owner: remove consumer-private names; each consumer maps its names in its own adapter | Browser style sheet | FCN-V4 | None yet | undocumented / undocumented |
| FCN-C6 Repository profile | Profile states a repository's identity and checks | Extend owner: carry the release facts now hard-coded in lifecycle code | Pure data in the consumer | FCN-V5 | None yet | undocumented / undocumented |
| FCN-C7 Consumer release check | Check rejects unverifiable tool pins | Extend owner: require reachability from the protected branch, subject to FCN-Q6 | Reads local objects | FCN-V7 | None yet | undocumented / undocumented |

**Dependency order.** Portable contracts and tokens, then domain engines, then runtime and composition owners, then consumer products; lifecycle tooling is a development dependency of every tier (FCN-D4). Sharing is by declared export or exact pin, never by sibling source import.

**Invocation join.** No route is added. The existing command-line entry points and the existing read-only capability discovery tool are reused. No `/`, `#` or `@` route changes. Every check runs offline against local objects; there is no browser or device surface.

**Compatibility cases.** A repository with no manifest; a repository with manifests and no owner dependency; a dependency declared by origin address rather than package name; a planning document with a continuity identifier and absent role revisions; a historical document whose digest changed; a tool pin that is a full identifier on an unmerged branch.

**Migration and recovery.** Owner check first, then exact consumer pin, then consumer adapter. Revert a checker together with its bindings. Revert a consumer to its last verified pin. No persisted data changes.

**Budgets.** Zero new modules and zero always-load delta. Each lifecycle-owner change stays within the owner's file and module budgets. Model tokens: 0 per feature. Iterations: at most 3 alignment cycles and 3 mechanical repair attempts per check. Wall clock: 10 seconds per scan, as already bounded upstream.

### Integration contracts and ecosystem contract

**Interface:** existing checker command lines and their report schemas. **Protocol:** local process. **Format:** structured text reports. **Errors:** typed refusal naming capability, expected owner, path and repair; nonzero exit.

| Participant / job | Value exchange / payer | Native owner / exact revision | Interface / authority | Current evidence / gap | Cost, privacy and exit |
|---|---|---|---|---|---|
| Maintainer / learn conformance | Avoided rework; no payer evidence | FCN-C2, FCN-C3 at the bound revisions | Read-only reports; no authority | Baseline audit; FCN-V1, FCN-V2 unmet | Zero spend; local only; stop using the check |
| Consumer integrator / onboard | Shorter adoption; unmeasured | FCN-C1, FCN-C6 | Own profile plus registry data; integration by protected merge | FCN-V5 unmet | Zero spend; revert own pin |
| Source owner / change once | Fewer divergent copies; unmeasured | FCN-C5 and each owner's export | Owner's own protected integration | FCN-V4 unmet | Zero spend; revert owner revision |
| Release operator / advance pins | Pins that cannot be orphaned | FCN-C7 | Existing release workflow; each effect needs its own authority | FCN-V7 unmet | Zero spend; keep last verified pin |
| Evaluator / judge conditions | Verdicts no participant self-grades | The required gate of each repository | Reads surfaced check output only | No verdict recorded yet | None |

**Developer path.** Discover the owner in the registry, rehearse the reuse audit locally, add bindings and profile, pass the required gate, then advance pins after each owner integrates. **External seams.** None; no provider, fee or quota enters this increment.

**Value-moving flow.** Not applicable: no asset, payment or settlement is involved. Reviewer: Lifecycle governance.

**Human-in-the-loop gates.** Protected-merge approval in each affected repository; owner review where a check cannot decide semantic equivalence; the decision owners of FCN-Q1 to FCN-Q5. Each gate's evidence is the review record and its rollback is the revert named above.

### Quality attributes

| Attribute | Scenario | Pattern | Validation |
|---|---|---|---|
| Performance | A full scan stays within the upstream bounds | Bounded reads and early stop | Existing bound tests |
| Scalability | A new consumer adds data, not owner code | Consumer-owned profile | FCN-V5 fixture |
| Security | A candidate cannot execute code in the gate | Read committed objects only | Existing checker design; unchanged |
| Observability | A refusal names owner, path and repair | Typed report | Report schema tests |
| Token cost | No model call | Deterministic checks | Zero by construction |
| Offline behaviour | Checks run without a network | Local objects and cached owner sources | Run with the network disabled |
| TCO | Zero spend in every deployment model; only local and hosted-free gate minutes are used | Reuse existing gates | Cost receipts at each task outcome |
| Device reach | Not applicable: command-line and gate surfaces only | — | Reviewer: Lifecycle governance |

### Architecture diagrams

**Diagram FCN-D1** · Class: Journey stage map · Notation: flowchart LR · Version: 1 — 2026-11-29
**Caption**: User journey flow: a maintainer moves from finding an owner to releasing a pin, and a failed check always routes back through repair at the owner, never around it.

```mermaid
flowchart LR
  discover["Discover owner<br/>maintainer · journey stage"]
  enroll["Enroll proof<br/>consumer integrator · journey stage"]
  check["Check candidate<br/>evaluator · journey stage"]
  repair["Repair at owner<br/>source owner · journey stage"]
  release["Release pin<br/>release operator · journey stage"]
  discover -->|"registry lookup"| enroll
  enroll -->|"binding recorded"| check
  check -->|"typed refusal"| repair
  repair -->|"new owner revision"| check
  check -->|"pass"| release
```

| Node | Persona | Touchpoint | Feature |
|---|---|---|---|
| discover | Maintainer | Registry discovery | Upstream, unchanged |
| enroll | Consumer integrator | Registry binding and own profile | FCN-F2, FCN-F3, FCN-F5 |
| check | Evaluator | Required gate | FCN-F1, FCN-F2, FCN-F7 |
| repair | Source owner | Owner source | FCN-F4, FCN-F6 |
| release | Release operator | Pin advance | FCN-F7 |

**Diagram FCN-D2** · Class: User workflow · Notation: sequenceDiagram · Version: 1 — 2026-11-29
**Caption**: Workflow flow: the gate reads the registry and the committed candidate, and answers with either a list of what it checked or a refusal that names the repair; an empty check list is no longer a pass.

```mermaid
sequenceDiagram
  participant maintainer as Maintainer · author
  participant gate as Integration gate · evaluator
  participant registry as Ownership registry · store
  participant candidate as Consumer candidate · committed objects
  maintainer->>gate: submit candidate revision
  gate->>registry: read owners, bindings and repository set
  gate->>candidate: read manifests, pins and planning frontmatter
  alt every dependency enrolled and proven
    gate-->>maintainer: pass with checked list and revisions
  else unenrolled dependency or failing document
    gate-->>maintainer: typed refusal naming owner, path and repair
  end
```

| Participant | Happy path | Alternate path | Error path |
|---|---|---|---|
| maintainer | Receives the checked list | Repairs and resubmits | Escalates an undecidable case to owner review |
| gate | Reports accepted checks | Reports stale pins without failing | Refuses with a typed finding |
| registry | Supplies owners and bindings | Supplies an explicit disposition | Malformed registry stops the gate |
| candidate | Supplies committed bytes | Supplies no manifest; recorded as none | Unreadable object stops the gate |

**Diagram FCN-D3** · Class: Data flow · Notation: flowchart LR · Version: 1 — 2026-11-29
**Caption**: Data flow: three inputs meet in one verifier and nothing but a report leaves it, so credentials and product data stay with the consumer.

```mermaid
flowchart LR
  registry["Ownership registry<br/>store · data"]
  owner["Owner source at pin<br/>producer · committed bytes"]
  candidate["Consumer candidate<br/>producer · committed bytes"]
  verifier["Verifier<br/>evaluator · local process"]
  report["Report<br/>consumer · structured text"]
  registry -->|"owners, bindings, repository set"| verifier
  owner -->|"revision and digest"| verifier
  candidate -->|"manifests, pins, frontmatter"| verifier
  verifier -->|"accepted checks or typed refusal"| report
```

| Node | Input | Output | Schema owner |
|---|---|---|---|
| registry | — | Owners, bindings, repository set | FCN-C1 |
| owner | — | Bytes at the pinned revision | Each source owner |
| candidate | — | Manifests, pins, frontmatter | Each consumer |
| verifier | The three inputs | Accepted checks or refusal | FCN-C2, FCN-C3, FCN-C7 |
| report | Verifier result | Gate result | Existing report schemas |

**Diagram FCN-D4** · Class: Component topology · Notation: flowchart TB · Version: 1 — 2026-11-29
**Caption**: Target build and release order: every pin points down a tier, so a lower tier never waits on a higher one. All nodes exist today; the edges show the target, and the pins that currently break it are listed in the baseline. Content pins held by lifecycle tooling are outside this view pending FCN-Q4.

```mermaid
flowchart TB
  products["Consumer products<br/>consumer · product repositories"]
  composition["Runtime and composition owners<br/>producer · source owners"]
  engines["Domain engines<br/>producer · source owners"]
  contracts["Portable contracts and tokens<br/>producer · source owners"]
  lifecycle["Lifecycle tooling<br/>gateway · development tool"]
  mirror["Production mirror<br/>store · generated projection"]
  products -->|"exact pin"| composition
  products -->|"exact pin"| engines
  products -->|"exact pin"| contracts
  composition -->|"exact pin"| engines
  composition -->|"exact pin"| contracts
  engines -->|"exact pin"| contracts
  products -->|"development tool pin"| lifecycle
  composition -->|"development tool pin"| lifecycle
  engines -->|"development tool pin"| lifecycle
  contracts -->|"development tool pin"| lifecycle
  products -->|"generated bytes"| mirror
```

| Node | Members by role | Component |
|---|---|---|
| products | Commerce product, trading product, spatial game product | Consumers of FCN-C1 to FCN-C7 |
| composition | Graph runtime owner, composition surface owner | Source owners |
| engines | Workbook owner, record owner | Source owners |
| contracts | Geography core owner, shared UI owner, gateway owner, planning-guideline owner | FCN-C5 and source owners |
| lifecycle | Lifecycle owner | FCN-C1, FCN-C2, FCN-C3, FCN-C4, FCN-C6, FCN-C7 |
| mirror | Production mirror | Projection; owns no source |

### Diagram register

No graph canvas surface is declared, so projection is not claimed and no projected counts are recorded. Counts below are read from the notation source.

| Diagram | Class | Notation | Surface | Projects | Nodes | Edges | Clusters | Version |
|---|---|---|---|---|---|---|---|---|
| FCN-D1 | Journey stage map | flowchart LR | Static Markdown | Not checked | 5 | 5 | 0 | 1 |
| FCN-D2 | User workflow | sequenceDiagram | Static Markdown | Not checked | 4 | 5 | 0 | 1 |
| FCN-D3 | Data flow | flowchart LR | Static Markdown | Not checked | 5 | 4 | 0 | 1 |
| FCN-D4 | Component topology | flowchart TB | Static Markdown | Not checked | 6 | 11 | 0 | 1 |

### Deployment strategy and deploy boundary register

No deployment is in scope. Source changes integrate by each repository's protected merge. Rollback is a revert of the owner change and restoration of the prior consumer pin.

| Boundary | From lane | To lane | Evidence Reference | Operator instruction | Rollback statement | State |
|---|---|---|---|---|---|---|
| Source integration | Authoring | Mirror | FCN-E5 | Land the source owner first through its required checks, then rebuild and audit | Revert the merge and restore the prior pin | open · first owner integrated |
| Delivery | Mirror | Delivery | None; not in scope | none | Not applicable: nothing is delivered | closed |

## ADR

The selection pipeline for platform, vendor, provider, channel, price or funder choices is not applicable: no such choice is made. Each decision below is **Proposed** on 2026-11-29 and belongs to the named owner.

### ADR FCN-A1: Enforce through the existing checkers

- **Context.** The rules exist upstream; the gap is that checks skip most repositories and the ownership scan never runs on real content in a gate.
- **Decision.** Extend the existing scan with a single-repository mode and the existing reuse checker with zero-binding coverage. Each repository's required check runs them through its pinned lifecycle tool. The cross-repository join remains an on-demand and pre-publication check.
- **Alternatives.** (1) Status quo: no work, and the gate keeps misreporting. (2) A new fleet-audit controller or hosted service: one place to look, but a second controller, an availability dependency and a conflict with the upstream decision against a hosted registry. (3) Run the all-roots scan in one gate: truthful, but one gate would hydrate every repository, which exceeds the measured need. Every option is free and open source; no proprietary alternative exists to compare.
- **Reuse compatibility.** Direct owner reuse. The single-repository mode must accept and reject exactly what the all-roots collection step accepts and rejects for that repository; prove it with the existing fixtures run through both modes.
- **TCO impact.** Infrastructure, egress and token cost are 0 for every option. Operations burden is low for the chosen option and medium for a second controller.
- **Consequences.** Positive: green means checked. Negative: repositories that passed vacuously may fail until enrolled. Neutral: the cross-repository join still needs an operator to run it.
- **Recovery and revisit.** Revert the checker change with its bindings. Revisit if a repeated escape shows the on-demand join is skipped.

### ADR FCN-A2: Consumers map onto shared names

- **Context.** The shared profile falls back to names defined by individual consumers. The owner's published contract already states that a local fallback or style override is not a valid compatibility path.
- **Decision.** The shared profile reads only shared names. A consumer that still uses private names maps them to shared names in its own adapter. This applies the owner's existing contract to the owner's own style sheet. The shared UI owner decides (FCN-Q3).
- **Alternatives.** (1) Keep the fallbacks: zero work, private restyling stays possible. (2) Declare the private names as supported configuration: honest, but it enlarges the shared contract by one product's vocabulary. (3) Consumer-side mapping: one-time adapter work per affected consumer. All options are free and open source.
- **Reuse compatibility.** Rendered token values must be unchanged for every enrolled consumer; prove it with each consumer's existing design check before and after.
- **TCO impact.** 0 for every option; operations burden is low.
- **Consequences.** Positive: one way to change shared controls. Negative: affected consumers must ship an adapter mapping before advancing their pin. Neutral: product theme profiles stay with the shared UI owner, as its contract states.
- **Recovery and revisit.** Consumers stay on their last verified pin until their mapping passes. Revisit if a consumer cannot express a needed difference through shared names.

### ADR FCN-A3: Consumer facts live with the consumer, and tiers order releases

- **Context.** Lifecycle code holds per-consumer release facts and probe paths, and four pins run from a lower tier to a higher or equal one.
- **Decision.** Move per-consumer facts into each consumer's repository profile or the registry. Adopt the tier order in FCN-D4 as the release order. Each owner of a breaking pin decides how to invert it. Lifecycle governance decides.
- **Alternatives.** (1) Status quo: each new consumer edits owner code. (2) One central catalog of consumer facts in the lifecycle owner: data instead of code, but the owner still changes per consumer. (3) Consumer-owned profile: the owner stays unchanged. All options are free and open source.
- **Reuse compatibility.** Extend the existing profile schema; do not add a second profile file. Existing consumers keep their current verification behavior.
- **TCO impact.** 0 for every option; operations burden is low after migration.
- **Consequences.** Positive: onboarding is data only. Negative: a profile schema change must roll out to every consumer. Neutral: FCN-Q4 may exempt development-tool pins from the order.
- **Recovery and revisit.** Keep the code table as a contract-only shim until every consumer's profile carries the facts, then remove it. Revisit when a third product tier appears.

## MVP

**Authoring evidence.** The local scan and set comparison pass. The staged archive transition and consumer design matrix still have open gates. Exact candidates, observations and limits appear in the reference implementation sections. Protected integration and delivery remain closed.

**Projects:** PRD `Must` features FCN-F1 to FCN-F4 · TAD components FCN-C1 to FCN-C5 · ADR FCN-A1, FCN-A2 at `fleet-centralization-neutrality@0.1.0`.

| Feature | VCC | Evidence Reference | Local rung | Delivered rung |
|---|---|---|---|---|
| FCN-F1 | FCN-V1 | Local join and required-check wiring, FCN-E1 | undocumented | undocumented |
| FCN-F2 | FCN-V2 | Local qualification and one refused consumer, FCN-E2 | undocumented | undocumented |
| FCN-F3 | FCN-V3 | Local registry/release comparison, FCN-E3 | undocumented | undocumented |
| FCN-F4 | FCN-V4 | Owner count and bounded render comparisons, FCN-E4 | undocumented | undocumented |

**Demo Skeleton** — budget 600 seconds.

| Beat | Bound | Content |
|---|---|---|
| Hook | 60 s | Show a green gate beside the failing real-fleet scan |
| Probe | 120 s | Seed an unenrolled owner dependency in a zero-binding repository |
| Reveal = FCN-V2 | 120 s | The reuse audit refuses it and names the dependency |
| Run the fleet check | 240 s | Run the scan and the reuse audit across the registered repositories; read the report |
| Close | 60 s | Restore the fixture; the same commands pass |

**Domain-object rubric.** The domain object is an ownership proof: one consumer edge joined to owner bytes at an exact revision. Level unassessed; the maturity rubric was not loaded. Blocker for any level claim: no Evidence Reference exists yet.

### Roadmap

**Owner and join:** Lifecycle governance · `fleet-centralization-neutrality@0.1.0`. Time and size figures are unmeasured estimates. Spend cap is 0 and model-token cap is 0 in every phase.

| Phase / outcome | Pain evidence / rank | Reuse / new delta / owner | Prerequisite / exit VCC | Bounds / wait condition | Stop, recovery / next check |
|---|---|---|---|---|---|
| 1 Gate truth | FCN-P1, FCN-P3 measured / first: only data and frontmatter | Existing scan and registry / frontmatter repairs, one registry decision / each document owner | FCN-Q1, FCN-Q2 answered / FCN-V1, FCN-V3 | 60 active minutes; 13 documents; no code / waits on each repository's protected merge | Stop if a rule must be relaxed to pass; revert edits / rerun the scan |
| 2 No empty pass | FCN-P2, FCN-P7 measured / second: one checker change | Existing reuse checker and release check / zero-binding coverage, reachability / Lifecycle governance | Phase 1; FCN-Q5, FCN-Q6 / FCN-V2, FCN-V7 | 90 active minutes; 8 KiB code; 0 modules / waits on consumers pinning the new tool | Stop if an accepted binding starts failing; revert checker with bindings / qualification run |
| 3 Shared names only | FCN-P4 measured / third: one owner plus adapters | Shared profile / remove private names, consumer mappings / Shared UI owner | FCN-Q3 / FCN-V4 | 60 active minutes for the owner; per-consumer time unknown / waits on each consumer's design check | Stop on any rendered-value change; consumers keep prior pin / design conformance check |
| 4 Data-only onboarding | FCN-P5 measured / fourth: schema rollout | Repository profile / move release facts / Lifecycle governance | Phase 2; ADR FCN-A3 accepted / FCN-V5 | 120 active minutes; 0 modules / waits on every consumer's profile update | Stop if any consumer loses verification; keep the shim / fixture consumer run |
| 5 Tier order | FCN-P6 measured / last: several owner decisions | Registry graph / invert four pins / each pin's owner | FCN-Q4; ADR FCN-A3 accepted / FCN-V6 | Unknown / waits on each owner's decision | Stop if an inversion needs a new shared package without two consumers; keep the current pin / graph check |

**Reuse rollout.** Owner checks, then compatible export, then exact consumer pin, then consumer adapter, then affected conformance. **Deferred ideas.** The `Won't` items above; reason: each is an existing owner decision or lacks a second evidenced need; owner: the named source owner; revisit when a consumer is blocked by one. **Milestones.** Documentation, local proof, source release, deployment, first collection and repeat demand each need their own evidence; authoring checks have local evidence. Later milestones remain open.

### Planning record

| PRD-TAD-ADR-MVP-GTM | CID | RAO | Updated Date |
|---|---|---|---|
| `fleet-centralization-neutrality@0.1.0` | C: real-fleet scan fails, gate passes on fixtures · I: gate equals reality · D: repair or enroll failing documents; add single-repository mode | R: Lifecycle governance · A: owner extends scan · O: FCN-V1 holds · check: ownership scan | 2026-11-29 |
| `fleet-centralization-neutrality@0.1.0` | C: 10 of 14 repositories pass with no checks · I: no empty pass · D: run dependency coverage at zero bindings | R: Lifecycle governance · A: owner extends reuse checker · O: FCN-V2 holds · check: qualification run | 2026-11-29 |
| `fleet-centralization-neutrality@0.1.0` | C: release data names a repository the registry lacks · I: one repository set · D: register or record exclusion | R: Lifecycle governance · A: owner reconciles registry · O: FCN-V3 holds · check: set comparison | 2026-11-29 |
| `fleet-centralization-neutrality@0.1.0` | C: shared profile reads 32 consumer-private names · I: shared names only · D: remove fallbacks; consumers map | R: Shared UI owner · A: owner edits shared profile · O: FCN-V4 holds · check: pattern count and design conformance | 2026-11-29 |

## GTM

**Projects:** MVP slice · pains FCN-P1 to FCN-P4 at `fleet-centralization-neutrality@0.1.0`. This artifact originates no offer. It supplies the audit content for the assisted-audit hypothesis already owned by `fleet-registry@1.0.3`.

| Stream | Segment exists now | Distance to first dollar | Mechanism | Demand | Collected revenue |
|---|---|---|---|---|---|
| Assisted fleet audit, owned upstream | Unknown | Nearest; the audit method exists | Not proven | Not validated | None |

- **Learn loop.** Seeded violations refused, minutes to first useful finding, and any paid audit feed the upstream artifact's next revision.
- **Learning records.** No hypothesis or experiment is registered for this artifact; the upstream pilot is the only experiment and is unobserved.
- **Execution-integrity VCCs.** FCN-V1 to FCN-V4 are the conditions; the authoring observations are in the reference implementation section. Protected proof is open.
- **Reuse outcome measurement.** Same maintainer journey before and after: invocations to a fleet answer (16, target 2) and elapsed time (unmeasured, target 10 minutes). Savings, payment and demand each need separate evidence.
- **Roadmap join.** The roadmap above; no second roadmap.

## Coverage record

**Join:** `fleet-centralization-neutrality@0.1.0` · **As of:** 2026-11-29 · **Owner:** Lifecycle governance

| As of · stage | Customer / payer · offer / channel | Last outcome · evidence | Delivery owner · next business outcome | Riskiest hypothesis · threshold / window | Cash / time bound · source | Next decision · trigger |
|---|---|---|---|---|---|---|
| 2026-11-29 · discover | Internal maintainer · none / none | One read-only audit · baseline below | Lifecycle governance · FCN-V1 holds | Unregistered: a truthful gate changes behavior · unset | 0 spend; time per roadmap · this artifact | Continue · FCN-Q1 and FCN-Q2 answered |

| Domain ID | Decision | Source section@revision | Evidence / gap | Owner | Next check / trigger |
|---|---|---|---|---|---|
| C01 | covered | PRD problem and personas @0.1.0 | Measured behavior from one audit; buyer pain unvalidated | Product | Second fleet or interview |
| C02 | deferred | GTM @0.1.0 | No sizing; depends on upstream pilot | Product | After the upstream pilot |
| C03 | covered | ADR alternatives @0.1.0 | Do-nothing and second-controller options compared; no price | Product | Upstream offer decision |
| C04 | covered | PRD stories and FCN-D1 @0.1.0 | VCCs stated; none satisfied | Product | Phase 1 exit |
| C05 | covered | TAD components and FCN-D3, FCN-D4 @0.1.0 | Owners and dependency order stated; tier order proposed | Architecture | ADR FCN-A3 decision |
| C06 | covered | TAD quality attributes @0.1.0 | Read-only, offline, no model call; no new threat surface | Engineering | Each checker change |
| C07 | covered | ADR FCN-A1 to FCN-A3 @0.1.0 | All Proposed; recovery stated | Architecture | Owner decisions |
| C08 | covered | MVP @0.1.0 | Scope and demo stated; local observations recorded | Evaluation | Phase 1 exit |
| C09 | deferred | GTM @0.1.0 | No channel or retention data; owned upstream | Product | After the upstream pilot |
| C10 | covered | TAD migration and recovery @0.1.0 | Repair at owner; consumers hold last verified pin | Release | Each release wave |
| C11 | not-applicable | — | No entity, contract or hiring change; reviewer: Lifecycle governance | Lifecycle governance | A third-party contributor joins |
| C12 | deferred | PRD metrics @0.1.0 | ROI unscored; labor and saved rework unmeasured | Finance | Economics template applied |
| C13 | not-applicable | — | Zero-spend internal increment; no capital request; reviewer: Lifecycle governance | Sponsor | A funding decision |
| C14 | covered | Roadmap and deploy boundary register @0.1.0 | Authoring lane admitted; integration and delivery closed | Release | START of Phase 1 |
| C15 | not-applicable | — | No audience requested a projection; reviewer: Lifecycle governance | Product | An audience request |
| C16 | covered | GTM learn loop and roadmap stop conditions @0.1.0 | Thresholds stated; no observation yet | Product | Phase 2 exit |

**Coverage:** 16/16 dispositioned; 10/13 applicable covered; 3 deferred; 3 not applicable.
**Overall readiness.** Candidate evidence is partial. Protected and delivered readiness remain undocumented.

## Known gaps before baseline

This list records the original draft's evidence gaps as of its audit. Current authoring evidence is recorded below.

- No Evidence Reference exists for any VCC; no rung above `undocumented` can be claimed.
- ROI is unscored and the maturity rubric is unassessed because their owning modules were not loaded.
- Diagram projection is unchecked; the diagrams were not rendered or parsed by a tool.
- No hypothesis or experiment is registered.
- This draft was written outside an admitted lane; `worktree_id` records that.
- The 13-document baseline comes from replicating two scan rules; the tool confirmed only the first failure before stopping.
- Guideline coverage is partial. Read in full: the guideline index and the core templates. Read in part: the diagram companion (identity, class catalog, complexity budget, flow binding, canvas binding), the verification module (VCC, Evidence Reference, recording contract) and the planning-record row contract. The other companions were not read; obligations they own may be unmet.

## Role bindings — reference implementation

The table records the protected revisions observed by the draft audit on 2026-11-29. Authoring candidate receipts are separate.

| Role | Repository | Revision | Component and path |
|---|---|---|---|
| Lifecycle owner | `agentic-os` | `26c04f3` | FCN-C1 `catalog/fleet-ownership.json`; FCN-C2 `bin/agentic-os-fleet.mjs`; FCN-C3 `scripts/check-fleet-reuse.mjs`; FCN-C4 `catalog/owner-reuse.json`; FCN-C7 `lib/consumer-release-enforcement.mjs`; release facts in `lib/dev-release.mjs` |
| Shared UI owner | `agentic-design-system` | `58e793a` | FCN-C5 `site/vendor/shared-ui-profile.css`; contract in `agentic-os` `guides/DESIGN-SYSTEM-OWNERSHIP.md` and `guides/DESIGN-SYSTEM-PANEL-OWNERSHIP.md` |
| Gateway owner | `agentic-gateway` | `2345ea5` | Resolver, references, presets, connectors |
| Workbook owner | `agentic-sheets` | `acfba3d` | Formula and storage |
| Record owner | `agentic-base` | `917fe67` | Record engine and views |
| Geography core owner | `agentic-geo` | `4dea3f8` | Longitude core |
| Graph runtime owner | `agentic-graph` | `ea05928` | Graph runtime and spatial core |
| Composition surface owner | `agentic-canvas-os` | `38fc5bc` | Invocation control surface |
| Production mirror | `huijoohwee` | `dd8367f` | Generated projection |
| Archive repository | `joohwee` | `59344d2` | Drafts and archive |
| Planning-guideline owner | `huijoohwee.github.io` | `c6d923b` | Guidelines and schemas |
| Commerce product | `agentic-commerce-os` | `2b7a94a` | Consumer |
| Trading product | `agentic-trading-platform` | `de80376` | Consumer |
| Spatial game product | `GameXR` | `6e1a14b` | Consumer |

FCN-C6 is each repository's `.agentic-os.json`. The registry also holds one reference repository, `81rv10`, which is outside this artifact's scope.

## Baseline observations — reference implementation

All checks were read-only, run from `agentic-os` at `26c04f3` on 2026-11-29, surface: authoring. They are baseline measurements, not Evidence References for any VCC.

| Observation | Check | Result |
|---|---|---|
| Real-fleet ownership scan | `npm run fleet:check -- --ownership=<roots.json>` over the 14 registered roots | Exit 1: `five-role revision conflict: agentic-os/guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md` |
| Failing planning documents | Replication of the scan's continuity-identifier and five-role rules | 13: `agentic-os` 4, `agentic-graph` 7, `agentic-canvas-os` 1, `huijoohwee.github.io` 1 |
| Reuse audit | `node scripts/check-fleet-reuse.mjs --root=<repo>` on the 14 registered repositories and on `joohwee` | Exit 0 on all 15; bindings checked in 4: `agentic-graph` 11, `agentic-trading-platform` 6, `agentic-commerce-os` 5, `agentic-os` 2; the other 11 returned an empty check list; 3 stale pins reported |
| Registry proof coverage | Count over `catalog/fleet-ownership.json` | 10 of 26 responsibilities and 20 of 44 consumer edges carry a reuse proof; declared cycles: `agentic-graph` with `agentic-canvas-os`, `agentic-os` with `huijoohwee.github.io` |
| Repository sets | Compare the registry with `lib/dev-release.mjs` | `joohwee` is in the release table and absent from the registry and from the baseline catalog; `GameXR` and `huijoohwee` are in the registry and absent from the release table |
| Consumer-private names in the shared profile | Pattern count over `site/vendor/shared-ui-profile.css` (blob `96c3a0b`) | 32: `--kg-*` 31, `--commerce-control-border` 1 |
| Consumer names in lifecycle code | Search of `src`, `bin`, `lib`, `runtime`, excluding tests and Markdown | 8 files; 110 matching lines in `bin/composition-admission-probe.mjs`, `composition-runtime-check.mjs`, `composition-deployment-topology.mjs`, `composition-source-lock.mjs` |
| Pins that break the tier order | Committed manifests and snapshots | `agentic-graph` to `agentic-trading-platform`; `agentic-canvas-os` to `agentic-commerce-os`; `agentic-trading-platform` to `agentic-commerce-os`; `agentic-gateway` to `agentic-base` (development dependency) |
| Gate-tool pin outside the protected branch | Ancestry of each pinned action commit against `origin/main` | `1d8e340` is on a lane branch only and is pinned by 6 repositories; its action, checker and catalog bytes equal `main` today |
| Lifecycle owner gate | Hosted gate run for `26c04f3` | Success |
| Package overrides | Every committed manifest | Overrides exist in three repositories, all for third-party packages; none replaces a registered owner package |

Unenrolled owner dependencies seen in zero-binding repositories: `agentic-sheets` (shared UI, gateway), `agentic-base` (shared UI), `agentic-gateway` (record views), `agentic-canvas-os` (gateway, commerce product), and `GameXR` (three vendored archives of the graph owner's packages with digests but no owner revision).

Reproduce from `agentic-os`: write a JSON object mapping each registry repository identity to its absolute checkout path, run the two commands above, and count with the registry file as input. No network is needed once owner sources are fetched.


**Authoring receipts, 2026-11-29.** The workspace evidence directory is `.audit-artifacts/fleet-centralization-neutrality-20261129/`. `REPORT.md` identifies the input revisions and records each command's limits.

| ID | Surface | Evidence |
|---|---|---|
| FCN-E1 | Local owner lanes and registered checkouts | `ownership.json` records the full join with zero findings. The lifecycle owner's required test job invokes the single-repository scan on the checked-out candidate. |
| FCN-E2 | Local committed consumers | `reuse.json` records the explicit audits and the refused split GameXR pin. `qualification.json` records the seeded dependency refusal. A separate consumer rehearsal binds three byte-identical archive pairs to the same Graph candidate. |
| FCN-E3 | Local lifecycle candidate | `membership.json` compares the release, registry and audited-baseline identity sets. The sets contain the same 15 members, including `joohwee`. |
| FCN-E4 | Local shared profile and consumer styles | `render.json` records 36 bounded scenarios. The owner change has zero computed-style differences against its preceding protected source. The Trading installed-pin probe changes one control color and the existing design matrix refuses Base's pin. Consumer rollout is held. |

The approved GameXR rehearsal uses the existing Graph packer for a Game OS–only archive. The storage adapter verifies the original saved-world wire format and writes it back for rollback. Chromium and WebKit exercised both versions against one database. The original player databases were never accessed. The source revision used in this rehearsal was awaiting protected admission.

**FCN-E5 · Protected integration, 2026-11-29.** Graph PR #2180 passed its Integration Gate and landed as `541cc3d9efe53b92097c1984c2f41f6cc31868c7`. Two rebuilds yielded identical GameXR archives. The ownership scan and all 15 reuse audits passed with the local consumer and registry changes. Protected-only verification still reports pending planning and archive changes. GameXR native qualification requires full Xcode. `protected-integration/REPORT.md` in the workspace evidence directory records the checks and exact revisions.
