# Release workflow

1. Run [START](START-WORKFLOW.md) once; keep its lane ref.
2. Finish authorized work and affected checks in the lane. A clean lane can have unpublished commits.
   `npm run land -- --message="feat: ..."` publishes without rewriting history. Fast-forward the same
   open, unqueued PR. Preserve history. Only the owner can park or abandon work. On a clean OS head,
   use `npm run check -- --ci-run=<run id>` to skip tests covered by passing CI. Omit `--fresh` and
   `--committed`. Keep required PR and protected push checks distinct.
3. Run END from canonical for authorized effects only.

   ```sh
   npm run end -- --ref=<lane> --stopped --expected-head=<sha> --effects=merge,sync,cleanup
   ```

   Status must report exact `complete` after END; exit alone does not close the lane.
   Pin one candidate with `--expected-head=<sha> --effects=merge,sync,cleanup --stopped`. Add `--timings`
   to emit one JSON line per measured stage to stderr. Merge requires green checks,
   [candidate review](../guides/REVIEW-PREVIEW.md) and verified zero-cost provider effects. `docs-only` or
   `behavioral` in `.agentic-os/autonomous-merge` on protected `main`; fresh-base checks enforced for admins.
   Outside the grant, get exact approval after CI before passing `--authority-head=<sha>`.
   Exit `2` reports a wait or missing grant. Resume END after the condition changes. Receipts grant no authority.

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

Merge, sync, recoverable cleanup and allocation release retain separate proof. Refs/objects and unrelated
bytes stay. [Tracked edits, collisions or identity drift require recovery.](../guides/USER-CLEANUP.md)
Source closure never implies product delivery. Use [DEPLOY](../guides/DEPLOY-WORKFLOW.md) separately.
