# Browser document capability

For an existing host-rendered schema or status read-model, use the
[structured document](structured-document.md) reference; for tool-paired `ui://` iframes, use the
[MCP App view](mcp-app.md) reference. For a portable browser artifact, write a self-contained HTML
file in the authorized output location and report its exact path. Never alter an application stack
or deploy a web service merely to present an analysis.

## Inline (`<= 450px`) vs. standalone (`> 450px`) placement

Match layout density and container geometry to the host surface:

- **Inline widget (`<= 450px` tall)**: keep one primary chart, diagram, or simulation and at most
  one compact control row. Use a flush body (`margin: 0; background: transparent`), omit redundant
  outer card borders when framed by the host, forbid nested vertical scrollbars
  (`overflow-y: auto`), and never use viewport-relative heights (`100vh`, `h-screen`) that collapse
  or trigger resize loops inside auto-height host containers.
- **Standalone or side-panel view (`> 450px`)**: use for multi-section dashboards, filterable or
  sortable tables, timelines, and multi-parameter explorers opened in a dedicated tab or side pane.

## Self-contained offline execution and CSP

Use platform HTML, CSS, SVG, and JavaScript with bounded embedded data (`< 500 kB` per chunk; keep
data-driven view shells `< 48 kB`). The file must open offline with zero package installs, external
CDN scripts or stylesheets, remote fonts, analytics beacons, or unapproved network fetches. Keep a
single enforced Content Security Policy (`Content-Security-Policy` header or `<meta>`, never both).
When live product data is explicitly in scope, preserve its existing authentication and data owner,
and stamp any exported snapshot with its observation UTC.

Insert untrusted or source-derived strings as text (`textContent`), never executable HTML. Validate
numeric and filter controls, render invalid or missing inputs explicitly (`missing` stays unknown,
never `0`), keep calculations deterministic, and state currency alongside period so recurring and
one-time figures are never summed into an unlabeled total.

## Semantic CSS tokens and live theme redraw

Bind colors and typography to semantic CSS custom properties supplied by the host or shared design
profile, providing `light-dark()` or `prefers-color-scheme` fallbacks for standalone offline opens:

- Surfaces & ink: `--background`, `--card`, `--foreground`, `--muted-foreground`, `--border`,
  `--accent`.
- Data series: `--chart-1` through `--chart-6`, paired with patterns, direct labels, or markers so
  series remain distinguishable without color alone.

Never hardcode light-only or dark-only hex backgrounds or unreadable low-contrast text. When drawing
onto `<canvas>` or computing dynamic SVG strokes, read resolved custom properties via
`getComputedStyle(document.documentElement)` at render time and attach listeners to both
`matchMedia('(prefers-color-scheme: dark)')` and root class/attribute `MutationObserver` changes so
visuals redraw live when the user toggles themes.

## Mobile-first `360px` floor and verification

Design from a `360px` narrow viewport upward:

- Set `min-width: 0` (`min-w-0`) on flex and CSS grid children so labels and charts wrap or scale
  instead of overflowing horizontally.
- Keep body copy, axis ticks, legends, and SVG node labels at `>= 12px` (`0.75rem` minimum).
- Collapse secondary filter rows behind disclosure controls on narrow viewports, and replace cramped
  multi-pane layouts with stacked cards, a bottom/side sheet, or an explicit back-button detail view.

Open the rendered file in an available browser preview and exercise `360px` mobile and wide desktop
widths, light and dark themes, keyboard navigation, control updates, and invalid-input states. When
offline capability is claimed, reload with network disabled if supported; if only static source
inspection was possible, report live rendering and offline behavior as unverified. Browser preview
grants no deployment, payment, publication, customer-data download, or service-creation authority.
