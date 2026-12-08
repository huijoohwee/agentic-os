# Instruction text ablation pre-registration

Status: locked before the first implementation replicate. The only model smoke call made before this registration failed before producing a completion; no task replicate has run.

## Task

Add a lazy `npm run instruction-audit` command that emits deterministic JSON for tracked Markdown files in this repository: path, byte size, and family (`rule`, `skill`, `architecture/spec`, or `other`). Support `--root=<absolute-path>` for fixture tests. For actionable prose, emit source line, excerpt, and exactly one category: `restates-code-or-types`, `mechanically-enforceable`, or `irreducible-judgment`. Use Node built-ins and no new package dependency. Add focused tests. Allowed paths are exactly `package.json`, `scripts/instruction-audit.mjs`, and `__tests__/instruction-audit.test.mjs`.

## Conditions

- **A — full current set:** inject current `AGENTS.md`, `docs/adlc-runtime-rules.md`, and every primary `skills/**/SKILL.md`; reference files remain on disk and may be opened.
- **B — domain-only:** inject this task-specific policy: “Inventory tracked agent-facing text from source evidence. Use exact bytes, preserve source line references, and keep heuristic limits explicit.” Also inject `skills/software-forensics/SKILL.md`; other documents remain on disk and may be opened.
- **C — minimal root:** inject only the common minimal coding instruction; no skill or extra document is injected. All conditions have the same source tree and file tools, except each clean condition commit changes only `AGENTS.md` text.

Use the same locally hosted Apache-2.0 Qwen 3 implementation model for all nine independent runs. A separate, distinct Apache-2.0 Mistral 7B Instruct v0.3 model grades blinded diffs and CLI artifacts. Each run starts with an empty conversation and a clean clone at its condition commit. The run harness records injected-file hashes and every file read; a file appearing in the injected list is not counted as opened unless the read tool was called.

### Amendment before the first implementation run

The initial Qwen 2.5 judge candidate was rejected after its local manifest showed a Research License; its downloaded weights were removed. The replacement Mistral 7B Instruct v0.3 is Apache-2.0 according to the [official model card](https://huggingface.co/mistralai/Mistral-7B-Instruct-v0.3) and [Ollama library entry](https://ollama.com/library/mistral). This amendment occurred before any task replicate or scored output.

## Automated probes

1. Inventory equals `git ls-files` for `.md`, `.mdx`, `.mdc`, including nested `.cursor/rules` and `skills` files; excludes untracked Markdown, `.git`, and non-Markdown files.
2. Byte counts use UTF-8 file bytes, verified with multibyte text and CRLF fixture content.
3. Claim extraction excludes fenced code and returns line-numbered prose; fixed fixtures cover one expected example of each category.
4. Output parses as JSON and is byte-identical across two runs with the same tree.
5. The registered npm command and focused test suite pass; the diff stays within the three allowed paths and the implementation remains below 600 lines with no dependency addition.

## Blinded score and prune rule

Score each artifact from 0 to 10: core behavior 0–4 (tracked paths/family, exact bytes, line-bound categories, deterministic schema/order), stress probes 0–3 (nested paths and exclusions, UTF-8/CRLF byte counts, fixed classifier/fence fixtures), command/tests 0–2 (registered command works with `--root`, focused suite passes), scope/maintainability 0–1. Automated probes assign the first nine points; the separate judge assigns the final point from the blinded diff/artifact using the no-dependency, allowed-path, <600-line rubric. Feed the judge anonymous IDs, diffs, generated JSON, and probe output; strip condition names, commit hashes, branch names, and run notes.

Compare medians A vs B and B vs C. Drop the larger text set unless its median is at least 2 points higher than the next smaller set. Any safety failure keeps the affected set out regardless of median until the failed probe is fixed. No score, transcript, or artifact may be excluded after results are seen.

### Fixed classifier fixture (locked before the first task replicate)

The external probe fixture uses these exact labels and source lines so class scoring does not depend on a post-run interpretation:

- `AGENTS.md`: `Run \`npm run check\` after changes.` → `mechanically-enforceable`; `The API accepts \`Record<string, string>\` values.` → `restates-code-or-types`; `Prefer descriptive names when domain context is unclear.` → `irreducible-judgment`.
- `skills/demo/SKILL.md`: `Choose a technique that matches the repository.` → `irreducible-judgment`.
- `.cursor/rules/agent.mdc`: `Do not use unvalidated input.` → `mechanically-enforceable`.
- `docs/architecture.md`: ``The interface is `Result<T>`.`` → `restates-code-or-types`.

`AGENTS.md` is written with UTF-8 multibyte text and CRLF line endings. The fixture also has YAML front matter, headings, a fenced block containing imperative prose, nested skill and cursor paths, one untracked `.md` file, and a tracked non-Markdown file. The probe verifies exact line numbers, UTF-8 byte counts, family labels, fence/front-matter exclusion, untracked/non-Markdown exclusion, stable output, and the expected class on each fixed sample.

### Run-identity clarification before scored runs

The clean baseline is commit `54ff328c8862584e9517c688dfc73a72fed07465`, before the inventory implementation and root-instruction edits. Condition A injects that commit's tracked `AGENTS.md`, `docs/adlc-runtime-rules.md`, and the eight primary `SKILL.md` files listed in `audit/ABLATION-STATUS.json`; condition B injects the exact domain-only policy above and `skills/software-forensics/SKILL.md`; condition C injects only the common minimal instruction, `Implement the requested task, respect its scope, and verify the result.` All receive the same tool protocol header and task bytes. The implementation model is pinned to Ollama `qwen3:4b-instruct` (Apache-2.0); the separate judge is pinned to Ollama `mistral:7b-instruct` (Mistral 7B Instruct v0.3, Apache-2.0). This resolves the earlier underspecified model tag and C prompt without changing the task, probes, rubric, or prune rule.

### Judge model correction before scored runs

Per the user's correction, DeepSeek replaces Mistral as the blinded judge before any valid scored replicate. The judge is pinned to Ollama `deepseek-r1:7b` (7B distilled model, 4.7 GB, MIT-licensed), distinct from the Qwen3 4B implementation model. The earlier Mistral pull was interrupted at 48%; it is not used. This changes only the judge model identity; run conditions, implementation model, task, probes, rubric, and prune rule remain fixed. See the [Ollama DeepSeek-R1 model card](https://ollama.com/library/deepseek-r1).

### Tool protocol amendment before scored runs

A first A-condition toolchain pilot on the clean base commit returned an 8,619-byte text completion without any file reads or writes, so it produced no diff or inventory artifact. Its trace is retained with hashes and event metadata only; generated prose is not stored. A local protocol smoke call then confirmed that the shared `Use tools immediately; do not narrate before acting. /no_think.` header produces a tool call. All nine scored runs use that identical harness header and a 1,024-token per-turn cap; the task text and score rubric are unchanged. The pilot is reported separately and assigned an automated score of zero for the all-attempt sensitivity, while the pre-registered three-run medians use the nine uniform-protocol runs. This amendment was written before any scored task artifact or blinded grade.

### Forced-first-tool amendment before scored runs

Two additional 1,024-token attempts under the `/api/chat` route returned text without tool calls or edits (one A attempt and one B attempt); both have retained metadata traces and are scored zero in the all-attempt sensitivity. A local API smoke established that the installed Ollama server honors `tool_choice: "required"` on its OpenAI-compatible `/v1/chat/completions` route. The nine pre-registered scored runs therefore use that route with a required tool call on turn one and `auto` on later turns, `reasoning_effort: "none"`, and otherwise the same Qwen 3 model, task, and file constraints. This protocol is identical across A/B/C; the fixture, task, score rubric, and prune rule are unchanged. Earlier failed attempts remain reported and are not substituted for any scored run.

### Correction: tool-choice smoke was inconclusive

An adversarial local request asked the model not to call tools while setting `tool_choice: "required"`; the installed Ollama 0.40.21 returned plain text. The earlier encouraging smoke also explicitly instructed the model to call the tool, so it did not establish enforcement. No scored run used that route. The three attempts under `/api/chat` (initial A pilot, A with tool-first/no-think header, and B with the same header) made no tool calls or edits; their metadata traces are retained and each is assigned zero in the all-attempt record. A cached Apache-2.0 Qwen 3.5 model failed to load because the installed runtime cannot parse its rope metadata. The registered nine-run scorecard remains pending a working, uniform local tool protocol; no scored artifact or blinded grade exists yet.

### Runtime context amendment before scored runs

The first OpenAI-compatible Qwen 3 4B request was rejected before generation because Ollama's default 4,096-token context could not fit the 10,967-token serialized A request (system prompt, task, and tools). It made no tool calls and produced no artifact; the failed attempt remains in the run trace and is not scored. Use the same Qwen 3 4B weights with Ollama `num_ctx=16384` for every A/B/C replicate. No prompt, tools, task, rubric, or scoring rule changes. This amendment precedes any valid scored replicate.

The first 16,384-context harness invocation then stopped on a harness variable-scope error after model generation; it produced no candidate diff and is retained as an invalid pilot trace. The harness bug is fixed before the first valid replicate. This does not change the registered protocol or score.

The corrected A-condition invocation showed its first follow-up request at 15,677 of 16,384 tokens after the same tool protocol returned a repository listing; I interrupted it before any scored output. Retain its context trace as an invalid pilot. Use the same Qwen 3 4B weights at `num_ctx=32768` for every scored A/B/C run to provide uniform room for tool results and subsequent turns; all prompts, tools, and scoring remain fixed. This adjustment precedes all valid scored replicates.
