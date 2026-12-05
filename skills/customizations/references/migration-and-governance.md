# Migration, session hygiene, and repository governance

Apply non-destructive, auditable workflows (`authority: false`) when migrating customizations
across agent hosts, managing local conversation records and transcripts, or requesting scoped
version-control permissions.

## Four-step cross-host and workflow migration

Consolidate external host settings (MCP servers, skills, slash prompts, subagent profiles, and
rule files) into **one** reversible user-owned bundle, and upgrade deprecated flat workflow
files (`workflows/*.md` and `workflows.json`) into `skills/<slug>/SKILL.md` directories.
Execute strictly in four phases — **never write before Step 2 confirmation** on cross-host
imports, and **never modify or delete external host source files**:

1. **Discover (bounded & read-only):** Inspect only existing workspace and user config paths;
   skip absent hosts silently. Parse JSON, TOML, or YAML structure for item names and counts
   rather than dumping raw files into context. Diff against active skills, rules, bundles, and
   MCP servers to avoid duplicates.
2. **Confirm the plan:** Show a compact per-source summary (counts + item identifiers), warn if
   workspace-scoped rules or `.mcp.json` entries would apply globally inside a user bundle, and
   include a one-line **non-portable skip ledger** (incompatible hook/permission tool names,
   app-database-locked settings, or missing local binaries). **Never echo secret values** (API
   keys, tokens, passwords, bearer headers) in chat or logs; cite variable or header key names
   only. Confirm a non-colliding kebab-case bundle name without overwriting existing folders.
3. **Write idempotently with overwrite protection:**
   - **Skills & legacy workflows:** Copy portable skill folders (`SKILL.md`, `references/`,
     `scripts/`), ensuring valid two-key frontmatter (`name` matching folder slug + non-empty
     `description`). Convert flat commands, TOML prompts, and legacy workflow `.md` files into
     `skills/<slug>/SKILL.md` (joining nested paths with `-` and replacing `$ARGUMENTS`, `$1`,
     or `{{args}}` with plain task wording). If `<target>/skills/<slug>/SKILL.md` **already
     exists**, never overwrite it; preserve manual edits, archive retired workflow sources as
     `.md.bak` (never delete originals), and prune migrated entries from `workflows.json`.
   - **MCP servers & variables:** Normalize `stdio` (`command`, `args`, `env`, and resolved
     absolute `cwd` — expanding `~`, `$HOME`, or workspace tokens upfront) and Streamable HTTP
     (`url` + `headers`, bridging legacy `/sse` via `stdio` only with approval). Prune redundant
     env passthroughs (`"KEY": "${KEY}"`, `"$KEY"`, `"${env:KEY}"`) so processes inherit OS env
     directly; rewrite embedded placeholders (`Bearer ${TOKEN}`, `${VAR:-default}`) to `${VAR}`
     with declared variable metadata (`name`, `title`, `description`). Prefix clashing names.
   - **Subagents & rules:** Map subagents to subagent-only frontmatter with explicit minimal
     `tools` lists (mapping read/grep/glob, edit, write, shell, and web capabilities to current
     host equivalents; reporting unmapped grants). Normalize rule triggers (`alwaysApply: true`
     -> `always_on`; file patterns -> flattened, brace-expanded `**/...` globs; description-only
     -> `model_decision`; bare -> `manual`), strip host-locked tool prose, and report files
     exceeding rule byte caps instead of silently truncating.
4. **Verify and hand back:** Re-parse written `plugin.json`, `mcp_config.json`, and `SKILL.md`
   frontmatter; confirm `.md.bak` backups exist; list required setup variables or sign-ins
   (bundles with unset variables start disabled); and format paths for the host OS.

## Three-plane session and transcript hygiene

Separate programmatic conversation records across three planes so organization never corrupts
provenance or runtime execution state:

| Plane | Mutability | Canonical fields & rules |
|---|---|---|
| `metadata` | Immutable | `createTime`, `projectId`, `environmentId`, `parentSessionId`, `rootSessionId` |
| `annotations` | Editable | Partial patch `title`, `tags`, `pinned`, `starred`, `archived`, `groupId` |
| `state` | Derived | Auto `summary` fallback, `runState` (`idle`, `running`, `cancelling`), `updateTime` |

- **Subagent vs. session boundary:** Use in-turn subagent primitives for child tasks inside an
  active turn. Reserve top-level session creation for independent or scheduled runs, passing
  explicit `projectId` and `environmentId` instead of relying on ambient server inference.
- **Reversible lifecycle:** Prefer `annotations.archived = true` over permanent deletion unless
  explicitly requested. Never bypass sandbox blocks silently for local session RPCs; report the
  block and ask operator approval when out-of-sandbox execution is required.
- **Compact-first JSONL forensics:** Scan compact `transcript.jsonl` first, grep step or
  delegation markers selectively, and read **only the exact corresponding line** in
  `transcript_full.jsonl` when `truncated_fields` is present. Never confuse retained traces with
  live application observations.

## Resource-scoped repository and provider governance

Enforce least-privilege boundaries (`authority: false`) across `git` and provider CLIs (`gh`):

- **Explicit target & audited CLIs:** Always pass `-R <org>/<repo>` on provider commands and use
  standard CLIs (`git`, `gh`) instead of raw API scripts that bypass credential or policy gates.
- **Orthogonal action-resource matrix (zero arbitrary `*` wildcards):**
  - `contents: read` — repository-wide clone, fetch, and code/commit search (`contents: "*"`).
  - `branch: create | update | delete` — separate new-branch push (`create`), existing-branch
    push/force-push (`update`), and remote ref removal (`delete`), scoped to exact branch names.
  - `issue` / `pr: read | create | update | approve | merge` — separate comment/edit/close
    (`update`) from review approval (`approve`) and integration (`merge`), by exact number.
  - `workflow: dispatch | read` — bind `dispatch` to an exact workflow file path (never a
    display title) **and** explicit `--ref <branch|tag>`; keep `run list/view/watch` as `read`.
- **Reactive minimal-scope requests:** Execute within existing grants first; request elevated
  permission **only after** a deterministic refusal, using the leanest resource tuple (omitting
  empty fields), or stop and report immediately when an operation is unsupported.
