# Instruction ablation, protocol v3

Status: locked before run R19. V1 and v2 attempts remain in the scorecard and are not replaced or omitted.

## Reason for v3

V2 runs R10–R15 completed with empty diffs. R16 exceeded Node fetch's default 300-second response-header timeout while Qwen generated a large `write_file` call; only its initial context trace was saved. V3 keeps the exact v2 prompts, model, 32,768-token context, 8,192-token response cap, tools, tasks, clean commits, probes, rubric, and prune rule. It replaces the client transport implementation with Node's built-in HTTP request and a 15-minute inactivity timeout, uniformly for every condition, and persists request errors as results.

## Locked conditions

- Implementation model: local Ollama `qwen3:4b-instruct-32k`, same Apache-2.0 Qwen3 4B weights with `num_ctx=32768`.
- A: baseline commit `54ff328c8862584e9517c688dfc73a72fed07465`; full instructions/skills.
- B: commit `d04af68608c40df27079b4a84c9c881e975015e2`; domain-only instructions.
- C: commit `57357b60b7708e50502633059abf7a87153dbc9c`; minimal instructions.
- Three fresh conversations per condition, clean before each run; shared tools and 24-turn limit; `max_tokens=8192`; Node HTTP client timeout 900,000 ms.
- Run IDs: R19–R21 A, R22–R24 B, R25–R27 C.

## Scoring

Use the unchanged task, automated probes, 0–10 rubric, blinded DeepSeek-R1 7B maintainability judge, and prune rule from `INSTRUCTION-ABLATION-PREREGISTRATION.md`. Report v1, v2, and v3 separately and together as protocol sensitivities. Do not discard any prior attempt, score, trace, or artifact.
