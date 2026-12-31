---
title: "Explicit local-consent worktree cleanup"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "1.4.13"
date: "2026-12-17"
owner: "agentic-os"
continuity_id: "USER-CLEANUP-001"
prd_revision: "1.4.13"
tad_revision: "1.4.13"
adr_revision: "1.4.13"
load_policy: "on-demand"
lang: "en-US"
frontmatter_contract: "required"
local_rung: "undocumented"
delivered_rung: "undocumented"
lane: "authoring"
universal_scope: false
worktree_id: "device-0232231d4a19--unmerged-archive-worktree-quarantine"
agent_id: "codex-01a09db4"
guideline_revision: "1.4.9"
guideline_source: "../docs/adlc-runtime-rules.md"
reviewed_source_revision: "5027f1d1500e3527198cffc736c18d7b795007d8"
mvp_revision: "1.4.13"
gtm_revision: "1.4.13"
---

# Explicit local-consent worktree cleanup

## PRD: preserve work without inventing protected authority

A private/free repository may have merged, checked work but no server-enforced protection or ADLC profile.
An explicitly authorized operator must be able to close an exact stopped worktree without paying for a
plan, publishing private content or fabricating provider-issued integration/retirement records.

Acceptance: exact plan authorization and stop acknowledgement; merged PR/check evidence, equal candidate/merge
trees and current-main ancestry; exact inventory, peers, refs and object preservation; recoverable quarantine
and bounded replay. Stale lane caches require matching record/ref/path/head and fresh current-main inclusion.
Archive mode permits only a clean attached unpublished `archive/*` branch unmerged from main; it binds live
main, ref/head and inventory, retains refs/objects, and grants no integration, provider, retirement or delivery
authority. Before projection retirement scan descriptors and working directories under both trees; incomplete
scans block. Scratch clones remain separate: move the whole directory on one filesystem with authorization and receipt.

## TAD: separate admission, shared preservation machinery

`bin/agentic-os-cleanup-user.mjs` owns explicit local-consent cleanup admission, plans, authorization and
receipts. `bin/agentic-os-cleanup-review.mjs` owns bounded read-only GitHub evidence. Protected cleanup
continues to require authenticated integration/retirement joins and reads only the committed profile. A
profile may prefer `remove-clean`: if a fresh inventory has no modified, hidden, ignored, or untracked
bytes, the shared owner scans for open files and process working directories, then calls `git worktree
remove` without `--force`. An active reader or incomplete reader scan blocks cleanup; local-only bytes or an
uncertain byte inventory use the existing recoverable quarantine. The receipt names the observed route.
END selects this route itself for a merged lane with nothing left but installed packages, and uses the
quarantine when removal is not eligible or the reader scan refuses. An interrupted END finishes only while the branch still holds the
exact commit. Another lane's test logs and index do not count as drift, nor do passing lock files in shared Git folders, and END looks again up to three times
when shared refs, objects or registrations change before the removal. Local-consent and historical-recovery remain quarantine-only. Archive mode separately accepts clean attached
unpublished `archive/*` refs unmerged from main; it creates no lane record or merge, claim or deployment
authority. The reader guard scans descriptors and snapshots process CWDs; incomplete scans block, and canonical paths prevent symlink alias escapes. Scratch clones stay outside this command; move the whole
directory on one filesystem with separate authorization and receipt.

The progressive closeout pass orders integrated, queued, then published lanes with path order as the
tie-breaker. It shares one deadline; unpublished, dirty, detached or ineligible rows do not take a provider
wait slot. This is not a measured ROI claim.

`release-common allocation-release` accepts an optional `--cleanup-receipt=<json>` for local-consent
quarantines. It reads the bounded receipt through the existing cleanup owner and passes it through the
same completion observer used by `completion status`; exact ref, head, path, retained quarantine, and
unmounted-lane checks remain mandatory. The option does not grant cleanup, provider, claim-retirement,
sync, or deployment authority.

The default local path refuses any committed/local `.agentic-os.json` or repository trust anchor.
Profile-governed recovery requires the separate explicit selection below; protected cleanup retains its
authenticated integration/retirement requirements. No failed command automatically selects recovery.
No shared allowlist change, fake profile, authority workflow or remote write is needed. The explicit
clone-local enrollment is not shared or silently enabled by the package. Version 1 supports GitHub.com,
credential-free HTTPS/SSH origin, canonical `main`, same-repository PRs and GitHub Actions checks.

## Operator workflow

Use the reviewed package/CLI from the surviving canonical repository root. Before enabling or applying,
the caller must have actual user authorization for this mode and exact targets; hashes do not supply it.

```sh
git config --local agentic-os.userCleanup quarantine
agentic-os cleanup-user plan --target=<absolute-worktree-path> --pr=<number> \
  --checks=planning --workflow=.github/workflows/planning.yml
```

The plan command prints bounded JSON and grants no effects. Save it outside the target worktree and review
the exact repository, path, branch, head, main SHA, merge/check evidence, preserved inventory and expiry.
`--checks` is a sorted, unique, comma-separated operator-selected list, not a claim about server-required
checks. The workflow path is explicitly selected by the operator. This does not evaluate CI sufficiency.
Stop all workers using the target, then supply explicit confirmation of the plan's full `planDigest`:

```sh
agentic-os cleanup-user apply --plan=<saved-json> \
  --authorize=agentic-os:user-cleanup:<planDigest> --stopped
```

Applying reobserves local policy and remote merge/check/main identities. Changed checks, policy, source,
peers, ignored bytes, refs or objects invalidate the plan. Tracked/visible-untracked dirty targets and
hidden index flags are rejected; ignored local files and symlink bytes are preserved without following
links. Canonical targets, aliases, foreign clones and locked registrations are refused.

Generate and apply one plan at a time: quarantining one peer changes the next target's inventory.
Do not reuse a stale batch of plans. Remove opt-in with `git config --local --unset-all agentic-os.userCleanup`.

## Preserve a scratch clone outside the active workspace

An independent scratch clone is a primary clone, not a linked Git worktree. Preserve the whole directory to
retain local branch refs, reflogs, objects, index state, working files, ignored data, and any cleanup
quarantine. A same-filesystem directory rename is the lowest-I/O move: it transfers no file bytes,
keeps the clone intact, and does not reclaim storage. A [Git bundle](https://git-scm.com/docs/git-bundle)
covers refs and reachable objects, but it does not include the working tree, index, local config, hooks, or
cleanup quarantine; use one only when that narrower backup is intended.

The current `cleanup-user` CLI does not move primary clones. For a manual archive, stop writers, choose an
existing archive parent outside the active clone, and verify that the source and archive parent are on the
same filesystem. Move the exact `<repository-slug>-<role>-scratch` directory as a whole; do not use
`git worktree remove` or the quarantine-retirement command. Record the original path, archive path, and move
result together so the directory can be restored to its original location. Inspect `git status` first so
dirty bytes are understood; the directory move preserves them as well.

This operation only clears the clone from its active workspace location. It does not delete refs or reclaim
disk space. Permanent disposal still needs a separate, explicitly authorized decision after the retained
clone and its local-only data have been reviewed.

## Explicit recovery for profile-governed repositories

`USER-CLEANUP-001@1.2.2` also covers an operator-authorized, stopped, clean historical lane whose PR is
merged but whose historical authority records are unavailable. User authorization must cover the exact
targets and recoverable cleanup; it may persist across turns. The caller selects this mode explicitly:

```sh
git config --local agentic-os.userCleanup quarantine-recovery
agentic-os cleanup-user plan --recovery --ref=<lane>
# Explicit form, when the lane record cannot supply one of these exact bindings:
agentic-os cleanup-user plan --recovery --target=<absolute-worktree-path> --pr=<number> \
  --checks=<sorted-profile-checks> --workflow=.github/workflows/<review-workflow>.yml
```

The lane-ref form derives the mounted target, PR, profile-required checks and historical workflow from the
current canonical lane record. It independently rechecks the exact branch/head, merged review, successful
checks, content inclusion, inventory and remote main before emitting the same 15-minute plan. Local recovery
enrollment and the separate `apply --plan --authorize --stopped` confirmation remain required. Run from the
surviving canonical checkout with the reviewed upstream CLI. Remove the clone-local opt-in after the selected
batch. Never invoke code from a directory after it has been quarantined.

When the lane record is still exact, prefer the default operator path:

```sh
agentic-os cleanup auto --ref=<lane>
```

Use the explicit `cleanup-user plan --recovery ...` forms above only when you need to inspect or override the
exact recovery planner inputs directly.

When a published lane record's head is stale, `plan --recovery --ref=<lane>` may bind the current checkout
if its exact path and branch match, its head strictly descends from the recorded head, the recorded base is
retained by current clean `main`, and `exactCurrentIntegrationProof` proves the current lane changes are
already in that `main`. This local projection plan binds the prior record, current head, integration proof,
inventory and remote main. It reports `selectedChecksVerified=false` and `providerAuthority=false`; it does
not represent a PR merge. Any record, path, ref, head, base or tree drift blocks planning or apply. The same
exact authorization token and stopped-writer acknowledgement still govern quarantine.

## Integrated lane with an on-disk Git origin

For a Git-only profile with `retain-all-cleanup`, an owner can authorize quarantine for one
registered lane at its exact integrated head. Run both steps from the surviving canonical checkout.

```sh
agentic-os cleanup plan --mode=local-integrated --ref=<lane> --target=<absolute-worktree-path> --expected-head=<full-sha>
agentic-os cleanup apply --plan=<saved-json> --authorize=agentic-os:local-integrated-cleanup:<planDigest> --stopped
```

The plan verifies the committed profile, clone trust, lane record and matching main and lane refs in
the clone, remote-tracking namespace and on-disk bare origin. Stop readers and writers before apply.
Apply checks for open files and working directories, preserves ignored files, and moves the checkout
and its registration into the quarantine paths in the receipt. Keep the plan and receipt outside
the quarantine directory. Use `agentic-os completion status --ref=<lane>` to verify closeout.
The committed retention policy and Git refs continue to apply to every lane.

## Detached main snapshot cleanup

The unified `cleanup` command supports a clean detached worktree at current `main` or an older commit still
retained in current `main`. This is for redundant projections with no lane ref or review record; it does not
infer a lane, merge, claim, or release. Existing clone-private quarantine and local cleanup locking apply.

From the surviving canonical root, prepare an exact, short-lived plan:

```sh
agentic-os cleanup plan --mode=local-snapshot --target=<absolute-worktree-path> --expected-head=<full-commit-sha>
```

The plan requires canonical `main` with clean tracked files, matching `origin/main`, a live advertisement,
and a clean detached target at the supplied full SHA. Visible canonical drafts are inventoried within
1,024 entries and 16 MiB. Apply rechecks their paths, modes, sizes and contents before quarantine. That SHA must be an ancestor of current `main`; unrelated history is refused.
It binds both heads, profile, remote, target inventory, peers, shared refs and object-store inventory. Review
the printed path, heads, inventory and expiry; stop all processes using the target.

Apply only that plan with explicit local-owner authorization and stop acknowledgement:

```sh
agentic-os cleanup apply --plan=<saved-json> \
  --authorize=agentic-os:local-snapshot-cleanup:<planDigest> --stopped
```

The projection and registration move into `.git/agentic-os-cleanup-quarantine/<planDigest>/`; bytes, refs and
objects remain. This explicit snapshot operation also accepts paired `remove-clean` profiles after a
reader scan of the checkout and registration. Paired `retain` profiles keep the snapshot mounted.
No provider or deployment authority is granted. Drift, aliases, dirty files, attached
branches, nonancestor heads, stale remote `main`, or expired plans fail closed.

Local archive mode requires a clean attached unpublished `archive/*` branch whose head is not in `main`; it
binds live main, branch/head, inventory, peers, refs and objects. Quarantine retains projection/registration
without claiming integration, retirement or delivery:

```sh
agentic-os cleanup plan --mode=local-archive --ref=archive/<name> --target=<absolute-worktree-path> --expected-head=<full-commit-sha>
agentic-os cleanup apply --plan=<saved-json> --authorize=agentic-os:local-archive-cleanup:<planDigest> --stopped
```

Explicit only; `cleanup auto` never selects it. Plans expire after 15 minutes; dirty targets, published refs,
integrated heads, main drift and profile-policy drift fail closed.

Admission requires the existing valid clone trust anchor and committed Git/GitHub profile, equal clean
local/tracking/live main, and every profile-required check. Each selected check must belong to the exact
PR head and named PR workflow and have completed successfully before merge. Multiple check records are
resolved within the selected workflow by completion time; its newest historical check must pass. A newer
historical failure blocks recovery. Provider reads stay bounded and Actions run reads are deduplicated.

Content proof reuses the existing exact mode/type/blob projection against the actual merged commit when
complete candidate and merge trees differ due to concurrent base work. Missing source changes fail. The
merge must remain an ancestor of current main. This is content inclusion, not proof of a historical merge
method or historical branch enforcement. Squash defaults, strict squash-only profiles and revision-bound
rebase choices continue to govern integration. Recovery neither merges nor rewrites a branch.

If the lane record already marks missing checkout bytes `unrecoverable-accepted`, recovery mode may
quarantine the exact retained checkout only when its ref, head and path still match the record and the
checkout is clean. The fresh plan binds the merged PR, successful checks and complete inventory; apply
retains the projection, registration, refs and objects. Missing historical bytes remain unrecovered,
and this operation does not authorize their discard, retire a claim or grant provider authority. Closeout
accepts the disposition only while it independently verifies that retained quarantine.

For a stopped detached worktree retained at an ancestor of the checked PR head, explicitly add
`--detached` to the recovery plan. The plan keeps the reviewed PR head and actual detached HEAD separate.
Both must have exact source-content inclusion at the actual merge, and the detached commit must be an
ancestor of that same reviewed head. Ancestry alone cannot cover overwritten files; matching content
alone cannot cover unrelated history. Attached targets, unbound commits and any head/branch/content drift
fail. Apply rechecks both proofs and preserves all refs, objects, ignored files and the detached registration.
This option changes no default or protected cleanup admission and creates no historical authority.
Recovery also preserves regular-file hardlinks in dependency trees: manifests bind link counts and bytes,
and alias writes invalidate the plan. Symlink hardlinks and special files remain rejected.

For a clean, stopped detached historical draft that is not an ancestor of the reviewed PR head,
select `--reviewed-equivalent-commit=<sha>` together with `--recovery --detached`. The selected
commit must be an ancestor of that exact green merged PR head. Both the draft and selected reviewed
commit must have one parent and the same nonempty changed-path list; every path must have identical
mode/type/blob before and after the two commits. The accepted PR head must still have exact
source-content inclusion at its merge. This proves only an exact historical transition in the
reviewed series. It does not prove that the detached commit was merged or that its content survived
later revisions. Apply rechecks the transition and all preservation conditions. The receipt states
`sourceIntegrated:false`, `historicalDraft:superseded`, `providerAuthority:false` and
`claimRetired:false`. The original detached-ancestor mode remains strict.

## Same-repository historical successor

From the surviving canonical checkout, use the reviewed `planUserCleanup` API with `recovery: true`,
the merged successor PR, its workflow and required checks, and an explicit `successor` containing
`predecessorRef`, `predecessorHead` and `replacedPaths`. Select only reviewed replacements. Use an empty
list when every predecessor change survives byte-for-byte. Inspect the proof and inventory, stop readers
and writers, then call `applyUserCleanup` with the plan's exact authorization and stopped acknowledgement.

Tracked canonical files must be clean. Visible canonical drafts stay in place. The successor plan binds
their inventory within 1,024 entries and 16 MiB, and apply rechecks it before quarantine. The protected
review, retained predecessor, current main and cleanup enrollment are verified independently.

## Cross-repository source supersession

When the exact source repository is frozen private and archived, and the same lane change has already
landed through a reviewed successor PR in a different public source repository, close the old source task
with a distinct local supersession receipt. This is not a merge, source integration, protection proof,
claim retirement, cleanup, or deployment. Keep the old worktree, branch, refs, objects, and archive intact.

From the clean canonical checkout, select the successor repository, all required successful checks, every
changed path, and a short reason for the disposition:

```sh
npm run release:common -- complete --ref=<old-lane> --via-pr=<merged-pr> \
  --via-repository=<owner/repo> --via-checks=<exact-check[,check...]> \
  --replaced=<exact-repository-relative-path[,path...]> \
  --reason='Superseded by the reviewed public source change; preserve the frozen archive.' \
  --superseded --stopped
```

Admission verifies the exact private archived source identity, the unchanged clean mounted lane with no
own PR, current local/tracking/live source `main`, the merged same-ref PR and named successful workflow
checks, exact path-set equality between the old lane and successor PR, and that the successor merge remains
on its current `main`. The immutable local receipt is stored in the clone's common Git directory. It says
`sourceIntegrated:false`, `sourceSuperseded:true`, `providerAuthority:false`, and `claimRetired:false`.
Closeout may report `missionState=source_complete` and `adlcState=complete` only while the exact clean lane
remains mounted under its retained profile and canonical source remains current. Deployment remains a
separate owner decision whenever the lane is product-bound. A missing or drifted receipt keeps closeout
continuable; this path never removes a checkout or Git object.

## Current successor preservation adoption

When native succession used one shared checkout and the successor is already quarantined, there may
be no separate predecessor projection or cleanup receipt. Explicitly select a reviewed current
`agentic-os/successor-preservation-adoption/v1` entry from the committed v2 transition policy. It binds
the exact predecessor/successor refs and heads, successor review/merge, every accepted replacement path
and the authentic successor quarantine coordinate. Distinct unmounted refs at the same exact head may use an empty replacement list. The same content proof and retained-byte checks still apply. Cache lineage or ancestor equality alone is insufficient.

Run from the clean/current canonical target clone, using the trusted authority policy's clean canonical
checkout; both selected lanes must already be unmounted:

```sh
agentic-os cleanup-user preservation-plan --adoption=<exact-enrolled-json> --policy-root=<trusted-authority-canonical-root> --workflow=<review-workflow>
agentic-os cleanup-user preservation-apply --plan=<saved-plan-json> --authorize=agentic-os:successor-preservation:<planDigest> --stopped
agentic-os completion status --ref=<predecessor> --preservation=<actual-receipt-json>
```

Planning grants no effect. The independently authorized apply rechecks policy, source inclusion,
selected successful review checks, refs, peer/cache identities and real retained bytes, then writes one
create-only local preservation carrier under the existing clone-private cleanup root. It never moves
the successor carrier or reconstructs predecessor registration. First issuance must remain in-window;
immutable replay verifies the retained facts after expiry and has no new physical effect.

The distinct receipt states `disposition:successor-preserved`,
`historicalSuccessionAuthorityProven:false`, `physicalCleanupPerformed:false`,
`providerAuthority:false` and `claimRetired:false`. Completion exposes
`preservationDispositionVerified` and `preservationSatisfied` while predecessor `cleanupVerified`
remains false. Selected source closeout can accept preservation; full ADLC still requires independent
live provider retirement and applicable delivery/handover. See [lifecycle completion](../docs/LIFECYCLE-COMPLETION.md)
for the distinct record-only retirement operation, which cannot authorize physical quarantine.

## Current already-quarantined retention

Accepted `CLEANUP-AUTHORITY-001@1.2.0` adds `agentic-os/current-quarantine-adoption/v1`
enrollment under the distinct committed v3 policy. It selects one original target/ref/head/review/merge,
quarantine coordinate and exact original receipt digest; historical quarantine authority stays false.
Use the same preservation-plan entrypoint with a bounded `{adoption, originalReceipt}` JSON wrapper.
The existing plan/apply/status owners select the distinct typed current-retention schemas and verify the
original operation, receipt, registration/manifests, retained index/content, source, policy and current
absent mounts/ref/peer/canonical state. The current carrier is create-only and performs no physical effect.
It neither changes the original receipt nor recreates a registered-before target. Fresh independent
provider integration and record-only retirement remain required; unknown historical actors stay unknown.
Keep current seed recovery copies and accepted clean-state reconciliation; no deletion follows.

For a detached original receipt, the retained observer also binds the quarantined registration's
raw `HEAD` to `receipt.detachedHead` and rechecks that commit's Git tree against the enrolled reviewed
head. It then inventories the retained index at that exact revision. Missing or mismatched receipt,
tree, ref, or registration evidence fails closed. This local retention disposition preserves
`providerAuthority:false` and `claimRetired:false`; it does not replace the independent provider
retirement receipt.

When an exact retained `quarantine-retirement-receipt/v2` already records `bytesDeleted:true` and
`recoveryBytesDiscarded:true`, the current adoption may issue a distinct
`current-quarantine-discard-acknowledged` record. It binds that unmodified receipt, the operation's
original projection manifest, the surviving registration manifest and index bytes, the retained
branch/head, and the freshly observed review/source/policy. It reports the earlier local loss without
claiming preservation or historical authority. The target projection must remain absent and the
branch, registration, and Git objects must remain intact. This path issues no cleanup effect and never
reconstructs a receipt or checkout; record-only provider retirement still requires its own live
integration and retirement receipts.

An authenticated retirement receipt can also serve as `originalReceipt` when its digest and plan byte
digest match the quarantined `worktree-cleanup-eligibility/v1`, whose cleanup plan digest is the exact
quarantine coordinate. The observer validates the retirement receipt, joins its review URL and merge to
the enrolled source, and derives the absent checkout path from the preserved registration backlink.
This records retained state only; it does not repeat cleanup, discard bytes, or assert historical
quarantine authority.

## Bounds, recovery and trust

Plans are at most 64,000 bytes and valid for at most 15 minutes. Provider reads have individual 15-second
deadlines and a 120-second observation deadline, no retries or pagination beyond 100 check runs; at most
eight selected checks. Incomplete/ambiguous result sets fail closed. No full test rerun, Git fetch, model
call or provider mutation is performed by cleanup. Existing checks must be independently acceptable.

Profileless modes reuse the clone-common cleanup lock and stable streaming manifests: 16 MiB/10,000 entries each for
projection and registration, 256 MiB/100,000 entries combined for retained shared state, 64 KiB read chunks.
This hashes retained Git objects for preservation proof; it is not a full behavioral test. Oversized stores
fail closed, not truncate or automatically raise limits. No dependencies or src modules are added.
Always-load routing remains 40,632 bytes; the runtime prompt remains 999 bytes.

The explicit local-consent journal is written before the two recoverable renames: exact worktree projection,
then its exact prunable admin registration. That mode never calls `git worktree remove/prune`, deletes a
branch/ref, runs GC, or deletes bytes. Canonical files and ignored artifacts are untouched. Keep the returned
projection and registration paths; they preserve original bytes, not a runnable relocated checkout.
Restoration requires deliberate native recovery with backlinks and registrations reconciled, not blindly
executing the quarantined directory. The profile-governed `remove-clean` route is separate and accepts only
the exact clean inventory described above; branch refs and shared Git objects remain retained.

On response loss, the identical plan/authorization can reobserve a fully completed coordinate while all
bound state remains unchanged, even after expiry; this performs no new rename. Partial journals or drift
remain preserved and blocked. Never delete an unknown coordinate or retry it with fabricated new evidence.

Receipts explicitly say `authority: explicit-local-user-consent`, `providerAuthority:false`,
`protectionProven:false`, `claimRetired:false` and `operatingSystemExclusivityProven:false`. GitHub evidence
is a fresh observation of a merged PR and successful selected checks, not enforced branch protection.
User consent and stopped-worker assertions are trusted caller inputs, not independently authenticated
credentials. An uncooperative same-user process can race or bypass filesystem tools; the local lock cannot
provide distributed/OS exclusion. No active governance claim is retired by this mode.

## ADR and validation

Choose explicit local consent with separate profileless and enrolled recovery admission rather than weaken protected cleanup, require
a paid feature, publish the source or silently prune by merge status. Keep enrollment local so essential
shared source remains minimal. Protected release of this implementation remains a separate workflow. The
reader guard combines recursive open-descriptor checks with a bounded process-CWD scan and fails closed on
an incomplete scan; source rollback uses the protected reviewed revert path and preserves remaining recovery data.

ADR 1.4.6: allocation release may consume the same exact local cleanup receipt used by completion status.
The receipt is an input to existing closeout verification, not a new authority source; receipt mismatch,
unreadable input, incomplete source closeout, or a mounted lane blocks release. Validate CLI option scope
and exact receipt binding with `__tests__/user-cleanup-recovery.test.mjs` and affected repository checks.

`__tests__/user-cleanup.test.mjs` uses real local Git worktrees and mocked bounded provider observations;
it does not claim live GitHub authority. Run it and `__tests__/user-cleanup-recovery.test.mjs` with the existing cleanup tests, then affected validation.
Retain separate live merged/check, plan, consent, quarantine and final synchronization receipts.

## MVP — reference implementation

`USER-CLEANUP-001@1.2.2` selects one stopped, clean reviewed, historically equivalent, or locally proven current-integration worktree quarantined through its explicitly selected local-consent mode. Historical equivalence is a local retirement decision, not source integration. Reuse the PRD acceptance and TAD owners above; deferred features stay outside this slice.
The 1.4.5 correction blocks projection removal when a process keeps the target as its working directory,
even if no file descriptor below that directory is open. Verify it with `node --test __tests__/cleanup-retirement.test.mjs`
and affected repository checks, preserving their exact source, result and authoring surface. The named command
is a check plan; existing observations above retain their original scope and revision.

## GTM — reference implementation

The initial user is a solo developer or operator completing the selected engineering outcome. WTP, priced-offer acceptance, collected payment and repeat use remain unvalidated. Reuse this free local slice for a timed pilot before considering a hosted service; reject paid infrastructure until buyer evidence justifies it.

The 1.4.5 reader-guard correction is a safety fix, not evidence of lower cleanup cost or willingness to pay. Measure active time and actual reclaimed space in a timed pilot; this change alone claims neither.

Experience assessment for `USER-CLEANUP-001@1.2.0` in the authoring environment: Core Requirements & Functionality, Innovation & Theme Alignment, Technical Execution & Integration, and Usefulness & Agentic Experience are all **unassessed**. No user-study evidence is attached; the document owner must record one timed pilot and criterion-specific observations before rating them. Keep token usage, active minutes, provider waits and actual cost separate; no savings or revenue follows from structural checks.

## Simplification: change-class fast path, stale-ref sweep, and unified CLI

The cleanup harness applies the same machinery to a docs typo as to a multi-repo production release. The following simplifications reduce operator burden for low-risk change classes without weakening any guarantee for the cases that need the full chain.

### Measured worktree-cleanup economics (2026-10-07)

Recent exact-target cleanup receipts show why pruning felt like a multi-hour operation:

- Three sequential Graph lane cleanups each observed roughly 85,000 recovery entries and a 1.66–1.87 GB recoverable projection. Their plan-to-receipt windows were 120–123 seconds each. These windows include authorization and operator handling, so they are not CPU timings.
- Those receipts report `bytesDeleted:false`, `branchesMutated:false`, and `claimRetired:false`. Cleanup quarantines the worktree projection and registration for recovery; it removes the mounted checkout path but does not reclaim its bytes or retire its branch claim. Storage reclamation and claim retirement are separate exact effects.
- The post-cleanup Graph CI observation took 20.2 minutes, mostly execution, and the Agentic OS observation took 4.9 minutes. CI therefore dominated elapsed time after the local quarantine steps.
- The Agentic OS lane cache also contained 14 active records for only two mounted worktrees; 13 records had no mounted checkout, and stale scopes overlapped the current CLI reservation. These records do not justify deleting refs or retiring claims automatically. They do explain admission and cleanup follow-up friction.

The stale-ref sweep now reads the bounded 256-branch inventory with two batched `for-each-ref` calls and one worktree-registry read. Git subprocess count is constant with inventory size, rather than growing by up to three calls per branch. The sweep remains observation-only; each selected target still needs a fresh exact plan and stopped apply because quarantining one peer changes later recovery evidence.

### Owner-controlled quarantine retirement

Quarantine creation remains recoverable. Reclaiming a local-consent quarantine projection is a separate destructive operation; it never runs from age, sweep, cache pressure, or a general cleanup command. It accepts one exact SHA-256 coordinate at a time and supports retained user-cleanup, worktree-cleanup, empty-active-lane-retirement, and local-owner-authorized-quarantine eligibility records. Unknown and protected cleanup schemas fail closed. A detached registration is eligible only when its HEAD log identifies an exact lane ref and that retained commit remains an ancestor of the local ref.

Run from a clean canonical `main` worktree after reviewing the exact coordinate and recovery loss:

```sh
agentic-os cleanup-user retire plan --coordinate=<64-hex-quarantine-coordinate>
agentic-os cleanup-user retire apply --plan=<saved-plan.json> \
  --authorize=agentic-os:quarantine-retirement:<plan-digest> --stopped --discard-recovery
```

The 15-minute plan binds the original operation record, projection and registration manifests, retained branch/head, current branch tip, registration HEAD mode, registration directory identity and mode, and any existing preservation receipt. Apply takes the clone cleanup lock, rechecks those facts, and uses `lsof` to find open descriptors plus process current working directories under either the projection or registration. It caches one CWD snapshot per apply and requires the caller's CWD record; incomplete or failed inspection blocks removal. Tree checks identity-bind a current-user-owned Unix-domain socket only inside the retained registration; sockets and other unsupported special entries in the projection still fail closed. It tightens any legacy `0755` projection or registration root to `0700`, rechecks both exact trees and the registration directory identity, then removes only that projection tree. The registration and its branch evidence remain in place. An interrupted operation requires a new exact resume plan bound to its original intent and remaining trees; it never replays automatically. The operation preserves metadata, branch refs, the Git object database, and any existing preservation receipt. Its v2 receipt is stored as `retirement.json` beside the retained operation record. There is no age-based expiry policy; the operator decides each coordinate.

The durable receipt reports logical bytes unlinked and explicitly leaves `physicalFreeSpaceIncreaseProven:false`. Filesystem snapshots, APFS local snapshots, concurrent system activity, and storage-provider behavior can keep blocks allocated after unlinking; the receipt does not claim a volume-level free-space delta. If open-descriptor or CWD inspection is unavailable or uncertain, apply refuses. If interrupted after its durable intent is written, recovery requires a fresh exact resume plan and preserves the original intent until successful closeout.

These receipts are tested against temporary repository fixtures, including retention of a stale Unix-domain socket in the registration. A real coordinate still requires its own plan, loss acknowledgment, apply result, and receipt. This operation does not retire lane claims or prove provider authority.

For validation, bind every check to the exact candidate and its inputs. Reuse a passing receipt only when those inputs are unchanged; **do not rerun the full smoke suite on unchanged source**. Run focused checks for documentation or isolated behavior changes, then one affected validation for the final changed candidate. Quarantine itself does not justify repeating source validation. A changed source revision or check input requires fresh evidence.

For a progressive closeout with several eligible lanes, use existing state to prioritize the shortest
credible path to completion: already-integrated first, queued next, published last. Divide the remaining
wait budget among eligible lanes so one pending external review cannot consume the whole pass. Preserve
stable path ordering for ties, report noneligible blockers cheaply, and use a fresh bounded pass for later
rechecks. This does not waive source checks, integration gates, user authority, or effect-specific receipts.

Do not weaken recovery inventory checks to improve the timings above. Before retiring a quarantine projection, use the exact owner-controlled retirement plan and receipt above. Before retiring stale lane claims, use the owning claim-retirement operation and preserve the branch/worktree identity evidence.

### Change-class fast path (`--change-class=docs-only`)

When `--change-class=docs-only` is declared AND the lane diff confirms only docs/markdown paths are touched, the local-consent cleanup path is the accepted terminal state (`providerAuthority:false` is sufficient; no protected-authority chain required for this change class).

```sh
agentic-os cleanup-user plan --target=<worktree> --pr=<n> --checks=<list> --workflow=<id> --change-class=docs-only
agentic-os cleanup-user plan --target=<worktree> --pr=<n> --checks=<list> --workflow=<id> --no-ci --change-class=docs-only
```

The receipt includes `changeClass: { declared: 'docs-only', observed: 'docs-only', fastPath: true }` and `authorityTerminalState: 'local-consent'`. If the declared class does not match the observed diff, `change-class-mismatch` is refused.

### Stale-ref sweep (`cleanup-user sweep`)

Produces a bounded retirement plan for lane refs that are (a) merged into canonical, (b) past a staleness window, and (c) not mounted in any active worktree. This is operator consent (`providerAuthority:false`); it does not delete refs — it projects them to recoverable quarantine.

```sh
agentic-os cleanup-user sweep --stale-older-than=<days> [--merged] [--no-active-worktree]
```

Each candidate still requires explicit `--authorize=<plan-digest>` and `--stopped` to apply, same as individual `cleanup-user plan/apply`.

### Retire an empty active lane with released paths

From clean, current canonical `main`, run `agentic-os release-common retire-empty-active --ref=<lane>` only after its writer has stopped. The lane must still equal its admitted base with no candidate or PR. A prior reservation handoff is accepted only when every release is exact, digest-valid, unchanged at that base, and disjoint from remaining paths; the receipt binds the release-list digest. Checkout files and refs remain recoverable, and this grants no review, integration, provider, deployment, branch-deletion or claim-retirement authority.

### Verified workflow allocation release

After `completion status` reports `missionState: source_complete`, `cleanupSatisfied: true`, and an unmounted
lane, release its consumed checkout allocation from canonical `main`:

```sh
agentic-os release-common allocation-release --ref=<lane> [--cleanup-receipt=<json>]
```

For a local-consent quarantine, pass the exact cleanup receipt retained beside its operation record. The
command rechecks that closeout before creating an immutable workflow successor whose allocation state is
`released`. It retains the lane ref, worktree identity, head, prior workflow manifests and quarantine evidence.
Only `pending` and `active` allocations consume checkout capacity, so the released history no longer blocks a
subsequent disjoint lane. If no workflow selection was ever retained for that repository and ref, the command
returns a standalone no-op result and writes no workflow successor. A mounted, dirty, unintegrated, or
unquarantined lane still fails closed, and any declared workflow selection continues to fail on drift.

### Unified cleanup CLI (`agentic-os cleanup`)

A thin wrapper that consolidates the three cleanup entry points into one command with mode flags:

```sh
agentic-os cleanup plan --target=<path> --pr=<n> --checks=<list> --workflow=<id> [--mode=local-consent|recovery|no-ci] [--change-class=docs-only] [--detached]
agentic-os cleanup plan --mode=recovery --ref=<lane>
agentic-os cleanup apply --plan=<json> --authorize=<digest> --stopped
agentic-os cleanup sweep --stale-older-than=<days> [--merged] [--no-active-worktree]
```

`--mode` defaults to `local-consent`. `--mode=protected` is reserved for profile-governed repos (those still use `release-common complete` → `completion:scaffold` → `completion:plan/apply`).

### Explicit abandonment of an unpublished dirty lane

Use this only when the owner chooses to stop work on an active unpublished lane and retain every checkout byte for
recovery. The lane must have no pull request or live remote branch, its exact active registration must still match,
and canonical main must be clean and current. The operation never deletes a branch, reflog, or Git object.

```sh
npm run lane:abandon -- plan --ref=<lane> --reason='<bounded reason>' > /tmp/lane-abandon-plan.json
npm run completion:status -- --ref=<lane>
npm run lane:abandon -- apply --plan=/tmp/lane-abandon-plan.json \
  --authorize=agentic-os:unpublished-lane-abandonment:<planDigest> --stopped
npm run completion:status -- --ref=<lane>
npm run release:common -- allocation-release --ref=<lane>
```

Inspect the exact plan, byte inventory, branch/ref and object evidence, and private archive destination before
applying. Stop all writers and pass the plan's digest exactly. Apply moves the checkout projection and worktree
registration into recoverable Git-private quarantine, writes a local immutable abandonment receipt, and rechecks
that refs and objects stayed unchanged. Completion status must report `sourceDisposition: abandoned`, verified
archive retention, no integration or supersession claim, and `cleanupSatisfied: true` before allocation release.
Then finish the enclosing wrapper with its own `complete-adlc --cleanup --stopped` plan and receipt. Abandonment
does not authorize branch deletion or quarantine retirement.

If the active lane cache points at a different registered worktree, use `release-common rebind plan --mode=mounted`
and its exact authorization before planning abandonment. The repair binds the live ref, both directory identities
and the separate occupant's cache record. Apply updates only the selected cache row through compare-and-swap.
Abandonment then preserves the checkout under its own receipt. The repair leaves the other worktree and its bytes in place.

The streamed projection manifest is bounded by the existing recovery limits of 4 GiB and 250,000 entries. The
registration manifest is bounded by 16 MiB and 20,000 entries, and shared-state observation remains bounded by
256 MiB and 100,000 entries. Any exceeded bound blocks the operation; there is no per-run override.

### Auto-derive placeholders (`completion:scaffold --derive`)

Pre-fills the lane inventory and a 15-minute expiry. Fill the listed evidence fields: integration and retirement operation inputs, workflow run records, transition receipts, and preservation/no-value receipts. If the authority repository or transition policy is not already known locally, the scaffold also lists those verifier fields.

```sh
npm run completion:scaffold -- --ref=<lane> --derive > /tmp/completion-scaffold.json
```

Fill the fields listed in `hydrationInputs` under `bundleTemplate` in that file. Keep scaffold and plan files outside the canonical checkout so they do not make it dirty. Pass the same scaffold file to planning:

```sh
npm run completion:plan -- --ref=<lane> --bundle=/tmp/completion-scaffold.json > /tmp/completion-plan.json
```

`completion:plan` derives the repeated requests, plan bytes, and digests before live provider checks. It verifies the scaffold still matches the exact lane, integration, profile, and locally observed inventory. An expired scaffold must be regenerated and its provider transitions replayed. Planning does not authorize cleanup; inspect the exact target and `authorizationDigest`. After stopping writers, the short apply form rechecks eligibility and accepts that digest directly, so there is no second plan file to manage:

```sh
npm run completion:apply -- --ref=<lane> --bundle=/tmp/completion-scaffold.json \
  --confirm=<authorizationDigest> --stopped
```

The longer `--plan=<json> --authorize=<digest>` form remains available when a saved plan artifact is required. A changed target, bundle, provider winner, or eligibility observation blocks apply.

### Applicable-to-change-class findings (`completion status`)

The `completion status` output now includes a `changeClass` field (`docs-only`, `mixed`, `empty`, or `unknown`) and an `applicableToChangeClass` field per finding. Findings marked `applicable: false` are not blockers for low-risk change classes — they indicate that local consent is sufficient and the protected authority chain is not required for this change class.

```sh
npm run completion:status -- --ref=<lane>
```

### What is NOT changed

These remain load-bearing and must stay complicated:
- Separate receipts per effect (source/integration/deployment/rollback/cleanup/sync)
- Recoverable quarantine over deletion (the recoverability invariant)
- Fail-closed on incomplete evidence (prefer retained refs over wrong prunes)
- Interactive-provider confirmation for production deploy/rollback

Run `node --test __tests__/simplification.test.mjs` to verify these simplifications.
