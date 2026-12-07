# Release workflow

1. START: `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]`.
2. Finish authorized work and affected checks in the lane; `npm run land -- --message="feat: ..."`
   commits/publishes. Clean worktrees can contain unpublished commits.
   Parking/abandonment requires an explicit owner decision.
   Corrections fast-forward the same open, unqueued PR; preserve history and refresh checks.
   Use successors after publish. Preflight base, active PRs and workflow SHA before CI.
3. END from canonical selects only caller-authorized effects:

   ```sh
   agentic-os complete-adlc --apply --ref=<lane> --stopped
   ```

   Default binds the published lane head and selects merge, sync, and cleanup; `--stopped` acknowledges cleanup.
   To pin the selection, use `--expected-head=<sha> --effects=merge,sync,cleanup --stopped`.

Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md) and verified zero-cost
provider effects. Owners enable autonomous END merges with `docs-only` or `behavioral` in
`.agentic-os/autonomous-merge` on protected `main`. END verifies the profile, exact PR head, reserved
paths, fetched base and live PR protection with fresh-base checks enforced for admins. GitHub enforces
required reviews. Use `--authority-head=<sha>` for changes outside the grant.

Reuse covered grants; rerun after interruption. Exit `2` names a wait or
uncovered effect; receipts grant no authority. Merge, sync, recoverable cleanup
and allocation release retain separate proof. Refs/objects and unrelated bytes
stay. For clean lanes merged into current main, use `cleanup auto --target=<worktree>`.
See [cleanup policy](../guides/CLEANUP-RESIDUE-DEFAULT.md) and [recovery](../guides/USER-CLEANUP.md).
Tracked edits, collisions or identity drift require recovery.
Batch: `agentic-os complete-adlc --worktrees=<registered-root>`.
Source closure never implies product delivery. See [DEPLOY](../guides/DEPLOY-WORKFLOW.md).

For one read-only report across repository groups, run
`agentic-os completion preflight --worktrees-root=<absolute-directory>`. It inventories Git markers
within bounded depth under that root, verifies registered lane/profile bindings, and reports each
lane's exact head, blockers, and next owner action. `scanComplete:false` lists any unreadable or
depth-limited paths. It performs no fetch, provider call, cache write, or effect; close ready lanes
through their repository's existing completion command.

For asset releases, verify current local owner refs with `npm run fleet:reuse -- --root=<consumer> --fresh`.

## Verify Dev

Verify the Dev port and push CI for the [protected SHA](../guides/CONSUMER-RELEASE-ENFORCEMENT.md#default-dev-release).
