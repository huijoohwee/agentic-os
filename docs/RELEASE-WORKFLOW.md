# Release workflow

1. [START](START-WORKFLOW.md) once from canonical for repository changes.
2. Finish authorized work and affected checks in the lane; `npm run land -- --message="feat: ..."`
   commits/publishes. Clean worktrees can contain unpublished commits.
   Parking/abandonment requires an explicit owner decision.
   Corrections fast-forward the same open, unqueued PR; preserve history and refresh checks.
   Use successors after publish. Preflight base, active PRs and workflow SHA before CI.
   In agentic-os, `npm run check -- --ci-run=<run id>` reuses passing CI on a clean, matching HEAD.
   Use the consumer’s own affected check when available. Inspect an unchanged failure before retrying.
3. END from canonical selects only caller-authorized effects:

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

   Pass the ref from START. END finds its registered checkout through Git.
   To pin the selection, use `--expected-head=<sha> --effects=merge,sync,cleanup --stopped`.
   Use `--timings` for stage durations. Pending CI can wait within `--timeout-ms=300000`.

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

Cross-repo inventory: `node scripts/agentic-os-worktree-completion-preflight.mjs`
with `--worktrees-root=<absolute-directory>`; skipped paths set `scanComplete:false`.

For asset releases, verify current local owner refs with `npm run fleet:reuse -- --root=<consumer> --fresh`.

## Verify Dev

Verify the Dev port and push CI for the [protected SHA](../guides/CONSUMER-RELEASE-ENFORCEMENT.md#default-dev-release).
