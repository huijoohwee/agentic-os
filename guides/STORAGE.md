---
title: Storage
doc_type: "PRD-TAD-ADR-MVP-GTM"
owner: "agentic-os"
continuity_id: "STORAGE-001"
prd_revision: "1.12.0"
tad_revision: "1.12.0"
adr_revision: "1.12.0"
load_policy: on-demand
version: "1.12.0"
date: "2026-11-11"
lang: "en-US"
frontmatter_contract: "required"
local_rung: "undocumented"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--e2e-storage-usage"
agent_id: "codex"
guideline_revision: "2.7.0"
guideline_source: "https://github.com/huijoohwee/huijoohwee.github.io/blob/e8d2a10a8d3e5735c43edf350a22523df05fdf91/guidelines/prd-tad-adr-mvp-gtm-guidelines.md"
reviewed_source_revision: "f25e2b5301291d7f0f168ae452475b4a12021004"
mvp_revision: "1.12.0"
gtm_revision: "1.12.0"
---

# Storage

[Shared cache policy](CACHE.md) owns cross-mechanism lifecycle declarations; this guide owns
disk and cache diagnosis, economical maintenance, compaction and recoverable effects; see
[quarantine triage](STORAGE-QUARANTINE-INVENTORY.md).

Large ledgers, loose Git objects, and retained dependency projections can consume substantial storage.
Use owner reports to identify the exact target while preserving source, recovery objects, refs, reflogs,
and quarantine receipts. Lifecycle owners retain authority for retirement; storage observations do not
infer integration, retirement, or deletion authority.

## Economic maintenance order

Use the shared [cache lifecycle policy](CACHE.md), then start with the cheapest complete observation:
shallow metadata first, one exact deep target only when it changes a decision. Prefer the owning
package or application verifier/garbage collector before manual removal; keep its required cache if
offline rebuild or recovery depends on it. Recheck after material growth, disk pressure or a failed
owner operation, not on a timer or every invocation. Compare allocated bytes before and after, subtract
any retained recovery copy, and include scan, verification, human review and rehydration time.
If ownership or a working restore path is unknown, retain the bytes.

This audit measured npm cache verification at about 968 MiB of allocated reduction in 6.1 seconds.
The same local run's artifact compression saved 24 KiB in 122.9 seconds; do not repeat that operation
on unchanged data. These are host-specific observations, not general performance guarantees.

## Quarantined dependency projections — STORAGE-001@1.12.0

PRD: Maintainers need to reduce allocated bytes in dependency trees already retained for recovery
without losing their offline restore path or the original quarantine receipt. TAD/ADR: reuse the
exact `dependencies` owner after [quarantine inventory](STORAGE-QUARANTINE-INVENTORY.md) establishes
coordinate and provenance. It targets only that record's `projection/node_modules`; it does not
retire the quarantine, registration or receipt.

Review the exact plan. Stop all other writers before `apply` and keep them stopped through readback.
`--stopped` records that condition; bounded process observation does not prove OS-wide exclusivity.

```sh
set -eu
plan_file=$(mktemp "${TMPDIR:-/tmp}/agentic-os-storage.XXXXXX")
trap 'rm -f "$plan_file"' EXIT
repository=/absolute/repository
quarantine_id='replace-with-exact-64-hex-coordinate'
node bin/agentic-os-storage.mjs plan --repository="$repository" \
  --kind=dependencies --quarantine="$quarantine_id" > "$plan_file"
plan_digest='copy-the-validated-plan-digest-here'
node bin/agentic-os-storage.mjs apply --plan="$plan_file" \
  --authorize="agentic-os:storage:$plan_digest" --stopped
```

MVP: On macOS, accept only an unexpired plan binding the exact target, manifest and allocated bytes.
The owner stages native compression, verifies every file against the original manifest, swaps on the
same volume, and removes the retained original only after readback. Require `contentPreserved`,
`quarantineReceiptPreserved` and positive `netBytesReclaimed`; a no-saving result is a no-op. Keep
other writers stopped through completion. Measure restore/check time only when the tree is needed;
never run this on every checkout or infer deletion authority.

GTM: One local quarantine sample on 2026-11-11 compressed 8,705 entries (937,218,102 logical bytes)
from 959,299,584 to 325,287,936 allocated bytes: 634,011,648 net bytes in about 13 seconds. Its
receipt verified the original manifest and preserved quarantine metadata. Restore time and volume
free-space change were not measured; this single host sample is not a performance guarantee.

For E2E command cost, reuse the test receipt's `elapsedMs` and `resources`. On supported macOS/Linux hosts,
it records waited-process-tree CPU and maximum single-process RSS via `wait4`; unavailable measurements stay
explicit. Pair with allocated bytes only for the exact run-owned directory; do not equate RSS with browser
memory or logical file size with disk allocation.

## Storage diagnosis — STORAGE-001@1.1.0

PRD: distinguish retained recovery data from live Git objects before selecting maintenance. A total
checkout or `.git` size is a discovery signal, not a diagnosis or reclaimable-byte estimate. Use a
complete category report to identify the exact owner and target; record scan scope, coverage, allocated
bytes, retained recovery cost, and effect receipts with that operation. Target-specific evidence belongs
with its report and receipt, not in reusable policy. One local measurement does not establish demand,
cash savings, or cross-device performance.

TAD/ADR: extend the existing storage CLI with a metadata-only report and one on-demand module.
Shallow discovery is the default. Recursive accounting is explicit, globally bounded and never opens
payload bytes. Reuse the current compaction/relocation owner for effects; reports introduce no alternate
cleanup authorization, retention deletion, timers, caches or dependencies. Existing storage behavior below
is retained. This successor's MVP is diagnosis; verified legacy archive import and deduplication are deferred.

```sh
node bin/agentic-os-storage.mjs report --repository=/absolute/repository
node bin/agentic-os-storage.mjs report --repository=/absolute/repository \
  --deep --category=retained-archives --max-entries=20000 --max-ms=2000
```

The report covers direct children of the resolved Git common directory, including when invoked from a
linked worktree. Categories are `git-objects`, `git-metadata`, `worktree-registrations`, `quarantine`,
`recovery`, `retained-archives`, `agent-state`, and `other`. Names classify storage only; they do not prove
provenance, obsolescence or reclaimability. External recovery stores, checkout dependencies and symlink
targets are outside this report. Use existing recovery `inventory` for catalog provenance.

Without `--deep`, directory rows are `unmeasured`: observed directory allocation is not a recursive size.
With `--category`, that category is scanned first and other directories remain unmeasured. Omit the
category to scan all discovered roots. Incomplete discovery, entry/time/depth limits, mount boundaries,
special files, observed changes or read errors produce explicit partial coverage. Partial byte counts
are observations, not full sizes or consistent-snapshot lower bounds. Even a complete scan is not an
atomic snapshot or content verification. Reports have `grantsAuthority: false` and `reclaimableBytes: null`.

Logical bytes count regular-file and symlink sizes per path; allocation uses filesystem block counts,
deduplicating observed device/inode identities across rows. Shared inodes are charged to the first row
visited. APFS clone sharing/compression and underlying filesystem accounting can make allocation differ
from exclusive physical usage or space freed by deletion. The common directory's own inode is excluded.

Defaults and explicit maxima are `REPORT_LIMITS` (`bin/agentic-os-storage-report.mjs`).
`--max-roots` raises root discovery only for an explicit run. The deadline includes bounded Git location discovery and is checked between filesystem
calls; a blocked filesystem call cannot be preempted. `cost` records elapsed time, stat/directory calls,
entries and zero content bytes read. No persistent cache is written. Partial results still return JSON
and exit zero; invalid arguments and failed repository resolution exit nonzero.

### Workspace lane-cache inventory and compaction

For the enrolled clone's cumulative immutable lane records, run the read-only owner report:

```sh
node /absolute/path/to/agentic-os/bin/agentic-os-storage.mjs report \
  --repository=/absolute/path/to/agentic-os --lane-cache --deep \
  --max-roots=20000 --max-entries=20000 --max-ms=2000
```

`--lane-cache` resolves the clone's configured workspace root and selects only its exact
`.local/lane-cache/<clone-digest>` directory. The report gives cumulative logical and allocated bytes
for observed files; it does not read payloads or prove a consistent snapshot. `status=partial` means
the total is unknown. Raise explicit bounds only as needed, up to the `REPORT_LIMITS` maxima.
The live Git index names current immutable records, but an unreferenced file may still support an
older index revision or recovery; never infer it is disposable or delete it manually.

The record owner has no shard eviction or garbage-collection operation. For an exact in-place
allocation optimization, stop every writer, require a complete report, and use the existing
`artifact-compression` storage owner only when the selected workspace root is a Git repository and
the measured target can produce positive net savings. This owner is macOS-only:

```sh
node /absolute/path/to/agentic-os/bin/agentic-os-storage.mjs plan \
  --repository=/absolute/path/to/workspace-repository --kind=artifact-compression \
  --artifact=.local/lane-cache/<clone-digest> > /private/lane-cache-plan.json
node /absolute/path/to/agentic-os/bin/agentic-os-storage.mjs apply \
  --plan=/private/lane-cache-plan.json --authorize=agentic-os:storage:<plan-digest> --stopped
```

Review that the plan binds the exact reported directory. Apply verifies the full file manifest before
swapping, retains the original through that verification, and removes no lane record. It is supported
only where the existing storage owner supports native compression. Check `contentPreserved`,
`targetBytesReclaimed` and `netBytesReclaimed` in the receipt; stop if the manifest differs or net
savings are zero/negative. This preserves the live byte content at the same path, not a second raw
backup. If a separate recovery copy must remain, count its allocation in net savings; do not compact
when the retained copy erases the benefit. No expiry, timer or automatic cleanup follows.

Acceptance/evidence plan for this successor (PRD → TAD/ADR → MVP):

- **AC-S01:** shallow reports separate archives/objects and leave payloads and repository state untouched.
- **AC-S02:** recursive reports distinguish sparse logical size/allocation, deduplicate hardlinks, exclude
  symlink targets, and mark partial or selected-category coverage explicitly.
- **AC-S03:** discovery/depth/entry bounds, special files, linked worktree resolution and CLI argument
  refusals are exercised by `node --test __tests__/storage-report.test.mjs`; run `npm run check` for
  affected storage/recovery, packaging and repository contracts. CI binds the final committed candidate.

GTM: pilot this command on one exact, owner-approved retained archive; report elapsed time and coverage.
Resource savings and restore correctness are not established by diagnostics. No automatic archive
import, expiry or Git repack follows from the report. Source owners: `bin/agentic-os-storage.mjs`,
`bin/agentic-os-storage-report.mjs`, `__tests__/storage-report.test.mjs`; original retention/protection
contracts remain owned by the existing storage and cleanup modules. This adds one lazy CLI module,
zero runtime dependencies and zero always-loaded documentation bytes.

Pilot evidence (2026-09-14, macOS arm64/Node 24, authoring surface): shallow repository discovery took
38 ms for 50 nodes; the selected Git-object scan took 79 ms and completed that row (1,050 nodes,
92,872,704 allocated bytes). The archive scan reached its 20,000-node cap in 757 ms and correctly
returned partial coverage. All three read zero payload bytes. These single-run observations are not
cross-device benchmarks or full archive measurements. Local repository check receipts live in the
lane's Git administration directory; PR checks provide revision-bound release evidence.

## Directory triage — STORAGE-001@1.2.0

PRD: the 2026-09-23 local disk recovery found old checkout build output and dependency installs that
the Git-common report cannot show. A whole-workspace recursive scan took minutes among retained
quarantines. The operator needs a cheap first view of an exact directory, followed by one selected
bounded scan, before deciding whether the owning generator can rebuild a target. This is an observed
operator pain; time saved, cash saved, demand and willingness to pay remain unmeasured.

TAD: reuse `storage report` with exactly one of `--repository` (existing Git-common view) or
`--directory` (direct children of an absolute, real, non-aliased directory). The directory view needs
no Git repository and makes no filesystem changes. It classifies direct child names as `dependencies`,
`generated-output`, `git-administration`, `worktrees`, `workspace-state`, `quarantine`, `recovery` or
`other`. A name is a discovery hint, never proof of provenance or disposability. Inspect the workspace
root shallowly, then select a specific checkout or retained directory for the next report:

```sh
node bin/agentic-os-storage.mjs report --directory=/absolute/GitHub
node bin/agentic-os-storage.mjs report --directory=/absolute/GitHub/selected-checkout \
  --deep --category=generated-output --max-entries=20000 --max-ms=2000
```

The existing 2-second/20,000-entry defaults and 60-second/200,000-entry maxima apply across the
whole report; at most 256 direct children and depth 64 are visited. Selected deep scans prioritize
that category and leave other directories unmeasured. Directory aliases, symlink targets and mount
crossings are not traversed. `statfs` reports volume total and available bytes at observation time;
it does not attribute free space to any path. Logical and allocated bytes retain the existing
hardlink accounting and APFS clone caveat. Partial observations never become full size estimates.
The report reads zero payload bytes, writes no cache, and keeps `reclaimableBytes: null` and
`grantsAuthority: false`.

ADR: extend the existing on-demand report and preservation owner, rather than adding a crawler,
timer or eviction policy. No ignored name, age, category or size authorizes removal. The operator
must verify the exact generator or package lock, active readers, source/receipt ownership and
recovery obligations before an effect. Lifecycle quarantines and shared evidence retain their
separate authority. The new view does not compress, archive, prune or delete anything.

MVP acceptance: **AC-S04** — a shallow selected-directory report distinguishes generated output,
dependencies and protected state without reading payloads or mutating entries, and reports volume
availability separately from path sizes. **AC-S05** — an explicit category scan respects the common
entry/time/depth bounds; aliases, mixed root flags and wrong categories fail closed. Verify with
`node --test __tests__/storage-report.test.mjs`, a live shallow workspace pilot, then the affected
repository checks. Source budget: four existing files, at most 15 KiB changed and no dependency or
always-load addition. Rollback reverts the checked source while retaining prior storage receipts.

GTM: use one local shallow workspace report to record actual elapsed time, entries and coverage.
Any future deletion must report observed volume availability before and after its separately
authorized effect. Do not convert directory allocation into expected freed bytes or monetary savings.

## Exact cache triage — STORAGE-001@1.3.0

PRD: the 2026-09-23 local recovery found large old installs and generated caches, while a retained
Terraform state lived beside rebuildable provider binaries. Repeated whole-category scans spend time
on unrelated siblings and blur cache hints with owner data. Give the operator one cheap exact-child
measurement before choosing whether to keep, compress or archive an idle cache. Demand, rebuild time,
physical bytes freed and cash savings are not yet measured.

TAD: extend the existing metadata-only `storage report --directory` with `--name=<direct-child>`.
The exact name bypasses sibling discovery and reports one child; it cannot be combined with
`--repository` or `--category`, and rejects base-directory aliases, traversal, missing names and control characters.
`--deep` scans only that child's tree under the existing entry/time/depth limits. The row can be
complete, while the report remains partial for the parent directory; `selectedChildComplete` states
the selected scope explicitly. No payload bytes, persistent cache or startup work are added.

```sh
node bin/agentic-os-storage.mjs report --directory=/absolute/checkout
node bin/agentic-os-storage.mjs report --directory=/absolute/checkout \
  --deep --name=.cache --max-entries=20000 --max-ms=2000
```

ADR: classify `cache`, `.cache`, `__pycache__`, `.pytest_cache`, `.mypy_cache`, `.ruff_cache`,
`.parcel-cache`, `.vite` and `.turbo` as cache **name hints**; `.venv` and `node_modules` as
dependencies. `.terraform` remains `other` because it can contain backend metadata beside providers.
Nested caches can be selected by making their parent the `--directory`. A category, ignore rule, age
or measured size never proves rebuildability or authorizes removal. Check the owning tool and lockfile,
active readers, offline restore need and measured rebuild cost. Use the existing exact
`artifact-compression` plan when bytes must stay online, or `artifact-archive` only when the owner
establishes the selected untracked output is obsolete. Both retain separate authorization, stopped
writer, manifest and recovery receipts; no automatic eviction, timer or wildcard sweep is added.

MVP: **AC-S06** exact-child scans avoid sibling traversal even beyond the 256-root discovery cap,
read zero payload bytes and mark parent coverage partial without presenting selected bytes as
reclaimable. **AC-S07** unsafe names, mixed scopes and category/name combinations fail closed;
`.terraform` is not treated as a cache. Verify with `node --test __tests__/storage-report.test.mjs`
and `npm run check`. Source cap: four existing files, under 15 KiB changed, zero dependencies and
zero always-load bytes. Time to a source candidate: one bounded local sprint; provider checks and
protected merge are separate waits. Rollback reverts this report extension without changing
existing storage receipts.

GTM: pilot one exact cache report and compare elapsed time, visited entries and filesystem
availability with the prior shallow view. Do not claim speedup, resource or monetary savings from
one observation, or infer deletion savings from allocated size. A 2026-09-23 local development-cache
scan visited 1,691 entries in 67 ms with zero payload bytes read; the selected row completed, parent
coverage stayed partial, and the report granted no cleanup authority. This is a single-run diagnostic,
not a benchmark or an eviction receipt.

## Retiring development data — STORAGE-001@1.4.0

PRD: the 2026-09-25 home-directory cleanup encountered generated caches, virtual-machine disks,
simulator data and task history with different recovery obligations. Large size and old directory
dates were insufficient selection rules. The operator needs exact eligibility, an affordable recovery
choice and measured net benefit before removing state. This successor documents the observed workflow;
it adds no deletion command or automatic retention policy. Shared cache lifecycle remains in [CACHE.md](CACHE.md).

### TAD: classify and select through the owner

| Data class | Evidence needed before choosing an effect |
|---|---|
| Generated cache or installed dependency | Owning generator, locked inputs, active consumers, offline need and rebuild cost; preserve authored files mixed into the directory. |
| VM, container or simulator store | Exact instance and disk/volume inventory; distinguish downloadable tooling from unique local images, databases, app/test data and settings. |
| Task history and session records | Latest activity, whole-task completion, live/queued work, pins, attachments, required evidence and all records affected by cascading deletion. |
| Recovery, quarantine or lifecycle evidence | Existing retention owner and receipt; recovery retention stays on hold until separately authorized. |

Start with shallow metadata and one exact bounded scan using the report limits above. Record partial
coverage and unknown ownership explicitly. Select exact paths or native IDs; never turn a directory
name, ignored status, age, stopped process or matching bytes into disposal authority. Recreating a
toolchain or an empty virtual device does not restore its unique data. Bind explicit discard authority
to that loss when no recoverable copy will remain; a small metadata inventory is not a data backup.

Use the owning application's supported deletion/retirement interface and verify the installed tool
version and cascade semantics. Keep native metadata and files consistent; do not unlink registered
history files, edit live databases or vacuum them as an incidental cleanup step. When the native owner
is unavailable, a filesystem fallback needs its own exact scope, understood effects, recovery/discard
decision and authorized plan. Lack of a native command alone does not establish those conditions.

Native dry runs can refresh metadata or use the network; inspect installed-version behavior and include
that cost. Bind selected targets and retained versions, rejecting scope drift before execution. An
accepted asynchronous request remains pending until native records and backing payloads reconcile.
Journal it once; reobserve within a bounded deadline. On timeout preserve pending status and diagnose
through the owner; do not duplicate an unresolved deletion request.

For history retention, an operator-selected cutoff such as seven days is only a candidate filter.
Use the latest relevant record/file activity plus live application state; creation dates and date-folder
names are insufficient. A completed turn does not prove the task's objective is complete. Reconcile
the app's pin/active state with backend records; one database may omit pins or loaded tasks. Preserve
recent, active, pinned, queued, unfinished, blocked and uncertain work, their dependent descendants,
and history needed by retained work. Review final outcomes for unresolved decisions and evidence needs.
Before a cascading parent deletion, prove that every affected descendant is independently eligible;
retain the parent when any member is protected. Unregistered or unclassified files remain unselected.

Bind the plan to exact paths/IDs, source identities, activity cutoff, retention exclusions, owner/tool
version, cascade closure and recovery choice. Recheck these before each effect, including path aliases,
symlinks, mount boundaries, visible readers/writers and newly active work. Stop on drift or uncertain
outcomes; journal completed effects and reconcile native state before retrying. Process/open-file
observations are snapshots, so keep the selected consumers stopped or use owner-enforced exclusion
through completion. They cannot prove operating-system-wide exclusion of future writers.

### Recovery and economical execution

Choose retention, supported in-place compression, verified export followed by retirement, or explicit
discard according to the data owner and actual need. When recovery is selected, retain its bytes and
metadata before destructive effects, in private storage with an exact manifest and restore instructions.
Read every retained payload back and verify its source hash; verify modes, links and native format
where required for restoration. Reobserve the source after copying. A valid archive, image-blob closure
or transcript hash proves only that verification surface. Record application import, VM boot and task
resume as separate tested/untested outcomes. Extract to a new private location for verification;
never overwrite newer live state as a restore shortcut. A same-disk copy is not independent backup.

Budget discovery, backup, verification, native deletion and likely rebuild/restore before execution.
Before bulk copying, reuse valid installed-tool/API capability proof; test unknown or changed capabilities
on a disposable fixture. Budget source, archive, independent extraction and metadata together. Retain
the source if measured net savings do not justify verification, storage and restore cost.
Use a small, already-authorized batch to measure native request throughput before committing to a
long pass. Estimate remaining duration from that observation and state uncertainty. Set operation,
entry, read/output-byte and concurrency limits; a longer owner operation needs its own bounded plan
and checkpoints. The compaction command deadlines below still apply to those commands unchanged.

Reuse one compatible native process when supported, stream bounded chunks, and start compression with
one worker. Increase concurrency only for independent targets when the owner permits it and a bounded
measurement shows a benefit. Avoid repeated whole-home scans, process startup per record and model
calls for mechanical deletion. Reuse verified inventories while their bindings remain valid; refresh
on drift. At a budget boundary, preserve the journal and completed receipts, then replan remaining
work without bypassing preservation checks. No timer, global TTL or automatic recovery expiry follows.

Report source logical bytes, target allocation removed, retained recovery/evidence allocation and
net allocation reduction separately. Net reduction subtracts newly retained recovery, metadata and
staging from removed allocation. Record observed volume availability before backup and after completion,
with timestamps and elapsed time per phase. APFS sharing and concurrent work prevent attributing every
free-space change to the selected paths. Report missing CPU, I/O, rebuild and monetary costs as unknown.
Verify selected native records and paths are absent and protected records and paths remain present;
command success alone is insufficient. Keep exact manifests, authority and receipts private with the owner.

ADR: retain the existing storage, cache and application owners. This guide supplies operator decisions;
it introduces no generic session cleaner, database writer, additional manifest schema or scheduler.
Rollback of this documentation change reverts its source only; completed deletion and retained recovery
continue under their original receipts. [Native session history](prd-tad-adr-mvp-gtm-session-history.md)
owns product history/indexing design; this local retirement observation does not establish its acceptance.

### MVP and GTM: evidence and handover

The session pilot selected 16 completed roots and 1,829 subtasks; native deletion used 1,750 requests.
All 1,417 retained records/paths, including three pins, were verified. Fifteen files in old folders had
recent activity: folder age was unsuitable. Backup readback passed; app-level restoration is untested.

| Session pilot observation (2026-09-25, one macOS host) | Result |
|---|---:|
| Removed file allocation / retained archive and evidence | 7.16 GiB / 2.99 GiB |
| Net allocation reduction / observed available-space change | 4.17 GiB / 3.85 GiB |
| Backup and full readback | 25.83 seconds |
| Final serial native pass, 1,709 requests | 1,656.70 seconds |

Private evidence remains with the exact operator run: report, final-verification, backup-verification,
and per-effect receipts. The final
pass excludes earlier batches and discovery; it is not total operator time. A four-request concurrency
trial showed no observed improvement and was discontinued. These are historical observations, not
cross-device benchmarks, application recovery proof or cash savings.

MVP acceptance for this documentation successor: **AC-S08** review the selection rules against the
cases of recent activity in old folders, separately stored pins and protected descendants; **AC-S09** distinguish explicit
discard, byte recovery and application restoration; **AC-S10** reconcile gross, retained, net and volume
figures with the private receipts and include execution cost. These prose/evidence checks are covered
by the observations above; run `npm run check` for affected repository contracts before publication.
This is one existing on-demand document, under 15 KiB changed, zero new modules/dependencies or
always-load bytes. Source handoff targets a 15-minute local sprint; provider checks/merge are separate.
Publish through [RELEASE](../docs/RELEASE-WORKFLOW.md); exact merge and closeout retain their own receipts.
Development evidence here is the documentation and historical pilot; source checks do not certify
new deletion automation, consumer compliance or production/runtime delivery. No browser preview applies.

GTM: reuse the free local workflow for the next authorized cleanup, measuring net space gained and total
active/machine time, including recovery and rebuild. Prefer the smallest eligible target whose benefit
justifies that cost. Demand, willingness to pay, support cost and monetary savings remain unmeasured.

See [Storage recovery and retirement](STORAGE-RECOVERY.md) for the exact retirement, preservation and recovery procedures.

## Local artifact and cache triage — STORAGE-001@1.11.0

PRD: distinguish rebuildable caches, retained evidence, and application state with the lowest complete
observation. A large path or reachable Git object does not establish obsolescence, ownership, or recovery.

TAD: begin with a bounded, content-free report of the exact directory. Deep-scan one selected child only
when it changes the decision. Record coverage, logical and allocated bytes, elapsed time, visited entries,
and content bytes read. A partial scan is not a full-size estimate; an allocated-byte change does not
prove equivalent volume free-space gain.

ADR: use the owning verifier or lifecycle operation for effects. Hash only an exact, owner-approved target
when content identity changes the recovery decision. Bind retirement to its manifest and retain the plan,
journal, authorization, and effect receipt. A reachable object can establish byte recovery from that object
store; it cannot establish that a path is obsolete or disposable. Names, age, size, ignore rules, and hashes
alone grant no removal authority. Keep offline data when verified rebuild or restore costs exceed measured
benefit.

### Reference implementation: on-demand storage report

```sh
node /absolute/path/to/agentic-os/bin/agentic-os-storage.mjs report \
  --directory=/absolute/workspace/artifacts --deep \
  --name=<exact-child> --max-entries=100000 --max-ms=15000
```

Use the selected child's completeness and status. Record elapsed time, visited entries, logical and
allocated bytes, and `contentBytesRead`. Start with default bounds; raise them only for the exact child.
Repeat after material change, not on every invocation. Reports grant no effect authority or reclaimable
byte estimate.

MVP: **AC-S17** exact-child scans stay bounded, read no payload bytes for metadata-only reports, and state
coverage; partial results are not presented as full size or reclaimable bytes. Content matches never imply
disposal. Reuse existing storage and lifecycle owners; add no index, cache, module, dependency, timer, or
always-load guidance.

GTM: compare net allocated bytes with scan, verification, recovery, and rebuild effort for each authorized
target. Measurements support that operation only; they establish no general performance, demand, or
monetary claim.

## MVP — reference implementation

`STORAGE-001@1.0.1` selects one exact obsolete artifact compacted with recoverable bytes and retained refs. Reuse the PRD acceptance and TAD owners above; deferred features stay outside this slice.
Verify that acceptance with `node --test __tests__/storage.test.mjs __tests__/storage-recovery.test.mjs` and the affected repository checks, preserving their exact source, result and authoring surface. The named command is a check plan; existing observations above retain their original scope and revision.

## GTM — reference implementation

The initial user is a solo developer or operator completing the selected engineering outcome. WTP, priced-offer acceptance, collected payment and repeat use remain unvalidated. Reuse this free local slice for a timed pilot before considering a hosted service; reject paid infrastructure until buyer evidence justifies it.

Experience assessment for `STORAGE-001@1.0.1` in the authoring environment: Core Requirements & Functionality, Innovation & Theme Alignment, Technical Execution & Integration, and Usefulness & Agentic Experience are all **unassessed**. No user-study evidence is attached; the document owner must record one timed pilot and criterion-specific observations before rating them. Keep token usage, active minutes, provider waits and actual cost separate; no savings or revenue follows from structural checks.
