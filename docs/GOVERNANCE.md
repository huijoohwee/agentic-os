# Public governance contract

`agentic-os` exposes a small provider-neutral coordination boundary. The pure package root and
`agentic-os/records` export deterministic JSON helpers plus four request constructors:
`claim`, `continue`, `integrate`, and `retire`. Repository and review projections are optional adapters.

## Trust boundary

The four root operations construct unsigned Coordination Requests. They perform no I/O, acquire no
lease, move no ref, call no provider, and grant no runtime, release, integration, retirement, or cleanup authority.

`createAuthorityTransitionReceiptEnvelope` and `validateAuthorityTransitionReceiptEnvelope` create and
check a structural JSON envelope only.
Their local SHA-256 digests prove canonical byte integrity, not actor identity or authority.
`isExactReplay` and `findExactReplay` prove exact request-to-envelope linkage, not authentication.
An embedding must verify the operation receipt with its authenticated, fenced compare-and-swap authority
before treating an Authority Transition Receipt as evidence.
A locally created or merely schema-valid envelope is never sufficient to integrate, retire, delete, or clean anything.

## Stable records

A Coordination Request v1 has exactly these fields:

```text
schema repository authoritySubject ownerSubject scope writeSetDigest claimId leaseEpoch
fenceRevision immutableRevision reviewLocator blocker requestedTransition dependentWork
replyLocator observedAt expiresAt requestDigest
```

An Authority Transition Receipt v1 has exactly these fields:

```text
schema repository authoritySubject requestDigest requestedTransition sourceClaimId
sourceLeaseEpoch sourceFenceRevision resultClaimId resultLeaseEpoch resultFenceRevision
resultState immutableRevision reviewLocator operationReceiptDigest transitionedAt receiptDigest
```

External Authority Evidence v1 binds each request to adapter version, authenticated subject, provider
record, challenge/response, candidate inventory, validity window, and replay key.
`agentic-os/records/authority-evidence` validates canonical structure; the adapter must still
reobserve provider state and prove the content-addressed replay fence before a consumer accepts the transition.

`agentic-os/records/recovery-candidate` binds observed and canonical branch names, repository, review,
revisions, and opaque inventory digests without local paths or authored bytes.
`collectRecoveryInventory({ cwd, canonicalRef })` computes those digests from raw-byte Git paths and
bounded index/content/category records, then compares read-only collections plus HEAD, canonical ref,
branch, porcelain-v2, and hidden state so ignored-byte or Git-state drift fails closed.
GitHub authority issuance and transition mechanics live in [reference adapter](../guides/GITHUB-AUTHORITY-ADAPTER.md).

Validators reject unknown, missing, noncanonical, accessor-backed, aliased, cyclic, oversized, or
wrong-schema data. Set-like arrays are sorted and duplicate-free. Receipt replay is request-digest,
repository, subject, immutable-revision, review, claim, fence, lease, operation, and time-window exact.
A conflicting replay fails loudly.

`retire` additionally requires a `dependentWork` entry of the form
`effect-plan:sha256:<64-lowercase-hex>`. This binds a bounded effect plan; it does not approve the
plan. Cleanup remains a separate consumer decision and separate receipt family.

## Repository profile

Each governed repository keeps one canonical `.agentic-os.json` at its Git root. The profile names
canonical local and remote refs, exact adapter IDs and versions, required checks, capabilities, and
configured repository identity. `profileDigest` binds the canonical JSON payload. Use
`loadRepositoryProfile` rather than implicit environment or sibling-repository configuration.
Every repository-bound CLI command requires this committed profile; only help and repository-free
Coordination Request construction run without one. The harness never invents legacy GitHub, `main`,
`origin`, check-name, or queue defaults.

### Clone-common repository trust

`setup` is the only trust-on-first-use entry point. From the primary worktree on the profile's
canonical branch, it validates the committed profile and setup preconditions before establishing
`<git-common-dir>/agentic-os/repository-trust.json`. An operator must verify repository identity and
canonical refs before that first setup. The record has schema `agentic-os/repository-trust/v1`.

The anchor lives in Git's common directory, so every worktree of one clone observes the same identity.
It omits `profileDigest`, so capabilities, checks, and adapters may evolve; a repository-name or
canonical-ref change is an identity rotation. A missing, malformed, unsafe, or conflicting anchor blocks
repository-bound commands; setup never replaces it, and no lane profile, sibling repository, remote
metadata, or environment value may reconstruct it. The anchor only selects which clone may supply policy.

Runtime and release authority stay with `consumer`; cleanup retains all six targets. Worktree quarantine
requires both projection and registration (`quarantine-worktree-cleanup-opt-in`). Branch retirement is
opt-in (`branchRetirement` + `governed-branch-retirement`) and grants no authorization.
`branch-retirement plan --effect=<remote-branch|local-branch|remote-tracking-ref> --branch=<name>` stores
one exact 15-minute plan in Git-private state. Branch effects require a same-repo merged PR matching the
exact head and canonical base; tracking-ref pruning requires live remote absence. Open PRs, protected refs,
active worktrees, or drift block. Apply requires `--authorize=agentic-os:branch-retirement:<digest>`,
uses expected-OID compare-and-delete, and writes a per-ref receipt recording GitHub identity/time.
Objects and reflogs remain; no GC. Adapters cannot self-promote or map legacy deletion to `retire`.

Provider-policy capabilities are explicit per consumer: pull-request integration, merge-queue ordering,
strict checks, squash-only or squash-preferred integration, and linear history. Merge-queue ordering and
strict checks conflict. Check names and canonical refs come from the profile. Unknown names are rejected;
new semantics need a contract revision. Provider-bound capabilities and required checks need a selected
provider adapter.

`agentic-os observe` emits a shallow, profile-bound repository observation as JSON; `--deep` opts into
raw tracked-byte hashing and `--provider` adds a provider projection. `agentic-os request <operation>
--input=<json>` canonicalizes an unsigned Coordination Request without Git or adapter access.
Neither command acquires authority or performs cleanup. Provider observation dispatches only the
profile's exact adapter ID and version; unsupported adapters fail before provider access.

### Autonomous fleet pin, staged reuse, and capability-grant rules

Path-only write-set classification keeps `package.json` and lockfiles `authority-controlling` by default.
In enrolled consumer repositories only, `verifyEnrolledFleetPinDiff` demotes `package.json` and
`package-lock.json` to `behavioral` only when every non-dependency manifest field is byte-identical,
no third-party package or override is added or altered, lockfile deltas touch only the enrolled package's
verified `sha512` archive entry, and the new 40-hex pin is a strict fast-forward descendant on the owner's
protected `origin/main`. Self-modifications in `agentic-os` stay `authority-controlling`.

`catalog/fleet-ownership.json` package reuse proofs support `stage: "declared" | "enforced"` bound to an
explicit `continuityId` so consumers can land static imports without cross-repository deadlocks while
release pin checks block unpromoted `"declared"` rows. Multi-repo schedulers scope write sets as
`repo:<host/owner/name>:<relpath>` and never mix them with unqualified `path:` scopes.

Caller session tokens never authorize outbound spend or mutating capability effects; the default capability
budget is `0n` (`deny`). Purpose-separated owner capability grants (`lib/capability-grants.mjs`) verify
WebCrypto `Ed25519` or `ECDSA P-256` owner signatures for direct callers only: Tier 1 executes within
allowlisted scope, freshness, per-call cap, and atomic window reservation; Tier 2 pauses via
`guardrails-human-review` above per-call thresholds or confirmation flags; sandboxed callers are denied.

### Capability-grant, pin-proof, and diagnostic schemas

`agentic-os/capability-grant/v1` binds these canonical fields under the detached owner signature:

```text
schema grantId ownerId agentId issuerKeyId algorithm issuedAt expiresAt
allowedCapabilities allowedCounterparties currency maxPerCallMinor maxWindowMinor
windowSeconds tier2ReviewThresholdMinor requireConfirmationAboveMinor
```

`evaluateApprovalPolicy` emits `agentic-os/capability-policy-decision/v1` with `tier` (`0 | 1 | 2`),
`action` (`deny | allow | pause-for-review`), `reason`, `grantDigest`, and `remainingWindowMinor`.
`executeWithCapabilityPolicy` binds Tier 1 and approved Tier 2 invocations to idempotent execution
receipts (`runtime/adapters/function-execution-receipts.js`), rolls back window reservations on
execution failure, and consumes each human-review resolution token at most once.

`verifyEnrolledFleetPinDiff` and `evaluateConsumerFleetPinProof` emit `agentic-os/fleet-pin-proof/v1`
binding `consumerRepository`, `baseSha`, `candidateSha`, `eligible`, `reason`, and verified `bumps`.
`fleet --plan-pins` emits `agentic-os/fleet-pin-plan/v1` grouping topological pin-bump waves by dirty
vs clean consumer state without mutating any checkout. `doctor --json` emits `agentic-os/doctor-report/v1`
with `mode` (`local | full`), `ok`, `localOk`, `providerObserved`, and `findings`.
`scripts/suggest-write-scope.mjs` emits advisory `agentic-os/write-scope-suggestion/v1` waves
and overlap diagnostics without claiming reservation or merge status.

### Compatibility imports

The only declared migration imports are `agentic-os/compat/git`, `lane-id`, `lane-records`, and
`worktree`. They replace old unpublished `agentic-os/src/*` observation imports without effects;
new consumers use the root records API or named adapters.

## Reference adapters

The Git adapter is read-only and binds every present registered worktree to the observed clone using
direct-directory, realpath, inode, repository-root, and common-directory checks. `doctor --local` verifies
local hook-runtime, checkout, worktree, and canonical-ref health offline without weakening `land` or `END`,
while default `doctor` collapses offline provider checks under one root `provider-observation` failure.
The GitHub adapter derives the remote name from the profile's canonical remote ref and binds the
host-qualified repository to one unambiguous fetch URL and one equal push URL before provider access.
Neither adapter owns runtime or release authority or performs cleanup. Transport or HTTP success, a
green check, or a merged review is only a projection until the consumer records its authenticated authority transition.
