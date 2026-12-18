---
title: Local source review
doc_type: guide
owner: agentic-os
load_policy: on-demand
---

# Local source review

`npm run review:local` requests one local advisory pass over an exact Git diff. It loads the
digest-pinned `agentic-skills` code-review procedure on demand. The procedure owns review semantics;
this host checks the request, validates its structured result, and reports local origin. The result
cannot satisfy an independent review, approval, END, merge, or deployment gate.

## Prepare a local profile

Review never downloads packages or weights. Obtain a FOSS model from the exact Hugging Face repository
named in the profile, and prepare an isolated MLX-VLM environment through an explicitly managed setup
process. Pin immutable source commits, verify licenses and digests, then make the artifact and runtime
directories read-only. Model and runtime trees must contain regular files only: no symbolic links,
hard links, writable files, or writable directories. The profile lives outside Git and is not copied
into review output.

The profile is canonical, two-space JSON with a final newline. `sha256` directory digests are SHA-256
of the UTF-8 JSON serialization of sorted entries `[ { "path", "bytes", "sha256" } ]`; every file is
hashed directly on each invocation. License files must match the declared MIT or Apache-2.0 text.
The Python executable is separately pinned. Runtime metadata is checked against the installed
`mlx-vlm` version before inference.

```json
{
  "schema": "agentic-os/local-review-profile/v1",
  "model": {
    "sourceUrl": "https://huggingface.co/<owner>/<model>",
    "revision": "<40-character-commit>",
    "directory": "/absolute/read-only/model-directory",
    "sha256": "<64-character-tree-digest>",
    "bytes": 1,
    "license": "Apache-2.0",
    "licenseFile": "LICENSE",
    "licenseSha256": "<64-character-license-digest>"
  },
  "runtime": {
    "id": "mlx-vlm",
    "sourceUrl": "https://github.com/Blaizzy/mlx-vlm",
    "revision": "<40-character-commit>",
    "version": "<installed-version>",
    "environmentDirectory": "/absolute/read-only/site-packages",
    "environmentSha256": "<64-character-tree-digest>",
    "pythonPath": "/absolute/read-only/python",
    "pythonSha256": "<64-character-file-digest>",
    "license": "MIT",
    "licenseFile": "mlx_vlm-<version>.dist-info/LICENSE",
    "licenseSha256": "<64-character-license-digest>"
  },
  "platforms": ["darwin-arm64"],
  "limits": {
    "maxInputTokens": 8000,
    "maxOutputTokens": 2000,
    "timeoutMs": 180000,
    "minimumAvailableBytes": 8589934592,
    "maxResidentBytes": 17179869184
  },
  "evaluation": null
}
```

The example values in angle brackets are placeholders. A real profile must use exact measured values.
Evaluation is optional for an experimental advisory pass. When supplied, its model/runtime digests
and 10-known/10-clean counts are checked, but the profile is operator-authored and the counts are
reported only as an unverified profile claim. This implementation ships no evaluation runner, selected
default model, profile, weights, labeled set, or model-quality result.

## Request a review

The plan must be committed at the selected base revision and declare `doc_type:
PRD-TAD-ADR-MVP-GTM`. Select one or more criterion IDs present in that plan. The exact repository
identity is caller-supplied; it does not grant authority.

```sh
npm run review:local -- \
  --repo=/path/to/repository \
  --repository=github.com/owner/repository \
  --plan=docs/accepted-plan.md \
  --criteria=LAR-01,LAR-04 \
  --base=<full-base-sha> \
  --head=<full-candidate-sha> \
  --profile=/private/local-review-profile.json
```

The candidate must descend from base. The host reads only that committed plan and the exact text
diff, limited to 12,000 bytes and 300 changed lines. The profile caps input at 8,000 tokens, output
at 2,000 tokens, elapsed time at 180 seconds, and requires caller-declared free-memory and process
resident-memory bounds. It verifies the model, runtime tree, Python executable, and licenses before
the adapter is called. Missing or stale bindings, unmeasured resource headroom, unsupported platform,
or invalid artifacts return a typed refusal without invoking a model.

## Runtime and limits

The reference adapter is loaded only when the caller passes no `adapter`; a load failure refuses with
`reference-adapter-unavailable`. It runs [MLX-VLM](https://github.com/Blaizzy/mlx-vlm) only on Apple Silicon macOS.
It loads the verified local model directory, sets Hugging Face offline and telemetry-off flags, and
starts under a macOS sandbox that denies network access and filesystem writes outside a temporary
cache directory. The `sandbox-exec(1)` command used for this boundary is deprecated by macOS; the
adapter refuses if it is absent or cannot launch the process, and needs replacement if a supported
macOS release removes it ([manual](https://man.freebsd.org/cgi/man.cgi?query=sandbox-exec&sektion=1&manpath=macOS+13.6.5)).
The runtime and model also refuse when unavailable or unverified. One process performs one pass;
timeout, cancellation, output overflow, or memory-budget overflow kills it. No network server,
remote inference, package manager, model discovery, fallback, tool call, or source write is used.

The JSON result reports the exact repository, plan, base/head, shared skill revision, model/runtime
digests, measured tokens, elapsed time, peak resident memory, and findings. It contains no full prompt
or diff. Each finding must use `blocker`, `major`, or `minor`, name a selected criterion, and match an
exact changed line. Unknown severities, missing evidence, unsupported output, or mismatched digests
refuse. Empty findings are not proof of correctness; model evaluation, independent review, and
release gates remain separate.

## Version-bound quality evaluation

Run the separate evaluator only when an owner has supplied a local dataset and verified profile:

```sh
node scripts/agentic-os-review-evaluate.mjs \
  --dataset=/private/local-review-dataset.json \
  --profile=/private/local-review-profile.json
```

The canonical JSON dataset uses schema `agentic-os/local-review-dataset/v1`. It contains exactly 20
unique cases: ten `known-defect` and ten `clean`. Each case binds a canonical local repository path,
repository identity, plan path and SHA-256, selected criteria, full base/head commit IDs, and expected
changed-line anchors. A known-defect case needs at least one expected anchor; a clean case has none.
Duplicate candidate revisions are refused so repeated examples cannot inflate the score. Keep the
dataset bytes with the receipt because `datasetSha256` binds the exact case labels and revisions.

The evaluator runs the existing local review API sequentially once per case. It verifies the profile
bytes before each pass and after the run, and requires the procedure, model, runtime, and profile
digests to stay fixed. It emits only case IDs, labels, detection booleans, finding counts, exact
artifact revisions/digests, thresholds, and elapsed time; it does not persist the dataset, prompt,
diff, or findings. The default total deadline is two hours and `--timeout-ms` may lower it. A timeout,
cancellation, refusal, stale plan/head, or binding drift returns `blocked`; a completed run returns
`passed` only at 8/10 known defects detected and no more than one finding across all clean cases.
Threshold failure returns `failed`. The receipt remains local advisory evidence with
`authorizesEffects: false` and `independentReview: false`; it cannot approve, merge, deploy, or satisfy
an independent-review policy.

No dataset or model profile is shipped or selected. The normal `review:local` command remains an
experimental advisory path and reports an unvalidated evaluation unless its profile contains an
operator-supplied, unverified claim. The evaluation runner does not write that profile or promote a
model automatically.

## Validation and readiness

Contract tests use a fake adapter and never load model weights. The evaluator implements the local
20-case measurement path, but no labeled set or compatible model was supplied and no quality score,
performance run, or offline-network experiment was produced by this source change. The adapter stays
unvalidated until the exact model/runtime profile and labeled-set receipt are supplied and the
threshold passes. Tuning, energy claims, buyer demand, and production readiness remain unmeasured.
