---
name: "build-prd"
description: "Create or revise evidence-grounded PRD/TAD/ADR/MVP/GTM plans with owners, acceptance criteria, bounded scope and open decisions. Includes criteria for products and buyer value, platforms and APIs, agent or LLM applications, and hackathon projects."
---

# Build a PRD

Use for product planning artifacts, not implementation or release actions. Follow the shared method, then apply only the profile sections that fit the request.

## Ground the plan

1. Read the user's requested format and governing guidelines first. Follow their structure, line/byte limits, required identifiers, and validation commands.
2. Identify the source owner, current product/repository state, intended users or buyers, consumers, and requested outcome from available first-party artifacts. Check dates and revisions for claims that can drift.
3. Separate observed evidence, supported estimates, hypotheses, and unknowns. Link consequential claims to their evidence. Never turn an estimate or absence of evidence into a measured result.
4. Reuse a near-built owner capability when it meets the need. Assign each proposed behavior to one source owner and name consumer changes as separate adoption work.

## Shape the artifact

Keep the causal chain visible: user/buyer pain → current alternative → proposed outcome → smallest testable MVP → acceptance evidence → delivery and adoption path. Include only sections required by the user or useful to a decision. Where they apply, cover:

- problem, target users/buyers, jobs, context, and current alternatives;
- requirements with stable IDs and observable acceptance criteria;
- architecture boundaries, source ownership, dependencies, and an ADR for consequential choices;
- MVP scope, explicit non-goals, migration/rollback needs, and staged milestones;
- validation method, metrics, test data, security/privacy risks, and unresolved decisions;
- economics and GTM claims with inputs, assumptions, bounds, and evidence status.

Use the owner's PRD/TAD/ADR/MVP/GTM conventions; don't manufacture a universal template when one exists. Keep deployment, demand, financial, quality, and readiness claims at the evidence level actually established. A plan is not implementation, validation, user research, release approval, or deployment evidence.

Honor explicit free-tier/FOSS, privacy, device, offline, latency, time, byte, module, and budget constraints. Prefer the smallest owner-aligned change that proves value. State caps and tradeoffs; promise no savings or performance without a measured baseline and comparable method. Defer optional work rather than hiding it in the MVP.

## Product, application or service

- Distinguish user, buyer, payer, approver, and beneficiary when they differ.
- Identify the triggering situation, job, workaround, friction, and consequence from available evidence.
- Compare alternatives, including doing nothing and adapting existing owner capabilities.
- State the value hypothesis and its unknowns. Treat demand, willingness to pay, price, revenue, conversion, and market size as hypotheses unless traceable sources support them.
- Choose a smallest end-to-end outcome in a segment narrow enough to test; define completion, failure, and accessibility criteria.
- Keep user research, market estimates, experiments, and shipped-product evidence separate.
- Connect adoption and retention signals to the hypothesis; set a baseline and target only when justified.
- Make opt-in, migration, support, and rollback explicit when existing consumers are affected.

## Platform, API or SDK

Resolve the producer, source owner, consumer types, supported environments, and adoption path first. Specify:

- entry points, request/response or event schemas, errors, idempotency, and versioning;
- authentication, authorization, tenant isolation, data boundaries, and secret handling;
- compatibility, limits, quotas, backpressure, timeouts, retries, and failure behavior;
- observability and support needs; label SLOs, uptime, and capacity as targets until measured;
- migration, deprecation, rollback, and consumer opt-in or pin updates.

Prefer backward-compatible, owner-local changes and keep provider-specific behavior in an adapter. Do not assume consumers share a host, command syntax, transport, identity, or deployment target.

## Agent or LLM application

Apply when the product depends on model output, tool use, retrieval, or autonomous steps. State which behavior is deterministic and which depends on a model or external service. Cover:

- user goal, model/provider boundary, local/offline needs, data sent, retention, and deletion;
- tool inventory, least privilege, untrusted inputs, prompt injection, and human confirmation for consequential actions;
- capability discovery by task, reuse of available tools, and visible dependencies before selection;
- acceptance cases for absent access, revoked consent, missing dependencies, and a declined suggestion;
- bounded context, latency, retries, token/cash budgets, cancellation, and fallback behavior;
- evaluation dataset provenance, task metrics, deterministic contract tests, and a separately reported semantic-quality method;
- red-team scenarios tied to threat models, severity, reproducibility, mitigations, and residual risk;
- auditability, trace privacy, user-visible uncertainty, and escalation paths.

Mocked runs verify plumbing and refusal paths, not real-model quality or safety. Report model quality only with the model/version, dataset, method, sample limits, and result. A plan authorizes no live model calls, external probing, or production tool execution.

When the agent saves a dashboard or report that people reopen later, also plan:

- when a saved view is warranted and when a short inline answer is enough;
- one host-owned document format, its size limits, and where saved views are stored;
- embedded data with its source, observation time and coverage, and no hidden network calls on reopening;
- a title for each metric, chart and table, units on axes and columns, and missing values shown as unknown;
- a check before handover that reports untitled, empty or unlabeled parts;
- the host's existing components and theme, with no executable content taken from the data;
- how a person opens, revises and removes a view, and which edits survive regeneration.

## Hackathon project

Treat current official event rules as hard constraints; verify their source, revision, deadline time zone, and access date. Mark missing or ambiguous rules unknown and ask the organizer-facing question; never infer them from past events or promotional summaries. Capture:

- team eligibility, registration, tracks, required technologies, and prohibited work;
- judging rubric and the evidence the demo must show;
- submission format, required links/files, and intellectual-property and license terms;
- fixed milestones, submission cutoff, demo duration, hardware, connectivity, and venue limits.

Plan backwards from the verified deadline, reserving time for a working demo, rubric coverage, evidence capture, submission review, and a fallback. Fit milestones to the stated team and hours. Separate required scope from stretch goals.

## Finish and check

Trace each Must requirement to an acceptance check and an owner. List assumptions and decisions that block implementation; ask only for choices that sources or user intent cannot resolve. Run the requested document checks and report their exact result. Preserve a clear status such as proposed, evidenced, deferred, or unknown. Do not write product code, register, contact organizers, publish, merge, submit, or deploy.
