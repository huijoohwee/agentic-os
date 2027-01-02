# Release workflow

1. [START](START-WORKFLOW.md) once and keep the lane ref.
2. Finish the scoped changes and checks in the lane. Run `npm run land -- --message="feat: ..."`
   to publish. A clean lane can have unpublished commits. Update the same open, unqueued PR without rewriting history.
3. Stop lane writers. From the canonical checkout, use the sole END command:

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

END handles merge, canonical sync and recoverable cleanup. Verify the `complete` receipt.
If a check or merge is pending, rerun the same command after it completes.
Reuse exact-input check evidence while it remains current. On a clean OS head, use
`npm run check -- --ci-run=<run id>` to skip tests covered by passing CI. Keep PR and protected push checks distinct.

Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md), and verified zero-cost provider effects.
The protected `main` grant covers only its declared change classes; fresh-base checks remain enforced for
administrators. Outside the grant, get exact approval after CI before passing `--authority-head=<sha>`.
The flag records approval.

Each repository owns its END receipt. Merge, sync, recoverable cleanup, and allocation release retain separate proof.
Refs/objects and unrelated bytes stay. Tracked edits, collisions or identity drift require recovery.
Source closure never implies product delivery. [Deployment](../guides/DEPLOY-WORKFLOW.md) has a separate receipt.

### Private GitHub Free pin updates

Only repositories enrolled in the merged owner catalog `github-private-release.json` use this path.
Run LAND and END with that trusted owner. Review the full candidate and verify the owner archive first.
Supply `AGENTIC_OS_PRIVATE_RELEASE_EVIDENCE` as an absolute path outside the checkout to a personal
0600 JSON file. Record the signed-in account's GitHub Free billing overview and Actions budget
within 30 minutes of each effect. This is operator evidence. Never rely on quota alone.

Include account, host-qualified repository, numeric repositoryId, profileDigest, ref, base, head,
owner revision and archive integrity (keys `revision`, `integrity`), ISO verifiedAt, plan (`free`),
hardCapUsd (0), usageBlocked (true), computeUsedUsd, computeIncludedUsd (12), storageUsedGB and
storageIncludedGB (0.5). At least half of each allowance must remain for the audited Linux jobs.

The owner requires explicit feature denials, an unchanged workflow except its pin, a PR and a
successful bound Actions job before direct squash. No server settings change. Other writers can
still update main. GitHub fences the source SHA only. Recheck the base before merge and verify
the squash parent and tree afterwards. Stop on drift and inspect the retained lane before recovery.
