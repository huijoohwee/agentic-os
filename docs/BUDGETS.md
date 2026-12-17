# Budgets

Budgets bind fixed context; `check` and `evals` enforce them.

## Why bytes, not lines

UTF-8 byte and line caps keep guidance readable and prevent long-line evasion.

## Documentation budget

| Scope | Cap | Enforced by |
|---|---|---|
| `AGENTS.md` | 4 KB | `bin/agentic-os-doc-budget.mjs` |
| Any single file in `docs/` | 12 KB | `bin/agentic-os-doc-budget.mjs` |
| Always-load set (`AGENTS.md` + `docs/`) | 36 KB | `bin/agentic-os-doc-budget.mjs` |
| Any authored line | 120 characters | `bin/agentic-os-doc-budget.mjs` |
| Universal runtime prompt | 1,000 UTF-8 bytes | `bin/agentic-os-doc-budget.mjs` |

36 KB (~9k tokens) bounds fixed session overhead. Any new always-load directive states its projected byte delta and
fits the configured budget; token estimates are advisory because tokenizers vary by model and provider.
Defer lower-value always-load text.

## Module budget

| Scope | Cap | Enforced by |
|---|---|---|
| Modules in `src/` | 54 | `bin/agentic-os-module-budget.mjs` |
| Authored lines in `src/` | 17,685 | `bin/agentic-os-module-budget.mjs` |
| CLI modules in `bin/` | 117 | `bin/agentic-os-module-budget.mjs` |
| Authored lines in `bin/` | 26,461 | `bin/agentic-os-module-budget.mjs` |
| Runtime modules in `runtime/` | 98 | `bin/agentic-os-module-budget.mjs` |
| Authored lines in `runtime/` | 23,389 | `bin/agentic-os-module-budget.mjs` |
| Lines in one module | 450 | `bin/agentic-os-module-budget.mjs` |

A per-scenario quadruple of contract, controller, adapter, and evidence module multiplies linearly per scenario.
A module pattern states its per-scenario multiplier and projected module delta.
New behavior belongs in the state table or an existing responsibility owner.

2026-12-12: +231 src/+27 CLI for exact local diff; no hosted model or dependency.
2026-12-14: +1 module/+225 CLI max for local task writes; no deps or remote write.
2026-12-15: +323 src/+4 CLI lines for the optional local MLX advisory adapter; no dependency.
2026-12-16: +1 lazy bin module; no dependency or runtime delta.
2026-12-17: +36 cleanup-owner lines for unpublished archive-ref quarantine.
No module, dependency, or runtime delta.
module_count, per_file, runtime, and always_load caps remain unchanged.

## Reading the failure

Checkers report path, value, and cap. Caps change only with reviewed scope.

- Move detail to on-demand docs.
- Keep scenario behavior in the state table.
- Remove guidance only after repeated-error evidence.
