# Release workflow

1. START: `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]`.
2. Finish authorized work and affected checks in the lane; `npm run land -- --message="feat: ..."`
   commits/publishes. Clean worktrees can contain unpublished commits.
   Parking/abandonment requires an explicit owner decision.
   Corrections fast-forward the same open, unqueued PR; preserve history and refresh checks.
   Use successors after publish. Preflight base, active PRs and workflow SHA before CI; cleanup inventory follows merge.
3. END from canonical selects only caller-authorized effects:

   ```sh
   agentic-os complete-adlc --apply --ref=<lane> --authority-head=<sha> --stopped
   ```

   Default binds the published lane head and selects merge, sync, and cleanup; `--stopped` acknowledges cleanup.
   Exact selection remains available:

   ```sh
   agentic-os complete-adlc --apply --ref=<lane> --authority-head=<sha> \
     --expected-head=<sha> --effects=merge,sync,cleanup --stopped
   ```

END needs remote integration and canonical sync. Merge needs green required checks, the
[candidate review](../guides/REVIEW-PREVIEW.md), and approval for `--authority-head=<sha>`.
Reuse covered grants; rerun after interruption. Exit `2` names a wait or
uncovered effect; receipts grant no authority. Merge, sync, recoverable cleanup
and allocation release retain separate proof. Refs/objects and unrelated bytes
stay. For clean lanes merged into current main, use `cleanup auto --target=<worktree>`.
It uses ordinary no-force `git worktree remove`; Git refs and objects remain. Provider
authority stays separate. See [cleanup policy](../guides/CLEANUP-RESIDUE-DEFAULT.md).
`merge` proves remote inclusion; `sync` aligns canonical for
`npm run dev`. Tracked edits, collisions or identity drift require recovery. See
[recovery](../guides/USER-CLEANUP.md).
Batch: `agentic-os complete-adlc --worktrees=<registered-root>`.
Delivery: [DEPLOY](../guides/DEPLOY-WORKFLOW.md) requires Dev/Prod identity and rollback proofs.
Source closure never implies product delivery.

For asset releases, verify current local owner refs with `npm run fleet:reuse -- --root=<consumer> --fresh`.

## Verify Dev

Verify the Dev port and push CI for the [protected SHA](../guides/CONSUMER-RELEASE-ENFORCEMENT.md#default-dev-release).
