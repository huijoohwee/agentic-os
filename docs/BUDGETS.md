# Budgets

Budgets bound fixed session context cost before product work starts. `npm run check` and `npm run evals` enforce them.

## Why bytes, not lines

Line caps alone are gamed with overlong lines. Tokens track UTF-8 bytes, so budgets cap bytes plus per-line characters
for readable diffs and reviews.

## Documentation budget

| Scope | Cap | Enforced by |
|---|---|---|
| `AGENTS.md` | 4 KB | `bin/agentic-os-doc-budget.mjs` |
| Any single file in `docs/` | 12 KB | `bin/agentic-os-doc-budget.mjs` |
| Always-load set (`AGENTS.md` + `docs/`) | 36 KB | `bin/agentic-os-doc-budget.mjs` |
| Any authored line | 120 characters | `bin/agentic-os-doc-budget.mjs` |
| Universal runtime prompt | 1,000 UTF-8 bytes | `bin/agentic-os-doc-budget.mjs` |

36 KB (~9k tokens) bounds fixed session overhead instead of spending context on per-scenario prose. Any directive
adding always-load guidance states its projected byte delta and fits the configured budget; otherwise replace
lower-value text or lazy-load it. Code-point count is secondary; token estimates are advisory because tokenizers vary by
model and provider.

## Module budget

| Scope | Cap | Enforced by |
|---|---|---|
| Modules in `src/` | 54 | `bin/agentic-os-module-budget.mjs` |
| Authored lines in `src/` | 17,362 | `bin/agentic-os-module-budget.mjs` |
| CLI modules in `bin/` | 115 | `bin/agentic-os-module-budget.mjs` |
| Authored lines in `bin/` | 26,059 | `bin/agentic-os-module-budget.mjs` |
| Runtime modules in `runtime/` | 98 | `bin/agentic-os-module-budget.mjs` |
| Authored lines in `runtime/` | 23,389 | `bin/agentic-os-module-budget.mjs` |
| Lines in one module | 450 | `bin/agentic-os-module-budget.mjs` |

A per-scenario quadruple of contract, controller, adapter, and evidence module multiplies linearly per scenario.
A module pattern states its per-scenario multiplier and projected module delta.
New behavior stays in its owner; the bin cap includes 36 lines for the offline, revision-pinned board snapshot.

2026-12-12: +231 `src/` lines and +27 CLI lines allow one local exact-diff reviewer.
It uses preinstalled local Ollama; no npm package or hosted provider is added.

## Reading the failure

Both checkers print the offending path, measured value, and cap. Caps change only with reviewed scope.

- move detail out of the always-load set into an on-demand document;
- collapse a scenario module into a row in the lane state table;
- delete guidance without repeated-error evidence.
