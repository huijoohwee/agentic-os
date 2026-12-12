# Start

External artifacts alone need no Git lane or END. Reserve repo paths only.
Run `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]` from canonical.
Edit only in the registered checkout printed by START. Repeat to resume.
Desktop uses `$CODEX_HOME/worktrees/<device>--<lane>/<repo>`. Elsewhere use `.worktrees/<repo>/<device>--<lane>`.
`AGENTIC_OS_WORKTREE_ROOT` overrides the registry. Keep dependencies and writable fixtures lane-local.
Routine work needs no mission; navigation never enrolls a task.
Resume an open, unqueued PR with history intact. Scope expansion is explicit.
Reserve the owner or consumer fix per [fleet rules](../guides/prd-tad-adr-mvp-gtm-fleet-registry.md#operator-rules).

Material work takes `--plan` with a protected PRD or untracked regular Markdown draft ≤128,000 B absent from
protected source. Bind repo/base/path/bytes; plans grant no effects. Resume via `--mission`.
A native allocation can recover a missing cache row; conflicts or unknown bytes need recovery.

At capacity, reuse the same scope or reconcile its allocation. Never borrow slots or exceed the repo limit.

Refresh a clean stopped local lane with `local-readmit --stopped` only when its prior base and published head are
ancestors of the exact current base, intervening paths avoid the reservation, and candidate paths stay reserved.
From canonical:

```sh
npm run release:common -- local-readmit --stopped --ref=<lane> \
  --expected-head=<candidate> --expected-base=<current-base>
```

Rerun `npm run land` in the lane.

Workspace, memory, fleet, recovery and deployment are on demand.
