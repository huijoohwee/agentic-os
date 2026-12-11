---
title: API and website sources to agent-callable MCP tools
owner: agentic-os
date: 2026-12-11
status: read-only audit and recommendation
---

# API and website sources to agent-callable MCP tools

## Decision

The native pieces are close, but no single owner currently turns an imported API specification or website documentation set into a reviewed, versioned MCP tool catalog. The inspected Graph and Gateway paths contain no general OpenAPI importer. Graph also has a host-approved external MCP gateway with catalog/search/describe/call and digest-pinned upstream schemas, but its generic profile path does not create operation-specific API tools from an OpenAPI source. Graph's browser/API MCP bridge expects a separately running local runtime and does not generate tools from imported sources.

Reuse Graph Import URL for source intake and provenance, Graph's existing browser/API MCP bridge only as an optional local adapter, Gateway as the MCP tool registry and effect gate, and Agentic OS skills/commands for lazy guidance and routing metadata. Keep one runtime owner per layer. Do not treat website text as permission to invoke an API.

For the first usable path, import one OpenAPI JSON file or up to 10 selected public documentation pages, preview a source-backed tool draft, and publish read-only tools to a local Gateway profile. Keep the general Graph Import URL limit of 500 pages unchanged. Require an explicit operator grant for each API origin and each operation. Unknown provider cost or write effects block execution.

## Current capability audit

| Owner | Already built | Boundary for this request |
|---|---|---|
| agentic-graph — Import URL | Native public-site discovery, scoped page tree, page selection, bounded capture/conversion, Markdown workspace artifacts, and a dedicated /ingest-url WebMCP path. Discovery can index up to 2,000 candidates and selection/import accepts up to 500 pages. | Imports pages as workspace documents. The audited flow does not emit a schema-validated API operation catalog or publish per-operation tools. Use a 10-page default only for the proposed agent-tool onboarding flow. |
| agentic-graph — external MCP gateway | Host-configured profiles expose opaque capabilities for catalog/search/describe/call, pin upstream input-schema digests, bind transport and host-owned credentials, and require a single-use approval token for external calls. | Profiles are supplied by host configuration; generic MCP calls use a fixed artifact envelope and do not publish arbitrary upstream input schemas as agent-callable tools. Reuse this for existing MCP servers; do not build a parallel MCP server registry. |
| agentic-graph — browser/API MCP | agentic-graph.browser_api.run already bridges a separately running local API/browser runtime for route search/resolution, execution, and native browser actions. Loopback is the default; remote runtimes need a host environment opt-in. | This is a runtime bridge, not an API-spec importer. Its MCP schema accepts a broad operation-specific payload. dryRun and confirmUnsafe are caller-supplied booleans; they are not proof of a human grant. Browser submit, cookie, and eval operations are included. A timeout is caller-configurable, and the full response body is read before output truncation. Treat this connector as a gated compatibility path, not the trust boundary for newly imported APIs. |
| agentic-gateway | Zero-dependency MCP stdio, stateless HTTP, and browser WebMCP transports; static tool schemas, narrow profiles, tool recommendations, input validation, and an existing provider-specific hosted-MCP allowlist. The hosted read-only path validates provider/tool/arguments and requires an exact one-call reservation with free-tier proof and a hard USD 0 cap. | It is not a general OpenAPI/website importer. Its hosted connectors are deliberately fixed to known providers and operations. Add new reviewed tools through this owner; do not add a second MCP server or accept arbitrary URL/method dispatch in tool arguments. |
| agentic-os skills and commands | The command dictionary routes /ingest-url and /crawler-agent through Graph owners and provides /tool.describe, /tool.call, /tool.gateway.audit, and /mcp.capabilities. The Gateway skill explains profiles, transports, and zero-cost boundaries; the OS web-app skill covers local-first browser delivery. | The dictionary explicitly defines commands as metadata and handoff, not an execution runtime. The checked OS skills do not provide API-spec-to-tool authoring guidance. Skills may orchestrate existing owners but must not become a parallel importer or registry. |

## Ranked recommendations

Ranking weighs buyer pain, the smallest reuse of built owners, and cash cost. The proposed first path is local and deterministic; target cash cost is USD 0.

| Rank | Buyer pain | Near-built change | Acceptance boundary |
|---|---|---|---|
| 1 | An agent can read imported docs but cannot safely call the API those docs describe. | Add a Graph Import URL intake mode for OpenAPI JSON and reuse the existing website page picker for documentation. Default to 10 selected pages for this flow. Normalize both inputs into one versioned, reviewable operation catalog. | Import is local, bounded, digest-pinned, and produces a draft. Invalid or unsupported definitions fail visibly. No endpoint is called during import. |
| 2 | Generated tools may expose too many operations, secrets, or side effects. | Reuse Graph's external MCP gateway for existing MCP servers. Add an operator-bound API profile to Gateway's tool registry, using its schema validation and a host reservation for each fixed-origin operation. | An agent sees only selected tools. Inputs match the imported JSON Schema. Credentials and endpoint authority remain host-owned. Writes and unknown effects are blocked. |
| 3 | Website text can be mistaken for an executable API contract. | Publish documentation retrieval as separate read-only source search/read tools. Treat endpoint snippets found in prose as evidence for a draft, not an executable contract. | Every answer/tool description carries source page, import digest, and location. No inferred action is callable until an operator binds it to a verified spec or adapter. |
| 4 | Users cannot tell whether a listed slash command actually performs a tool operation. | Extend the existing /ingest-url, /tool.describe, /tool.call, and /tool.gateway.audit handoffs only after the runtime owner exists. Add a dedicated portable API-to-MCP skill that points to Graph and Gateway owners. | Dictionary metadata never claims execution on its own. The skill loads on demand and adds no runtime dependency. |

## Proposed contract

1. **Intake and provenance:** Graph owns URL/spec intake, selected-page bounds, normalized source documents, and source digest. Start with OpenAPI 3.x JSON; defer YAML and non-OpenAPI formats until parser cost, licensing, and bundle impact are measured. Website pages remain untrusted data. Default to 10 selected pages for this onboarding path, with an explicit bounded increase and visible truncation/incomplete status.
2. **Separate retrieval from actions:** Documentation sources may expose bounded source.search and source.read tools. API actions come only from an imported, validated schema or a reviewed native adapter. A page mentioning an endpoint never creates a live tool by itself.
3. **Catalog:** A generated draft records source digest/version, operation ID, method/path template, input and output schemas, fixed origin binding, effect class, required host credential binding, response bounds, and review state. Reject unresolved references, unsupported auth modes, ambiguous operations, and schemas that exceed declared limits. Never put tokens, cookies, keys, or secrets in catalog content or MCP arguments.
4. **Gateway execution:** Gateway owns the callable MCP descriptors and dispatch. Pin the allowed origin and operation server-side; do not accept an arbitrary base URL, HTTP method, redirect destination, or credential from an agent. Validate every argument against the pinned schema. Disable redirects and retries, defend against DNS rebinding and private/link-local destinations, and bound request/response bytes, concurrency, and deadline before reading the body.
5. **Effects and cost:** Classify effect per operation from reviewed policy, not HTTP verb alone. Default to reviewed read-only operations. Block writes, authentication changes, payments, destructive endpoints, and unknown effects. A model-supplied confirmUnsafe=true is not authorization; obtain a host-side grant bound to the exact origin, operation, arguments digest, cost ceiling, and one call. If provider pricing/headroom is unknown, do not call it. Do not invoke a paid model to synthesize or test tools without verified hard-USD-0 proof.
6. **Local-first release:** Preview and call against an operator-owned local/mock endpoint through stdio or loopback HTTP. Keep offline source browsing available. Publishing remotely, connecting a production credential, or calling an external provider is a separate release/effect decision with fresh proof; this audit makes no deploy recommendation.

## Follow-up sprint budget

For the first implementation increment, cap active work at 90 minutes, 6 changed files, zero new runtime dependencies, one lazily loaded Graph parser module, a 500 KiB OpenAPI JSON input, 32 draft operations, and 10 selected docs pages. Keep always-loaded bytes unchanged and each authored file below 600 lines and each delivered chunk below 500 KiB. Implement draft import and local preview only; split the work if safe bounds or source ownership require more.

## Owner actions

- **Graph:** Extend the existing Import URL owner with the bounded spec intake and draft catalog projection. Keep page import, source refresh, and source identity in their existing workspace owners. Do not raise the generic 500-page cap or replace the crawler.
- **Graph external MCP gateway:** Keep its current host-approved MCP server profiles, upstream schema pinning, credentials boundary, and one-shot approval flow. Do not overload its canonical artifact envelope with raw API arguments.
- **Gateway:** Add a direct API profile adapter only after the catalog contract is stable. Keep static/native tools and provider-specific hosted bindings; add generated operations as scoped descriptors with per-call schema validation and an exact-effect reservation.
- **Agentic OS:** Add a lazy portable authoring skill after Graph/Gateway expose the contract. Update command metadata to describe intake, review, describe, call, and audit handoffs without implying that dictionary rows execute tools.
- **Cost and release:** Use local fixtures for authoring and preview. No new paid plan, addon, API service, or runtime dependency is needed for the first increment. Unknown external cost is a hard stop.

## Evidence and limits

Audited clean source heads:

- agentic-graph: 7198546be1e1c11041d9b45d608dc2a988674fcf
- agentic-gateway: 788bd3e8b7611e97bf26723549b6d1f247de8846
- agentic-os audit base: 469991a633809324d3c490b3daef8cb9a8000b5b

Key evidence:

- Graph Import URL bounds and behavior: agentic-graph@7198546be1e1c11041d9b45d608dc2a988674fcf:canvas/src/lib/websites/server/websiteImportDiscovery.ts:7-106, canvas/src/features/source-files/WebsiteImportSelectionView.tsx:14, and docs/documents/agentic-graph-import-url-complete-page-prd-tad-adr-mvp-gtm.md:26-40.
- Graph browser/API MCP surface and limits: agentic-graph@7198546be1e1c11041d9b45d608dc2a988674fcf:mcp/browser-api-runtime.js:22-160,190-221,264-295,489-519; mcp/browser-api-native-operations.js:1-50; and mcp/README.md:192-194,434-437.
- Graph external MCP gateway: agentic-graph@7198546be1e1c11041d9b45d608dc2a988674fcf:mcp/external-tool-gateway-contract.js:160-257, mcp/external-tool-profile-registry.js:290-417, mcp/external-tool-gateway-runtime.js:301-407.
- Gateway fixed hosted-MCP allowlist and exact one-call reservation: agentic-gateway@788bd3e8b7611e97bf26723549b6d1f247de8846:mcp/tools.mjs:363-383 and connectors/hosted-mcp.mjs:268-324; transport bounds and profile contract: docs/MCP.md:5-25.
- OS command metadata and current handoffs: agentic-os@469991a633809324d3c490b3daef8cb9a8000b5b:catalog/dictionaries/DICTIONARY-COMMAND.md:29-50,240,267,271-272,306,367; current Web App skill: skills/web-app/SKILL.md:1-30.
- Gateway portable MCP skill: agentic-gateway@788bd3e8b7611e97bf26723549b6d1f247de8846:skills/gateway-mcp/SKILL.md:1-26.

REA was used for transient, read-only browser captures. Capture output was processed in memory and no reference text, assets, or implementation were added to this report or repository. This is a source audit and recommendation, not a runtime validation; no tests, deployment, or provider API operations were run.
