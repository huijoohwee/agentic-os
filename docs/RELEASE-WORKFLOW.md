# Release workflow

1. START: `npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]`.
2. Finish authorized work and affected checks in the lane; `npm run land -- --message="feat: ..."`
   commits/publishes. Clean worktrees can contain unpublished commits.
   Parking/abandonment requires an explicit owner decision.
   Corrections fast-forward the same open, unqueued PR; preserve history and refresh checks.
   Use successors after publish. Preflight base, active PRs and workflow SHA before CI.
   Once CI passes on a clean lane HEAD, `npm run check -- --ci-run=<run id>` replaces the local rerun
   (not with `--committed` or `--fresh`).
3. END from canonical selects only caller-authorized effects:
   One command runs covered phases:

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

   END binds the published lane head. `--stopped` confirms the lane is no longer in use.
   Pin the head and effects with `--expected-head=<sha> --effects=merge,sync,cleanup --stopped`.
   Add `--timings` to emit one JSON line per measured stage to stderr; `stageInvocations` counts phase calls,
   and `providerFacing` marks stages that may contact an external provider. Timings never enter receipts.

Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md) and verified zero-cost
provider effects. Autonomous END merge requires `docs-only` or `behavioral` in
`.agentic-os/autonomous-merge` on protected `main`; END verifies the exact PR head, reserved paths,
base, profile, and live protection. For source promotion outside the current grant, get owner approval
of the exact head and pass `--authority-head=<sha>`.

If END exits `2`, resolve the named wait and rerun the same command; valid grants are reused.
Receipts prove effects but grant no authority. Merge, sync, cleanup, and allocation release each
keep their own proof. Refs, objects, and unrelated bytes stay. For a clean lane merged into current
main, use `cleanup auto --target=<worktree>`. See [cleanup policy](../guides/CLEANUP-RESIDUE-DEFAULT.md)
and [recovery](../guides/USER-CLEANUP.md). Tracked edits, collisions, or identity drift require recovery.
Batch: `agentic-os complete-adlc --worktrees=<registered-root>`.
Source closure never implies product delivery. See [DEPLOY](../guides/DEPLOY-WORKFLOW.md).

Cross-repo inventory: `node scripts/agentic-os-worktree-completion-preflight.mjs`
with `--worktrees-root=<absolute-directory>`; skipped paths set `scanComplete:false`.

For asset releases, verify current local owner refs with `npm run fleet:reuse -- --root=<consumer> --fresh`.

## Verify Dev

Verify the Dev port and push CI for the [protected SHA](../guides/CONSUMER-RELEASE-ENFORCEMENT.md#default-dev-release).
