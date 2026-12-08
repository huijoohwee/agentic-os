# Instruction ablation, protocol v2

Status: locked before run R10. This is a separate sensitivity batch; v1 traces, zero scores, and empty diffs remain reportable and are not replaced.

## Reason for v2

All nine v1 attempts ran with the registered 1,024-token response cap. A and B completed without writes; C reached `write_file`, but Ollama returned `invalid tool call arguments: unexpected end of JSON input`. The bounded tool response was too small for the candidate file payload. V2 changes only the shared per-turn response cap to 8,192 tokens so a single tool call can carry the scoped source and test files. The task, rubric, probes, prune rule, tools, model weights, 32,768-token context, and A/B/C texts remain unchanged.

## Locked conditions

- Implementation model: local Ollama `qwen3:4b-instruct-32k`, derived from the same Apache-2.0 Qwen3 4B weights with `num_ctx=32768`.
- A: clean baseline `54ff328c8862584e9517c688dfc73a72fed07465`; inject its AGENTS, runtime rules, and eight primary skills.
- B: clean commit `d04af68608c40df27079b4a84c9c881e975015e2`; domain-only AGENTS plus Software Forensics skill.
- C: clean commit `57357b60b7708e50502633059abf7a87153dbc9c`; minimal AGENTS only.
- Three fresh conversations per condition, each from an empty conversation and clean condition commit. Shared tool protocol, repository visibility, task bytes, and turn limit remain as in v1. Each request has `max_tokens=8192`.
- Run IDs: R10–R12 A, R13–R15 B, R16–R18 C.

## Task, probes, scoring, and decision

Use the exact task and automated probes in `INSTRUCTION-ABLATION-TASK.md` and the rubric in `INSTRUCTION-ABLATION-PREREGISTRATION.md`. Automated probes score 0–9; a separate local DeepSeek-R1 7B judge sees only blinded diffs, generated CLI artifacts, and probe results and scores maintainability 0–1. Use the original prune rule without adjustment: retain a larger text set only when its median is at least 2 points above the next smaller set. Report v1 and v2 separately and together as a protocol sensitivity; do not discard any attempt, trace, score, or artifact.
