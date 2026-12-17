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

Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md) and verified zero-cost provider effects.
[Pending-check policy](../guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md).
END binds PRD checks to the exact PR base when the admitted base is its ancestor and the reviewed head contains it; an open PR must still target the current protected head.
`docs-only` or `behavioral` in `.agentic-os/autonomous-merge` on protected `main`;
fresh-base checks enforced for admins.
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
