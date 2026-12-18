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

Merge needs green checks, exact review, and verified $0 effects; fresh-base checks still apply.
One explicit source-END task request authorizes its declared repositories and write scope. After exact-head
review and green checks, bind the SHA with `--authority-head` where required; reuse across scoped PRs, repos,
and waits. The flag/receipts encode, never create, authority. Ask once only if source END was not requested or
scope/effect expands. Exit `2` means wait/missing grant; resolve and rerun the same command.

For work across repositories, run this same END command separately from each repository's canonical checkout
and verify that lane's exact `complete` status. Each repository keeps its own exact-head review, checks, and
receipt; one task-scoped authorization may cover all repositories declared in the task.
`retain-all-cleanup` records deliberate retention; the clean checkout stays mounted and status reports complete
after its exact local END receipt.

Merge, sync, recoverable cleanup, and allocation release retain separate proof. Refs/objects and unrelated
bytes stay. [Tracked edits, collisions or identity drift require recovery.](../guides/USER-CLEANUP.md)
Source closure never implies product delivery. Use [DEPLOY](../guides/DEPLOY-WORKFLOW.md) separately.
