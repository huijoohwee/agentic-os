# Start

External artifacts alone need no Git lane or END.
Run `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>] [--project=<id>]` from canonical.
Edit only in the registered checkout printed by START.
Every environment uses sibling `.worktrees/<repo>/<device>--<lane>`; the root is
`join(dirname(root), '.worktrees', repo)` beside the canonical checkout.
For new lanes, reject `$CODEX_HOME/worktrees` and `AGENTIC_OS_WORKTREE_ROOT`; END can read legacy registrations.
Keep dependencies and writable fixtures lane-local.
Require repo-wide root and nested `.DS_Store` ignores.
Use `--project=<id>` for a named project. Reuse the same ID in every
contributing repository. Without an ID, START records repository scope.
The first recorded START attempt binds the lane ref to that identity. Resumes inherit it.
For a different project, start a different lane.

Routine work needs no mission; navigation enrolls none. END uses bound workflows; unbound routines stand alone.
Resume open unqueued PRs with history intact; expand scope explicitly.
[Fleet rules](../guides/prd-tad-adr-mvp-gtm-fleet-registry.md#operator-rules).

END closes listed lanes before new work; defer consumers. See
[coordinated END](../guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md#cross-repository-end-runner).

For material work, use a protected PRD or `.workspace/.artifacts/plans/<name>.md` draft. Bind repo/base/path/bytes;
plans grant no effects. Resume via `--mission`. A native allocation can recover a missing cache row; conflicts or
unknown bytes need recovery. Keep plan hash fixed; recover scope drift. Put source docs in owner lanes.

At capacity, reconcile allocations; obey the repo limit.

Use `local-readmit` only for clean stopped lanes with disjoint paths. After checks: `npm run land`.

Workspace, memory, fleet, recovery and deployment are on demand.
