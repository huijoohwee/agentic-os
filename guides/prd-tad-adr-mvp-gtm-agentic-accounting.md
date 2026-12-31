---
title: "Merchant month-end accounting review"
doc_type: "PRD-TAD-ADR-MVP-GTM"
version: "0.2.3"
revision: "0.2.3"
date: "2026-12-31"
updated_date: "2026-12-31"
lang: "en-US"
owner: "Commerce product lead"
continuity_id: "ACCOUNTING-REVIEW-001"
frontmatter_contract: "required"
prd_revision: "0.2.3"
tad_revision: "0.2.3"
adr_revision: "0.2.3"
mvp_revision: "0.2.3"
gtm_revision: "0.2.3"
guideline_revision: "3.6.0"
guideline_source: "https://github.com/huijoohwee/huijoohwee.github.io/blob/d34118c89ea2ec70929a5c917734599e4dd63b56/guidelines/prd-tad-adr-mvp-gtm-guidelines.md"
demand_status: "unvalidated"
record_key: "merchant-month-review"
lane: "authoring"
universal_scope: false
local_rung: "dev-proven"
delivered_rung: "undocumented"
lifecycle_status: "active"
load_policy: "on-demand"
---

# Merchant month-end accounting review

## PRD

All sections, criteria and coverage decisions consume `ACCOUNTING-REVIEW-001@0.2.3`. One proprietor records sales and costs on a phone and compares receipts with a plan. The owner pays and an independent reviewer benefits. Today the owner rekeys totals or shares a backup containing notes. The goal is to explain one period without changing the original.

**Zero.** A controlled round trip changed displayed receipts from 180 to 430. Customer incidence, urgency and willingness to pay remain unvalidated. **One.** Over a seven-day pilot one proprietor can verify one month in one currency, trace every reported total or exception, repeat the import with no change and share only selected evidence. Target first review within ten minutes. Observe completion, then payment, then a second month separately.

| Must story | Pain point and hook | Break | Fix | Close | Minimum time and resource use |
|---|---|---|---|---|---|
| PRD-Review-1 | Owner reopens the same ledger | The same sale appears twice | Keep identities and expose uncertain overlap | Same result, visible exception | Extend existing exchange |
| PRD-Review-2 | Owner selects a currency | Units mix or an absent month becomes zero | Check each bucket and coverage | No invented amount | Extend existing period reader |
| PRD-Review-3 | Owner retries a file | Duplicates inflate receipts | Distinguish replay, conflict and independent entries | One contribution per ID | Use existing confirmation and import |
| PRD-Review-4 | Owner checks daily margin | Positive sales yield an unavailable rate | Derive both numbers together | A finite rate, or unavailable for zero sales | Reuse the close summary |
| PRD-Review-5 | Reviewer needs supporting rows | The backup reveals unrelated data | Preview and export a private filtered review | Check totals back to rows | Reuse the local workbook and tables |
| PRD-Review-6 | Reviewer selects evidence by name | A missing tab or wrong tool can show unrelated data | Require exact access, criterion and source | Read-only findings with explicit gaps | Reuse host discovery and loaders |

Rank 1–4 first by observed errors and proximity to built functions, then 5–6 by the handoff dependency. No measured price differences justify a different order. Should support a keyboard, touch, screen-reader status and offline replay. Could add invoice aging with actual due dates. Exclude automated posting, tax filing, payroll, recognition decisions, bank login and reopening closed periods.

## TAD

The trace table binds the PRD suffix to the design element, ADR and verification condition. Each check must exit zero on that candidate. Evidence labels resolve in the MVP section. A missing result blocks the corresponding claim.

| PRD | TAD and ADR | VCC end state and constraint | Check and evidence |
|---|---|---|---|
| PRD-Review-1 | TAD-Plan-Exchange · ADR-1 | V1 preserves IDs and 180 on both round trips without mutating inputs | E1, round-trip fixtures |
| PRD-Review-2 | TAD-Period-Read · ADR-1 | V2 isolates mixed buckets, rejects forged totals and retains unknown months without FX | E1, period fixtures |
| PRD-Review-3 | TAD-Journal-Import · ADR-1 | V3 rejects duplicate and orphan evidence atomically, preserving independent identical sales | E1, replay fixtures |
| PRD-Review-4 | TAD-Journal-Close · ADR-1 | V4 displays 84% on 250 less 40 and no rate at zero without rewriting closes | E1, margin fixtures |
| PRD-Review-5 | TAD-Review-Export · ADR-2 | V5 verifies scoped workbook totals and digested table data without drafts, notes or original identifiers | E2, file and table tests |
| PRD-Review-6 | TAD-Host-Read · ADR-2 | V6 refuses wrong or stale targets and writes, routes only available evidence and verifies instructions offline | E3, owner tests |

**Data flow.** A local journal snapshot supplies business date, time zone, revision, confirmed lines and reversal links. Merchant approval of a preview scopes a separate review copy. The file names the unit, range, omissions and exceptions. Only the selected copy enters an optional trusted local query host. Review tools receive no mutation authority. A stale revision invalidates the selection. Discard exported copies after review under the merchant’s retention policy. A recipient controls any file already shared.

**Failure and recovery.** Treat file text as untrusted data. Refuse duplicate keys, excess allocations, unsupported currencies, unsafe sums, incomplete reads and changed sources. Match payments only against independent evidence of the same scope. Keep timing, fees, reversals and FX exceptions visible. No probability score authorizes an effect. Use local deterministic checks even without an assistant. Never send a backup, raw notes or credentials to a provider. A failed release restores the last verified artifact and pins while preserving original entries and close revisions.

**Deploy boundary register.** Local browser and local host are the development boundary. No new service or package dependency. Deny provider calls with unknown cost, cap or headroom. Require USD 0 per effect, FOSS dependencies, no quota overages, enforced production HTML CSP and unchanged scoped development policy. Keep modules under 600 lines and chunks below 500,000 bytes. Load optional exchange at review time. A signed-in operator, external connector, hosted inference or production release needs separate access, evidence and budget.

## ADR

| Decision | Constraints and arguments | Ranking and consequence | Recovery and revisit |
|---|---|---|---|
| ADR-1 · preserve source identity | A monthly comparison cannot prove individual matches. Stable text IDs and per-currency evidence protect replay. | Prefer explicit source links over amount matching or overwriting. Ambiguous history requires review. | Preserve earlier files, flag unlinked history and revisit with independent allocations. |
| ADR-2 · exchange a scoped snapshot | A phone must work offline. A shared server would expose data to its other callers. | Prefer a local workbook, then isolated read-only tables. A hosted ledger adds cost, access rights and a duplicate owner. | Remove the copy and disable the route. Revisit only for measured demand and proven isolation. |

## MVP

The first slice includes V1–V6 in order. Repeat the five beats below for each row. Each budget is 90 seconds, leaving one minute of the ten-minute target for opening and closing the review.

| Hook 10 s | Probe 15 s | Reveal 15 s | Review evidence 40 s | Close 10 s |
|---|---|---|---|---|
| Reopen January | Export and import twice | V1 stable identity | Compare totals and exceptions | Keep original |
| Pick currency | Supply mixed months | V2 distinct units | Check a missing month | Report unknown |
| Retry file | Repeat ID | V3 refusal | Compare independent lines | Preserve prior state |
| Read margin | Enter 250 and 40 | V4 rate | Check 84% and zero sales | Inspect close |
| Share review | Select scope | V5 minimized output | Trace formulas and rows | Discard copy |
| Ask for evidence | Request missing tab | V6 refusal | Read a valid range and cite it | Revoke access |

## GTM

A first hypothesis is a single owner-managed shop in Singapore using one business currency. Geography is a pilot constraint. Market counts are unknown. Compare eligible firms × adoption against reachable introductions × conversion before sizing TAM, SAM and SOM. Timing depends on the next monthly close.

| Ranked path | Constraint and comparison | Decision and evidence |
|---|---|---|
| 1. Owner-assisted review | One direct introduction, one week, one merchant. Less setup than a managed integration. | Test a one-off SGD 10 quote against the manual spreadsheet workaround. No quote sent. |
| 2. Recurring review | Requires repeat use and support capacity | Revisit after one collected payment and a second completed close. |
| 3. Connected service | Unknown access, cost and policy | Defer until proven safe and economic. |

Offer response, transaction, fulfillment, live service and repeat demand are unverified. No revenue claim. One operator handles support and stops on leakage, unstable totals or a wrong source. Continue only after a correct review within ten minutes, test pricing if completed, pivot to file-only if access prevents completion, and stop on unresolved discrepancies. Feed observations into a successor context.

Illustrative economics in SGD, assuming same-period fulfillment and collection, no other movements and no provider spend. Zero, one or two completed paid reviews at 10 each yield revenue, cash increase and closing equity of 0, 10 or 20 before labor and obligations. At 30 minutes per review and an illustrative hourly cost of 20, contribution after labor is zero. Delayed collection moves the balance to receivables. Validate support time, obligations and price before any offer. Bootstrap without a capital ask.

## Reference implementation

[Authoring contract v3.6.0](https://github.com/huijoohwee/huijoohwee.github.io/blob/d34118c89ea2ec70929a5c917734599e4dd63b56/guidelines/prd-tad-adr-mvp-gtm-guidelines.md) and the Accounting 1.0.1 skill’s bookkeeping, review and reconciliation criteria informed this record. The skill provides guidance. The host supplies evidence and access.

| Evidence | Grounded owner and base | Check and current result |
|---|---|---|
| E1 | Commerce local candidate c3b5535a1515d5b1623c4e484501c8226aa57298 · merchant journal and planning modules | `test/local-first/accounting.test.mjs` covers both exchange routes, currency and coverage, replay and margin. The five new tests and 47 focused tests passed. The original baseline changed 180 to 430. |
| E2 | Commerce 9204e346295173897be3908681b7e853d7947155 · accounting-review.mjs, Sheets f6ddbf3e96af3da329f966167dd90e40bd3d5bef · facade and workbook model, Database c7dc8f0033269f9036da81144ec515b7a53f9b74 · table source | `test/local-first/accounting-review.test.mjs` passed with the local owners attached. Sheets reopened 25,000 less 4,000 as 21,000 minor units. Gateway returned the same totals. Altered CSV and expired review access were refused. Sheets passed 97 tests. Sheets protected commit 7b8c00a61fbe658b009d79230afeafd8a981399c includes abort-signal registration. Commerce candidate 3c1f8b93839ae0ae2c507f3663fe9fa39a8e8c01 pins the verified protected Sheets owners. |
| E3 | Gateway protected commit 93c71900bfbf7e4d9ff3d37cd890ea163085c774 · mcp/profiles.mjs, Skills acdaca44e1ba2fcdd67eb8e9796086d66a0850de · catalog/skills.json, OS local candidate · catalog/invocation.json | Gateway passed 770 tests, Skills 29 and OS 48 focused tests. The exact skill digest agrees across the two catalogs. Missing evidence produces no tool dispatch. OS documentation manifest was refreshed with the generated index. The earlier OS candidate 2f48f79ba3101a6c4884148a79c7816a89041598 passed 238 suites and the evaluator against base c709d57e522e5573813698a069a0eef571cc8aee. The current candidate pins the protected Skills revision. |

Skills and Sheets have been promoted to their protected revisions. Gateway source is merged and its protected CI is pending. Commerce and OS promotion remain pending. Commerce integration passed types, domain, unit, workers and local-first checks. The container browser check passed with the verified Darwin ARM64 workerd build from release podman-649aa72a91e4 and the running agentic-dev Podman machine. The browser suite passed 22 tests and the local checkout loop passed one. The owned Podman lock was released. Archive SHA-256 28c0ddc9c663680f14deedcedea2b5cc838c8e52bf38db55e8b937346a72991d. Binary SHA-256 0d9f91f3eb904c8a857867bd114f3224006235f51490b8c83c5ba669a6529ec3. The local browser log SHA-256 is b9fb7a742753fe124a912126f0aaac9b38f68d93f092348aa50c11dd41d65f49. No external Accounting session, production deployment or real merchant data was tested.

Use Commerce’s existing opt-in WebMCP summary and `/planning.explain.actuals @planning #actuals` for their respective scopes. Gateway MCP’s tables profile uses the existing Database reader and Data Package contract. Host discovery uses `/skill.discover` and `/skill.load`. Keep Base record operations, Graph vendor splits and Canvas presentation with their respective owners. No second posting store. The local Sheets candidate is projected through the existing owner functions. Recheck protected owner revisions and consumer pins before promotion.

## Coverage

Each source below is at the frontmatter revision. Recheck at discovery, baseline, pilot acceptance and audience handoff. Dispositioned 16/16, covered applicable 12/16, deferred 4, not applicable 0.

| Domain | Decision | Source and accountable function | Evidence or gap and next check |
|---|---|---|---|
| C01 | covered | PRD · product | Controlled error, interview first owner |
| C02 | deferred | GTM · founder | No segment counts, obtain both estimates before sizing |
| C03 | covered | GTM · founder | Quote hypothesis, test response |
| C04 | covered | PRD · experience | Timed accessible review, test touch and keyboard |
| C05 | covered | TAD · architecture | Scoped flow, verify export and import |
| C06 | covered | TAD · QA | Threats and recovery, run refusal tests |
| C07 | covered | ADR · architecture | Revisit at new evidence |
| C08 | covered | MVP · QA | Local tests required, pilot open |
| C09 | covered | GTM · founder | No paid conversion, measure second close |
| C10 | covered | GTM · operations | One operator, measure incident response and capacity |
| C11 | deferred | TAD · operations | Entity, IP, contracts and local obligations require review before live data or hiring |
| C12 | covered | GTM · finance | Illustrative economics, replace assumptions with receipts |
| C13 | deferred | GTM · founder | No funding need shown, revisit capital and dilution after paid repeat |
| C14 | covered | Reference implementation · engineering | Five registered lanes, 45-minute target, 200 KB authored cap. Local spend USD 0. No merge, deploy or rollback receipts. |
| C15 | deferred | GTM · founder | No audience decision. Join deck, plan and model to this revision before circulation. |
| C16 | covered | GTM · product | Record elapsed time, exceptions and payment separately |

## 2026-12-31

| PRD-TAD-ADR-MVP-GTM | CID | RAO | Updated Date |
|---|---|---|---|
| `ACCOUNTING-REVIEW-001@0.1.0` | C: Reopening a ledger changes totals · I: Enable a verifiable month review · D: Fix source errors before sharing a minimized evidence copy | R: Engineering lead · A: The owner verifies the review path · O: Reproducible review and explicit gaps · check: V1–V6 | 2026-12-31 |
