---
title: "Deterministic And Agent Workflow Graph Runtime Contract"
graphId: "md:agent-workflow-graph-runtime"
doc_type: "Runtime Contract"
date: "2026-12-05"
lang: "en-US"
schema: "agent-workflow-graph-runtime-contract/v1"
frontmatter_contract: "required"
status: "source-authored-local-contract"
authority: "mixed deterministic and agent workflow graph validation, direct edge output routing, scoped state, and checkpoint continuation"
runtime_scope: "universal zero-dependency ESM workflow graph across Node, Cloudflare Workers, and browsers"
runtime_claim: "Local implementation and test owners are linked below; deployed capability is unverified and is not production-ready"
runtime_owner: "../agent-workflow-graph.js"
runtime_proof: "../../../__tests__/agent-workflow-graph.test.mjs"
publish_policy: "Dev-only until explicit operator approval"
owner: "agentic-os"
load_policy: "on-demand"
---

# Deterministic And Agent Workflow Graph Runtime

This on-demand contract defines the zero-dependency workflow graph runtime in
[`../agent-workflow-graph.js`](../agent-workflow-graph.js) and its local test suite in
[`../../../__tests__/agent-workflow-graph.test.mjs`](../../../__tests__/agent-workflow-graph.test.mjs).
It composes cleanly alongside [agent orchestration](./AGENT-ORCHESTRATION.md),
[agent swarm](./AGENT-SWARM.md), and
[upstream dependency admission](./UPSTREAM-DEPENDENCY-ADMISSION.md) without adding runtime
dependencies or always-loaded system-prompt bytes.

## Contract Summary

- **Schema**: `agent-workflow-graph/v1` (`{ id, entryNodeId, maxSteps, nodes, edges }`).
- **Fail-closed validation**: `validateWorkflowGraph` rejects unknown fields, duplicate node
  identifiers, missing edge targets, invalid `join` barriers (`<2` upstream sources), and
  unbounded cycles (cycles without explicit `maxSteps` or without a conditional/human-review exit).
- **Zero-cost deterministic nodes (`agent: null`)**:
  - `kind: "function"`: executes a deterministic handler at `$0` with zero model calls.
  - `kind: "tool"`: invokes an injected `callTool(toolName, input, context)` callback at `$0`.
  - `kind: "join"`: deterministic fan-in barrier that merges `{ [upstreamId]: output }` only after
    all expected upstream branches complete.
  - `kind: "human-review"`: deterministic `RequestInput` checkpoint pause (`status: "input_required"`).
- **Provider-neutral agent nodes**:
  - `kind: "agent"` requires exact `{ agentId, revision }` and delegates execution to the host's
    injected `runAgent` callback, preserving zero SDK or provider lock-in.

## Edge Routing, Scoped State, Resilience, And Resume

1. **Direct typed edge output**: Each edge `{ from, to, route }` passes normalized JSON `output`
   directly from upstream to downstream nodes without mutating persistent `sessionState`. Missing
   conditional routes fall back to `DEFAULT_ROUTE` (`"$default"`).
2. **Scoped state isolation**: Nodes receive `{ state: { temp, session } }` and may emit
   `stateDelta: { temp, session }`. `temp` is invocation-ephemeral and excluded from checkpoints;
   `session` persists across checkpoints. Any `app` or `user` scope bucket or `app:*` / `user:*`
   key is rejected fail-closed (`workflow_state_scope_forbidden`).
3. **Cancellation, timeout, and side-effect reconciliation**: Each step enforces caller
   `AbortSignal` and per-node `timeoutMs`. Bounded `retry: { maxAttempts, reconcile }` requires
   host `reconcileEffect` proof (`{ status: "absent", quiescent: true }` or `{ status: "applied", output }`)
   before retrying side-effecting steps.
4. **Checkpoint continuation**: `resumeWorkflowGraph` validates `runId` and `resumeToken` against
   either an atomic `claim`/`replace` store (such as `sqlite-store` / `agent-swarm-store`) or a
   key-value `get`/`put` store, continuing downstream without re-executing completed upstream nodes.
