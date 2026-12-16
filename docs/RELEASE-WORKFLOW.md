# Release workflow

1. [START](START-WORKFLOW.md) once per scope; keep lane ref.
2. Finish authorized work and affected checks in the lane. Preflight base, PRs and workflow SHA.
   `npm run land -- --message="feat: ..."` publishes the reserved diff. A clean lane can have unpublished commits.
   Fast-forward the same open, unqueued PR. Preserve history. Use a successor after merge.
   Only the owner can park or abandon work.
   On a clean OS head, use `npm run check -- --ci-run=<run id>` to skip tests covered by passing CI.
   Omit `--fresh` and `--committed`. Keep required PR and protected push checks distinct.
3. Run END from canonical for authorized effects only. See
   [PRD](../guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md).

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

   Pin scope with `--expected-head=<sha> --effects=merge,sync,cleanup --stopped`.
   Add `--timings` to emit one JSON line per measured stage to stderr, outside receipts.

Direct squash merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md) and verified zero-cost
provider effects. With pending checks, END may arm provider auto-merge only after one live observation binds
the repository, required checks, exact PR, and either strict fresh-base protection or the profile-selected
merge queue with supported merge-group checks. It pins the exact head with `--match-head-commit` and uses
the queue's configured merge method. END returns `await-protected-merge` without polling; rerun it after a
provider event. A handoff receipt does not mean the PR merged. Stale, failed, unsupported, or incomplete
policy observations remain waiting or blocked. END merge grants use `docs-only` or `behavioral` in
`.agentic-os/autonomous-merge` on protected `main`. END checks live profile, head, paths and base;
fresh-base checks enforced for admins. GitHub enforces required reviews.
Outside the grant, get exact approval after CI before passing `--authority-head=<sha>`.

Exit `2` reports a wait or missing grant. Resume END after the condition changes.
Receipts grant no authority. Merge, sync, recoverable cleanup
and allocation release retain separate proof. Refs/objects and unrelated bytes
stay. Use `cleanup auto --target=<worktree>` only for a clean merged lane left open.
See [cleanup policy](../guides/CLEANUP-RESIDUE-DEFAULT.md) and [recovery](../guides/USER-CLEANUP.md).
Tracked edits, collisions or identity drift require recovery.
Batch: `agentic-os complete-adlc --worktrees=<registered-root>`.
Source closure never implies product delivery. See [DEPLOY](../guides/DEPLOY-WORKFLOW.md).

Cross-repo inventory: `node scripts/agentic-os-worktree-completion-preflight.mjs` with
`--worktrees-root=<absolute-directory>`; skipped paths set `scanComplete:false`.

Asset release: see [PRD](../guides/prd-tad-adr-mvp-gtm-adlc-assets.md).

## Verify Dev

See the [Dev release gate](../guides/CONSUMER-RELEASE-ENFORCEMENT.md#default-dev-release).
