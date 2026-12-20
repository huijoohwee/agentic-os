# Candidate review

Every Agentic OS candidate needs exact-head review. LAND prepares the existing Git diff
from the clean, registered task worktree after committing. Use the PR's Files changed
view or the Git diff command returned by `agentic-os review-preview`. The command binds
the comparison base and candidate SHA without copying the patch. It works for local
repositories and for documentation, data, configuration, headless, and application changes.

The current review record binds the comparison and candidate SHA. For a runnable Dev
surface, verify its URL as part of review. A repository can supply an existing preview using
`--url=http://127.0.0.1:<port>/<route>`. To start or reuse `npm run dev` automatically,
declare `.agentic-os-review-preview.json` with `portMode` (`env` or `vite`),
a visible CSS `selector`, and `paths` (literal repo-relative files or directories, or
`[]` for all changes). A managed Dev origin supports `--route=/<route>`.
The browser verifier checks the served revision and rendered page before and after reload.
If verification fails, report the blocker and preserve the candidate.

GitHub source promotion waits for required checks and consumes the current review record.
[END](../docs/RELEASE-WORKFLOW.md) reuses a protected grant for covered candidates. If the green exact head
is outside that grant, obtain owner approval once and pass `--authority-head=<full SHA>` only when END requests
it. The local provider consumes its exact native approval; END never creates approval implicitly. Retain-all
profiles are handled by the same END command and record retained-workspace proof. Dirty worktrees block cleanup.
A review record carries no merge authority. Source, comparison base or preview drift
requires refreshed evidence. Canonical Dev release also requires canonical sync,
protected push CI and served SHA readback. Production delivery uses its own receipts.

Managed Dev commands must set `X-Agentic-Dev-Revision` and echo
`AGENTIC_OS_REVIEW_INSTANCE` as `X-Agentic-Review-Instance` on managed startup.

Managed startup binds `AGENTIC_OS_DEV_ROOT` and `AGENTIC_OS_DEV_REVISION` to the registered candidate.
Consumers can call `assertDevCheckout(root)` from `agentic-os/dev-release` at their single Dev entry.
Revision headers enforce the same binding when these variables are present. Start from the package's
current checkout, use one default edition, and require explicit selection for samples. A local data
configuration may select inputs, but must never select another source worktree. A mismatched root,
revision or dirty managed checkout fails before serving. Unmanaged dirty previews may run without
advertising clean release evidence.
