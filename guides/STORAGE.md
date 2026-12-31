---
title: Storage
doc_type: "PRD-TAD-ADR-MVP-GTM"
owner: "agentic-os"
continuity_id: "STORAGE-001"
prd_revision: "1.14.0"
tad_revision: "1.14.0"
adr_revision: "1.14.0"
load_policy: on-demand
version: "1.14.0"
date: "2026-12-31"
lang: "en-US"
frontmatter_contract: "required"
local_rung: "undocumented"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--lean-git-storage"
agent_id: "claude"
guideline_revision: "2.7.0"
guideline_source: "https://github.com/huijoohwee/huijoohwee.github.io/blob/e8d2a10a8d3e5735c43edf350a22523df05fdf91/guidelines/prd-tad-adr-mvp-gtm-guidelines.md"
reviewed_source_revision: "8c3216e5151a37cb0d24c88eccb964645f45529b"
mvp_revision: "1.14.0"
gtm_revision: "1.14.0"
---

# Storage

Git keeps history; checkouts are disposable. Keep authored bytes in commits, rebuild everything else,
and measure before and after each effect. [CACHE.md](CACHE.md) owns cache lifecycle,
[recovery](STORAGE-RECOVERY.md) owns exact effects, [quarantine triage](STORAGE-QUARANTINE-INVENTORY.md)
ranks records and [cleanup](USER-CLEANUP.md) owns worktree disposal. Observations grant no authority.

## Lean Git-native rules — STORAGE-001@1.14.0

1. **Commit instead of copying.** A commit on a retained branch is the recovery copy. Do not keep a
   checkout, archive or sync copy to preserve bytes that a ref already reaches.
2. **One clone, many worktrees.** Lanes share one object store through `git worktree`. Avoid second
   clones; for a read-only one use `git clone --filter=blob:none --sparse`.
3. **Never store rebuildable output twice.** Dependencies, build output and downloaded models come
   from a lockfile or pinned source. Keep them ignored and out of recovery copies.
4. **End lanes clean.** END removes installed packages itself, but any other ignored file still turns
   `remove-clean` into a quarantine. After the last check, stop the lane's processes and clear its own
   build output, then run END. List it with `git clean -ndX`, then name each folder:
   `git clean -fdX -- dist .wrangler`. Never run it without paths, because it also removes `.env` files.
5. **Quarantine only unique bytes.** Uncommitted edits, untracked files and private local data qualify.
   Retire a record once its change is in `origin/main` and nothing unique remains.
6. **Let Git maintain Git.** Use incremental tasks. Never run `git gc --prune=now`, expire reflogs or
   delete pack files to gain space.
7. **Spend effort where the bytes are.** Rank by size, stop at the first complete answer, and skip work
   whose saving is smaller than its scan, verification and rebuild cost.
8. **Stop the source before sweeping.** Compare folders added per day with folders removed. If a store grows
   back, fix what fills it first; a cleanup alone only resets the count.
9. **Look without writing.** Inspect retained bytes through a copy of their index. Plain `git diff` can rewrite
   the index it reads, even with `GIT_OPTIONAL_LOCKS=0`, and a changed index no longer matches its record.

### Measure cheaply

Start at the top; go down only when the answer changes a decision.

```sh
df -k /absolute/workspace                       # volume headroom
git count-objects -vH                           # object store, no tree walk
git worktree list --porcelain                   # registered checkouts
node bin/agentic-os-storage.mjs report --directory=/absolute/workspace
node bin/agentic-os-storage.mjs report --repository=/absolute/repository \
  --deep --category=quarantine --max-entries=20000 --max-ms=2000
```

A timed-out or partial scan means **unknown**, never zero or small. Scan large stores one repository at
a time, in parallel only while the disk stays responsive.

### Prove bytes are redundant

Size, age, name and ignore rules prove nothing. Before discarding a checkout, establish all five:

| Question | Git-native proof |
|---|---|
| Is the commit retained? | `git for-each-ref --contains <head> --count=1` returns a ref. |
| Is the change merged? | The pull request is merged with exactly `<head>`, and `git merge-base --is-ancestor <merge-commit> origin/main` succeeds. Ancestry of `<head>` itself fails after a squash. |
| Are tracked files unchanged? | `git diff --quiet` and `git diff --cached --quiet <head>` against its own index. |
| Is anything untracked? | `git ls-files --others --exclude-standard` is empty. |
| Is ignored content rebuildable? | `git ls-files --others --ignored --exclude-standard --directory`; review every name that is not a known generator output. Databases and private runtime folders are data. |

For a loose file copy, compute `git hash-object --no-filters <file>` and require that ID in
`git rev-list --objects --all --reflog --no-object-names`. A recorded ID or a missing ID field is not
proof; hash the stored bytes. An object that exists but is unreachable can still be pruned.

A moved worktree registration does not resolve branch refs. Read it through the main repository, always with
a copy of its index:

```sh
cp <registration>/index "$private_dir/index"
GIT_DIR=<repo>/.git GIT_WORK_TREE=<projection> GIT_INDEX_FILE="$private_dir/index" \
  GIT_OPTIONAL_LOCKS=0 git -c core.fsmonitor=false diff --quiet
```

Take the head from the last line of the registration's `logs/HEAD`. When that line ends in a zero ID, the branch
was detached at cleanup and the head is the first ID on it. Test the scan on a changed scratch copy before
trusting a result that finds nothing.

### Retire a quarantined checkout

Quarantine is recovery, not savings: its bytes stay on the same disk. After the proof above and explicit
approval to lose the checkout, retire one coordinate at a time from a canonical `main` that is clean and equal to
`origin/main`:

```sh
agentic-os cleanup retire plan --coordinate=<64-hex> > /private/plan.json
agentic-os cleanup retire apply --plan=/private/plan.json \
  --authorize=agentic-os:quarantine-retirement:<plan-digest> --stopped --discard-recovery
```

The projection is unlinked permanently. Registration, operation record, branch and objects remain with a
`retirement.json` receipt. Freeze the approved list first, run one pilot, then process smallest first and
log each result. A refusal keeps its bytes: resolve the cause or leave it; never fall back to `rm`.

An index that was only refreshed by reading it does not block retirement. The plan accepts it when the checkout
still matches its record exactly, the index equals the retained commit, hides nothing, and no registration file
came or went. Every other difference still refuses with `retirement-evidence`.

### Maintain the object store

```sh
git maintenance run --task=commit-graph --task=loose-objects --task=incremental-repack
```

These tasks speed up reads and consolidate packs without pruning unreachable objects. Run them on demand
for a repository with many loose objects or packs. The `gc` task can prune; leave
it to an owner decision. `core.untrackedCache` and `core.fsmonitor` cut status time on large trees, but
each monitor holds its checkout open: run `git fsmonitor--daemon stop` there before cleanup.

### Observed result

One operator-approved run on 2026-12-26 (one macOS host, APFS) found 95 GiB in 843 quarantined checkouts.
The largest repository held 66 GiB of them beside 121 MiB of packed Git history.

| Measure | Result |
|---|---:|
| Checkouts holding uncommitted edits or private data, kept | 21 (1.8 GiB) |
| Selected, retired and refused | 648, 585 and 63 |
| Allocation removed / volume space gained | 74.8 GiB / 77.7 GiB |
| Four-proof scan of all checkouts | 25 seconds |
| Retirement, up to four repositories in parallel | 38 minutes |
| Duplicate sync copies removed after hashing or ID checks | 978 (1.7 GiB) |

Per-coordinate verification, not discovery, dominates the time. All refusals were `retirement-evidence`; an
index rewritten by the scan itself can cause that, but those records were not re-examined. An earlier size scan
timed out on the largest repository and hid two thirds of the total.

Four days later the store had grown back, which is why rule 8 exists:

| Measure, 2026-12-30 to 2026-12-31, same host | Result |
|---|---:|
| Regrown checkouts | 196 (107.3 GiB), about 27 GiB a day |
| Installed packages in 40 sampled checkouts | 66% of their allocation |
| Merged and retired / kept | 194 (107.3 GiB) / 2 (1 unmerged, 1 refused) |
| One lane closed by END before and after its packages were removed | 293 MB / 7.8 MB |

END had kept every finished lane whole. Installed packages counted as leftovers, its usual route never selected
removal, and an agent watching the folder counted as a program using it. These are single observations, not
benchmarks; other work ran at the same time.

## Choose the cheapest safe effect

| Data class | Default | Evidence needed first |
|---|---|---|
| Cache, dependency or build output | Rebuild through its owner | Generator, locked inputs, active readers, offline need, rebuild cost |
| Merged clean checkout | END, `remove-clean` | Integration proof and no ignored residue |
| Quarantined checkout | Retire | The five proofs above and discard approval |
| Dependency tree that must stay offline | Compress in place | Positive net saving after verification |
| VM, container or simulator store | Owner's tool | Unique images, databases and settings listed |
| Session or task history | Owner's tool | Latest activity, pins, active and dependent records |
| Unknown | Keep | Owner and working restore path |

Prefer a package or application's own verifier or collector to manual removal. Repeat after material
growth, disk pressure or a failed operation, not on a timer. No global expiry, sweep or automatic
eviction follows from this guide.

## Compress what must stay — macOS

The `dependencies` kind compresses only a quarantine record's `projection/node_modules`. The
`artifact-compression` kind compresses one exact artifact, such as `.local/lane-cache/<clone-digest>`
in a Git workspace root.

```sh
node bin/agentic-os-storage.mjs plan --repository=/absolute/repository \
  --kind=dependencies --quarantine=<64-hex> > /private/plan.json
node bin/agentic-os-storage.mjs plan --repository=/absolute/workspace-repository \
  --kind=artifact-compression --artifact=<relative-path> > /private/plan.json
node bin/agentic-os-storage.mjs apply --plan=/private/plan.json \
  --authorize=agentic-os:storage:<plan-digest> --stopped
```

Stop other writers through readback. The owner verifies every file against the manifest, swaps on the same
volume and removes the original only afterwards. Require `contentPreserved` and positive
`netBytesReclaimed`; dependency plans also require `quarantineReceiptPreserved`. A no-saving result is a
no-op. If the checkout has no unique bytes, retire it instead of compressing it.

## Storage reports

`storage report` is read-only and opens no payload. Choose one view:

- `--repository`: direct children of the shared Git directory, from any linked worktree.
- `--directory`: direct children of one real absolute directory; no Git repository needed.
- `--directory --name=<child>`: one exact child, bypassing sibling discovery.
- `--repository --lane-cache --deep`: this clone's immutable lane records.

Without `--deep`, directory sizes are `unmeasured`. `--category` scans one category first; it cannot be
combined with `--name`. Defaults and maxima are `REPORT_LIMITS` in `bin/agentic-os-storage-report.mjs`;
raise bounds only for one exact target. `selectedChildComplete` covers the child, not its parent.

Read results conservatively:

- Categories come from names. They prove neither provenance nor disposability; `.terraform` stays `other`
  because it can hold state beside providers.
- Hardlinks count once. APFS clones, compression and snapshots can make allocation differ from space
  gained, so `reclaimableBytes` stays `null` and `grantsAuthority` stays `false`.
- Mount crossings, aliases and symlink targets are not followed. Limits, errors and changes during the
  scan give explicit partial coverage.
- Lane records have no eviction. An unreferenced record may still support recovery; never delete it by hand.

## Retire application data

Use the application's own deletion interface and check its installed version and cascade rules. Do not
unlink registered history files, edit live databases or vacuum them as incidental cleanup.

1. **Select** exact paths or IDs. A cutoff such as seven days only nominates candidates; use the latest
   record activity plus live state. Keep recent, active, pinned, queued, blocked or uncertain work and
   everything retained work depends on.
2. **Choose recovery**: retain, compress, export and verify, or explicitly discard. A same-disk copy is not
   an independent backup. A valid archive does not prove that the application can restore it.
3. **Bind and recheck** targets, exclusions, versions and cascade before each effect. Stop on drift.
4. **Pilot** a small batch, then estimate the rest from its measured rate. Add workers only for independent
   targets and only when a measurement shows a gain.
5. **Reconcile** native records with files. Treat an accepted asynchronous request as pending, and never
   resend an unresolved deletion.

## Report the outcome

Record per operation: items and bytes selected, removed, refused and retained; new recovery or staging bytes;
elapsed time; and `df` before and after with timestamps. Net saving subtracts retained copies. Concurrent
work and snapshots prevent attributing every free-space change to the selected paths. Mark missing CPU,
I/O, rebuild and cash figures unknown. Evidence stays with the operator, not in this guide.

## PRD, TAD, ADR, MVP and GTM

- **PRD.** Solo operators lose disk and time to retained checkouts whose commits Git already holds.
  Outcome: reclaim that space without losing unique work.
- **TAD.** Reuse Git, `storage report`, `storage plan/apply` and `cleanup retire`. This revision lets the existing
  retirement check accept a refreshed index. It adds no command, module, dependency or timer.
- **ADR.** Commits are the archive and quarantine is a short exception. Rejected: age-based expiry, wildcard
  deletion and checkout backups, because none distinguishes unique bytes. Also rejected: ignoring any changed
  registration, because only a refreshed index can be proven harmless. Rollback reverts this revision;
  completed retirements stay under their receipts.
- **MVP.** Acceptance and evidence:

| ID | Acceptance | Check |
|---|---|---|
| AC-S01–S03 | Bounded, content-free reports with explicit partial coverage | `node --test __tests__/storage-report.test.mjs` |
| AC-S04–S07 | Directory, category and exact-child views fail closed on unsafe input | Same command |
| AC-S08–S10 | Activity, recovery and net-saving rules for application data | Review against the run's receipts |
| AC-S17 | Exact-child scans stay bounded and never imply disposal | `node --test __tests__/storage-report.test.mjs` |
| AC-S18 | A retired checkout passed all five proofs, and its branch and receipt remain | Review the run's list and `retirement.json` |
| AC-S19 | A refreshed index retires; a staged, hidden, added or edited file refuses | `node --test __tests__/cleanup-retirement.test.mjs` |

  Effects and recovery: `node --test __tests__/storage.test.mjs __tests__/storage-recovery.test.mjs`. Run
  `npm run check` before publication.
- **GTM.** Free local workflow for the operator; no paid service. Demand, willingness to pay and cash savings
  are unmeasured, and no user study is attached.
