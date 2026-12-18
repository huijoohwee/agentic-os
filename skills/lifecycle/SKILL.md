---
name: "lifecycle"
description: "Use when opening, checking, publishing or closing a scoped Agentic OS change, or recovering from a refused lane transition."
---

# Work in a lifecycle lane

Use the repository's instruction file and the current grant for the requested effects.
In the canonical checkout, run `npm run doctor` (`/doctor`) before opening a lane.
The state machine returns `blocked-illegal-transition` for an event outside the current state.
For an enrolled local bare remote, use the installed CLI. `airvio status --pipeline` shows its checks and gates.

## Open (`provision`)

Run `npm run lane -- <scope> --write=<paths> --plan=<plan>` in canonical.
Supply comma-separated owning paths and the repository-relative plan. Omit the plan for routine work.
Any source lane intended for GitHub END must bind an applicable PRD-TAD-ADR-MVP-GTM plan. END requires
that PRD to change in the exact candidate and record one Shared-skill disposition. Name the portable
Skills path when updated; otherwise record no-change and why. Do not create a skill change without reuse value.
This is the scoped CLI form of `/lane`. Keep the printed lane ref and switch to its printed worktree.
The local CLI opens a routine change with `airvio start <scope> --write=<paths>` in the primary checkout.
For `blocked-base-not-fetched`, restore access to the configured protected ref and retry START.

## Author and check (`author`)

Edit the reserved paths in that worktree. For `blocked-canonical-authoring`, return to the printed lane.
Use `/status` to inspect the lane. Where check discovery is needed, `/checks` reads owner references
and optional results from the bound input. Run the owner's actual checks here with `npm run check`.

## Publish (`publish`)

From the lane, run `npm run land -- --message="<summary>"` (`/land`).
LAND stages the reserved work, commits and publishes it, then reports the review handoff.
For a local bare remote, invoke `airvio land --message="<summary>"` from the lane using the primary installation.
For `blocked-canonical-authoring` check the worktree. For `blocked-dirty` inspect outstanding edits.
For `blocked-no-commits` check the scoped diff. For `blocked-not-pushed` check the exact remote head.
Correct an open, unqueued review by fast-forwarding that same lane.
When the local profile selects the approval gate, a human reviews the full SHA and runs
`airvio approve --ref=<lane> --expected-head=<sha>` in the primary checkout.

## Continue from a published predecessor (`successor`)

When a successor is needed, bind the published head and a distinct destination with
`npm run release:common -- successor <scope> --expected-head=<sha>`.
Use its clean lane worktree for `blocked-canonical-authoring` or `blocked-dirty`.
For `blocked-successor-predecessor` recheck the published identity. For `blocked-successor-descendant`
check ancestry. For `blocked-successor-destination` inspect the existing destination before retrying.

## Wait for ordered integration when configured (`enqueue`)

`/queue.show` inspects the provider configuration. The provider owns entry into its queue.
For `blocked-no-queue` check whether the repository requires queued ordering.
For `blocked-provider-handoff` wait for the provider's receipt for this exact head.

## Integrate and close (`integrate`)

After required checks, reviews and effect grants cover this head, return to canonical.
Before cleanup, END verifies the current protected Skills source push with successful check, test, and
gateway-refresh jobs. Wait for the automatic refresh after a Skills source change; the Gateway review
and merge and any deployment remain separate.
From canonical, stop lane writers and run the same END entry point for hosted and local providers:
`npm run end -- --ref=<lane> --stopped`. END selects the configured provider and profile, verifies the exact
review/check evidence, then performs only authorized integration, sync, and cleanup effects. Treat exact
`complete` status as the receipt. If exit `2` names a missing condition, resolve it and rerun this command;
reuse approval and checks while their exact inputs remain current. Obtain one exact-head approval only when the
standing grant does not cover the green candidate. For `blocked-not-integrated`, use `npm run reap -- --ref=<lane>`
(`/reap`) only when END names that blocker; treat its result as diagnostic, then rerun END. Product deployment
and rollback remain separate owner workflows.
