---
name: "build-prd-core"
description: "Create or revise evidence-grounded PRD/TAD/ADR/MVP/GTM plans with explicit owners, acceptance criteria, bounded scope, and unresolved decisions. Pair with one focused build-prd profile when useful."
---

# Build PRD Core

Use for product planning artifacts, not implementation or release actions. This is the shared method for the `build-prd-*` profiles. Load this core with at most the profile that fits the request; profile instructions add domain criteria without replacing this method. If the host cannot load multiple skills, state that limitation and apply the available instructions without copying skill text.

## Ground the plan

1. Read the user's requested format and governing guidelines first. Follow their structure, line/byte limits, required identifiers, and validation commands.
2. Identify the source owner, current product/repository state, intended users or buyers, consumers, and requested outcome from available first-party artifacts. Check dates and revisions for claims that can drift.
3. Separate observed evidence, supported estimates, hypotheses, and unknowns. Link consequential claims to their evidence. Never turn an estimate or absence of evidence into a measured result.
4. Reuse a near-built owner capability when it meets the need. Assign each proposed behavior to one source owner and name consumer changes as separate adoption work.

## Shape the artifact

Keep the causal chain visible: user/buyer pain → current alternative → proposed outcome → smallest testable MVP → acceptance evidence → delivery and adoption path. Include only sections required by the user or useful to a decision.

For applicable topics, cover:

- problem, target users/buyers, jobs, context, and current alternatives;
- requirements with stable IDs and observable acceptance criteria;
- architecture boundaries, source ownership, dependencies, and an ADR for consequential choices;
- MVP scope, explicit non-goals, migration/rollback needs, and staged milestones;
- validation method, metrics, test data, security/privacy risks, and unresolved decisions;
- economics and GTM claims with inputs, assumptions, bounds, and evidence status.

Use the supplied PRD/TAD/ADR/MVP/GTM conventions where available. Don't manufacture a universal template when the owner already has one. Keep deployment, demand, financial, quality, and production-readiness claims at the evidence level actually established. A plan is not implementation, validation, user research, release approval, or deployment evidence.

## Keep the proposal economical

Honor explicit free-tier/FOSS, privacy, device, offline, latency, time, byte, module, and budget constraints. Prefer the smallest owner-aligned change that proves value. State caps and tradeoffs; do not promise savings or performance without a measured baseline and comparable method. Defer optional work rather than hiding it in the MVP.

## Finish and check

Trace each Must requirement to an acceptance check and an owner. List assumptions and decisions that block implementation; ask only for choices that cannot be resolved from sources or user intent. Run the requested document checks and report their exact result. Preserve a clear status such as proposed, evidenced, deferred, or unknown. Do not execute external actions or imply authority to write product code, publish, merge, submit, or deploy.
