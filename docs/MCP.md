<!-- readiness-proof kind=contract evidence=__tests__/mcp-server.test.mjs -->

# MCP server

`agentic-os-mcp` is contract-ready: zero dependencies, modern `2026-07-28` (`params._meta`,
`server/discover`) and legacy `2025-11-25` (`initialize`) over NDJSON `--stdio` (default) or
loopback-only stateless Streamable HTTP (`--http`, `--host`, `--port`).

HTTP binds only `127.0.0.1`, `::1`, or `localhost` (`deploymentAllowed: false`), enforces
`Host`/`Origin` guards (`403`) and `<= 256 KiB` bodies (`413`), serves `POST /mcp` (`202` notices),
returns `405` (`Allow: POST, OPTIONS`) on `GET`/`DELETE /mcp`, and `200` `GET /healthz`.

`--profile=<readOnly|lifecycle|workflow|all>` (`AGENTIC_OS_MCP_PROFILE`) subsets `tools/list` and
`tools/call`; tools stamp explicit `ToolAnnotations`; `resources/list` + `prompts/list`
stay bounded. Manifests ship in `server.json`, `plugins/agentic-os/plugin.json`,
`.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, and `.mcp.json`;
see [MCP plugins](../skills/customizations/SKILL.md).

Tools invoke the CLI via argument arrays, no shell: `doctor` and `status` inspect
drift; `checks` maps `{ "input": "./checks.json" }` to `observe --checks` without fetching or
running suites ([bindings](../README.md#shared-check-discovery)); `reap` omits `--apply`;
`lane` validates `npm run lane` scope; `run.*` shares [invocation](INVOCATION.md) schemas and caps.
Nonzero exits set `isError: true`; cancellation and EOF abort non-effectful groups.
