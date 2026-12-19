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

Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md), and verified zero-cost provider effects.
The protected `main` grant covers only its declared change classes; fresh-base checks remain enforced for
administrators.
One explicit source-END task request authorizes declared repositories/write scope across PRs/waits. Review/check each
exact head; bind it with `--authority-head=<sha>` where required. The flag encodes, never creates, authority. Outside
the grant, get exact approval after CI before passing `--authority-head=<sha>`. Exit `2` reports a wait or missing
grant; resolve it and rerun the same command. Receipts grant no authority.

Each repo runs END from canonical and verifies exact `complete`; `retain-all-cleanup` retains its clean checkout after
the local receipt.

For a clean lane whose changes already match current `main`, END can use the existing local cleanup owner to
quarantine the checkout. It rechecks the lane and current content, retains refs and objects, and records local
cleanup without claiming a PR merge or provider retirement. Untracked files in canonical remain untouched.

Merge, sync, recoverable cleanup, and allocation release retain separate proof. Refs/objects and unrelated
bytes stay. [Tracked edits, collisions or identity drift require recovery.](../guides/USER-CLEANUP.md)
Source closure never implies product delivery. Use [DEPLOY](../guides/DEPLOY-WORKFLOW.md) separately.
