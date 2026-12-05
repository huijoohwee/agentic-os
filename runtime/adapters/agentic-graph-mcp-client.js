import {
  isSkillEvolutionOperation,
  skillEvolutionResultValidationFields,
} from "./skill-evolution-result.js";
import {
  createAgenticGraphClient,
  AGENTIC_GRAPH_DEFAULT_PARSER_PROFILE,
  AGENTIC_GRAPH_MCP_TOOLS,
  AgenticGraphMcpError,
} from "./agentic-graph-mcp-contract.js";
import { verifyProviderCostBeforeCall } from "./autonomous-runtime-config.js";

export {
  createAgenticGraphClient,
  AGENTIC_GRAPH_DEFAULT_PARSER_PROFILE,
  AGENTIC_GRAPH_MCP_TOOLS,
  AgenticGraphMcpError,
  validateAgenticGraphIngestResult,
  validateAgenticGraphParserResult,
  validateAgenticGraphReadResult,
  validateAgenticGraphRequest,
} from "./agentic-graph-mcp-contract.js";

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = Object.freeze([
  "2026-07-28",
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
]);
const MCP_PROTOCOL_FALLBACK_ORDER = Object.freeze(["2026-07-28", "2025-11-25", "2024-11-05"]);

function isProtocolVersionMismatch(status, rpc, bodyText) {
  if (isPlainObject(rpc?.error)) {
    const code = rpc.error.code;
    const message = String(rpc.error.message ?? "");
    const data = isPlainObject(rpc.error.data) ? rpc.error.data : null;
    if (code === -32022) return true;
    if (/protocol\s*version|unsupported.*version|version.*not\s*supported/iu.test(message)) return true;
    if ((code === -32602 || code === -32600) && data
      && (typeof data.protocolVersion === "string" || Array.isArray(data.supported) || Array.isArray(data.supportedVersions))) {
      return true;
    }
  }
  return status === 400 && /protocol\s*version|unsupported.*version/iu.test(String(bodyText ?? ""));
}

function selectPreferredSupportedVersion(rpc, triedVersions) {
  const data = isPlainObject(rpc?.error?.data) ? rpc.error.data : null;
  if (!data) return null;
  const advertised = [
    ...(Array.isArray(data.supported) ? data.supported : []),
    ...(Array.isArray(data.supportedVersions) ? data.supportedVersions : []),
    ...(typeof data.protocolVersion === "string" ? [data.protocolVersion] : []),
  ];
  for (const candidate of SUPPORTED_MCP_PROTOCOL_VERSIONS) {
    if (!triedVersions.has(candidate) && advertised.includes(candidate)) return candidate;
  }
  return null;
}

// Every MCP request requires fresh provider-owned zero-cost evidence.

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const MONEY_BUDGET_FIELD = /(?:budget|spend|cost).*(?:usd|dollar)|(?:usd|dollar).*(?:budget|spend|cost)/u;
function snapshotZeroCostArguments(value) {
  return JSON.parse(JSON.stringify(value, (key, entry) => {
    const normalizedKey = key.toLowerCase().replace(/[-_]/gu, "");
    if (key && MONEY_BUDGET_FIELD.test(normalizedKey) && entry !== 0)
      throw new AgenticGraphMcpError("MCP budget must be numeric USD 0", { code: "mcp_nonzero_budget" });
    return entry;
  }));
}

/** Fail closed when a Skill Evolution MCP reply is incomplete or unsafe. */
export function validateSkillEvolutionResult(value, { expectedOperation } = {}) {
  const fields = skillEvolutionResultValidationFields(value, { expectedOperation });
  if (fields.length > 0) {
    throw new AgenticGraphMcpError("invalid Skill Evolution result", {
      code: "mcp_skill_evolution_result_invalid",
      data: { fields },
    });
  }
  return value;
}

function normalizeExecutionMetadata(value) {
  if (value === undefined) return undefined;
  const keys = ["schema", "receiptId", "idempotencyKey", "requestDigest"];
  if (!isPlainObject(value)
    || Object.keys(value).sort().join("\0") !== [...keys].sort().join("\0")
    || value.schema !== "function-execution-receipt/v1"
    || keys.slice(1).some((key) => typeof value[key] !== "string" || !value[key].trim())) {
    throw new AgenticGraphMcpError(
      "invalid function execution metadata",
      { code: "mcp_execution_metadata_invalid" },
    );
  }
  return Object.freeze(Object.fromEntries(keys.map((key) => [key, value[key].trim()])));
}

/** Parse a JSON or SSE MCP Streamable HTTP reply. */
export function parseMcpReply(bodyText, contentType = "") {
  const text = typeof bodyText === "string" ? bodyText : "";
  const ct = String(contentType).toLowerCase();

  if (ct.includes("text/event-stream") || /^\s*event:|^\s*data:/m.test(text)) {
    const frames = [];
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*data:\s?(.*)$/.exec(line);
      if (match && match[1].trim() && match[1].trim() !== "[DONE]") {
        frames.push(match[1].trim());
      }
    }
    for (let index = frames.length - 1; index >= 0; index -= 1) {
      try {
        return JSON.parse(frames[index]);
      } catch {
        // Continue to the previous data frame.
      }
    }
    throw new AgenticGraphMcpError(
      "no parseable SSE data frame in MCP reply",
      { code: "mcp_parse_error" },
    );
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new AgenticGraphMcpError(
      "MCP reply was not valid JSON",
      { code: "mcp_parse_error" },
    );
  }
}

/** Extract structured tool content from a JSON-RPC response. */
export function extractToolResult(rpc) {
  if (!isPlainObject(rpc)) {
    throw new AgenticGraphMcpError("empty MCP response", { code: "mcp_empty" });
  }
  if (rpc.error) {
    const error = rpc.error;
    throw new AgenticGraphMcpError(error.message || "agentic-graph MCP returned an error", {
      code: "mcp_rpc_error",
      data: error.data,
    });
  }
  const result = rpc.result;
  if (!isPlainObject(result)) return result;
  if (isPlainObject(result.structuredContent)) return result.structuredContent;
  if (Array.isArray(result.content)) {
    for (const block of result.content) {
      if (isPlainObject(block) && block.type === "text" && typeof block.text === "string") {
        try {
          return JSON.parse(block.text);
        } catch {
          return { text: block.text };
        }
      }
    }
  }
  return result;
}

/** Create an endpoint-bound MCP client with a provider-side zero-cost verifier. */
export function createAgenticGraphMcpClient({ endpoint, fetchImpl, authToken, verifyProviderCostEvidence } = {}) {
  if (typeof endpoint !== "string" || !endpoint.trim()) {
    throw new AgenticGraphMcpError(
      "agentic-graph MCP endpoint is required",
      { code: "mcp_no_endpoint" },
    );
  }
  const url = endpoint.trim();
  const doFetch = fetchImpl || (typeof globalThis.fetch === "function" ? (request) => globalThis.fetch(request.url,
    { method: request.method, headers: request.headers, body: JSON.stringify(request.body), redirect: "error" }) : null);
  if (!doFetch) {
    throw new AgenticGraphMcpError(
      "no fetch transport available",
      { code: "mcp_no_transport" },
    );
  }

  let nextId = 1;
  let mcpSessionId = null;
  let negotiatedProtocolVersion = null;

  const resource = new URL(url).origin;
  const fetchWithCostEvidence = (request) => verifyProviderCostBeforeCall({ provider: "remote-mcp",
    effect: "mcp-request", resource, request: { url, method: request.method, body: request.body },
    verifyProviderCostEvidence }).then(() => doFetch(request));

  async function ensureSession({ bearer } = {}) {
    if (mcpSessionId) return mcpSessionId;
    const headers = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    };
    const token = bearer || authToken;
    if (token) headers.authorization = `Bearer ${token}`;
    const queue = [...MCP_PROTOCOL_FALLBACK_ORDER];
    const tried = new Set();
    let lastError = null;
    while (queue.length > 0) {
      const candidateVersion = queue.shift();
      if (tried.has(candidateVersion)) continue;
      tried.add(candidateVersion);
      const rpcRequest = {
        jsonrpc: "2.0",
        id: nextId++,
        method: "initialize",
        params: {
          protocolVersion: candidateVersion,
          capabilities: {},
          clientInfo: { name: "agentic-canvas-os", version: "0.1.0" },
        },
      };
      const response = await fetchWithCostEvidence({ url, method: "POST", headers, body: rpcRequest });
      const status = typeof response.status === "number" ? response.status : 0;
      const getHeader = (name) => {
        const lower = name.toLowerCase();
        if (response.headers && typeof response.headers.get === "function") {
          return response.headers.get(lower) || response.headers.get(name);
        }
        return (response.headers && (response.headers[lower] || response.headers[name])) || "";
      };
      const bodyText = typeof response.text === "function"
        ? await response.text()
        : typeof response.body === "string" ? response.body : "";
      let rpc = null;
      if (bodyText && bodyText.trim()) {
        try { rpc = parseMcpReply(bodyText, getHeader("content-type")); } catch { rpc = null; }
      }
      if ((status < 200 || status >= 300) || isPlainObject(rpc?.error)) {
        if (isProtocolVersionMismatch(status, rpc, bodyText)) {
          const hinted = selectPreferredSupportedVersion(rpc, tried);
          if (hinted && !queue.includes(hinted)) queue.unshift(hinted);
          lastError = new AgenticGraphMcpError(
            rpc?.error?.message || `MCP server rejected protocolVersion ${candidateVersion}`,
            { code: "mcp_protocol_version_unsupported", ...(status ? { status } : {}), data: rpc?.error?.data },
          );
          continue;
        }
        if (status < 200 || status >= 300) {
          throw new AgenticGraphMcpError(`agentic-graph MCP init responded ${status}`, { code: "mcp_http_error", status });
        }
        throw new AgenticGraphMcpError(rpc.error.message || "agentic-graph MCP init returned an error", {
          code: "mcp_rpc_error",
          data: rpc.error.data,
        });
      }
      const serverVersion = isPlainObject(rpc?.result) && typeof rpc.result.protocolVersion === "string"
        ? rpc.result.protocolVersion.trim()
        : candidateVersion;
      if (!SUPPORTED_MCP_PROTOCOL_VERSIONS.includes(serverVersion)) {
        throw new AgenticGraphMcpError(`unsupported MCP protocol version: ${serverVersion}`, {
          code: "mcp_protocol_version_unsupported",
          data: { protocolVersion: serverVersion, supported: SUPPORTED_MCP_PROTOCOL_VERSIONS },
        });
      }
      const sessionId = getHeader("mcp-session-id");
      if (!sessionId) {
        throw new AgenticGraphMcpError("agentic-graph MCP init missing mcp-session-id", { code: "mcp_protocol_error" });
      }
      mcpSessionId = sessionId;
      negotiatedProtocolVersion = serverVersion;
      return mcpSessionId;
    }
    throw lastError || new AgenticGraphMcpError("no mutually supported MCP protocol version", {
      code: "mcp_protocol_version_unsupported",
    });
  }

  async function callTool(toolName, args = {}, { bearer, execution } = {}) {
    const safeArgs = snapshotZeroCostArguments(args);
    const sessionId = await ensureSession({ bearer });
    const executionMetadata = normalizeExecutionMetadata(execution);
    const headers = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-session-id": sessionId,
    };
    const token = bearer || authToken;
    if (token) headers.authorization = `Bearer ${token}`;
    if (executionMetadata) headers["idempotency-key"] = executionMetadata.idempotencyKey;
    const rpcRequest = {
      jsonrpc: "2.0",
      id: nextId++,
      method: "tools/call",
      params: {
        name: toolName,
        arguments: safeArgs,
        ...(executionMetadata
          ? { _meta: { "io.agentic-canvas-os/execution": executionMetadata } }
          : {}),
      },
    };
    const response = await fetchWithCostEvidence({
      url,
      method: "POST",
      headers,
      body: rpcRequest,
    });
    const status = typeof response.status === "number" ? response.status : 0;
    const getHeader = (name) => (
      response.headers && typeof response.headers.get === "function"
        ? response.headers.get(name)
        : (response.headers && response.headers[name]) || ""
    );
    const bodyText = typeof response.text === "function"
      ? await response.text()
      : typeof response.body === "string" ? response.body : "";
    if (status < 200 || status >= 300) {
      throw new AgenticGraphMcpError(
        `agentic-graph MCP responded ${status}`,
        { code: "mcp_http_error", status },
      );
    }
    return extractToolResult(parseMcpReply(bodyText, getHeader("content-type")));
  }

  function localAgenticGraphCall(toolName, args, opts) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      parsed = null;
    }
    const hostname = parsed?.hostname?.toLowerCase() || "";
    const loopback = hostname === "localhost"
      || hostname === "::1"
      || hostname === "[::1]"
      || /^127(?:\.[0-9]{1,3}){3}$/u.test(hostname);
    if (!loopback) {
      throw new AgenticGraphMcpError(
        "agentic graph calls require a local MCP endpoint",
        { code: "mcp_agentic_graph_local_transport_required" },
      );
    }
    return callTool(toolName, args, opts);
  }

  const agenticGraph = createAgenticGraphClient({
    callTool: localAgenticGraphCall,
  });
  return {
    endpoint: url,
    get protocolVersion() { return negotiatedProtocolVersion; },
    callTool,
    runVideoRemix(input, opts) {
      return callTool("agentic-graph.video_remix.run", input, opts);
    },
    invokeDocsGrammar(input, opts) {
      return callTool("agentic-graph.agentic_canvas_os.docs.invoke", input, opts);
    },
    ...agenticGraph,
    async evolveSkill(input, opts) {
      const expectedOperation = input?.operation;
      if (!isSkillEvolutionOperation(expectedOperation)) {
        throw new AgenticGraphMcpError("invalid Skill Evolution request operation", {
          code: "mcp_skill_evolution_request_invalid",
          data: { fields: ["operation"] },
        });
      }
      const result = await callTool("agentic-graph.skill.evolve", input, opts);
      return validateSkillEvolutionResult(result, { expectedOperation });
    },
  };
}
