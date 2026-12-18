---
name: runtime-and-capture-verification
description: Passive session capture, multi-surface parity, and static-to-runtime correlation.
authority: false
---

# Runtime and capture verification

Use this reference (`authority: false`) when `SKILL.md` requires structured browser/app session
capture, cross-surface interaction parity checks, or static-to-runtime correlation. Keep every probe
read-only by default and bound to the host's authorized inspection tools.

## Passive session observation versus scenario runs

Separate two non-mutating observation modes in the evidence record before capturing live behavior:

- **Passive user-session observation:** record events emitted while the operator drives an existing
  session without injecting synthetic clicks, form submissions, or navigation commands.
- **Declared scenario runs:** execute an explicit, read-only interaction checklist against a clean
  or synthetic baseline with recorded start and end timestamps, viewport dimensions, and mode flags.

Apply strict capture hygiene across both modes:

- **Origin allowlisting and excluded traffic accounting:** capture network metadata only for origins
  declared in the study scope; count out-of-scope requests under `excluded` traffic totals (grouped
  by category or initiator) rather than silently dropping them or retaining unapproved payloads.
- **Initiator stack attribution:** when the host inspector exposes call stacks, bind each observed
  request, storage read/write, or console error to its initiating module path and line/column frame.
- **Capture-time redaction:** strip credentials, cookies, authorization headers, bearer tokens,
  signed query values, client storage secrets, and private request/response bodies before persisting
  notes; record only header/field names, status codes, and byte lengths.
- **Zero-storage baseline before opt-in:** on a clean initial load, verify whether cookies,
  `localStorage`, `sessionStorage`, `IndexedDB` stores, or external network requests remain at zero
  until the user explicitly opts into an online or persistent feature.
- **Post-scenario cleanup verification:** after any scenario toggle (theme, filter, local shortlist,
  comparison selection, offline override), reset to the baseline state and verify temporary keys,
  listeners, and emulated flags left zero residual state mutation.

## Multi-surface interactive parity matrix

Verify that cross-route and multi-pane workflows preserve state, accessibility, and invariants
across wide desktop and narrow touch viewports, light and dark themes, and reduced-motion settings:

- **Entry-brief to parameterized workspace handoff:** trace navigation from summary cards, digest
  rows, or entry briefs into parameterized list, board, or spatial workspaces. Confirm target filter,
  group, and selection parameters arrive intact and browser Back/Forward history restores prior state.
- **Collapsible split-pane and full-canvas modes:** toggle list/inspector collapse and full-canvas
  expansion. Verify layout reflows without clipping controls, spatial or chart viewports receive
  resize updates without remounting state, and keyboard skip links uncollapse hidden panes on focus.
- **In-context preview drawers versus canonical record views:** compare non-navigating preview
  drawers or bottom sheets against full canonical record views. Verify field and status accuracy,
  `Escape` dismissal, pointer-drag versus tap handle behavior, sticky header/control clearance below
  host top bars, and deterministic focus restoration (`returnFocus`) to the invoking trigger.
- **Bounded local comparison trays:** verify side-by-side comparison selection enforces an explicit
  item-count ceiling, persists strictly in device-local state without leaking private comparison sets
  into shareable URLs, and clears or dismisses cleanly via keyboard and touch (`>= 44px` targets).
- **Route duration/distance callouts and marker badges across renderers:** when active routes or
  compact marker badges are displayed, verify cumulative distance/walk-time status callouts, endpoint
  selection, and hover/focus previews stay consistent across hardware-accelerated primary views and
  degraded or vector/SVG fallback renderers, both online and offline.

## Static-to-runtime hypothesis correlation

Treat static structure — route tables, event-listener registrations, shared-owner imports, schema
declarations, and commit co-change history — as candidate hypotheses (`unverified`) until paired
with a live runtime observation:

- **Refuse causal claims from co-change:** two files changing in the same commit, sharing naming
  conventions, or sitting adjacent in a call graph never proves one triggers the other at runtime.
- **Pair every behavioral claim:** cite both the exact static locator (path, revision, SHA-256,
  line) and the live session `evidence_id` (route, viewport/mode, action, observed state delta).
- **Classify mismatches explicitly:** when static declarations promise behavior absent from the live
  session (or live behavior bypasses declared contracts), record `spec-versus-runtime drift` rather
  than smoothing over the discrepancy; when runtime execution could not be exercised safely, record
  an explicit `unresolved` or `partial` unknown naming the missing probe.

## Reconstruction parity

A rebuilt behavior is `confirmed` only after it matches the original's observed outputs on a
declared input set. State the set size and sampling rule first. Log each mismatch as drift and keep
the claim `inferred`. Matching a single input never confirms a rebuild.
