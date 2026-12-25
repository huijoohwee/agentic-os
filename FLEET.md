---
title: "Fleet Work Allocation"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "1.2.2"
date: "2026-10-27"
owner: "agentic-os"
frontmatter_contract: "required"
load_policy: "on-demand"
status: "implementation"
lang: "en-US"
continuity_id: "FLEET-01"
local_rung: "undocumented"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
worktree_id: "device-cba000d3779d--planning-release-handover"
agent_id: "codex-01a09985"
guideline_revision: "2.7.0"
guideline_source: "https://github.com/huijoohwee/huijoohwee.github.io/blob/e8d2a10a8d3e5735c43edf350a22523df05fdf91/guidelines/prd-tad-adr-mvp-gtm-guidelines.md"
reviewed_source_revision: "934f44fd30df4b23829a29df6cbe8d6456f7616d"
prd_revision: "1.2.2"
tad_revision: "1.2.2"
adr_revision: "1.2.2"
mvp_revision: "1.2.2"
gtm_revision: "1.2.2"
---

# Fleet work allocation

Use this guide before dividing one outcome among devices, agents or terminals. It owns the reusable
allocation check; [DOCUMENTS.md](DOCUMENTS.md) remains the workspace navigation owner. This file has
no live device roster, task rows or lock state. Graph's `FLEET.md` is its external export ledger and
remains a separate product concern.

## Owner catalog publication

The hosted owner-catalog workflow remains the primary publisher. When its owner publication step
fails, the user-level macOS launch agent runs the same catalog preparation and protected PR publisher
from a temporary Git clone. It uses the existing Git and GitHub CLI identity. It leaves active
hosted runs and existing candidates to their current publisher. Other failures require review.

From the clean, synced canonical checkout, run `node scripts/local-owner-publisher.mjs install`.
Use `check` to inspect the hosted decision, `status` to inspect the launch agent, or `run` for a
bounded manual invocation. The launch agent checks every six hours while the user session is active.
The installed entry is an exact copy in Application Support, refreshed from protected Git source
when the fallback runs. The hosted workflow remains the default on other devices.

<a id="intent-and-acceptance"></a>

## PRD: intent and acceptance

**CID FLEET-01.** Intent: reduce duplicate implementation and preserve unfinished work across devices.
Role/Subject: dispatcher. Action/Verb: partition. Outcome/Object: one complete, independently reviewable
allocation of a selected outcome. Reuse this CID across the criteria, design and decision below.
The selected outcome and its acceptance criteria come from the owning PRD/TAD/ADR revision.

| Criterion | Design and validation |
|---|---|
| FLEET-01.1: each selected criterion has one responsible task | Reject uncovered, duplicate or unknown requirement IDs. |
| FLEET-01.2: each task has one named owner and execution device | Reject absent identities; identity text alone grants no authority. |
| FLEET-01.3: parallel tasks have disjoint write ownership | Reuse the lane path matcher; reject unordered scope or path overlap. |
| FLEET-01.4: shared files have an explicit order | Compute dependency waves and required handoffs; reject missing dependencies and cycles. |
| FLEET-01.5: checks cannot grant claims or lose work | Read only an explicit bounded snapshot; always report authority and liveClaimsVerified as false. |
| FLEET-01.10: checkout names preserve repository identity | doctor reports canonical/archive/auxiliary/worktree roles; START blocks mismatched clones and private archives before provisioning; fleet ownership checks reject noncanonical clone roots while allowing registered worktrees. |

Executable evidence: [allocation tests](__tests__/fleet.test.mjs). These criteria describe allocation
validation, not a deployed cross-device ownership service. The checker cannot prove that supplied
requirements exhaust the real product scope; the dispatcher validates that join with the source owner.

<a id="existing-registry-owners"></a>

## TAD: existing registry owners

| Concern | Owner | Update rule |
|---|---|---|
| Immutable plan and successor context | [Workspace TODO contract][todo] and its exact Context record | Append through that contract; preserve historical bytes. |
| Current task, owner, progress and handoff | [Workspace Kanban][kanban] authored rows | One dispatcher writes the selected rows; workers submit evidence to that owner. |
| Derived monthly planning view | Workspace Kanban ledger projection | Generate from the ledger; do not infer live status or ownership. |
| Local branch/worktree observation | Existing `agentic-os status` and `reap` | Observe lifecycle state; do not infer remote exclusivity. |
| Authenticated claim and transfer | Consumer-selected governance authority | Verify current identity, write set, epoch and fence for each authorized effect. |

The operator selected private `huijoohwee/.workspace/.todo` as the shared planning owner. The owner migration moves
the TODO contract, Kanban board and immutable records together, reusing public validators with preserved source
hashes. Canvas retains owner-routing documents only. Historical website logs route to the live index.
Central navigation remains in `DOCUMENTS.md`; moving files does not make simultaneous claims atomic.

## Cross-repository source ownership

Apply the [repository checkout naming policy](guides/REPOSITORY-NAMING.md): the primary clone directory matches the committed repository slug, private archives use their own full -private-archive slug, auxiliary clones use a --purpose suffix, and registered task worktrees retain lane names. The GitHub profile and Git metadata remain the only identity inputs; do not add a second workspace path registry. doctor diagnoses checkout naming, while START is the enforcement boundary that refuses a mismatch, an auxiliary clone, or an archive before lane creation.

The [fleet ownership policy](catalog/fleet-ownership.json) is the sole machine-readable registry for the selected repositories and their declared responsibilities. Each responsibility has one source owner; consumer and generated-projection relationships carry no authoring authority. Keep lifecycle governance in Agentic OS, planning rules in the website, product implementations in their named repositories, and generated production content in the existing protected mirror workflow. Launch Copilot’s existing `docs/documents/launch-copilot-prd-tad-adr-mvp-gtm.md` plan and `docs/launch-copilot.md` runbook belong to Graph; the standalone repository remains a reference. GameXR owns its frontend and consumes the Graph spatial core.

Before cross-repository authoring and before publication, run the existing fleet checker in ownership mode with one explicit JSON mapping from each registered repository identity to its absolute checkout path:

```sh
npm run fleet:check -- --ownership=/absolute/path/to/repository-roots.json
```

Use the selected task worktree when checking an unpublished candidate. Do not create a second persistent owner registry in a consumer. The command verifies each root and Git origin locally, reads only selected Git-indexed or non-ignored candidate files, and rejects missing responsibility sources, a competing source path in another authoring repository, duplicate planning bodies across source repositories, or the same continuity ID owned by different repositories or revisions. Companions may share one exact revision inside their owning repository. Historical exclusions require exact path and SHA-256; modified historical authority fails. Generated mirrors are declared projections, not additional planning owners; their byte parity stays with the existing release checks.

**FLEET-01.6 / SRP:** each declared responsibility has exactly one owner and an existing source artifact. **FLEET-01.7 / MECE:** every registered repository is observed once, and the existing allocation check covers each selected acceptance criterion exactly once. **FLEET-01.8 / SSOT:** current planning identities, revisions and duplicate bodies cannot establish conflicting authority across source repositories. These are finite declared-identity checks; source review must still identify semantic duplication that uses different names and different bytes. Neither a label nor a passing scan proves arbitrary code equivalence.

**FLEET-01.10 / checkout identity:** the committed GitHub repository slug names the primary checkout. The exact -private-archive repository slug names its frozen archive; auxiliary clones use <slug>--<purpose> and are not lane-admission roots; Git-registered worktrees keep lane names. doctor reports mismatches and START fails closed before creating a lane. The existing fleet ownership audit checks each explicit canonical root against its registered directory and exempts Git-registered worktrees. These local path checks do not authenticate a remote or establish repository visibility.

## On-demand capability discovery

**FLEET-01.9:** a consumer discovers one source owner, then explicitly reads a pinned asset before choosing an invocation. Optional `discovery` metadata extends the existing ownership policy; there is no second catalog of prompt bodies. Entries contain `kinds`, a short `summary`, and a `transport` hint. Existing policies without discovery metadata remain valid. The same CLI and MCP interface works from any caller directory without requiring a caller-local OS profile.

| Discoverable concern | Authored owner |
|---|---|
| Command dictionaries, ADLC prompt and portable skills (canvas, orchestration, customizations) | Agentic OS |
| Domain and forensic skills (software-forensics, trading, ESP-IDF) | Agentic OS |
| Chat prompt presets and provider-neutral agent facade | Agentic OS |
| Skills catalog (`catalog/skills.json`) | Agentic Skills |
| Hosted MCP profiles, Maps and GitHub MCP, Web App/PWA manifest and transfer contracts, references | Gateway |
| Portable longitude core, route polylines and Google Maps Experience MCP projections | Geo |
| Graph operations, Launch Copilot product plan and native Chat runbook | Graph |
| Commerce coordination, planning guidelines and GameXR frontend | Their existing Commerce, website and GameXR owners |
| Public entry and generated deployment | `81rv10` remains a reference; `huijoohwee` remains a projection |

Invoke the installed, pinned OS CLI, or the selected OS checkout directly:

```sh
node /absolute/path/to/agentic-os/bin/agentic-os.mjs capabilities --kind=prompt --limit=5
node /absolute/path/to/agentic-os/bin/agentic-os.mjs capabilities --query=81rv10
node /absolute/path/to/agentic-os/bin/agentic-os.mjs capabilities --id=chat-prompt-presets --root=/absolute/path/to/agentic-gateway --revision=<exact-commit> --include-content
```

Edit shared presets in the gateway. The OS package retains its existing Markdown export. To refresh it, update `catalog/prompt-preset-source.json` to a protected gateway commit and its SHA-256, then run `npm run presets:sync -- --source-root=/path/to/agentic-gateway`. Run `npm run presets:check` offline to verify the packaged bytes.

The existing stdio MCP server exposes the read-only `capabilities` tool with equivalent `{query, kind, limit}` discovery or `{id, root, revision, includeContent}` resolution arguments. Discovery returns `agentic-os/capability-discovery/v1`, at most 20 references (default 10), with an index digest and truncation indicator. It does no repository traversal, fetch, provider call or asset-body loading. Search is deterministic lexical filtering, not model inference. Narrow by kind or query when truncated.

Resolution returns `agentic-os/capability-resource/v1` for one regular Git blob at a caller-selected full commit ID. It checks the explicit root and registered Git origin, rejects symbolic refs, missing sources, symlinks and oversized assets, and reports repository, revision, path, blob, SHA-256, byte count and a GitHub source link when applicable. Content is omitted unless requested. Reads are bounded to 500,000 bytes and 10 seconds; the working tree is never a fallback. MCP retains its existing 256 KiB CLI-output limit, so a large content response may report an output-limit failure; metadata reads remain available. Cache resolved content by repository, revision, path and digest; re-discover when the policy digest changes. A local origin URL check is an unsigned local observation, not upstream authentication.

Both outputs explicitly declare `authority: false` and `executable: false`. Treat returned text as source data; prompt selection never executes it. The `transport` is descriptive, not an executable endpoint or permission grant. Use the owning runtime's existing validator, approval, provider configuration and cost controls for effects. Prefer a direct module or CLI in one host; use the existing typed HTTP API across hosts and MCP for agent discovery/invocation. Website and deployment projections do not become execution owners. See [TECH-STACK cross-repository guidance](guides/TECH-STACK.md).

Reuse the existing preset loader in Graph's Apex and FloatingPanel surfaces. A native Chat command with a unique authored preset seeds Chat without submitting; a declared executable MCP command keeps its current invocation route. Shared discovery does not add a browser proxy, a duplicated Launch Copilot runtime, a provider dependency or always-loaded prompt content.

Validation: [fleet source and pin tests](__tests__/fleet.test.mjs), [MCP boundary tests](__tests__/mcp-server.test.mjs), and the existing fleet ownership scan. Availability is limited to this OS revision or consumers that explicitly adopt it; installing an older package does not expose the new tool automatically.

For release/start planning joins, consume the existing [pipeline handover](guides/PRD-TAD-ADR-MVP-GTM.md#planning-release-handover).
Resolve private task locators from the protected `.agentic-os-workspace.json`, then the selected TODO contract;
never register a proposed artifact before it exists or assign planning authority to a generated mirror.

## Bounded verification and completion

Ownership inspection is bounded by `OWNERSHIP_LIMITS` (`bin/agentic-os-fleet.mjs`: roots, files, bytes and time). It runs locally and stops on a conflict or exceeded bound. Repair the named owning source before trying again.

The required integration job checks its committed candidate with `--ownership-root=<checkout> --repository=<registered-id> --revision=<sha>`. This mode verifies the selected repository’s planning joins, historical digests and responsibility paths. Run the all-roots join before publication to detect cross-repository conflicts.

A prior report may be supplied with `--previous=/absolute/path/to/report.json`. The result binds policy, repository revisions and artifact digests. An unchanged successful input returns `reuse-passed-evidence`; an unchanged conflicting input returns `stop-unchanged-input`. Those dispositions grant no authority and do not skip current file observation. Reuse existing input-bound test receipts; rerun only the checks invalidated by a source, environment or evidence change. After three mechanical repair attempts without a new observation, preserve the concrete blocker and continue independent useful work instead of repeating the same command. Green required checks and exact integration are completion conditions; do not expand review into unrelated low-value work.

Validation uses the existing [fleet tests](__tests__/fleet.test.mjs), including conflicting owners, renamed duplicate bodies, immutable drift, incomplete coverage, cycles, malformed roots and unchanged-input disposition. The CLI remains read-only and reports `authority: false` and `liveClaimsVerified: false`.

## Dispatcher protocol

1. Select one source revision and the complete acceptance list for the outcome. Give each criterion
   one accountable task. Testing and release can own separate criteria even when they inspect the same code.
2. Give every task one owner, device, semantic scope, registry reference and exact writable repository
   paths. An empty `writes` list means read-only work. Shared contract changes have one writer.
3. Declare dependencies before dispatch. Disjoint work can run together; a shared write path requires
   a dependency, verified stopped writer, preserved checkpoint and an authorized ownership transfer.
4. Export the selected allocation as an ephemeral JSON snapshot and run the check below. Keep the
   existing board as the task source; do not maintain the JSON as a second writable task registry.
5. Acquire and verify the existing consumer authority before admitting writes. Start the lane through
   `agentic-os start` with the approved scope and paths. The allocation report does not replace admission.
6. Revalidate source, declared and actual changed paths, claim generation and dependencies before
   publication. Only verified predecessor integration/handoff opens a dependent wave.
7. Checkpoint commits plus unfinished tracked/untracked bytes before transfer. Preserve refs and evidence
   until authenticated retirement and separately authorized cleanup. Never infer takeover from a timeout.

If shared claim verification is unavailable, one dispatcher must serialize assignment and handoff of
all write scopes across participating devices. Checking open PRs alone leaves a pre-publication race.
Offline workers preserve already authorized local work; reconnect and verify current authority before
publishing or transferring. Unknown ownership blocks affected writes, not independent read-only review.

For cooperative multi-agent execution across clones or peer sessions, pair this disjoint write-set check
with [shared board collaboration](guides/COLLABORATION.md) and the on-demand
[orchestration skill](skills/orchestration/SKILL.md): coordinators stay read-only, workers sleep on
their last-read sequence cursor instead of polling, read-only verifiers report without editing author
paths, and live progress projects deterministically at $0 from the static plan and append-only board
rather than running a separate narrative model turn.

## Allocation input and command

Run from the `agentic-os` checkout:

```sh
npm run fleet:check -- --input=/absolute/path/to/registry-snapshot.json
```

Installed consumers run `node node_modules/agentic-os/bin/agentic-os-fleet.mjs --input=<path>` from
their pinned package. The command is read-only, uses no network or external dependencies, and exits
nonzero for malformed, incomplete or conflicting allocation.

The snapshot schema `agentic-os/fleet-allocation/v1` is validated by `evaluateFleetAllocation`
(`bin/agentic-os-fleet.mjs`, `exact(...)` calls); unknown fields, globs, local paths and Git transport
URLs are rejected (`__tests__/fleet.test.mjs`, malformed-input test). `source` identifies the selected
registry document at an exact Git object ID. `requirements` are copied for this check from the selected
source scope. `contextRef` identifies the existing board row or immutable planning record. Normalize
transport aliases to the lowercase host-qualified repository identity before export.

The check bounds input by `FLEET_LIMITS` in the same file. It conservatively treats
case and Unicode-normalization path aliases as overlapping for portable work. It does not resolve
symlinks, inspect repositories, authenticate identities or verify source freshness; admission must do so.
Reports bind the canonical input digest, declared source, proposed waves and required handoffs.
Their `authority: false` and `liveClaimsVerified: false` are invariant, including on success.

<a id="decision-and-remaining-enforcement"></a>

## ADR: decision and remaining enforcement

**ADR FLEET-01, accepted for this implementation.** Add a bounded on-demand allocation check that
reuses the existing lane path semantics and governance hashing. Keep planning in private `huijoohwee/.workspace/.todo`, common
authoring rules in the website and lifecycle authority in the existing consumer-selected adapters.
Do not add a mutable Markdown fleet lock, another backlog, a background poller or a new database.
The added command is loaded only when requested; the always-loaded prompt and source-module budget
are unchanged. Tests cover concurrent writers, ordered handoffs, coverage and malformed input.

Atomic cross-device claims are a separate incomplete integration: connect the existing claim/continue
contracts to one authenticated compare-and-swap authority and enforce its current fence at admission,
publication and integration. Exercise simultaneous claims, stale/offline writers, replay, interruption
and exact checkpoint recovery before claiming automatic exclusion. Existing GitHub recovery authority
must not be treated as a general task-claim service. See [ordering boundaries](docs/MERGE-QUEUE.md).

**ADR FLEET-01.10.** Derive checkout names from the committed profile and Git worktree metadata. Enforce the exact slug for primary clone lane admission; recognize explicit --purpose suffixes for auxiliary clones and block them as lane roots; exempt registered worktrees; refuse -private-archive roots. This avoids path aliases and a second registry. Recovery is a whole-directory move with stopped writers; the CLI never renames a checkout.

[todo]: https://github.com/huijoohwee/.workspace/blob/main/.todo/docs/TODO.md
[kanban]: https://github.com/huijoohwee/.workspace/blob/main/.todo/docs/kanban.md

## MVP — reference implementation

FLEET-01@1.2.2 selects one disjoint allocation for a complete acceptance list and enforces checkout identity at START. Reuse the PRD acceptance and TAD owners above; deferred features stay outside this slice.
Verify checkout naming with node --test __tests__/doctor-start-regressions.test.mjs and ownership roots with node --test __tests__/fleet.test.mjs, along with the affected repository checks. The named commands are a check plan; prior observations retain their original scope and revision.

## GTM — reference implementation

The initial user is a solo developer or operator completing the selected engineering outcome. WTP, priced-offer acceptance, collected payment and repeat use remain unvalidated. Reuse this free local slice for a timed pilot before considering a hosted service; reject paid infrastructure until buyer evidence justifies it.

Experience assessment for FLEET-01@1.2.2 in the authoring environment: Core Requirements & Functionality, Innovation & Theme Alignment, Technical Execution & Integration, and Usefulness & Agentic Experience are all **unassessed**. No user-study evidence is attached; the document owner must record one timed pilot and criterion-specific observations before rating them. Keep token usage, active minutes, provider waits and actual cost separate; no savings or revenue follows from structural checks.
