# Local source review

`npm run review:local` runs one read-only, advisory review of an exact local Git diff with an already installed FOSS model. It uses Agentic OS's bounded local inference executor and a loopback-only Ollama endpoint. It does not start the server, download a model, alter Git, write a review to a hosting service, or grant merge authority.

The reviewer verifies the installed model manifest, model bytes and license, plus the local Ollama executable digest. Apache-2.0 and MIT licenses are supported. It rejects unknown models, changed artifacts, non-loopback endpoints, oversized diffs and malformed model output. Findings must quote a changed line in the exact diff.

## Run

Start the installed local server yourself, bound to loopback, with cloud features disabled and startup pruning disabled:

```sh
OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 OLLAMA_NOPRUNE=1 ollama serve
```

The server reads these settings when it starts. Use a model that is already installed; this command never pulls one. In another terminal, pass the local repository path and full commit IDs:

```sh
npm run review:local -- \
  --repo=/path/to/repository \
  --base=<full-base-sha> \
  --head=<full-candidate-sha> \
  --model=<installed-name:tag>
```

`--models-root`, `--ollama-bin` and `--port` can override local discovery. The default model store is `~/.ollama`; the default server port is `11434`. Output is JSON on stdout. Errors fail closed with a nonzero exit status.

## Limits and authority

Each invocation hashes the installed model file, which can take time for multi-gigabyte weights. The review diff is capped at 12,000 bytes and the serialized prompt at 15,000 bytes; inference is capped at 50 seconds and 1,024 output tokens; server output is capped at 256 KB and 3 findings. The model remains loaded for up to 30 seconds after the request.

This is a fallible local second opinion. It reviews changed text lines only, can miss defects, and can produce false positives. An empty report is not proof that a change is correct. Its output is not a recognized review record and cannot satisfy a required independent GitHub review, END, approval or merge gate. A human or another authorized reviewer must independently assess the exact candidate head where the repository workflow requires it.
