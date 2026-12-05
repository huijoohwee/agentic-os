# MCP App view capability

Use this reference when building, reviewing, or debugging an interactive tool UI using the open
MCP Apps architecture (`SEP-1865`): an MCP server tool paired with a sandboxed `ui://` HTML resource
rendered inline, in a side panel, or full-page by an MCP-capable host. For standalone local HTML
files without an MCP server, use the [browser document](browser.md) reference instead.

## `ui://` resource and single-file bundle

- Register the view as a `ui://` resource with MIME type `text/html;profile=mcp-app` and link it
  from the owning tool definition via `_meta.ui.resourceUri`. Do not depend on vendor-proprietary
  `_meta` keys, custom URI schemes, or non-standard host globals.
- Bundle markup, styles, and scripts into one self-contained HTML payload well below the `10 MiB`
  protocol ceiling (`< 500 kB` target; `< 48 kB` for data-free shells). Keep all view rendering
  data-driven from tool results rather than hardcoding live state in HTML.
- Apply the same responsive and theme rules as [browser documents](browser.md): `360px` mobile
  width floor (`min-w-0`), `>= 12px` text/SVG label floor, semantic host CSS custom properties
  (`--background`, `--card`, `--foreground`, `--muted-foreground`, `--border`, `--chart-1`..`6`)
  with standalone fallbacks, live theme-change redraws, and keyboard-accessible controls.

## Context economy: `content` vs. `structuredContent`

Separate what the model reads from what the UI renders on every UI-paired tool response:

- **`content` (model-visible)**: return a terse, provenance-bound text summary (`1–5` lines: status,
  record counts, key bounds, and next-step handles) so model context stays lean.
- **`structuredContent` (view-consumed)**: carry the full typed JSON dataset, series coordinates,
  or pagination token rendered by the `ui://` view without inflating prompt tokens.

## Tool `visibility` partitioning (`["model"]` vs. `["app"]`)

Partition server tools explicitly by caller visibility (`["model", "app"]`, `["model"]`, or
`["app"]`) so interactive plumbing never pollutes model tool selection:

| Tool category | `visibility` | Boundary rule |
|---|---|---|
| Primary summary query | `["model", "app"]` | Terse `content` summary + `structuredContent` seed. |
| Pagination, filter, drill-down, `> 1 MiB` reads | `["app"]` | Hidden from model; keeps big payloads out of context. |
| UI edits, form saves, interactive toggles | `["app"]` | Server enforces auth, schema, idempotency, and gates. |

Never treat `visibility: ["app"]` as an authorization boundary: the MCP server must validate caller
session, scope, input schemas, rate/byte bounds, and operator approval identically on every call.

## Opaque-origin sandbox and strict CSP

- MCP App views execute inside an isolated opaque-origin sandboxed iframe with a restrictive default
  Content Security Policy (`default-src 'none'`; bounded inline scripts, styles, and `data:`/`blob:`
  media only when required by the single-file bundle).
- Route data fetches and state mutations through auditable MCP server `tools/call` messages rather
  than widening `connectDomains` or embedding API keys/tokens inside client code. If an external
  asset domain is strictly unavoidable, declare the minimal exact HTTPS origin list (zero `*`
  wildcards, zero unencrypted origins) and document its owner and purpose.

## Host capabilities and eager persistence

- Inspect `getHostCapabilities()` at initialization before enabling optional host integrations
  (display-mode toggles, clipboard copy, external-link handoff, container resize notifications, or
  host theme variables), providing a clean local UI fallback when any capability is absent.
- Because opaque-origin iframes cannot rely on durable `localStorage`/`IndexedDB` or lifecycle
  teardown hooks (`beforeunload`/`unload` may never fire and in-flight requests abort when a pane
  closes), **persist user edits eagerly** via idempotent server/workspace tool calls and show
  explicit saved vs. unsaved/uncertain state in the UI.
- Keep `authority: false`: an interactive view surfaces state and submits typed requests, but never
  bypasses human review, spend hard-caps (`$0` default), or protected release gates.
