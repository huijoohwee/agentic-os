# Release workflow

1. Run [START](START-WORKFLOW.md) once and keep its lane ref.
2. Finish authorized work and affected checks in the lane. A clean lane can have unpublished commits.
   `npm run land -- --message="feat: ..."` publishes without rewriting history. Fast-forward the same
   open, unqueued PR. Preserve history. Only the owner can park or abandon work. On a clean OS head, use
   `npm run check -- --ci-run=<run id>` to skip tests covered by passing CI. Reuse that proof only while its
   exact head, inputs, and workflow still match. Keep required PR and protected push checks distinct.
3. Run END from canonical for authorized effects only. Stop lane writers and run the single END command:

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

END binds the published head and profile effects. Stop writers; run from canonical. Exact `complete` status is the
receipt; exit alone is not completion. Any wait keeps the lane open. Deployment stays separate. Use
`--timings` to emit one JSON line per measured stage to stderr.

Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md), and verified zero-cost provider
effects. Fresh-base checks remain enforced for administrators. When the user request explicitly includes source
END, that is one task-scoped source-integration grant for its declared repositories and write scope. After review
and green checks on the exact current head, pass `--authority-head=<sha>` where required to bind that head; reuse
the task grant across in-scope PRs, repositories, and waits without another prompt. The flag and receipts encode
the existing decision; neither grants authority. Ask once only when source END was not requested or the task's
scope/effect expands. Exit `2` reports a wait or missing grant; resolve it and rerun the same command.

For work across repositories, run this same END command separately from each repository's canonical checkout
and verify that lane's exact `complete` status. Each repository keeps its own exact-head review, checks, and
receipt; one task-scoped authorization may cover all repositories declared in the task.
`retain-all-cleanup` records deliberate retention; the clean checkout stays mounted and status reports complete
after its exact local END receipt.

Merge, sync, recoverable cleanup, and allocation release retain separate proof. Refs/objects and unrelated
bytes stay. [Tracked edits, collisions or identity drift require recovery.](../guides/USER-CLEANUP.md)
Source closure never implies product delivery. Use [DEPLOY](../guides/DEPLOY-WORKFLOW.md) separately.
