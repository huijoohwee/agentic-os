# Authoring and packaging customizations

Design customizations as small, orthogonal, vendor-neutral assets (`authority: false`). Each
primitive owns one concern so operators can audit, compose, or disable capabilities cleanly.

## Five-primitive orthogonal taxonomy

| Primitive | Layout | Scope & trigger | Keep out |
|---|---|---|---|
| Rules | `AGENTS.md`, `rules/*.md` | Ancestor walk CWD to root; always-on/glob/routed | Long runbooks, secrets |
| Skills | `skills/<slug>/SKILL.md` | Metadata-indexed; body loaded on demand | Always-on rules, `> 8 KB` |
| Bundles | `plugins/<slug>/plugin.json` | Single toggle for one service, artifact, or role | Unrelated feature mixes |
| Hooks | `hooks.json` + scripts | Sync shell gates on session, model, tool, stop | Daemons, infinite loops |
| MCP servers | `mcp_config.json` | Typed tools over `stdio` or Streamable HTTP `/mcp` | Legacy `/sse`, collisions |

## Discovery hierarchy, deduplication, and inline budgets

Hosts discover customizations from the most specific workspace scope outward:

1. **Workspace hierarchy:** Walk from the current working directory up to the repository root,
   collecting directory rules (`AGENTS.md`) and workspace customization roots (`.agents/`).
2. **Declared workspace manifests:** Explicit `skills.json` or `plugins.json` path registries
   committed to version control for shared team directories.
3. **User-global configuration:** Machine-local defaults and user-installed bundles.
4. **Host built-ins:** Default capabilities mounted by the host environment.

Higher-priority entries win naming collisions; check existing inventories before choosing a new
`name` so a duplicate is never dropped silently. Resolve discovered assets by canonical realpath
(rejecting symlink escapes and `..` traversal) so each rule or skill is injected at most once
per turn even when matched through multiple paths.

Enforce strict per-file (e.g., `<= 24 KB`) and aggregate always-on rule budgets. When combined
rules exceed the inline budget, demote lower-priority rules to file-path pointers for on-demand
reading rather than silently truncating text mid-rule.

## Progressive-disclosure skills and declarative manifests

Structure every portable skill under `skills/<slug>/`:

- **`SKILL.md` contract:** Start with strict two-key YAML frontmatter (`name: <slug>` matching
  the directory name, and `description` `<= 1,024` single-line or folded characters stating
  what the skill does, when to activate it, and negative scope). Omit vendor-specific keys
  (`allowed-tools`, `disable-model-invocation`, `metadata`, `icon`).
- **One-hop bounded references:** Keep `SKILL.md` compact (`<= 85–120` lines) and place detailed
  schemas in `references/<topic>.md` (`< 8,192 B` per file, plain `# Title` H1, no frontmatter).
  Link every packaged `.md` file directly from `SKILL.md` via relative paths; never use bare
  `#anchor` links, `..` parent escapes, or orphan `.md` files.
- **Manifest composition (`skills.json` / `plugins.json`):** Register non-default shared folders
  via `entries` (scanned one level deep) and `inherits` (merged in order), with optional
  `include_only` and `exclude` patterns. Resolve `/` as absolute, `~/` in local user configs
  only, and bare paths relative to the repository root.

## Lifecycle hook I/O contracts

Configure hooks as named entries in `hooks.json` (supporting `"enabled": false` and sequential
merging across active bundles). Command handlers read a JSON event payload on `stdin` and write
a JSON decision to `stdout` within a bounded timeout (`10–30 s`), running in the `hooks.json`
directory while reading the agent's workspace path from payload `cwd`:

- **`SessionStart`:** Injects one-time startup `systemMessage` context at session creation.
- **`PreToolUse` (tool-name regex `matcher`):** Returns `decision` (`allow`, `deny`, `ask`, or
  `force_ask`), optional `reason`, scoped `permissionOverrides`, and optional shallow top-level
  argument `overwrite`. Whenever `overwrite` rewrites arguments, surface an explicit notice
  naming the changed keys so the model never reasons from stale original arguments.
- **`PostToolUse` (tool-name regex `matcher`):** Runs post-step checks or sets `overwriteResult`
  to redact sensitive output (`""` blanks output; last matching setter wins).
- **`PreInvocation` / `PostInvocation`:** Injects bounded steps or sets `terminationBehavior`
  (`terminate` paired with a user-visible error, or `force_continue`).
- **`Stop`:** Checks completion when the loop exits (`terminationReason`, `fullyIdle`,
  `continuationActive`). Return `{"decision": "continue", "reason": "..."}` only when work
  remains, and **always check `continuationActive`** (plus error/cancel/budget reasons) to
  prevent infinite continuation loops.

## MCP transport hygiene and single-purpose bundles

Define MCP servers in `mcp_config.json` or `.mcp.json` using two portable transports (detailed
in `references/mcp-plugins.md`):

- **Local `stdio`:** `command`, string-array `args`, minimal `env`, and resolved `cwd`
  (no shell interpolation). Pass `--profile=<subset>` when narrow tool subsets suffice.
- **Stateless Streamable HTTP:** `url` targeting `/mcp` (`POST /mcp`, `405` `Allow: POST, OPTIONS`
  on `GET`/`DELETE`, `/healthz` probe, `Origin`/`Host` guard). Avoid deprecated `/sse`.

Scope each bundle (`plugins/<slug>/plugin.json`, `.claude-plugin/plugin.json`,
`.cursor-plugin/plugin.json`, and `server.json` with kebab-case `name`, concise `description`,
and optional `version`, `displayName`, `author`, `repository`, `disabled`) to **one** external
service, **one** artifact type, or **one** recurring role. Prefix bundled MCP keys (`<bundle>_<server>`)
against global collisions, and warn before moving a standalone user MCP entry into a bundle
because disabling the bundle stops its tools.

Filter preflight bundle inventories (e.g., via `jq` to `name`, install directory segment,
`disabled`, and component names) instead of reading unfiltered dumps that inline `SKILL.md`
bodies. Key management actions on the **install directory name** rather than manifest `name`.
Keep enable/disable overrides in external user state so updates preserve user choices, and
never hand-edit live `0600` daemon state files or call restricted state-mutation RPCs.

## Capability posture and documentation retrieval

Default custom agents and SDK sessions to read-only mode, layering project-scoped file, command,
sandbox, and domain allowlists over global defaults. When consulting live external docs, check
`llms.txt` first and fetch `.md` mirrors (or targeted heading slices) instead of full HTML.
