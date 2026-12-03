# Compare places by what a person can actually reach

**Recommendation · 3 December 2026.** Start in the existing housing comparison. Let someone choose up to three
places and one everyday destination, then compare direct distance, any documented walking route, and what still
needs checking. A renter choosing which place to visit first is the first buyer to test. The same interaction
can support choosing a worksite, a service point or a venue.

## What the live UI established

These are read-only observations from Chromium in separate anonymous desktop and mobile-emulated sessions.
Times are Singapore time on 3 December 2026. Listing identities, images, source text and user data are omitted.

- **O1 · 11:41 · Desktop map.** Opening results displayed listing cards beside the map. The filter panel exposed
  place categories, distance choices and property criteria. A control offered to hold the list fixed.
- **O2 · 11:42–11:43 · Desktop listing.** Opening the first result by keyboard revealed a floor plan, source link,
  eligibility fields and nearby places. One displayed walking route was more than three times its direct distance.
- **O3 · 11:43 · Nearby places.** The selected radius changed twice. Ten place actions remained visible at both
  settings. The count alone cannot establish the matching rule.
- **O4 · 11:43 · Mobile nearby search.** Expanding history by keyboard opened a named dialog and changed the
  trigger’s expanded state. Mobile listing-to-detail navigation remains unverified.
- **O5 · 11:41 · Desktop valuation.** Switching category and year updated the district table caption each time.
  Model accuracy, data licensing and recalculation were outside this observation.

The map also exposed plain-language input and save/compare actions. Their end-to-end behavior remains unverified.
The route comparison in O2 suggests that a buyer ordering places by direct distance could miss a shorter walk.

## Build in this order

**1. Compare access to a chosen destination.** Extend the existing Commerce comparison with a transient
location section. Start with manually supplied or bundled synthetic coordinates and an optional route observation
with mode, source and date. A person can compare two or three options offline and see which route to verify.
Commerce already owns selection, questions to resolve, the commute basis, and the Base-backed table (S7–S10).
The portable v1 record validates an exact set of keys. Keep pilot inputs in session state keyed by listing ID.
Reject late results after a selection or import changes. A future saved format needs an explicit version.

- **Geo.** Propose one optional pure spherical point-to-point distance export. Specify longitude/latitude degrees
  in that order, a finite positive sphere radius in metres, and an unrounded result in metres. Graph already has a
  central-angle calculation with a caller-supplied distance model (S6). The existing transfer covers longitude
  math only (S2). Obtain source-owner agreement for the shared math, run both callers' fixtures against the
  exact candidate, then consume one pinned implementation. Keep policy, dataset limits, ranking and provenance
  in the host. Render walking distance or duration only when a mode-specific route observation supplies it.
- **Design System.** Add an on-demand catalog example using the existing collection, key/type/value rows and
  disclosure. Show destination, direct distance, route distance, duration and evidence date. Put the source
  behind the disclosure. Use text for unavailable values and show zero for a measured zero. Commerce supplies
  content, labels, state and callbacks. Base keeps comparison-table behavior. The catalog example can demonstrate
  the missing composition with zero new public components, CSS tokens or framework dependencies (S3–S5, S9, S11).

**2. Explore a bounded local area.** Once buyers use the comparison, add caller-defined categories and a distance
limit over a local point collection. Filter on unrounded metres, include the boundary, and resolve ties by stable ID.
Let the same selection open detail from a map or a list. Offer a fixed shortlist while the map moves, and preserve
selection when the layout changes. Reuse Geo’s wrapped longitude span for framing (S1) and the existing list and
panel APIs for touch and keyboard (S3–S5, S11). The host owns the map, data and query state. An empty category,
missing coordinates and an unavailable dataset need distinct messages. The list must work with map tiles unavailable.

**3. Compare historical evidence.** If buyers ask why one option costs more, add period and category controls over
an owner-approved local comparable dataset. Show count, unit, date range and missing coverage before an aggregate.
Use the existing table and disclosures. A valuation model, area-specific eligibility rules and natural-language
interpretation each need a product owner and a separate value test. An editable manual filter is sufficient for
the pilot. A future host MCP or WebMCP read action can use the same selected IDs, inputs and results as the UI.
The libraries need no server, embedded provider or model.

## First dollar and acceptance

Offer one prospective renter a locally generated two- or three-place comparison for **$1**. Ask which place they
would visit first and which route still needs checking. Record a purchase only on actual payment. The time to
decide and whether the buyer can explain both distance types are separate observations. Demand is untested.

Proposed first implementation sprint after owner agreement: one engineer-day, capped at three production modules
across owners, 8 KiB of added lazy-loaded runtime JS/CSS, zero always-load bytes and $0 in provider spend.
Use a local fixture and the existing mobile browser workspace. Re-estimate if a new renderer, dataset entitlement,
schema migration or additional module becomes necessary.

- Geometry fixtures cover coincident points, a known quarter-circumference, the date line, a pole, a near-antipode,
  reversed inputs and invalid coordinates. Preserve the prior longitude behavior and Graph’s model-specific output.
- On a phone viewport and desktop keyboard, choose two records, reveal the source, change the selection and return.
  Focus and selected identity survive the transition. Run the shared target assertion on the product surface (S12).
  An unknown route stays unknown when direct distance exists.
- Repeat after disconnecting with the workspace and fixture warmed. Check no required network calls, no inherited
  location from the previous listing and a v1 export/import round-trip. These are proposed acceptance checks.
- A future consumer adopts exact owner pins after review. Rollback restores its predecessor pins and removes the
  transient view. The pilot introduces no persistent location schema. Adoption and release require separate proof.

## Native evidence

The native `software-forensics` skill covered this assessment as written. Its exact-hash reads bound the source
claims below. The local owner checkouts had untracked planning files. Every cited source below matched its HEAD
blob at inspection. These are source findings. Independent review, remote freshness of consumer checkouts,
hypothetical features and live data quality are outside the evidence.

Native baselines passed locally: 26 Geo tests, 16 Design System row and section tests and 7 Commerce housing tests.
They exercise existing behavior. The pilot and the $1 offer remain proposals.

### Source revisions

- `agentic-geo` at `173fd3401cee8ec58d31f076c1cbd03bd440985f`
- `agentic-design-system` at `43a9b1db9f66ddfe97b927558aff3dbe3a538f08`
- `agentic-graph` at `7aad14ea13ed59c7ad78eb043e5b0cb40f81569f`
- `agentic-commerce-os` at `f93780db9de9622833ccc581631ead35638717b1`

### Exact source references

Paths are relative to the named source owner. The digest identifies the whole file.

- S1 · agentic-geo · `src/core.mjs:14`
  SHA-256 `845caf87d5e6e01a5be9747969fe29104be2d3a693e35ec7e82d41cd5cf13123`.
- S2 · agentic-geo · `docs/source-contract.md:27`
  SHA-256 `2d1189b837f2f7dde29de563fceb6b7f2afba6a5f48a7153d357f8533f8e01bf`.
- S3 · agentic-design-system · `site/collection-layout.js:10`
  SHA-256 `c86df211a3415cdc386f9340741c70cf460413f27388ba5c1a064119daa30abb`.
- S4 · agentic-design-system · `site/key-type-value.d.ts:19`
  SHA-256 `3beb782934a82ccd2d05416dab12539923becaca7cd91bdd42baeef5dcc3d510`.
- S5 · agentic-design-system · `site/panel-section.d.ts:10`
  SHA-256 `595266601aa42316e04bc3aeca495a23a9851055cc657a41c40db18bb361049c`.
- S6 · agentic-graph · `canvas/src/features/evidence-analysis/core/route-benchmark.mjs:12`
  SHA-256 `f70eb2bb0539b040f8c8f25bf720727f7ca476fba04f62457d7f9fc7f6fd1fc2`.
- S7 · agentic-commerce-os · `public/local-first/housing-comparison.js:89`
  SHA-256 `b78391dfb06fd1df0155e31d9d9edafd65288e1a0245fce80c51813987e68819`.
- S8 · agentic-commerce-os · `public/local-first/housing-engine.js:31`
  SHA-256 `f31db6d23567c25eb1bd9b280a10281ed3cef205fa51eabc3c37523567657d07`.
- S9 · agentic-commerce-os · `public/local-first/housing-comparison.js:50`
  Same file and SHA-256 as S7.
- S10 · agentic-commerce-os · `public/local-first/housing-engine.js:96`
  Same file and SHA-256 as S8.
- S11 · agentic-design-system · `README.md:94`
  SHA-256 `102fffa5d6245ff50b8c6dfd849320a5042105f238a334a41ee63765bb1ea36d`.
- S12 · agentic-design-system · `site/annotation-targets.js:15`
  SHA-256 `60e75bf2e31cdc84f75b8b36d4b49409e3c0e13b7be619b0369cd44b6248d1fe`.
