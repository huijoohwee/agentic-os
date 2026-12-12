# Start

Canonical checkout only. Run `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]`.
START locks, fetches and checks scope; it reuses or creates a registered worktree under
`.worktrees/<repo>/<device>--<lane>` (or configured root). Edit there.
Lanes share refs, not files or indexes; independent clones cannot START.
Routine work needs no mission; navigation never enrolls a task.
Resume an open, unqueued PR with history intact. Scope expansion is explicit.
Reserve the owner or consumer fix per [fleet rules](../guides/prd-tad-adr-mvp-gtm-fleet-registry.md#operator-rules).

Material work takes `--plan` with a protected PRD or untracked regular Markdown draft ≤128,000 B absent from
protected source. Bind repo/base/path/bytes; plans grant no effects. Resume via `--mission`.
A missing record body is a cache miss: an exact native allocation may rebuild its row; otherwise use the lane rebind
owner.
On the next cache write, START preserves the prior index under a recovery ref before publishing rows whose bodies are
available. It never infers lost work or authority.

At capacity, reuse a matching scope or reconcile its allocation. New work needs its own scope, plan and mission;
never exceed the repo checkout ceiling or borrow allocations.

Refresh a clean stopped local lane with `local-readmit --stopped` only when its prior base and published head are
ancestors of the exact current base, intervening paths avoid the reservation, and candidate paths stay reserved.
From canonical:

```sh
npm run release:common -- local-readmit --stopped --ref=<lane> \
  --expected-head=<candidate> --expected-base=<current-base>
```

Rerun `npm run land` in the lane.

Workspace, memory, fleet, recovery and deployment are on demand. START never publishes, deploys or cleans up.
