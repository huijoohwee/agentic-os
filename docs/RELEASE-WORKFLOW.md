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

Use trusted, merged Agentic OS for LAND and END on repositories in `catalog/github-private-release.json`.
Review the candidate and owner archive. Set `AGENTIC_OS_PRIVATE_RELEASE_EVIDENCE` to an absolute
external 0600 JSON file. Record signed-in GitHub billing and Actions budget observations within 30 minutes.
Include account, host-qualified repository, numeric repositoryId, profileDigest, ref, base, head,
owner revision and integrity, ISO verifiedAt, plan (free), hardCapUsd (0), usageBlocked (true),
computeUsedUsd, computeIncludedUsd (12), storageUsedGB and storageIncludedGB (0.5). Keep half free.

This operator gate requires explicit feature denials, pin-only changes and green PR CI.
Other writers can still update main. GitHub fences only the source. Verify the squash parent and tree.
