---
title: "Local PR-Agent Review Publisher Setup"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.2.0"
owner: "agentic-os"
continuity_id: "LOCAL-REVIEW-PUBLISHER-001"
prd_revision: "0.2.0"
tad_revision: "0.2.0"
adr_revision: "0.2.0"
mvp_revision: "0.2.0"
gtm_revision: "0.2.0"
local_rung: "spec-complete"
delivered_rung: "undocumented"
demand_status: "unvalidated"
lifecycle_status: "proposed"
---

# Local PR-Agent Review Publisher Setup

## Current scope: complete exact-head diff binding

The original 0.1.0 proposal below is retained as history. PR #910 introduced the publisher and its
current implementation plan is in `guides/prd-tad-adr-mvp-gtm-pr-agent-local-review-publisher-plan.md`.
This 0.2.0 follow-up supersedes the loose local draft and addresses Security Review P2 on PR #910.

The read-only PR reader must bind the review input to the live repository, PR number, base, head,
changed-file count, complete file list, and full diff bytes. The publisher rejects missing or
truncated diff data, file-count or file-set mismatch, a caller diff that differs from the complete
provider diff, and inputs over the existing 12,000-byte, 300-change-line, or 64-file bounds. The
review result must bind the diff digest and report the exact complete reviewed-file set before the
comment-only write. Any failed binding stops before inference or GitHub write.

Acceptance: fake read-only adapters prove full file-set equality, digest binding, exact snapshot
counts, and zero inference/write for incomplete, truncated, mismatched, oversized, or stale inputs.
The existing publisher remains injected and local; no credentials enter the model process, no
candidate source is executed, and no model, tool, dependency, approval, merge, or deployment is added.

Shared-skill disposition: no-change — this follow-up changes publisher validation and tests, not portable skill source.

## Historical proposal: version 0.1.0 (superseded)

### Goal

Add one manually invoked, on-device PR-Agent review path that can publish a GitHub review comment
only after a fresh exact-head check. This setup has no hosted workflow, persistent runner, paid
model provider, source checkout execution, automatic approval, merge, deployment, or source write.

### Plan and bounds

- Base: `agentic-os@73b12f950d30049dc45e0e55cf29cc943ab90246`.
- Product plan: `huijoohwee.github.io@93f9142c5630a1c2549da3d158331018a3f1247f`,
  `LOCAL-ADVISORY-REVIEW-001@0.3.0`, LAR-10.
- Portable procedure: `agentic-skills@5f41392ac6f64741e87b445ff78765ac6b794a40:skills/code-review/SKILL.md`.
- Pin PR-Agent `v0.51.0` / `e34269a`; run it locally with output publication and auto-approval
  disabled, a local OpenAI-compatible model, and a JSON result written to a private temporary file.
- Give PR-Agent a token restricted to one repository and read-only PR/contents permissions. Keep the
  publisher token out of that process; scope it to the same repository and only the permissions
  needed to submit a `COMMENT` review. Never grant contents write, checks write, or Actions write.
- Check repository, PR number, accepted plan, base, full head SHA, changed-line/input/output bounds,
  procedure/model/runtime identity, coverage, and the current reviewer policy before inference and
  immediately before the one review write. Submit `event: COMMENT` with `commit_id` equal to the
  reviewed full head. Re-read the PR after submission; stale or incomplete output is not a valid
  receipt. Do not write a review on any refusal.
- Treat the comment as review evidence only. It does not approve, authorize merge, or satisfy an
  unconfigured protected status-check rule. Keep the current branch protection unchanged.
- Do not put credentials, model weights, PR source, or generated review output in tracked files.
  Do not install or download a model in this increment.

### Acceptance

1. With fake GitHub and PR-Agent adapters, a valid exact-head request produces one comment receipt
   bound to the complete expected SHA and distinct App identity.
2. Wrong repository, plan, base, head, reviewer identity, policy, permissions, local endpoint,
   coverage, or output limits fail closed before the review write.
3. PR-Agent command configuration explicitly disables its own publishing, automatic feedback,
   fallbacks, and approval; the publisher sends only one GitHub `COMMENT` review.
4. No test path executes candidate code. No PR file is checked out or run with the publisher token.
5. A later isolated proof uses the operator-provisioned App/model access; until then, LAR-10 remains
   unverified and no review receipt is claimed.

### Change budget and checks

Reserve only `src/local-review-publisher.mjs`, `__tests__/local-review-publisher.test.mjs`, and
`docs/LOCAL-REVIEW-PUBLISHER.md`. Limit the change to one new runtime module, one focused test suite,
three paths, 300 added lines, and 90 active minutes. Add no dependency or always-load bytes. Run the
affected owner checks and the exact mocked publisher tests; if the source map selects the full suite,
stop and resolve that check-scope conflict before running it.

### Remaining prerequisites

The operator must provide the App and local model through secure local configuration. The App identity,
its installation on the target repository, model readiness, and repository acceptance of the comment
receipt must be verified before any publisher write. Unknown electricity/hardware cost remains null;
no total-cost claim is made.
