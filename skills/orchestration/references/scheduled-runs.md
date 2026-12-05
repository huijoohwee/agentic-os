# Scheduled background runs

Use scheduled runs to design, permission-calibrate, and govern recurring cron automations or
delayed one-shot timers that execute unattended (`$0` default posture, `authority: false`).
Keep recurring background schedules distinct from in-turn event sleeps (see `peer-coordination`)
and continuous long-lived service daemons. If the current host provides no native scheduler,
produce a portable schedule specification and least-privilege runbook without starting background
processes on your own.

## Delta-only slot-filling workflow

Collect only the parameters missing from the user's request, progressing concisely without
re-asking facts already supplied or machine-derivable from the environment:

1. **Cadence**: hourly, daily, weekly, one-shot timer duration, or custom 5-field cron expression.
2. **Schedule window and jitter**: target hour/minute and day-of-week. Default recurring polls and
   monitors to **jittered execution** to prevent synchronized load spikes; enable exact wall-clock
   firing (`exactTiming: true`) only when the user explicitly requires zero-jitter timing.
3. **Self-contained run prompt**: refine the task into an unambiguous specification naming exact
   inputs, allowed operations, stop/error behavior, and concise output structure.

## IANA timezone pinning and state continuity

- **Pin an explicit IANA timezone**: prefix every local-time 5-field cron expression with
  `CRON_TZ=<Area/Location>` (for example `CRON_TZ=America/New_York 0 9 * * 1-5` or `UTC`). Never
  use ambiguous abbreviations (`PST`, `EST`, `CST`) or fixed numeric offsets (`-05:00`) that drift
  across daylight-saving changes. Detect the host's IANA zone when unstated, preserve an existing
  `CRON_TZ=` or `TZ=` prefix without duplicating it, and state the resolved zone when confirming.
- **Select stateless vs cursor carryover explicitly**:
  - *Stateless fresh session (default)*: each run starts in a clean session with zero memory of
    prior runs; instructions must carry all required paths, filters, and formatting rules.
  - *Stateful continuation or atomic cursor (opt-in)*: when a task compares against earlier runs
    (such as daily deltas), either persist an atomic high-water cursor (`tmp` + rename) keyed by
    deduplicated item IDs or opt into bounded session reuse, ensuring the first run succeeds
    cleanly when prior state is absent.
- **Enforce `concurrency = 1` and idempotency**: never allow overlapping executions of the same
  schedule. Coalesce missed ticks during host sleep, offline windows, or quota pauses into at most
  one catch-up run rather than replaying a backlog storm, and bind `maxIterations` or an explicit
  expiry window whenever supported.

## Foreground dry-run least-privilege calibration

Unattended scheduled runs cannot pause for interactive user prompts: **every unapproved command,
path, tool, or network domain is automatically denied**.

Before finalizing a scheduled automation, offer **one supervised foreground dry run** in the
current session to validate end-to-end behavior and derive minimal, verified permission grants:

1. **Verify real capabilities first**: confirm every required CLI binary, skill path, MCP server,
   and account session actually exists in the current environment. Never guess or invent tool
   identifiers, flags, or unverified endpoints; report missing authentication or setup upfront.
2. **Record exact empirical grants (zero wildcards)**: capture only the least-privilege scopes
   exercised during the verified dry run:
   - *Commands*: exact binary and subcommand prefixes plus explicit target flags (for example
     `gh pr list -R owner/repo`, never wildcard `command(*)`).
   - *Filesystem*: canonical, persistent absolute paths for required reads and writes (never `*`,
     root `/`, bare relative script names, or ephemeral temp/worktree paths and symlinks that may
     be deleted later).
   - *MCP and network*: exact verified `server/tool` pairs and exact target domains/origins (never
     wildcard `mcp(*)` or `url(*)`).
3. **Lock deterministic flags into the run prompt**: fold any exact CLI arguments, non-interactive
   flags, or stable skill references proven during the dry run back into the saved task prompt so
   future unattended runs execute identically within those grants.

## Operator-gated activation and lifecycle safety

- **Stage disabled by default**: write new or updated automation manifests in an inactive/staged
  state (`enabled: false`). Never self-activate a recurring background job, mutate shared live
  daemon state files directly, or invoke restricted enablement RPCs from a subprocess.
- **Clean handoff summary**: report the automation's display name and ID, the `CRON_TZ`-qualified
  schedule, session/cursor mode, `concurrency=1` posture, exact verified grant list, and how the
  operator can review, enable, pause, or cancel it through the host's documented controls.
