# Review preview

For a turn that changes a runnable UI, LAND runs the preview from the clean,
registered task worktree after committing the candidate. Run `agentic-os review-preview`
there to retry a blocked preview or review another route. The command starts the repo's
`npm run dev` on a free loopback port, or reuses a verified server for that worktree.
Use `--url=http://127.0.0.1:<port>/<route>` for a repo-owned preview already serving
the candidate, or `--route=/<route>` to review a different surface on the managed origin.

The preview checks the startup revision and confirms the page renders before and after a
browser reload. The JSON result provides the URL and exact Git revision. Hand that URL and
revision to the user before ending the turn. If verification fails, report the blocker
and keep the source. Re-run the preview when the revision or relevant route changes.

For enrolled UI changes, Source Promotion waits for required PR checks. It requires the
live preview record and an explicit merge grant for the exact head. Once checks pass,
prompt the user to review the URL and approve that PR head if a grant is missing. A
preview record carries no merge authority. Reuse an existing exact grant when it covers the
candidate. Canonical Dev release requires green PR checks, authorized merge, canonical sync,
protected push CI and served SHA readback. Production delivery uses its own receipts.

Initial owners are Graph, Design System and MSME Launch. Their native Dev commands supply
`X-Agentic-Dev-Revision` and echo `AGENTIC_OS_REVIEW_INSTANCE` as
`X-Agentic-Review-Instance` on managed startup. UI path enrollment lives with the shared
verifier. A headless or unrelated change has no preview obligation.
