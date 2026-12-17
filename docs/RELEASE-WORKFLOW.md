# Release workflow

## One lane

1. [START](START-WORKFLOW.md) from canonical and edit only in its registered lane.
2. Finish the authorized change and affected checks. Run `npm run land -- --message="feat: ..."` in
   the lane to publish its exact candidate. Preserve the same PR history when updating it.
3. After the exact PR review and required checks are green, run this one END command from that
   repository's canonical checkout:

   ```sh
   npm run end -- --ref=<lane> --stopped
   ```

END binds the lane's published head and applies only currently authorized merge, canonical sync,
recoverable cleanup, and allocation release. It never deploys. Do not add head/effect overrides for
the normal path.

If END reports local edits or no published review, preserve the lane, LAND the intended changes, and
rerun the same command after the exact-head review and required checks are available. If it reports a
wait, stop; rerun only after the named condition changes. For an `authorize-merge` result, the owner
reviews the exact green head once and reruns END with that exact `--authority-head=<sha>` only when
the repository policy has no matching autonomous grant. Do not infer authority from checks or receipts.

END keeps merge, sync, recoverable cleanup, and allocation release under their existing owners and
receipts. Refs, objects, and unrelated bytes stay. Retained dirty work is preserved for recovery.
For explicit multi-repository lists, use the bounded [END runner][cross-repo-end].
It delegates one lane at a time and does not discover downstream consumers or pins.
[cross-repo-end]: ../guides/prd-tad-adr-mvp-gtm-coordinated-repo-closeout.md#cross-repository-end-runner

Source closure never implies product delivery. See [DEPLOY](../guides/DEPLOY-WORKFLOW.md).

Asset release: see [PRD](../guides/prd-tad-adr-mvp-gtm-adlc-assets.md).

## Verify Dev

See the [Dev release gate](../guides/CONSUMER-RELEASE-ENFORCEMENT.md#default-dev-release).
