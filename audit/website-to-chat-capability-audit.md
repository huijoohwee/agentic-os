# Website-to-grounded-chat capability audit

**Authority:** false · **Date:** 2026-12-11 · **State:** local review artifact
**Scope:** agentic-os, agentic-graph, agentic-gateway, one user-supplied browser capture, and read-only deployed-resource metadata.
**Sprint cap:** 10 active minutes; one Markdown file under 10 KB; zero source modules/dependencies.

## Decision

The audited owners do not establish the requested end-to-end visitor chat and private inbox. agentic-graph is the closest native owner: it already discovers/imports website pages and normalizes them into workspace documents. Add a separate website-assistant flow that selects at most 10 main pages by default. Keep the generic Import URL owner and its 500-page cap unchanged.

Keep agentic-gateway as provider/MCP adapter, not crawler, visitor database, or inbox. Keep agentic-os as skills/command catalog and governance. Build the product in Graph, reusing its importer; consider the existing storage service only after ACL, schema, retention, and $0 controls are proved.

The supplied screenshot shows a ready result with nine pages and separate public/private links. It does not prove the submit action, visitor response, or inbox behavior: the state change had no attributable action in the observed session, and no inbox was opened. The private link exposed a credential in its query string; the value was redacted and is not retained.

## Rank: pain → near-built change → first dollar

| Rank | Pain | Smallest useful change | First-dollar status |
|---|---|---|---|
| 1 | Repeated questions answered by a business site | Graph Import URL → select up to 10 same-site pages → versioned source snapshot | Near-built. Demand and willingness to pay unvalidated. |
| 2 | Missed leads and chats needing a person | Owner-only inbox and explicit takeover state in Graph | High pain, largest privacy/storage gap; defer pending auth and $0 proof. |
| 3 | Stale or unsupported answers | Cite snapshot pages, show capture age, abstain, explicit refresh | Required trust feature; reuses import provenance. |
| 4 | Existing tooling is hard to discover | After Graph owns runtime, point /crawler-agent and /ingest-url at it; add a lazy skill | Metadata exists; no new OS runtime. |

The first $1 is not evidenced. Keep the core FOSS/free; validate demand with a manual no-payment pilot. Do not add billing or a payment dependency.

## Owner audit

| Owner | Source facts | Recommendation |
|---|---|---|
| Graph Import URL | Same-scope public page validation; request/deadline bounds; one active discovery; assets disabled; UI limit 500; generic importer has normalization, refresh, explicit size errors, synthetic-input validation. | Reuse + extend owner. Add a separate assistant selector/snapshot capped at 10. Do not change generic Import URL. |
| Graph chat | Share URL helpers handle imported/report artifacts; Literal searches for visitor and takeover in FloatingPanelChat.tsx found no matches (one-file evidence). | Consumer-only. Add distinct visitor routes, conversation storage, owner checks, leads and takeover state. |
| Gateway | Hosted MCP dispatches pre-bound provider/tool routes and admits an exact call only with a free-tier grant and provider hard-$0 cap. No public chat/inbox owner was established. | Reuse only for a specifically approved provider effect. No customer state or crawler here; no free public model-inference route proved. |
| OS skills/commands | /crawler-agent and /ingest-url are reference/command metadata. The dictionary says metadata does not itself create an executable MCP tool. web-app already covers offline PWA, sharing, mobile and zero-spend practices. | After Graph runtime exists, add lazy command/skill guidance; no always-load prompt or duplicate runtime. |
| Deployed resources | Read-only config shows a Graph dev Pages project, dev Worker with Durable Objects/service binding, and a storage Worker bound to D1, Durable Objects and R2. D1 metadata exposed 42 table names, no explicitly named visitor-chat/lead table. No rows were read. | Infrastructure is only a candidate. Config/table names prove neither traffic, tenancy safety, free-plan status, nor a $0 cap. |

## Recommended contract

1. Reuse Graph discovery; select up to 10 public same-site pages. Show status/failures; save a versioned snapshot (URL, title, capture time, content hash). Chat never fetches new pages.
2. Retrieve only from that snapshot. Cite pages, abstain when unsupported, treat page text as untrusted instructions, and let the owner refresh explicitly.
3. Public links expose an opaque assistant ID. Inbox requires the owner’s authenticated workspace session. Any passwordless exchange must be short-lived, one-time, revocable, hashed at rest, and scrubbed from logs/referrers. Query secrets can leak through history/logs/referrers ([OWASP](https://community.owasp.org/vulnerabilities/Information_exposure_through_query_strings_in_url)).
4. Collect leads only with explicit consent; minimize fields, set retention/deletion, and log takeover as an owner action.
5. Keep preview usable offline; never expose owner BYOK keys to visitors. Anonymous AI needs measured local inference or an approved exact hard-$0 provider reservation; otherwise fail closed.
6. Preserve byte/time bounds and visible errors. Verify connection-time and redirect checks reject special-use IPv4/IPv6 and DNS rebinding ([OWASP SSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)).

## Phases and spend gate

- P0: import/select/freeze 10 pages and preview provenance; no new crawler, dependency, service or schema.
- P1: add a narrow Graph answer view. Use synthetic HTML/network-guard verification; measure answer support, mobile/offline latency and model bytes.
- P2: public chat/inbox only after tenant ACL, owner auth, revocation, abuse, retention and exact account hard-$0/deny-at-quota proof. Keep deploy separate.

Cloudflare free quotas do not prove this account’s plan/headroom or free inference: [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/). Cost remains unresolved.

## Evidence and limits

- UI (REF-A, authority false): supplied 839×953 screenshot, light appearance; nine pages and public/private links. Capture time/network mode unavailable. Secret redacted. No form, visitor message or inbox action was issued. Browser state changed without an attributable action; do not infer causality.
- REA: read CLI and screenshot-command help via temporary npm exec; no repo dependency added. Full capture needs loopback CDP, unavailable from the in-app browser. Used the supplied capture and native context map/search/read. No screenshot/copy retained. [REA source](https://github.com/morluto/rea).
- Source method: exact full-file hashes below were captured with context map; listed files were clean at their revisions. Search evidence is limited to one named file and literal terms. These findings do not prove absence elsewhere.

| ID | Source, revision and full-file SHA-256 | Locator/result | Complete / exhausted |
|---|---|---|---|
| E-G1 | Graph 7198546be1e1c11041d9b45d608dc2a988674fcf; websiteImportDiscovery.ts 6,528 B: ba53c0dea7f5b870eaa0589ec9b2d33085b8d3f04ea736fd921b2b6f64d0aeb1 | canvas/src/lib/websites/server/websiteImportDiscovery.ts:7,12-26,44+; 500 cap, scoped public validation and bounded discovery. | true / true |
| E-G2 | Graph same rev; WebsiteImportSelectionView.tsx 1,888 B: 6c7c1bb9579d9dbba895161a8cced3bc057e8144f8e096f9106e69dbe056607a; Import URL PRD 6,526 B: 5d9d7bf467fe45e6b07cae2dacd9d8eb15851b1314d3bb7afce2989eddc3cdfb | WebsiteImportSelectionView.tsx:10-18; PRD:26-40,48; generic import, bounds, hostile HTML and synthetic validation. | true / true |
| E-G3 | Graph same rev; FloatingPanelChat.tsx 34,854 B: 1aef03631f024883b71af6b8ad06aab8eca5257dec0a51838d3846634f3ab093 | Literal search visitor and takeover: zero matches in this file. | true / true |
| E-G4 | Graph same rev; shareUrlArtifacts.ts 7,683 B: b59a725ab4e4e86042da2e7b9a419e5f6197e5aa980eb1fe8fa9bb2c76e4d437 | Share URL helpers handle workspace artifacts, not visitor chats. | true / true |
| E-O1 | OS 1427dc4d639b7a86c8c380a304f7be77f496a042; command dictionary 78,507 B: 577e5fcf99345c3fe71c2d73106d2173bede83ffa7c59ebac9032d8a89e49870; web-app skill 5,667 B: b5c6fa3d230d0d90c0308350084c87f5dd6ae685cf9ba06de0ddc657b2b2ca98 | Dictionary:224-226,240-245,448-449; skill:13-58. | true / true |
| E-W1 | Gateway 788bd3e8b7611e97bf26723549b6d1f247de8846; hosted-mcp.mjs 16,094 B: 334cb5a0dfc7609af4c499f618791d4c6bcdfcac32a69cfd81cea5350ee6890c | connectors/hosted-mcp.mjs:268-312; exact provider/tool reservation. | true / true |
| E-C1 | Cloudflare read-only inventory, 2026-12-11; raw digest not retained | Config/table names only; no traffic or records. | false / false |

## Open questions and checks

Unresolved: account plan/headroom, inference cost, quota-denial proof, and storage ACL/schema. Next: provider cap evidence, storage-owner review, and a cost-capped owner scenario. Interview buyers before billing work.

- Static tracked-file scan in all three repos: supplied validation host absent as a literal. It is not stored in this report.
- Read-only Cloudflare identity/config and table-name inspection only; no secret values or user rows read.
- No tests or product implementation checks run. docs:check passed repository documentation budgets; this file passed separate size, final-newline, and trailing-whitespace checks.
- No commit, merge, promotion, sync, cleanup or deployment. Publication is outside this audit authorization.
