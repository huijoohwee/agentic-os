---
title: "Agentic OS"
doc_type: "Index"
version: "1.0.5"
date: "2026-12-18"
lang: "en-US"
owner: "agentic-os"
frontmatter_contract: "required"
load_policy: "on-demand"
---

# agentic-os

The Agent Development Lifecycle (ADLC) harness: a provider-neutral, project-agnostic workspace for
multi-worktree, multi-agent development that lands minimal reviewed diffs on a canonical branch.
Node.js 22.22+, Git, npm; zero runtime dependencies; FOSS and USD 0 spend by default.

Core operating invariants (owned below): `evaluator != implementer` (no self-graded verdict), bounded
always-load byte and module caps, disjoint worktree write scopes, actual/null cost fields per
effect, and separate receipts per proof, retirement, cleanup, sync, deploy, and rollback. This page is
the repository entry point and routes to owners without duplicating their contracts.

## Harness stance

The harness is lean and Git-native, and enforces only what Git, the host, the model provider, the OS sandbox and the
package manager cannot guarantee; see the [lean audit](guides/LEAN-AUDIT.md). Workflow manifests use
`agentic-os/workflow-observation-input/v1`, which the Agent Mission dashboard in agentic-graph reads as the status
view, excluding unmeasured phases from usage totals.

## Install and verify

```sh
git clone https://github.com/huijoohwee/agentic-os.git
cd agentic-os
npm install
npm run setup     # select packaged hooks; refuses to clobber an existing hook manager
npm run doctor    # report harness and remote drift, change nothing
npm run check     # affected behavior and packaging, plus readiness, doc and module budgets
```

The reviewed `.agentic-os.json` profile must be committed before `setup`, `doctor`, or lane work. Consumer
repositories also commit the exact AOS package pin and lock. AOS's own checkout already includes its profile.
Forking under a different owner starts at the [fork guide](guides/FORK.md).

## Default source loop

```sh
npm run lane -- <scope> --write=<path[,path...]> [--plan=<PRD-path>]
# finish authorized work and affected checks in the printed worktree
npm run land -- --message="feat: ..."
# from canonical, after review and required checks
npm run end -- --ref=<lane> --stopped
```

END binds the published candidate and applies the committed repository profile. It verifies review, required checks,
protected integration, canonical sync, and eligible cleanup; exact `complete` status is the closeout receipt.
An open or blocked result names the next action. Resolve that condition and rerun the same command, reusing valid
grants while the candidate and checks remain unchanged. Cleanup removes or quarantines only eligible worktrees;
refs and Git objects remain. Source closeout does not imply product delivery. For multiple repositories, use the
single manifest runner in the [release workflow](docs/RELEASE-WORKFLOW.md).
Solo maintainers self-approve by default: open a PR, review the diff, then turn on auto-merge so it merges once
required checks pass. Turning it on is the self-approval, and GitHub records who and when; leave it off while a
change is undecided. Keep required approvals at zero, bypass off, and branches required to be up to date.
Self-approval is not independent review.
Load deployment, rollback, recovery, cleanup, diagnostics, or extra validation only when the lane scope or its
reported next action requires them. Each effect retains its owner's authority and receipt.

First-time profile and hook setup is in [START-WORKFLOW](docs/START-WORKFLOW.md). [RELEASE-WORKFLOW](docs/RELEASE-WORKFLOW.md)
owns source closeout; [ADLC runtime rules](docs/adlc-runtime-rules.md) own local runtime rules, and
[DOCUMENTS](DOCUMENTS.md) routes to universal authoring/execution guidelines and semantic schemas. Diagnostics
and specialized workflows stay on demand. Use the [deploy workflow](guides/DEPLOY-WORKFLOW.md) only for a
delivery-bound lane.

## Owners

| Concern | Owner |
|---|---|
| Product requirements, architecture, decisions | [PRD-TAD-ADR-MVP-GTM](guides/PRD-TAD-ADR-MVP-GTM.md) |
| Repository composition and technology decisions | [tech stack](guides/TECH-STACK.md) |
| Implemented lifecycle capabilities | [features](guides/FEATURES.md), [catalog](catalog/features.json) |
| Lane state machine | [LANE](docs/LANE.md) |
| Provider handoff and protected ordering | [MERGE-QUEUE](docs/MERGE-QUEUE.md) |
| Provider-neutral records and the trust boundary | [GOVERNANCE](docs/GOVERNANCE.md) |
| Evidence and completion semantics | [EVIDENCE](docs/EVIDENCE.md), [completion](docs/LIFECYCLE-COMPLETION.md) |
| Check selection, receipts and observation economy | [validation economy](guides/VALIDATION-ECONOMY.md) |
| Shared cache lifecycle and local owner declarations | [cache management](guides/CACHE.md) |
| Byte and module budgets | [BUDGETS](docs/BUDGETS.md) |
| `/`, `#`, `@` route register | [INVOCATION](docs/INVOCATION.md), [catalog](catalog/invocation.json) |
| Backend tool and transport contract | [MCP](docs/MCP.md) |
| Bounded codebase map, search and read | [context](guides/CONTEXT.md) |
| Cleanup policy and receipts | [cleanup residue default](guides/CLEANUP-RESIDUE-DEFAULT.md), [user cleanup](guides/USER-CLEANUP.md) |
| Local ADLC runtime profile | [ADLC runtime rules](docs/adlc-runtime-rules.md) |
| Always-load agent instructions | [AGENTS](AGENTS.md) |
| Work allocation across devices | [FLEET](FLEET.md) |
| Shared check discovery and fixtures | [test/README](test/README.md) |
| Workspace routing across repositories | [DOCUMENTS](DOCUMENTS.md) |

Portable, host-registered skills ship beside the runtime: [Lifecycle](skills/lifecycle/SKILL.md),
[Web App](https://github.com/huijoohwee/agentic-skills/blob/main/skills/web-app/SKILL.md), [Canvas](skills/canvas/SKILL.md), [Orchestration](skills/orchestration/SKILL.md),
[Customizations](skills/customizations/SKILL.md), [Software Forensics](skills/software-forensics/SKILL.md),
[Trading](skills/trading/SKILL.md), and [ESP-IDF](skills/esp-idf/SKILL.md). Each is an on-demand
instruction asset read without a Node.js runtime and grants no execution authority.

**Reference implementation** — the profile selects a Git repository adapter and a GitHub provider
adapter, and `agentic-canvas-os`, `agentic-commerce-os`, and `agentic-graph` are the composed
consumers. The adapters are swappable and the consumer set is this project's own choice; accepted
revisions are pinned in [composition-source-lock.json](catalog/composition-source-lock.json).

## Consuming as a package

Pin an exact 40-hex source revision rather than a floating name, so the audited governance bytes are
identifiable. Consumers reference the packaged evaluator instead of copying it:

### Consumer bootstrap

For a static repository that already has a reviewed, committed `.agentic-os.json`, install Agentic OS
as a local development dependency at a full commit SHA. Its canonical branch and `origin` must match
that profile. The install creates a manifest and lock if absent; commit both. `node_modules` is not a
runtime or browser dependency. Run setup from the clean primary canonical checkout; use the same pin
for setup, doctor, START, and release commands.

```sh
npm install --save-dev --save-exact agentic-os@github:huijoohwee/agentic-os#<full-40-hex-sha>
./node_modules/.bin/agentic-os setup
./node_modules/.bin/agentic-os doctor
./node_modules/.bin/agentic-os release-common start <scope> --write=<paths>
```

For a fresh checkout, `profile init` prints a proposal from committed repository facts. Review and
commit it before setup. The [offline adoption guide](guides/FORK.md#first-change-with-a-local-git-remote)
walks through installing the packed pipeline and approving a first change in five commands. The same
guide covers hosted fork bootstrap and source revision pins.

`run` is a separate, optional remote invocation. It requires a consumer-configured authenticated
`AGENTIC_OS_RUN_ENDPOINT`; local setup does not provide one or a local fallback. Keep RUN disabled
unless the consumer has current provider evidence for a hard $0 cap, denial at quota exhaustion, or
usage within the [free allowance](guides/COSTS.md#free-allowance).

```sh
npm --prefix node_modules/agentic-os run evals
node bin/agentic-os.mjs pin --consumer=/absolute/root    # report consumer pin drift
```

The package root exposes the four provider-neutral request operations — `claim`, `continue`,
`integrate`, `retire` — under [GOVERNANCE](docs/GOVERNANCE.md), which owns their records and limits.

## Governing artifact

`PRD-TAD-ADR-ADLC-PIPELINE-001`, at the revision its [PRD-TAD-ADR-MVP-GTM](guides/PRD-TAD-ADR-MVP-GTM.md) frontmatter declares, is the
single governing artifact for scope, candidate, integration, release, and runtime evidence.
Precedence runs from that artifact, to its named composition owner, to derived indexes, to navigation
and command documents including this one. Raise a conflict at the owner, not here.
