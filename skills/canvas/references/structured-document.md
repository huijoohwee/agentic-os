# Structured document and read-model capability

Use this reference when the user supplies an existing document, widget, diagram, or dashboard
format whose source schema and renderer belong to the current environment, or when projecting
workflow/event logs into a deterministic status overview. Inspect the existing artifact and accepted
schema before editing. Preserve source identifiers, metadata, links, units, and user-authored prose
outside generated regions; modify only the authorized task scope.

Discover supported formats, operations, storage paths, and validation hooks from the environment's
documented interface. Never invent file extensions, widget tags, tool names, or schema fields. When
a format has a documented schema or SDK, consult its current public contract rather than copying
external implementations into a skill.

## Deterministic `$0` status and overview projections

When presenting multi-step, workflow, or multi-agent status in an overview pane or structured
dashboard, project state deterministically from source records with `$0` model spend — never run an
always-on LLM narrator that wakes on every log post to summarize progress:

- **Static plan + append-only event log**: keep goal and task structure in a small static plan
  record (`goal`, task ownership, outcome-grouped threads, zero mutable status fields) and derive
  live execution state from sequence-numbered (`seq`) log events and worker/run states.
- **Outcome-grouped bounded read-model (`< 64 kB` JSON)**: organize views by user-meaningful
  outcomes rather than raw per-worker chatter. Expose countable `{ done, total }` progress and a
  ranked `attention` queue (`decision > failure > review > stuck > resource-limit > error > info`).
- **Terse, provenance-bound claims**: keep card titles to `2–6` words and detail lines `<= 10`
  words without filler. Every status, completion, or verification claim must cite its exact sequence
  number (`as_of_seq` / `#seq`) or source digest; omit unbacked claims instead of inferring passes.
- **Atomic writes and offset recovery**: write snapshot files atomically (temporary file + rename)
  and persist `as_of_seq` so interrupted sessions resume from the exact unread sequence without
  patch-reducer drift or separate global layout sidecars.

## Contextual auxiliary panel routing (`authority: false`)

Keep authoring, rendering, panel chrome, and executable actions with their existing owners. When
an auxiliary host panel or view is already installed, enabled, and directly relevant to the user's
active task, surface at most one contextual open/focus shortcut:

- Verify panel availability from documented host metadata first; never guess panel IDs or emit
  shortcuts for disabled or unrelated surfaces.
- Bind panel chrome to shared semantic control roles (`search`, `pin`, `apply`, `reset`,
  `minimize`, `restore`, `close`) without local icon, label, or CSS token overrides.
- Do not repeat a panel shortcut once shown or dismissed in the same workflow. Describing or
  opening a panel view conveys `authority: false` and grants no mutation, approval, or deploy right.

## Validation and export

Validate edited structured sources with the environment's schema/parser checks and inspect rendered
narrow (`360px`) and wide layouts across light and dark themes where supported. Report source-only
validation explicitly when live rendering cannot be exercised. Exported snapshots retain source
identity, revision, and observation time without credentials or private identifiers, and never
silently replace a missing requested renderer with a different application stack.
