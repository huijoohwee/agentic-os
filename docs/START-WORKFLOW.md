# Start

External artifacts alone need no Git lane or END. Reserve repo paths only.
Run `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]` from canonical.
Edit only in the registered checkout printed by START. Keep its ref.
For consumers with the owner-reuse action, START checks its local action/runtime pins.
To add or repair that binding, reserve `package.json`, `package-lock.json`, and
`.github/workflows`. LAND and END require the local consumer release contract to pass.
Use `npm run doctor -- --local` to inspect an adopted binding.
Every environment uses sibling `.worktrees/<repo>/<device>--<lane>`; this workspace root is
`/Users/huijoohwee/Documents/GitHub/.worktrees`.
For new lanes, reject `$CODEX_HOME/worktrees` and `AGENTIC_OS_WORKTREE_ROOT`; END can read legacy registrations.
Keep dependencies and writable fixtures lane-local.
Routine work needs no mission; navigation never enrolls a task.
Resume an open, unqueued PR with history intact. Scope expansion is explicit.
Follow [fleet rules](../guides/prd-tad-adr-mvp-gtm-fleet-registry.md#operator-rules).

For material work pass `--plan` with a protected PRD or untracked Markdown ≤128,000 B.
Bind repo/base/path/bytes; plans grant no effects. Resume via `--mission`.
A native allocation can recover a missing cache row; conflicts or unknown bytes need recovery.

At capacity, reuse scope or reconcile its allocation; never exceed the repo limit.

Refresh a clean stopped lane with `local-readmit --stopped` only if base/head precede current base,
intervening paths avoid its reservation, and candidate paths stay reserved. Run from canonical:

```sh
npm run release:common -- local-readmit --stopped --ref=<lane> \
  --expected-head=<candidate> --expected-base=<current-base>
```

Then run `npm run land` in the lane.

Workspace, memory, fleet, recovery and deployment are on demand.
