# MCP transports, annotations, and plugin manifests

Design MCP servers and multi-host plugin bundles around one deterministic protocol handler
(`authority: false`), explicit safety metadata, and bounded context consumption.

## Explicit ToolAnnotations and schema discipline

Never rely on omitted MCP `ToolAnnotations` defaults (where an omitted `destructiveHint` or
`openWorldHint` is treated by hosts as `true`, creating unnecessary approval prompts on safe
local reads or masking external side effects). Declare all four boolean hints on every tool:

- **`readOnlyHint`:** `true` only when the tool performs zero state, ref, file, or remote writes.
- **`destructiveHint`:** `true` when the tool deletes, overwrites, or irreversibly mutates data;
  `false` for additive or survey-only operations.
- **`idempotentHint`:** `true` when repeating identical arguments produces no additional effect.
- **`openWorldHint`:** `true` when the tool reaches external networks, providers, or mutable
  remote state; `false` for deterministic local file, catalog, or index inspection.

Pair every tool with a closed `inputSchema` (`type: "object"`, `additionalProperties: false`,
bounded string lengths and array counts) and a typed `outputSchema`. Return tool-execution
failures via `isError: true` in the result payload rather than protocol-level JSON-RPC errors;
reserve JSON-RPC errors (`-32700`, `-32600`, `-32601`, `-32602`) for framing, method, and
schema/profile violations.

## Server-side `--profile` subsetting for context economy

Large tool catalogs inflate system-prompt token budgets on every model turn. Support a
server-side `--profile=<subset>` flag (plus an optional environment-variable fallback) across
both `stdio` and Streamable HTTP:

- **`readOnly`:** Exposes only tools with `annotations.readOnlyHint === true`.
- **Domain or stage profiles (e.g., `lifecycle`, `workflow`):** Exposes only the cohesive subset
  needed for one workflow stage while keeping shared discovery (`capabilities`) reachable.
- **`all`:** Exposes the complete registered tool surface when full breadth is required.

Enforce the active profile in both `tools/list` (omitting out-of-profile tools) and `tools/call`
(rejecting disabled tools with `-32602` before spawning any command or handler).

## Dual `stdio` and stateless Streamable HTTP (`/mcp`) parity

Route newline-delimited `stdio` (`--stdio`, default) and Streamable HTTP (`--http`) through the
same request validator and tool dispatcher:

- **Stateless `POST /mcp`:** Accept `application/json` requests up to a strict byte ceiling
  (`<= 256 KiB`, returning `413` on overflow and `415` on non-JSON media types). Return `200`
  JSON-RPC responses for requests carrying `id`, and `202` empty bodies for valid JSON-RPC
  notifications (such as `notifications/initialized` or `notifications/cancelled`).
- **Explicit method surface on `/mcp`:** Return `204` with `Allow: POST, OPTIONS` on
  `OPTIONS /mcp`, and `405` with `Allow: POST, OPTIONS` on `GET /mcp` and `DELETE /mcp` when
  server-push SSE streams and stateful session termination are unused.
- **Health and routing:** Expose `GET /healthz` (`200` JSON with server name, version,
  transport, `stateless: true`, active `profile`, `toolCount`, and `supportedVersions`) and
  return `404` on all other paths. Support bounded `resources/list` and `prompts/list` queries
  alongside `tools/list` and `tools/call`.
- **DNS-rebinding, cross-origin, and loopback guards:** Validate `Host` and `Origin` headers on
  every request (`403` when `Host` is non-loopback or `Origin` is cross-origin or `null`). Stamp
  `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`,
  `Cross-Origin-Resource-Policy: same-origin`, and enforced `Content-Security-Policy`
  (`default-src 'none'; frame-ancestors 'none'`). When remote deployment is disallowed, bind
  exclusively to loopback (`127.0.0.1`, `::1`, or `localhost` verified to resolve only to
  loopback) and refuse `0.0.0.0`, `::`, or external interfaces at startup.

## Multi-host plugin and registry manifests

Publish one canonical skill and MCP layout consumed cleanly by registries and multiple agent
hosts without duplicating `SKILL.md` files or embedding secrets:

- **`server.json` (MCP Registry manifest):** Declare reverse-DNS `name`, `description`,
  `version`, `repository`, loopback `remotes` (`type: "streamable-http"`), and `_meta` publisher
  metadata documenting zero-credential operation vs optional key unlocks. Add `packages` only after
  publishing under a registry name you control: hosts install whatever that name resolves to. Check
  the owner first (`npm view <name>`). An npm entry sets `registryType: "npm"`,
  `transport: { type: "stdio" }`, `packageArguments` for `--stdio`, `--http`, `--host`, `--port` and
  `--profile`, and optional `environmentVariables` with `isRequired: false`.
- **`plugins/<slug>/plugin.json`:** Neutral bundle manifest indexing packaged `skills`, MCP
  entrypoints, and single-domain metadata.
- **`.claude-plugin/plugin.json` and `.cursor-plugin/plugin.json`:** Host-specific plugin
  wrappers pointing directly to `"skills": "./skills"`. An installed server starts in the user's
  folder, so a relative script path fails there. In `.claude-plugin/plugin.json`, write
  `mcpServers` inline with `${CLAUDE_PLUGIN_ROOT}/` before the script path. Reuse the server name
  from `.mcp.json`, so that this entry replaces it.
- **`.mcp.json`:** Workspace MCP server map invoking the local binary with argument arrays
  (`"--stdio"`, optional `"--profile=readOnly"`) and zero hardcoded machine paths or tokens.
