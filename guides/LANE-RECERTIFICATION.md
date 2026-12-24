# Lane recertification after cache loss

Use this only when the clone-common lane cache has no record for one retained `agent/<device>/<scope>` ref.
Ordinary `rebind --mode=restore` still requires an existing record. Recertification reconstructs a record
from retained Git identity under a new plan and leaves integration, provider, retirement, and cleanup
authority unproven.

## Preconditions

- Run from canonical `main` with clean tracked source and a commit matching the selected remote tracking `main`. Unrelated untracked files remain in place.
- Confirm the lane's local ref and live remote branch point to the same exact commit.
- Select the exact base SHA from trusted release evidence. For a PR lane, inspect the PR's base commit;
  do not infer the admitted base from the current merge base.
- Choose an absent absolute worktree path with an existing, non-symlink parent.
- Stop all writers to the lane. The plan and `--stopped` apply bind this acknowledgement.

## Plan and apply

```sh
npm run release:common -- rebind plan \
  --ref=<lane> --mode=recertify --base=refs/remotes/origin/main \
  --base-sha=<trusted-base-sha> --worktree=<absent-absolute-path> \
  --expected-head=<exact-40-character-sha> [--pr=<number>] [--accept-unrecoverable]
npm run release:common -- rebind apply --plan=<saved-plan.json> \
  --authorize=agentic-os:lane-rebind:<plan-digest> --stopped
```

Select `--accept-unrecoverable` only after the owner accepts that bytes from the missing checkout cannot be
recovered. It binds that decision into the same recertification plan and receipt, while preserving the
reconstructed checkout and refs. It grants no cleanup or deployment authority. Without the flag, the
record stays `unobservable-at-missing-path` and cleanup remains blocked until the bytes are recovered or
separately dispositioned.

The plan binds the exact lane ref, protected base, base SHA, head, live remote head, destination, and
reservation. Apply recomputes these observations under a clone-common operation lock. It mounts the
existing branch without advancing or deleting refs and verifies the new checkout is clean. Cache
publication uses exact absent-record compare-and-swap.

## Accepting missing bytes after restore

If `restore` already recreated a clean checkout and lane record, the owner may later accept the
unobservable checkout-only bytes with the existing recertify command, bound to the record's exact
base, base SHA, worktree path, PR, and head:

```sh
npm run release:common -- rebind plan --ref=<lane> --mode=recertify \
  --base=refs/remotes/origin/main --base-sha=<recorded-base-sha> \
  --worktree=<exact-mounted-worktree> --expected-head=<exact-lane-head> \
  --pr=<recorded-pr> --accept-unrecoverable
npm run release:common -- rebind apply --plan=<saved-plan.json> \
  --authorize=agentic-os:lane-rebind:<plan-digest> --stopped
```

This acceptance path requires clean canonical `main` at its fetched protected head and the exact
mounted, registered lane, head, path, PR, base, and unresolved recovery marker. It refuses dirty or ignored checkout
bytes and rechecks the full ref and checkout observation before updating the existing record with
`unrecoverable-accepted`. It preserves the checkout and branch refs, and grants no integration,
provider, cleanup, or deployment authority. The ordinary cleanup owner still requires its own fresh
plan and authorization after delivery evidence is complete.

## Mounted unpublished lane

The same `recertify` plan/apply commands also accept the exact existing registered worktree
when its lane record is absent and its remote branch is unpublished. Bind its trusted base
SHA, current head and existing path. The planner inventories committed and local authored
paths, checks disjoint scope, and apply rechecks those exact bytes before restoring the cache
row. It preserves the worktree, index, unrelated canonical drafts and all refs. A mounted
receipt reports `restoredDirtyState: exact-local-inventory`; it does not invent missing bytes.

`status` reports a missing record as `unregistered` without suggesting publication events.
START reuses exact mission recovery when its evidence exists; otherwise it names this rebind
owner. After rebind, continue the same lane and its reserved work through LAND and END.

A published review lane may be restored beside one active successor only when the successor has a
valid handoff to that exact published ref and head, shares its base, reserves every restored path,
and is the sole clean, mounted same-head successor. The plan binds that successor identity. Dirty,
mismatched, multiple, or unrelated overlapping lanes continue to block restore.

## Limits and closeout

Each plan or apply reads one local changed-path range (maximum 1,024 paths) and makes one exact live
remote-ref query. It does not fetch, list unrelated branches, or call provider APIs. The exact `--pr`
value is correlation metadata; this command does not verify it or its checks.

The command can restore committed bytes reachable from the exact retained ref. It cannot observe dirty
or ignored bytes that existed only in the missing checkout. The cache record therefore marks those
bytes `unobservable-at-missing-path`; completion, release-common closeout, and both cleanup paths block
while the marker remains. Recover the missing files and obtain an owner-reviewed disposition before
any closeout. Never claim the restored clean checkout proves the missing checkout was clean.
After recovery, return to the standard END path: from canonical, stop writers and run
`npm run end -- --ref=<lane> --stopped`. Use `/status` for observation. Run `reap` or another recovery command
only when END names that specific blocker; do not repeat a diagnostic already included in its receipt.

## Provider-verified refresh after a strict-base update

Use this only when a published, mounted PR branch was updated by the provider to satisfy strict
protected-branch checks. It accepts only an open same-repository PR whose exact new head is either
one two-parent merge or a chain of at most eight such merges. Following first parents must reach the
recorded lane head exactly; every second parent must be an ancestor of the exact current protected
base, and those base parents must advance monotonically to that exact base. Any intervening source
commit or unrelated merge fails closed. The provider head must match the exact advertised branch
ref, and its tree must match the independently computed merge-tree result. The PR's current
base-to-head paths must remain inside the lane's existing reservation.

```sh
npm run release:common -- rebind plan \
  --ref=<lane> --mode=provider-refresh --pr=<number> \
  --expected-head=<provider-head-sha> --expected-base=<protected-base-sha>
npm run release:common -- rebind apply --mode=provider-refresh \
  --plan=<saved-plan.json> \
  --authorize=agentic-os:provider-lane-rebind:<plan-digest> --stopped
```

Plan and apply each make one exact PR read and one exact remote-ref query. Apply compare-and-swaps
the lane ref before materializing the verified result. A clean lane resets to the provider head. A
dirty lane preserves only unstaged, tracked edits within its reservation, merged against that exact
head; staged/index drift, unreserved edits, conflicts, changed inputs, and untracked path collisions
fail closed. A private recovery ref pins the merged tree before lane advancement. Retries verify
preimage and target bytes, then resume partial materialization with the index clean at the provider
head. Unrelated visible and ignored paths remain in place. The receipt proves local identity refresh
only: it grants no merge, integration, check, cleanup, deployment, or provider-write authority.
