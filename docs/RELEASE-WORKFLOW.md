# Release workflow

1. Run [START](START-WORKFLOW.md) once and keep its lane ref.
2. Finish the authorized change and affected checks in that lane. A clean lane can still have unpublished
   commits. Run `npm run land -- --message="feat: ..."` to publish without rewriting history; update the same
   open, unqueued PR by fast-forward. Only the owner can park or abandon work. Reuse passing CI only when its
   exact candidate and inputs still match.
3. Stop lane writers. From canonical, run the single END command:

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

END binds the published candidate and applies the committed profile's authorized effects. It verifies the current
review, required checks, protected integration, canonical sync, and eligible cleanup. Treat exact `complete` status
as the receipt; command exit alone is not completion. Merge requires green checks and
[candidate review](../guides/REVIEW-PREVIEW.md), plus verified zero-cost provider effects. The protected `main`
grant covers only its declared change classes;
fresh-base checks remain enforced for administrators.

If the exact green candidate is outside the standing grant, obtain owner approval once for that SHA. Add
`--authority-head=<sha>` only when END identifies that missing approval. Reuse the approval while the candidate,
base, and required checks remain unchanged. Exit `2` names a wait or missing condition: resolve it, then rerun the
same command. Do not supply routine `--expected-head` or `--effects` overrides.

For multiple repositories, run the same END command once per lane from each canonical checkout. Merge, sync, and
cleanup retain their own receipts; refs and Git objects remain. Tracked edits, collisions, or identity drift block
cleanup and point to [recovery guidance](../guides/USER-CLEANUP.md). Source closeout does not imply delivery; use
[DEPLOY](../guides/DEPLOY-WORKFLOW.md) only when the product has a delivery obligation.
