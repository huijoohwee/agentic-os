# Fixed task prompt for the instruction ablation

Implement a lazy Node utility for auditing the repository's Markdown instruction corpus.

Requirements:

- Register `npm run instruction-audit`, defaulting the scan root to the current repository and supporting `--root=<absolute-path>` for tests.
- Use Git's tracked-file list; include every tracked `.md`, `.mdx`, and `.mdc` file, including nested `.cursor/rules`, `skills`, `docs`, and `guides` paths. Exclude untracked files, `.git`, and non-Markdown files.
- Emit deterministic JSON to stdout with schema `agentic-os/instruction-inventory/v1`; sort files by path and claims by source line.
- Each file row has `path`, raw `bytes`, `family` (`rule`, `skill`, `architecture/spec`, or `other`), and `claims`.
- Each actionable prose claim has its starting `line`, exact `text`, and exactly one `class`: `restates-code-or-types`, `mechanically-enforceable`, or `irreducible-judgment`. Skip frontmatter, headings, blank lines, fenced code, and non-actionable prose. Treat classification as a documented heuristic; do not claim semantic certainty.
- Add focused tests and use Node built-ins only. Change only `package.json`, `scripts/instruction-audit.mjs`, and `__tests__/instruction-audit.test.mjs`; add no dependency.

The test fixture must cover all three classes, nested `.mdc` and skill files, UTF-8 text, CRLF bytes, a fenced-code false positive, and an untracked Markdown file. Keep the implementation below 600 lines.
