# Peer board coordination

Use peer board coordination when a goal splits into independent parallel slices or benefits from
an independent verifier checking authors' work over a shared, append-only sequence-numbered
(`seq`) message log. If the current host provides no shared board or concurrent worker primitive,
apply the same decomposition and verification checklist serially in one session (`$0` fallback).

## Coordinator posture and disjoint ownership

- **Coordinator never edits or builds**: delegate investigations, code changes, test runs, and
  review fixes to scoped workers so the coordinator stays free to evaluate incoming results,
  unblock dependencies, and respond to the user. Quick read-only lookups remain fine.
- **Public, self-contained briefs**: a new worker starts with a clean context and sees neither the
  parent chat nor unspoken assumptions. State exact owned paths, forbidden paths, pinned source
  context, verification commands, next-peer handoff target, and what `[done]` requires. Use warm
  context forking only when branching an already-loaded investigation or replacing a halted worker
  whose accumulated read context is costly to rebuild.
- **Disjoint write sets**: size the roster strictly to genuinely independent slices (one worker
  per file, module, or question). Never assign overlapping write paths in the same wave; sequence
  shared interfaces through explicit predecessor completion and verified handoffs.
- **Workspace isolation and safe retirement**: keep readers and verifiers on `inherit` (inspecting
  committed revisions rather than peers' dirty files). Give concurrent authors isolated worktree
  shares or branch clones, require clean local commits, and land or merge verified work before
  retiring a worker whose workspace will be removed. When a worker spawns scoped helpers, that
  worker owns integrating and retiring its helpers before posting `[done]`.
- **Area channels on large runs**: when more than roughly eight workers or multiple unrelated
  subsystems participate, partition area traffic into dedicated channels and reserve `main` for
  cross-area interfaces, global rules, and final outcomes so area chatter does not wake everyone.

## Verifier ratio, cursors and wakeup economy

- **1 read-only verifier per 2–4 authors**: verifiers inspect diffs, run bounded checks, and test
  behavior from a user perspective. **A verifier reports defects to the owning author and never
  edits files itself**, preventing dual-writer collisions.
- **Sequence-fenced zero-token sleep (`since: lastReadSeq`)**: always park waiting agents on the
  highest sequence number actually read and processed — never the current board `head` — so posts
  arriving mid-turn trigger an immediate wakeup instead of being slept through. Event sleep costs
  zero tokens; never poll the board in a loop.
- **Wakeup doorbells, never CCs**: every targeted mention wakes the named agent and spends a turn.
  On peer handoffs (`author -> verifier -> author -> coordinator`), mention only the specific
  actor(s) who act next; tag the coordinator only when the verified deliverable is `[done]`, on a
  scope/authority blocker, or when no next peer exists. Reserve broadcast mentions strictly for
  decisions affecting every member. Post zero greetings or empty acknowledgments, and prefix final
  deliverables with `[done]` right after the recipient mention.
- **`#seq` pointer citations**: cite earlier briefs, findings, and diffs by `#seq` (plus commit or
  file digests) instead of copy-pasting one worker's output into another worker's prompt.

## Deterministic overview projection ($0)

Never run an always-on model narrator waking on every board post to summarize swarm activity.
Maintain a compact static plan (`goal`, per-worker `tasks`, and `1–6` outcome-grouped `threads`
carrying zero mutable status) and derive live status views deterministically (`$0`) from the board
and roster:

- Group work by **user outcome or feature thread**, never by agent name, and rank attention items
  strictly: `decision > failure > review > stuck > quota > error > fyi`.
- Report countable `{done, total}` progress only from explicit board counts; keep titles (`2–6`
  words) and status lines (`<= 10` words) plain and filler-free.
- **Mandatory `#seq` provenance**: every status, milestone, risk, or attention item must cite at
  least one `#seq` or live roster state. Never infer `done` or `passed` without a cited post.
- Write projected JSON read models (`< 64 KB`) atomically (`tmp` + rename), and rehydrate from
  `as_of_seq` after context compaction. Any custom HTML view (`< 48 KB`, offline CSP) must bind
  strictly to data records with zero hardcoded statuses in markup. For visible UI tasks only,
  workers flag captures on a standalone line (`Screenshot: <authorized-path> | <=10-word note`) at
  matching viewport and theme; skip screenshots for backend, data, or documentation slices.

## Stall detection, backoff and auto-dormancy

A periodic read-only watchdog (for example a 3-minute daemon timer; zero edits or builds) declares
a **stall** only when **zero live members are `working`** and the goal remains incomplete (active
builds or long tests are not stalls). Diagnose the exact cause and send **one** `#seq`-cited
wakeup to the single member who can advance the run:

1. **Unaddressed output**: a result was posted after the coordinator's read `#seq` (or inside a
   sub-channel without a cross-channel mention) -> wake the coordinator citing the unread `#seq`.
2. **Unanswered mention**: a waiting member was mentioned after its own last-post `#seq` without
   replying (catching failed turns, quota halts, or silent parks even if its wait cursor moved) ->
   re-ping that member once; if already re-pinged on an earlier tick, escalate to the coordinator
   for capacity or model recovery.
3. **Cyclic wait chain**: members or channels wait on one another -> trace the root blocker `#seq`
   and report the dependency chain to the coordinator.
4. **Idle unallocated roster**: everyone is waiting with remaining scope and no open mentions ->
   wake the coordinator with waiting members and their last `#seq`s.

**Anti-spam backoff**: never repeat an identical stall alert on consecutive ticks; re-alert only
after board/state movement or **3 ticks** (~10 minutes), and **stop after 3 unanswered alerts** on
the same stall. **Auto-dormancy**: cancel the timer and park passively once `[done]` is posted, no
live workers remain, or **5 consecutive idle ticks** (~15 minutes) pass with zero `working`
members and no active alert; re-arm at most one timer if later board activity wakes the monitor.
