# Release workflow

1. [START](START-WORKFLOW.md) once per scope. Keep the lane ref.
2. Finish authorized work and affected checks in the lane. Preflight the base, open PRs and workflow SHA.
   `npm run land -- --message="feat: ..."` publishes the reserved diff. A clean lane can have unpublished commits.
   Fast-forward the same open, unqueued PR. Preserve history. After merge use a successor.
   Only the owner can park or abandon work.
   AOS consumers must pass the local action/runtime pin check before LAND; END repeats it before effects.
   If pins need repair, START a lane reserved for `package.json`, `package-lock.json`, and `.github/workflows`.
   On a clean OS head, use `npm run check -- --ci-run=<run id>` to skip tests covered by passing CI.
   Omit `--fresh` and `--committed`. Keep required PR and protected push checks distinct.
3. Run END from canonical for authorized effects only.

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

   To pin the scope use `--expected-head=<sha> --effects=merge,sync,cleanup --stopped`.
   Add `--timings` to emit one JSON line per measured stage to stderr, outside receipts.

Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md) and verified zero-cost
provider effects. Owners grant END merges via `docs-only` or `behavioral` in
`.agentic-os/autonomous-merge` on protected `main`. END checks profile, head, paths and base against
live protection with fresh-base checks enforced for admins. GitHub enforces required reviews.
Outside the grant, get exact approval after CI before passing `--authority-head=<sha>`.

Exit `2` reports a wait or missing grant. Resume END after the condition changes.
Receipts grant no authority. Merge, sync, recoverable cleanup
and allocation release retain separate proof. Refs/objects and unrelated bytes
stay. Use `cleanup auto --target=<worktree>` only for a clean merged lane left open.
See [cleanup policy](../guides/CLEANUP-RESIDUE-DEFAULT.md) and [recovery](../guides/USER-CLEANUP.md).
Tracked edits, collisions or identity drift require recovery.
Batch: `agentic-os complete-adlc --worktrees=<registered-root>`.
Source closure never implies product delivery. See [DEPLOY](../guides/DEPLOY-WORKFLOW.md).

Cross-repo inventory: `node scripts/agentic-os-worktree-completion-preflight.mjs`
with `--worktrees-root=<absolute-directory>`; skipped paths set `scanComplete:false`.

For asset releases, verify current local owner refs with `npm run fleet:reuse -- --root=<consumer> --fresh`.

## Verify Dev

Pass any fresh preview `PORT` to END. See [Dev](../guides/CONSUMER-RELEASE-ENFORCEMENT.md#default-dev-release).
