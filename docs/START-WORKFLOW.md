# Start

External artifacts alone need no Git lane or END. Reserve repo paths only.
Run `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]` from canonical.
Edit only in the registered checkout printed by START. Keep its ref.
Every environment uses sibling `.worktrees/<repo>/<device>--<lane>`; this workspace root is
`/Users/huijoohwee/Documents/GitHub/.worktrees`.
For new lanes, reject `$CODEX_HOME/worktrees` and `AGENTIC_OS_WORKTREE_ROOT`; END can read legacy registrations.
Keep dependencies and writable fixtures lane-local.
Routine work needs no mission; navigation never enrolls a task.
Resume an open, unqueued PR with history intact. Scope expansion is explicit.
Follow [fleet rules](../guides/prd-tad-adr-mvp-gtm-fleet-registry.md#operator-rules).

For END requests, close only listed lanes before starting new work; do not open downstream pin or
consumer lanes. See:
[cross-repository END](../guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md#cross-repository-end-runner).

For material work, use a protected PRD or untracked Markdown plan. Bind repo/base/path/bytes; plans grant
no effects. Resume via `--mission`. A native allocation can recover a missing cache row; conflicts
or unknown bytes need recovery. Keep plan hash fixed; recover scope drift.

At capacity, reconcile allocations; never exceed the repo limit.

Use `local-readmit` for clean stopped lanes, exact head/base and disjoint reserved paths.
After checks, run `npm run land` in the lane.

Workspace, memory, fleet, recovery and deployment are on demand.
