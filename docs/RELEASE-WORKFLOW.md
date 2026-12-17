# Release workflow

1. Run [START](START-WORKFLOW.md) once; keep its lane ref.
2. Finish the authorized diff and affected checks in the lane. Verify base, PR and workflow SHA.
   `npm run land -- --message="feat: ..."` publishes without rewriting history. Resume the same open PR;
   only its owner may park or abandon it. On a clean OS head, `npm run check -- --ci-run=<id>` reuses
   passing CI; omit `--fresh` and `--committed`. Required PR checks and protected push checks are separate.
3. From canonical, run END for one exact lane:

   ```sh
   npm run end -- --ref=<lane> --expected-head=<sha> --effects=merge,sync,cleanup --stopped
   ```

   Use its reviewed head. Merge needs green required checks and [candidate review](../guides/REVIEW-PREVIEW.md).
   Outside the committed `docs-only` or `behavioral` grant, obtain owner approval for that exact head before
   adding `--authority-head=<sha>`. Exit `2` means wait or missing approval; rerun after the condition changes.

For multiple repositories, run the
[cross-repository END runner](../guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md#cross-repository-end-runner)
from canonical with one exact manifest:

```sh
node scripts/agentic-os-cross-repo-end.mjs --manifest=<absolute-json>
```

It selects one lane per repository per pass and verifies post-END status before reporting completion.
Use a new pass after a same-repository canonical update. Exit `2` is resumable. The manifest grants no authority.
`retain-all-cleanup` records deliberate retention; the clean checkout stays mounted and status reports complete
after its exact local END receipt.

Merge, sync, cleanup and allocation release keep separate receipts; receipts grant no authority. Keep refs,
objects and unrelated bytes. Dirty or uncertain bytes require [recovery](../guides/USER-CLEANUP.md).
Source closure does not imply delivery; use [DEPLOY](../guides/DEPLOY-WORKFLOW.md) separately.

Cross-repo inventory: `node scripts/agentic-os-worktree-completion-preflight.mjs --worktrees-root=<absolute-directory>`.
Asset release: [ADLC assets](../guides/prd-tad-adr-mvp-gtm-adlc-assets.md).
Dev gate: [Verify Dev](../guides/CONSUMER-RELEASE-ENFORCEMENT.md#default-dev-release).
