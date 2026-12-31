---
title: Cleanup residue default
doc_type: guide
status: active
---

# Cleanup residue default

`agentic-os` treats stale workspace residue as debt to eliminate, not a neutral steady state.

## Default

- On END, remove the exact clean worktree and Git registration when current `main` contains its lane changes.
- Before that check, END removes installed packages: `node_modules` folders in which Git ignores every file and that a
  committed `package-lock.json` in the same or a parent folder can rebuild. Everything else stays for the check.
- The processes that launched END do not count as using the lane while they only wait there, and neither does a
  program that only keeps a folder open to watch it, as editors and agents do. Working in the lane or having a file
  open in it counts. END then keeps a copy, and names the program when it had to leave the packages in.
- Packages stay in place while a program uses the lane, or when `--cleanup-disposition=quarantine` asks for a full copy.
- Use `agentic-os cleanup auto --target=<worktree>` for a clean lane. It proves current Git inclusion and delegates to ordinary `git worktree remove` without force.
- Retain local and remote-tracking branch refs, reflogs, and Git objects; do not prune or garbage-collect them as part of cleanup.
- Use recovery quarantine only when ignored, untracked, or modified bytes need preservation.
- Profiles that omit `cleanup` select `remove-clean` for the worktree projection and registration. Explicit quarantine remains available.

## Exceptions

Preserve or stop for recovery when one of these is true:

- the repository cleanup policy intentionally retains the worktree,
- the lane still contains unresolved authored or untracked bytes,
- a current preservation or discard receipt is still being bound,
- the checkout is required for an exact active operation that has not finished.

Other ignored files, untracked files, hidden entries, active readers, incomplete scans, or inventory drift prevent clean
removal. Captured ignored bytes use the recoverable quarantine path; unresolved authored or unobservable bytes stay
mounted until recovery. A cleanup receipt proves only its recorded local cleanup and integration facts; it never
proves provider authority, claim retirement, delivery, or full ADLC completion.

For a clean integrated lane or detached main snapshot, canonical `main` may retain visible untracked files when their exact path, type,
mode, size, and content inventory is stable and within 1,024 entries and 16 MiB. The cleanup plan binds that
inventory and apply rechecks it; the lane is quarantined while canonical files stay in place. Inventory drift,
unsupported entries, or limit overflow blocks the operation. Tracked canonical edits block both operations.

## Operator cues

- `completion status` now reports `closeout.residueDisposition`.
- `stale-mounted` and `stale-unmounted` mean cleanup is still owed.
- `deliberate-retained` means the profile explicitly selects retention or the lane remains mounted for recovery.

## Commands

Plan the cheapest exact cleanup path for a lane:

```bash
agentic-os cleanup auto --ref=<lane>
```

Plan cleanup for a clean detached canonical snapshot:

```bash
agentic-os cleanup auto --target=<absolute-worktree-path>
```
