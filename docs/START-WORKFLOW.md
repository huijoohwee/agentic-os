# Start

External artifacts alone need no Git lane or END.
Run `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]` from canonical.
Edit only in the registered checkout printed by START.
Every environment uses sibling `.worktrees/<repo>/<device>--<lane>`; this workspace root is
`/Users/huijoohwee/Documents/GitHub/.worktrees`.
For new lanes, reject `$CODEX_HOME/worktrees` and `AGENTIC_OS_WORKTREE_ROOT`; END can read legacy registrations.
Keep dependencies and writable fixtures lane-local.
Require repo-wide root and nested `.DS_Store` ignores.
Routine local work needs no plan. A lane intended for protected END must bind its applicable plan at START;
unbound routines remain standalone.
Resume open unqueued PRs with history intact; expand scope explicitly.
[Fleet rules](../guides/prd-tad-adr-mvp-gtm-fleet-registry.md#operator-rules).

When work spans repositories, close each lane from that repository's canonical checkout with
`npm run end -- --ref=<lane> --stopped`; then update dependent consumers. Each lane keeps its own exact checks
and completion receipt.

For material work, use a protected PRD or `.workspace/.artifacts/plans/<name>.md` draft. Bind repo/base/path/bytes;
plans grant no effects. Resume via `--mission`. A native allocation can recover a missing cache row; conflicts or
unknown bytes need recovery. Keep plan hash fixed; recover scope drift. Put source docs in owner lanes.

At capacity, reconcile allocations; obey the repo limit.

Use `local-readmit` only for clean stopped lanes with disjoint paths. After checks: `npm run land`.

Workspace, memory, fleet, recovery and deployment are on demand.
