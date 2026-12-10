# Candidate review

Every Agentic OS candidate needs exact-head review. LAND prepares the existing Git diff
from the clean, registered task worktree after committing. Use the PR's Files changed
view or the Git diff command returned by `agentic-os review-preview`. The command binds
the comparison base and candidate SHA without copying the patch. It works for local
repositories and for documentation, data, configuration, headless, and application changes.

Share the comparison and full candidate SHA before ending the turn. For a runnable Dev
surface, also share its verified URL. A repository can supply an existing preview using
`--url=http://127.0.0.1:<port>/<route>`. To start or reuse `npm run dev` automatically,
declare `.agentic-os-review-preview.json` with `portMode` (`env` or `vite`),
a visible CSS `selector`, and `paths` (literal repo-relative files or directories, or
`[]` for all changes). A managed Dev origin supports `--route=/<route>`.
The browser verifier checks the served revision and rendered page before and after reload.
If verification fails, report the blocker and preserve the candidate.

GitHub source promotion waits for required checks and requires the current review record.
[END](../docs/RELEASE-WORKFLOW.md) reuses a protected repository grant for covered candidates.
For uncovered candidates, obtain exact-head authorization after checks pass and pass
`--authority-head=<full SHA>`. On the local provider, the exact-head `approve` command
checks the candidate and required checks, then writes the native approval. Canonical local END consumes
that approval; it never creates approval implicitly. For retain-all profiles, run from canonical:

```sh
npm run end -- --ref=<lane> --expected-head=<sha> --effects=merge,sync,cleanup --stopped
```

END syncs the protected ref, verifies `finish`, and records retained-workspace proof. Dirty worktrees and
other cleanup policies refuse.
A review record carries no merge authority. Source, comparison base or preview drift
requires refreshed evidence. Canonical Dev release also requires canonical sync,
protected push CI and served SHA readback. Production delivery uses its own receipts.

Managed Dev commands must set `X-Agentic-Dev-Revision` and echo
`AGENTIC_OS_REVIEW_INSTANCE` as `X-Agentic-Review-Instance` on managed startup.
