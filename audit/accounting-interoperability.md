---
title: Accounting interoperability across Agentic Commerce, Sheets and Gateway
owner: agentic-os
date: 2026-12-31
status: historical baseline
---

# Accounting interoperability

> **Historical baseline.** The findings and reproduction below apply to the linked revisions before [Commerce #504](https://github.com/huijoohwee/agentic-commerce-os/pull/504) corrected the four Commerce defects. See the [accounting implementation record](../guides/prd-tad-adr-mvp-gtm-agentic-accounting.md) for the shared review workflow and its verification limits.

**Fix the Commerce import and journal calculations first.** In a synthetic January plan, exporting and reimporting the same ledger changed the receipts shown in the actuals drill-through from **SGD 180 to SGD 430**. Both CSV and XLSX reproduced it. The source journal stayed intact. [Reproduction](#reproduce-the-receipts-change)

The first useful product is a **read-only month-end review**. A merchant chooses a period and currency, sees how each total was calculated, inspects gaps and duplicates, and shares a redacted worksheet with a reviewer. Use existing local files first. A compatible host can then give Accounting the same evidence through existing read tools. Keep the review usable on a phone with no network, hosted inference or ERP subscription.

## What Accounting can use

The installed [Accounting 1.0.1](plugin://accounting@openai-curated-remote) declares a skill and optional connections. Its manifest lists workbook checking, bank-to-general-ledger comparison and budget variance as example tasks. The package supplied no callable accounting service in this session. The host must make files or authorized tools available. No installation, login, tool grant or end-to-end connection follows from a dependency declaration. See the installed package’s `.codex-plugin/plugin.json` lines 1–15 and 23–47, and `README.md` lines 23–37.

I used the installed `skills/accounting/SKILL.md` as review criteria. Lines 18–23 require traceable evidence, lines 45–53 cover duplicates, missing inputs and payment allocations, lines 55–69 cover metric definitions and findings, and lines 71–77 cover workbook fidelity and closed periods.

| Review task | Usable today | Missing for a defensible answer |
|---|---|---|
| Explain budget variance | [Commerce planning commands](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-catalog.js#L181-L202) compare scenarios and drill from metrics to plan rows. [Workbook construction](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-workbook.js#L246-L274) provides formulas and checks. | Bind the exact plan revision, basis, cutoff, coverage and source rows. A variance near zero says only that a model and its inputs agree. |
| Check an accounting workbook | [Sheets range reads](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/facade.mjs#L155-L161) return raw values, display values and formulas. [XLSX exchange](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/README.md#L71-L94) reports unsupported features. | Pin the requested sheet and range. Surface conversions and stale revisions before accepting results. Use an original, untouched input and a separate review copy. |
| Match payments, invoices and bank statements | [Confirmed journal entries](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L270-L296), [settlement reads](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/src/edge/mcp.ts#L379-L403) and [local SQL](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/mcp/tools-tables.mjs#L17-L42) provide pieces. | No verified end-to-end bank or general-ledger match in these paths. Require independent statement lines, account scope, source links and allocations. Missing books or bank data must yield a named gap. |

## Findings in priority order

### 1. Commerce loses record identity during exchange

**Reproduced.** The [existing overlap test](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/test/local-first/merchant-journal.test.mjs#L75-L87) expects a positive settlement to take precedence over the entire journal sales row for that month. The [drill-through](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-model.js#L327-L354) recognizes that row by `journal:2027-01:sale`. [Ledger export](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-workbook.js#L159-L168) omits the ID and [import](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-workbook.js#L368-L405) assigns `imported-1`. The same January inputs are then added together.

| Synthetic evidence | Before export | After unedited CSV or XLSX import |
|---|---:|---:|
| One journal sale on 5 January, SGD 250 | Excluded by the existing monthly rule | Included as `imported-1` |
| January settlement total, SGD 180 | 180 | 180 |
| Receipts drill-through, SGD | 180 | 250 + 180 = 430 |

**Judgment.** The observed change breaks round-trip consistency. Neither total proves cash received. A monthly aggregate cannot show whether the settlement covers all, some or none of the sale. Do not classify the SGD 70 difference as an outstanding invoice without allocation evidence.

**Fix in Commerce.** Preserve immutable source kind, merchant scope, source ID, currency and revision through the Ledger columns or a versioned companion table. Validate them against the original snapshot. Read legacy rows as unlinked and show a review warning. Prevent silent addition or suppression of ambiguous rows. Replace the whole-month exclusion with explicit links, keep unapplied amounts visible and distinguish modeled variance from reconciliation. Preserve the [250-row limit](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-catalog.js#L327-L332) for planning.

### 2. Commerce mixes currencies and fills gaps with zero

**Reproduced.** The [producer test](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/src/__tests__/x402-core.worker.test.ts#L7-L51) has USD 10,000 minor units with 250 markup and JPY 15,000 with 375 markup. The [ledger](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/src/core/revenue-ledger.ts#L98-L138) returns separate buckets and `summedMarkupMinor = null`. [Planning](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-model.js#L421-L449) adds markup before filtering. Selecting USD rejected the valid report with `Settlement report total mismatch`. Changing only that field to the dimensionally invalid 625 made it pass.

**Fix in Commerce.** Recompute count, settled amount and markup independently per currency. Compare all buckets, validate the single-currency aggregate only where defined, then select the plan currency and its [Sheets scale](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/schema.mjs#L6-L9). Reject overflow, unknown scales, duplicate IDs and incomplete windows. Keep the [500-line refusal](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/src/core/revenue-ledger.ts#L74-L104). [Core supports a currency filter](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/src/core/core-actions.ts#L380-L385) while [the MCP tool](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/src/edge/mcp.ts#L379-L385) accepts just the two time bounds. Forward an optional validated currency through that existing tool and echo the applied filter in the result. Keep the [agent capability check](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/src/edge/core-routes.ts#L29-L34).

**Separate coverage defect.** Importing only January 180 and March 200 via `actuals.csv` made February read as 0. A full January report containing only USD also returned 0 for an SGD selection without evidence of filter scope. [Actuals import](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-workbook.js#L343-L365) spans the first and last supplied month. [The reader](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-model.js#L447-L450) defaults missing months inside that span to zero. Keep explicit zero, unknown and incomplete distinct. Record currency coverage and [start, end) for each source. Respect each journal business date and time zone when comparing UTC settlements at month end. Keep manual actuals separate from verified settlements.

### 3. Commerce accepts duplicate evidence through two paths

**Reproduced.** A real browser-generated backup with a copied SGD 250 sale entry, including its original ID, produced SGD 500 in `journalLedgerRows`. [Backup validation](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L416-L437) checks individual values, then [aggregation](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L448-L467) counts the repeated row. The [backup picker](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-sources.js#L277-L301) accepts that path. Separately, pasting `date,id,metric,amount,currency` with `2027-01-05,0007,receipts,250,SGD` twice created fresh IDs and summed to 500. [CSV parsing](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-catalog.js#L335-L371) drops the ID, suffixes duplicate JSON IDs and [the paste handler](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-sources.js#L377-L384) appends rows.

**Fix in Commerce.** Validate merchant, currency, receipt and reversal references before summarizing a backup. Refuse duplicate or dangling IDs inside one snapshot. Make exact replay of the same source revision a no-op. Quarantine changed content under the same identity for review. Preserve padded IDs as text. For files without IDs, track the source digest and row coordinate and flag possible overlap across files. Never collapse two distinct sales just because date and amount agree. Keep [local confirmation and receipt replay](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L254-L296) intact.

### 4. The merchant summary drops a valid margin

**Reproduced on a 390 × 844 Chromium viewport.** Confirmed sale `0007` of 25,000 SGD minor units and expense `0008` of 4,000 in the equivalent tabular fixture give 21,000 recorded profit. The journal’s own definition gives `100 × (25,000 − 4,000) / 25,000 = 84%`. The [summary](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L350-L366) reads `total.profitMinor` while creating that property on a new object. The [merchant card](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal.js#L47-L57) displayed `NaN% margin`. JSON serialized the rate as `null`.

**Fix in Commerce.** Compute profit once before constructing the result and reuse it as the numerator. Reserve null for zero sales. Test a gain, a loss, expense-only activity, a reversal and serialized close readback. Identify earlier affected close revisions without rewriting their saved digests. This recorded result omits costs outside the journal’s [stated basis](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L438-L446).

### 5. Sheets needs an exact, read-only review mode

**Reproduced.** With `Evidence` active, `sheets_read_range` for a nonexistent sheet `Missing` returned `Evidence!B3`. [Resolution](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/facade.mjs#L47) returns null for an unknown name, then [both range handlers](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/facade.mjs#L155-L161) choose the active sheet. A reviewer could cite the wrong tab. The [workbench](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/workbench.mjs#L88-L97) registers the whole [tool list](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/facade.mjs#L5-L12), including range writes and general commands where WebMCP is available.

**Fix in Sheets.** Reject explicit unknown sheet references for reads and writes. For review expose only `sheets_get_workbook` and `sheets_read_range`, with a host-enforced allowlist over a selected, isolated copy. Bind workbook ID, expected revision, sheet ID and range, echo the resolved coordinates and refuse stale reads. Keep automatic writes and generic command execution outside the review session.

**Fidelity check.** In the same test `=B1-B2` survived a round trip, but `=YTD(B1:B2,2)` reopened as the value 29000 with one conversion warning. This is [documented behavior](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/exchange.mjs#L235-L245). Commerce’s [planning export](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-workbook.js#L273-L275) and [import](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-workbook.js#L393-L396) do not collect `onDropped`. Pass it both ways, show losses, compare formulas and references by cell, and block a “preserved” result on any difference. Never overwrite the original. A value-only copy must be labeled.

The [named accounting style](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/workbook-model.mjs#L322-L333) displayed `¥15,000.00` for JPY and `$10.00` for an unknown code. [XLSX style mapping](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/exchange.mjs#L194-L206) writes a dollar pattern for that generic style. Keep minor integers and currency codes explicit. Reuse [Commerce’s currency-specific formatting](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-workbook.js#L15-L16) for its exports, and use the [Sheets scale table](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/schema.mjs#L6-L9) in shared formatting. Block unknown currencies for review.

### 6. Gateway can query records, but discovery misses accounting requests

**Reproduced with a local table attached.** In the `tables` profile, “reconcile my invoices” suggested `gateway.tables.list` as a discovery step. “Who owes me money” and “reconcile bank statement” returned no match and suggested `gateway.open_data.catalog`, absent from the active tools. No data was dispatched. [Intent rules](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/mcp/profiles.mjs#L176-L195), [fallback](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/mcp/profiles.mjs#L340-L356) and [existing no-match tests](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/test/tool-recommendation.test.mjs#L8-L28) explain this.

**Fix in Gateway.** Extend the private-record vocabulary, intersect every discovery hint with the active tools and preserve “no match” if evidence is missing. Suggest local schema discovery only with a bound source. A table name alone cannot establish that invoices are outstanding. With no source, request a selected local export. Keep public comparisons explicit and separate. No accounting request should implicitly invoke [payment or checkout tools](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/mcp/profiles.mjs#L94-L120).

## Smallest useful handoff

### Local browser and files first

1. **Select.** Start from Commerce’s [opt-in, page-scoped summary](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal.js#L96-L108). It allows [up to 92 business dates](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L405-L446). Keep it totals-only. A different, explicit local export selection is required for line review. The [full backup](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L399-L403) contains drafts and private details. Never attach it by default.
2. **Preview.** Commerce produces a minimized, versioned snapshot from the same journal read. Show merchant alias, scope, source revision, business dates, zone, currency, pending count, withheld fields and coverage before sharing. Preserve [close IDs, revisions and amendments](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/merchant-journal-core.mjs#L374-L397). If the revision changes, reject the preview. A daily snapshot and forecast cutoff do not certify a locked accounting period.
3. **Review.** Generate a separate Sheets workbook with Evidence, Allocations, Exceptions and Summary tabs. Put identifiers and original amounts on Evidence. Make Summary formulas link back to those cells. Keep the existing plan download compatible. If workbook exchange loses information, use the original plus a read-only findings report. On mobile, download or open local files without a running SQL process.
4. **Explain.** Invoke Accounting in a host with the selected evidence. Return finding, source row or cell, expected value and formula, observed value, difference, reason or missing evidence and proposed next step. Exclude writes, approvals, reopens, sending invoices and any payment action. An operator may revoke access and discard the review copy without changing source records.

Suggested request once the evidence is available:

> Review the selected period by currency. Trace each reported total to rows and formulas. Separate missing data from zero, investigate duplicate IDs and partial payments, and show every unresolved difference. Keep the original unchanged and list proposed corrections separately.

### Optional local MCP route

Use the existing [Gateway tables profile](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/docs/tables.md#L42-L85) with an isolated [Database table source](https://github.com/huijoohwee/agentic-database/blob/c7dc8f0033269f9036da81144ec515b7a53f9b74/src/table-source.mjs#L18-L29) for one trusted recipient and one approved snapshot. Prefer local stdio. All callers of a source see its tables and sample rows. Filter before loading, restrict filesystem access and avoid a shared multi-merchant process. HTTP authentication alone does not implement row permissions. Gateway’s public Worker and browser WebMCP have no table source.

For the interchange contract reuse [Agentic Data’s Data Package shape](https://github.com/huijoohwee/agentic-data/blob/ea40a4cf9ce6fcfea9b3594430950cce91a995d9/README.md#L15-L21), the [Database reader](https://github.com/huijoohwee/agentic-database/blob/c7dc8f0033269f9036da81144ec515b7a53f9b74/src/table-package.mjs#L53-L87) and [Sheets literal CSV parser](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/csv.mjs#L39-L44). Store private files outside Git. Commerce owns the meaning of its records and writes the approved projection. The following fields are **proposed** for review. Existing hosts have no obligation to accept a new format until they validate it.

| Grain | Minimum information and checks |
|---|---|
| One snapshot | Version, opaque entity and source IDs, period boundaries, time zone, as-of time, source revision, requested and returned currencies, completeness, pending counts, file hashes and row counts. Verify file hashes against a trusted selection. A hash alone confers no authority. |
| One source line | Stable text ID, source kind, business date, recorded instant, event type, currency, exact minor units, source locator, receipt or close reference and any original/reversal ID. Remove names, descriptions, raw notes, bank identifiers and tokens. Keep the private ID lookup local. |
| One allocation | Separate allocation ID, source and target keys, currency, applied minor units, evidence and proposed or reviewed state. Refuse over-allocation on both sides. Treat fees, transfers, credits, reversals and timing as separate explanations. Do not auto-convert FX. |
| One exception | Source IDs, observed amount, expected calculation, residual, status and missing evidence. Link to exact workbook revision and A1 range, or snapshot, table, row key and SQL. Keep facts and proposed corrections separate. |

Keep headers unique and lowercase, keys as text, amounts within the [reader’s 15-digit integer domain](https://github.com/huijoohwee/agentic-database/blob/c7dc8f0033269f9036da81144ec515b7a53f9b74/src/table-package.mjs#L12-L47) and aggregates safe. Reject missing numeric inputs and overflow. Keep each review file below 500,000 bytes, with explicit refusal or independently verified parts, never silent truncation. Keep the original file digest before [spreadsheet-safe escaping](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/transfer/record-export.mjs#L7-L29). An escaped display string is unsuitable as an identity key.

**Demonstrated locally.** I projected two synthetic entries into a temporary CSV and `datapackage.json`, opened them in Database and called Gateway’s `list → describe → profile → query` in-process. I passed the rows into Sheets and reopened the exported XLSX. This required a test adapter. No installed Accounting connector or automatic Commerce exporter was exercised.

| Evidence row | `entry_id` (text) | `kind` | `currency` | `amount_minor` | Workbook reference |
|---|---|---|---|---:|---|
| 1 | 0007 | sale | SGD | 25000 | Evidence!A1:B1 |
| 2 | 0008 | expense | SGD | 4000 | Evidence!A2:B2 |

The query returned both IDs intact and the source metadata. With `maxRows=1` it set `truncated=true`. Never treat such a page as complete. Use [bounded queries](https://github.com/huijoohwee/agentic-database/blob/c7dc8f0033269f9036da81144ec515b7a53f9b74/src/table-worker.mjs#L124-L148), stable ordering and a snapshot row-count check. For this two-kind fixture only, the grouped result was 21000 SGD minor units, equal to the reopened `Evidence!B3` formula `=B1-B2`.

```sql
SELECT currency,
       SUM(CASE kind WHEN 'sale' THEN amount_minor
                     WHEN 'expense' THEN -amount_minor END) AS recorded_minor
FROM journal
GROUP BY currency
```

For production, reject unknown kinds before aggregation and apply the journal’s reversal links exactly once. A bank deposit, merchant sale, platform markup and vendor net payout have different meanings. Require explicit source links before comparing them.

**Allocation acceptance example, proposed.** Payment P1 of 18,000 SGD minor units can cover invoice I1 for 12,000 and 6,000 of I2 for 10,000. P1 has 0 left, I2 has 4,000 outstanding. Another unit from P1 must fail. If independent evidence shows a 300 fee on that payment, a deposit of 17,700 ties to 18,000 − 300. Without the fee evidence show 300 unresolved. Repeat with partial payments, duplicate files, delayed deposits, credits, reversals and a mismatched currency.

## Ownership and rollout

| Owner | Smallest change | Evidence required before adoption |
|---|---|---|
| `agentic-commerce-os` | Fix findings 1–4 at source. Add the redacted review export beside the journal and the actuals view. Keep [planning WebMCP](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/public/local-first/planning-workspace.js#L50-L67) read-only. | Reimport and replay preserve identity, amounts and coverage. Reversals link to originals. No extra line access from summary consent. Unknowns stay visible. |
| `agentic-sheets` | Implement finding 5 in the shared facade and exchange layer. Keep financial functions in the [formula catalog](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/sheets/formula-catalog.mjs#L3-L18). | Check a missing tab, concurrent edit, JPY, negative values, literal IDs, formula-like text, unsupported formulas, named ranges, styles and formula equality after reopen. |
| `agentic-gateway` | Implement finding 6. Reuse the [table source contract](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/docs/tables.md#L63-L79) and [tool-scoped guides](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/mcp/skills.mjs#L10-L16). Make the local review path discoverable without enabling the full inventory. | Run fixtures with and without a source. No unavailable hints, public data substitution, payment tools or automatic network access. |
| `agentic-skills` | Add one original, provider-neutral `accounting-review` procedure for evidence, duplicate checks, allocations, exceptions and workbook fidelity. Keep [domain logic, permissions and host syntax outside it](https://github.com/huijoohwee/agentic-skills/blob/c78ed32eff372acc124141b8267185df6cb3082e/README.md#L7-L16). | Validate exact digests and [skill budgets](https://github.com/huijoohwee/agentic-skills/blob/c78ed32eff372acc124141b8267185df6cb3082e/AGENTS.md#L7-L20). A host with Accounting should select one review procedure and use the native data tools. Avoid injecting two competing checklists. |
| `agentic-os` | Use [existing discovery and loading](https://github.com/huijoohwee/agentic-os/blob/8f8f77b6e069024d077b0d8d661d47a7116cefff/catalog/dictionaries/DICTIONARY-BINDING.md#L448-L449) with a [verified pin](https://github.com/huijoohwee/agentic-os/blob/8f8f77b6e069024d077b0d8d661d47a7116cefff/lib/portable-skill.mjs#L161-L175). Keep `/planning.explain.actuals @planning #actuals` in its existing Commerce binding. | Load only the selected body. No grant from a skill, role, prompt or file. Check for one discoverable ID per owner and explicit failure on stale bytes. |
| `agentic-data`, `agentic-database`, `agentic-base` | Reuse [package metadata](https://github.com/huijoohwee/agentic-data/blob/ea40a4cf9ce6fcfea9b3594430950cce91a995d9/README.md#L15-L21), [validated CSV ingestion](https://github.com/huijoohwee/agentic-database/blob/c7dc8f0033269f9036da81144ec515b7a53f9b74/src/table-package.mjs#L53-L87) and [read-only linked record views](https://github.com/huijoohwee/agentic-base/blob/85a4955db55075a79e3cf42b4a60eefc1bb20efc/README.md#L22-L28). Only promote reusable schema changes at their owner. | Test broken foreign keys, source drift, truncation, unauthorized columns and join fan-out. [Database batches](https://github.com/huijoohwee/agentic-database/blob/c7dc8f0033269f9036da81144ec515b7a53f9b74/README.md#L31-L38) cover one table. Keep accounting posting out of that contract. |
| `agentic-graph` and `agentic-canvas-os` | Reference [vendor split IDs, gross, commission and net](https://github.com/huijoohwee/agentic-graph/blob/c124e387d4fca1d42015c5567dfb24ef6ba28446/src/ledger/vendor-split-records.mjs#L9-L21) from [Graph’s allocation owner](https://github.com/huijoohwee/agentic-graph/blob/c124e387d4fca1d42015c5567dfb24ef6ba28446/src/ledger/vendor-split-projector.mjs#L12-L45) only with verified links. Keep [Canvas as a consumer](https://github.com/huijoohwee/agentic-canvas-os/blob/2614177e821a98989826d6c15bf434b21bca512c/docs/MONETIZATION-GROUNDING.md#L95-L115). | A projected split is insufficient proof of payout. Require independent settlement status and bank evidence. Avoid a second mutable ledger. |

**Pin checks.** Commerce [pins Sheets at 0ca1595](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/config/planning-sources.pin.json#L1-L4). All ten pinned Sheets assets matched the audited Sheets source bytes. [Commerce’s Gateway dependency](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/package.json#L96) at `656f6f3` already contains table tools, but predates the MCP skills endpoint. Gateway [pins Skills at 957f21f](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/references/owners.json#L253-L297), which lacks the [presentation entry](https://github.com/huijoohwee/agentic-skills/blob/c78ed32eff372acc124141b8267185df6cb3082e/catalog/skills.json#L54-L60) in the inspected catalog. The [refresh workflow](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/docs/portable-skills-refresh.md#L3-L18) creates a separate projection update. Neither inspecting current owner code nor passing tests against it proves adoption by a pinned consumer.

**Sequence.** Ship the Commerce correctness fixes independently of external connectivity. Develop Sheets protections and Gateway discovery at their respective owners. Publish any portable procedure through Skills, verify Gateway and OS projections, then advance only the required consumer pins after owner checks. Keep [fleet ownership](https://github.com/huijoohwee/agentic-os/blob/8f8f77b6e069024d077b0d8d661d47a7116cefff/catalog/fleet-ownership.json#L90-L97) and [promotion rules](https://github.com/huijoohwee/agentic-os/blob/8f8f77b6e069024d077b0d8d661d47a7116cefff/guides/prd-tad-adr-mvp-gtm-fleet-registry.md#L35-L44) intact. Roll back an incompatible projection to the last verified pin and disable review export if totals drift. Preserve originals.

**First pilot.** One merchant, one closed business month, one currency and a read-only variance worksheet. Success means every displayed amount can be traced to records or a documented exception, a second import changes nothing, and the merchant can review offline without sharing the journal. Measure time to resolve the first discrepancy and whether the merchant would pay for that review before expanding integrations.

**Later scope.** Add invoice and bill aging only with document, counterparty, due-date, credit and payment allocations. Add bank-to-ledger reconciliation only with a genuine ledger extract, opening and closing balances and statement completeness. Require approved account mappings, period policy, balanced entries and independent authorization before considering posting. Defer payroll, accruals, revenue recognition, fixed assets, tax and statutory statements until the corresponding rules and evidence exist. Keep [repayment scenarios](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/packages/agentic-msme-mcp/finance.mjs#L23-L46) and model outputs labeled as planning.

## Reproduce the receipts change

Run this read-only probe from Commerce at the audited revision with Node 22.23.0. The synthetic plan follows the existing overlap test. It creates no files.

```sh
node --input-type=module <<'JS'
import { createPlan } from './public/local-first/planning-scenarios.js'
import { ledgerEntriesForCell } from './public/local-first/planning-model.js'
import {
  exportPlanningCsvSheet, importPlanningCsv, exportPlanningWorkbook, importPlanningWorkbook
} from './public/local-first/planning-workbook.js'
const period = '2027-01'
const plan = Object.assign(createPlan([], new Date('2027-01-05')), {
  currency: 'SGD',
  ledger: [{ id: 'journal:2027-01:sale', date: '2027-01-05', period,
    account: 'Journal sales', metric: 'receipts', description: 'One sale',
    amount: 250, segmentId: null }],
  settlements: { start: Date.parse('2027-01-01'), end: Date.parse('2027-02-01'),
    lineCount: 1, currency: 'SGD', byMonth: { [period]: 180 } }
})
const csv = importPlanningCsv(exportPlanningCsvSheet(plan, 'Ledger'), 'ledger.csv', plan)
const xlsx = await importPlanningWorkbook(exportPlanningWorkbook(plan), plan)
for (const p of [plan, csv, xlsx]) {
  console.log(p.ledger[0].id, ledgerEntriesForCell(p, 'receipts', period).total)
}
JS
```

Observed in order — `journal:2027-01:sale 180`, `imported-1 430`, `imported-1 430`. The regression criterion is stable source identity and the same result or the same explicit overlap warning before and after exchange.

## Evidence and limits

The links above use immutable Git revisions. The following focused test results came from local snapshots after restoring the required fixtures and pinned test dependencies. The new probes above are separate from the passing repository suites.

| Repository | Test files or command | Passed |
|---|---|---:|
| [Commerce](https://github.com/huijoohwee/agentic-commerce-os/blob/b70a83ed0d12cfd7b2678a30b9b7595de08ef306/test/local-first/merchant-journal.test.mjs#L1-L17) | `test/local-first/{merchant-journal,planning-ledger-import,planning-model,planning-excel}.test.mjs` | 16 + 13 + 13 = 42 |
| [Gateway](https://github.com/huijoohwee/agentic-gateway/blob/2fdaa04f776199e4e9deb8fa7a934f06c9a32e99/test/table-tools.test.mjs#L23-L37) | `test/{mcp-skills,tool-recommendation,transfer,table-tools}.test.mjs` | 23 + 6 = 29 |
| [Sheets](https://github.com/huijoohwee/agentic-sheets/blob/357a556cced87c769916fabd7f9edf069e3c8203/test/excel-interchange.test.mjs#L1-L20) | `test/{csv,excel-interchange,number-format,excel-features}.test.mjs` | 23 |
| [Database](https://github.com/huijoohwee/agentic-database/blob/c7dc8f0033269f9036da81144ec515b7a53f9b74/test/table-source.test.mjs#L43-L66) | `test/table-source.test.mjs` | 13 |
| [Skills](https://github.com/huijoohwee/agentic-skills/blob/c78ed32eff372acc124141b8267185df6cb3082e/package.json#L7-L10) | `npm run check` verified the catalogs, then `npm test` | 29 |
| [OS](https://github.com/huijoohwee/agentic-os/blob/8f8f77b6e069024d077b0d8d661d47a7116cefff/__tests__/portable-discovery.test.mjs#L15-L31) | `__tests__/portable-discovery.test.mjs` | 4 |
| **Total** | **42 + 29 + 23 + 13 + 29 + 4** | **140** |

OS packaged discovery returned no matches for `accounting`, `reconciliation`, `bookkeeping` or `invoice`. The [Skills catalog](https://github.com/huijoohwee/agentic-skills/blob/c78ed32eff372acc124141b8267185df6cb3082e/catalog/skills.json#L1-L76) had no dedicated accounting procedure. Browser testing used the Commerce journal component with local assets, a fresh IndexedDB store and simulated mobile viewport. Replaying approval reused its receipt, a reversal retained the original close and created an amended one, and the summary omitted the test notes. The mixed-currency input came from the producer fixture. No live Worker, external ERP, real accounts, production deployment, native host-to-plugin transport or full device parity was tested.

**Assumptions and open decisions.** These are synthetic engineering cases under a zero-spend, local-first constraint. No financial statements or company policy were assessed. Before a real pilot, the merchant must define which transactions overlap, the reporting basis and cutoff, permitted evidence fields and correction authority. Keep those choices explicit. Unknown cost, headroom or authority blocks any provider effect.
