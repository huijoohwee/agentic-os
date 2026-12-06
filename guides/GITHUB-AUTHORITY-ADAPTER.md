# GitHub authority and transition reference adapter

This on-demand guide documents the GitHub-specific mechanics referenced by
`docs/GOVERNANCE.md` and `docs/LIFECYCLE-COMPLETION.md`. Neither envelope nor
adapter projection grants runtime, release, integration, retirement, or cleanup
authority without the consumer's authenticated transition verification.

## GitHub authority issuance (`agentic-os/adapters/github-authority`)

`agentic-os/adapters/github-authority` binds issuance to committed owner
namespace, canonical input/policy bytes, workflow run start/completion, active
workflow, and equal protected-ref/workflow revisions.

- Claims require the authenticated owner and one digest-bound plan; claim ID,
  lease epoch, and root operation form its create-only CAS key. The bundle has
  no transition receipt.
- The issuer rechecks exact repository, branch, revision, PR, owner, status
  context, Actions integration, merge method, run completion, canonical/evidence
  refs, target state, stored bytes, and protection.
- Evidence publication requires one active zero-bypass ruleset with exact
  update/deletion/non-fast-forward immutability; creation restrictions, extra
  rules/rulesets, and bypass actors fail closed. Absent-ref publication uses CAS.
- Consumers obtain the owner-local issuance for the successful read-only run,
  call `verifyGitHubAuthorityIssuanceLive` with a trusted clock while
  `issuedAt <= now < expiresAt`, and resolve the digest-bound plan to exact
  bytes. Neither envelope nor live verification authorizes effects.

## Read-only Actions transition dispatch (`agentic-os-transition`)

ACOS Actions validate authority inputs only; they hold no publication token or
result authority. A transition workflow takes two required string inputs
(`<= 65,535` characters):

- `operation_payload`: exact canonical UTF-8 transition input bytes
  (`{schema,request,plan,planByteDigest,predecessorIssuance}`, with optional
  `integrationMode` on integrate and `predecessorAuthority` on retire);
- `operation_input_digest`: lowercase SHA-256 of those exact bytes.

Workflow run name contract:

```yaml
run-name: ADLC transition ${{ inputs.operation_input_digest }} @ ${{ github.workflow_sha }}
```

- `agentic-os-transition validate-event` reads only the bounded event file and
  committed policy. It requires `workflow_dispatch`, attempt `1`, identical
  `GITHUB_SHA` and `GITHUB_WORKFLOW_SHA`, and exact repository, canonical ref,
  and workflow path.
- Dispatch with GitHub API version `2026-03-10` and `return_run_details:true`,
  retain the returned run ID and URLs, never discover authority by listing runs,
  and wait for that exact run to complete successfully.
- After exact-run success, local `gh` credentials call
  `agentic-os-authority issue-github` with exact event, policy, `--repository`,
  and dispatch-returned `--run-id`. Workflow tokens never publish.
- The CAS coordinate is keyed by evidence repository, target repository, source
  claim, epoch, and fence, ensuring one source has at most one successor.

## Reference Git structural health and GitHub review projection

- Default `shallow` Git observation retains v1 raw tracked-content hashing and
  visible untracked ownership; `deep` adds exact drift paths and ignored
  ownership. `doctor` uses separate `structural` health (HEAD-to-index state,
  deletions, mode/type changes, hidden index flags) without executing checkout
  filters; `doctor --local` verifies local clone/hook/worktree integrity offline
  while keeping remote `land` and `END` fail-closed on provider observation.
- GitHub review identity binds exact source revision, source branch, and
  profile-derived canonical base branch, rechecking remote source immediately
  before each write and surfacing any race as `written-but-identity-failed`.
