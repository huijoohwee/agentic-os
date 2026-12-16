---
title: Local PR-Agent publisher
doc_type: PRD-TAD-ADR-MVP-GTM
version: 0.2.0
owner: agentic-os
continuity_id: LOCAL-REVIEW-PUBLISHER-001
prd_revision: "0.2.0"
tad_revision: "0.2.0"
adr_revision: "0.2.0"
mvp_revision: "0.2.0"
gtm_revision: "0.2.0"
local_rung: spec-complete
delivered_rung: undocumented
demand_status: unvalidated
lifecycle_status: proposed
---
Exact-head PR-Agent v0.51.0 COMMENT; pinned procedure, loopback Ollama.
Adapter-only; no live runner/App/model or review receipt.
Changed: lib/local-review-publisher.mjs; __tests__/review-metadata.test.mjs;
lib/dev-release.mjs; bin/agentic-os-completion-close.mjs; __tests__/closeout-prd.test.mjs;
guides/LOCAL-REVIEW-PUBLISHER.md;
guides/prd-tad-adr-mvp-gtm-pr-agent-local-review-publisher-plan.md.
Inherited claims unchanged. Fake adapters; exact-head test and budgets CI required.
KIV/future roadmap: install secure distinct App/model/policy and launch the
runner for exact-head COMMENT. LAR-10 and hardware cost remain unverified; no
provider spend occurred. Future source promotion still needs separate owner
approval.
Shared-skill disposition: no-change — this publisher and closeout guard use the
existing pinned procedure; no reusable skill source changed.
