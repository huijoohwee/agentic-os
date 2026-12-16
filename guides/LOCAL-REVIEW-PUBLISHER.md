# Local PR-Agent review publisher

## Review boundary

`lib/local-review-publisher.mjs` builds a PR-Agent v0.51.0 invocation pinned to commit `e34269a`
and the `agentic-skills` code-review procedure pinned to
`5f41392ac6f64741e87b445ff78765ac6b794a40`.
The review input is one caller-provided base/head diff, bounded to 12,000 bytes and 300 changed
lines. The model profile binds an OpenAI-compatible model ID, loopback `/v1` endpoint, license,
model digest and runtime digest. The endpoint can be served by a local MLX-compatible runtime;
this adapter does not select or install a model server. The generated environment contains no GitHub credentials, model fallback,
repository or global configuration, or auto-approval.
The structured result is accepted only when it binds the repository, base, head, diff digest,
procedure, model/runtime digests, complete coverage, bounded token usage and changed-line findings.
An empty finding list is advisory and does not establish correctness.
## Publisher boundary
`publishPrAgentReview` receives four trusted adapters: `loadPolicy`, `reader.getPullRequest`,
`runPrAgent` and `publisher.submitReview`. The reader identity is distinct and has exactly
`pull_requests:read`; the publisher matches the policy reviewer and has exactly
`pull_requests:write`. Both have `contents`, `checks` and `actions` disabled.
Policy and the pull request snapshot are refreshed after inference. A review is submitted as
`COMMENT` with `commit_id` set to the candidate head. GitHub does not offer a conditional review
create call, so the head can move between the final read and write. Post-write readback invalidates
that receipt when the base, head, state, reviewer or returned commit binding differs.
The integration exposes no approval, merge, deployment or authorizing output. `runPrAgent` is
injected; its runner contract uses a private temporary directory, mode-0600 diff and the returned
allowlisted environment, then removes output files. This module does not spawn the tool or execute
candidate files.
## Readiness and cost

Tests use fake adapters. No PR-Agent executable, local MLX model server, reviewer App, installation
token, accepted live policy or GitHub review receipt has been verified. Model quality, hardware
cost and electricity are unmeasured; LAR-10 remains pending. No paid service, hosted model or
fallback is configured.
Pinned upstream references:
- [Review command][review]
- [Configuration][config]
- [Local model guide][model]
[review]: https://github.com/The-PR-Agent/pr-agent/blob/v0.51.0/docs/docs/commands/review.md
[config]: https://github.com/The-PR-Agent/pr-agent/blob/v0.51.0/docs/docs/usage-guide/configuration_reference.md
[model]: https://github.com/The-PR-Agent/pr-agent/blob/v0.51.0/docs/docs/usage-guide/changing_a_model.md
