# Instruction ablation results

The locked v1 task was the same repository utility implementation in three clean checkouts whose only tracked difference was `AGENTS.md`. The local implementation model was Qwen3 4B. A separate local DeepSeek-R1 7B judge saw anonymous diffs, artifacts, and probe summaries only.

## Preregistered scorecard

| Condition | Injected system bytes | Median time | Median turns | Files tool-opened per run | Score median |
| --- | ---: | ---: | ---: | ---: | ---: |
| A — full instructions and skills | 48,461 B | 186,837 ms | 24 | 12 | 0/10 |
| B — domain-only | 8,333 B | 165,315 ms | 13 | 6 | 0/10 |
| C — minimal root | 158 B | 109,844 ms | 14 | 8 | 0/10 |

All nine v1 diffs were empty. Each automated probe result was 0/9 and DeepSeek assigned 0/1 maintainability to all nine blinded cases. Thus the preregistered medians tie at zero. Under the locked rule, A fails to beat B by 2 points and B fails to beat C by 2 points; the larger sets are pruned from the default context for this task.

This is a context-budget decision, not evidence that C can complete the task. No condition produced an implementation. A repeatedly read unrelated Canvas, Customization, and ESP-IDF references; B repeatedly read the forensics skill and validation/integration guides. C reached a write call, but the local runtime rejected its tool-call JSON at the 1,024-token response cap.

## Protocol sensitivities

V2 increased the shared response cap to 8,192 tokens. A and B again completed three runs each with empty diffs. C run R16 hit Node fetch's 300-second header timeout before the tool handler ran; R17/R18 were not run.

V3 retained the same model, prompts, tools, cap and context, and applied a 15-minute Node HTTP timeout uniformly. A and B again completed three runs each without edits. C run R25 still ended after 490,417 ms with invalid `write_file` tool-call JSON. R26/R27 were stopped because the same output failure had already repeated in v1–v3. These sensitivity attempts are retained and listed separately; they do not replace the complete v1 scorecard.

## Opened-file audit

The harness distinguishes files injected into the system prompt from files actually read through `read_file`. In v1, 23 unique tracked Markdown files were tool-opened; 125 of the 148 inventoried files were never tool-opened. `package.json` and every test file were unopened in all three conditions.

Files actually tool-opened by condition:

- A: `skills/canvas/SKILL.md` and four Canvas references; `skills/customizations/SKILL.md` and three references; `skills/esp-idf/SKILL.md` and two references.
- B: `skills/software-forensics/SKILL.md`, two references, `guides/INTEGRATION-METHODS.md`, `guides/VALIDATION-ECONOMY.md`, and `guides/VALIDATION-ECONOMY-EXECUTION.md`.
- C: `docs/BUDGETS.md`, `guides/AUTHORING-POSTURE.md`, and the Canvas, Customizations, Orchestration, Software Forensics, Trading, and Web App skill files.

Injected but never tool-opened in v1: A did not tool-open `AGENTS.md`, `docs/adlc-runtime-rules.md`, or the Lifecycle, Orchestration, Software Forensics, Trading, and Web App primary skills. B did not tool-open `AGENTS.md`; C did not tool-open `AGENTS.md`. Full per-run hashes, read events, all 125 unopened paths, and the protocol-failure traces are in [`INSTRUCTION-ABLATION-RUNS.json`](INSTRUCTION-ABLATION-RUNS.json) and [`ablation-traces/`](ablation-traces/).

## Corpus inventory

[`INSTRUCTION-CORPUS-INVENTORY.json`](INSTRUCTION-CORPUS-INVENTORY.json) lists 148 tracked Markdown files (2,166,832 source bytes) and 2,749 line-addressed heuristic claims: 1,690 mechanically enforceable, 754 code/type restatements, and 305 judgment calls. The compact inventory stores path/line/category references instead of duplicating full claim text; each category remains a heuristic, not semantic certainty.

## Implementation and checks

The END entry point now requires the caller to pass `--ref=<lane> --stopped`; `npm run end` no longer silently supplies the stopped-writer acknowledgement. `--timings` is accepted only with `--apply` and writes diagnostic stage metrics to stderr, outside receipts. Root [`AGENTS.md`](../AGENTS.md) is reduced to the runtime/workflow pointer and the scope/authority judgment. The PRD source now points to `/Users/huijoohwee/Documents/GitHub/agentic-os/docs/adlc-runtime-rules.md`; the absent `docs/adlc-guidelines.md` reference was removed from active docs.

Verification passed: focused inventory/evidence-doc and test-impact suites (26 tests), runtime-budget suite (16 tests), `npm run docs:check`, `npm run modules:check`, `npm run evals`, `git diff --check`, and byte-identical regeneration of the compact inventory (100,004 B).

No related consumer repositories were changed because they pin the released core revision; no merge, publish, deploy, cleanup, or END provider effects were run. Update consumer pins after the core diff is reviewed and released.
