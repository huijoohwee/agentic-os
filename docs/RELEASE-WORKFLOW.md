# Release workflow

1. [START](START-WORKFLOW.md) once and keep the lane ref.
2. Finish the scoped changes and checks in the lane. Run `npm run land -- --message="feat: ..."`
   to publish. A clean lane can have unpublished commits. Update the same open, unqueued PR without rewriting history.
3. Stop lane writers. From the repository's canonical checkout, run one END command

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

END handles the repository's selected merge, canonical sync and recoverable cleanup. Verify the
`complete` receipt. If END reports a wait, resolve the reported blocker and rerun the same command.
Reuse exact-input check evidence while it remains current. On a clean OS head, use
`npm run check -- --ci-run=<run id>` to skip tests covered by passing CI. Keep PR and protected push checks distinct.

Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md), and verified zero-cost provider effects.
The protected `main` grant covers only its declared change classes; fresh-base checks remain enforced for
administrators. Outside the grant, get exact approval after CI before passing `--authority-head=<sha>`.
The flag records approval.

Each repository owns its END receipt. Merge, sync, recoverable cleanup, and allocation release retain separate proof.
Refs/objects and unrelated bytes stay. Tracked edits, collisions or identity drift require recovery.
Source closure never implies product delivery. [Deployment](../guides/DEPLOY-WORKFLOW.md) has a separate receipt.
