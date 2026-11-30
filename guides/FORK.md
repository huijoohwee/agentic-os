# Fork bootstrap

Requires Node.js 20.11+, npm and Git. GitHub provider observation and protected publication also
require the optional GitHub CLI (`gh`) with authentication for the fork. Local setup and profile
creation do not contact GitHub. Use a fresh clone if a previous setup already anchored a different
repository: profile generation does not rotate or delete trust.

1. Fork the repository and clone the fork. Verify `git remote -v` names its exact repository for
   both fetch and push. Start from its clean canonical branch.
2. Generate a profile into a temporary file, inspect it, then install it:
   ```sh
   node bin/agentic-os.mjs profile init --repository=github.com/YOUR-OWNER/YOUR-REPO > /tmp/fork-profile.json
   # Inspect /tmp/fork-profile.json before replacing the profile.
   cp /tmp/fork-profile.json .agentic-os.json
   ```
   Never redirect directly into `.agentic-os.json`: the generator reads the existing profile.
   It preserves checks, capabilities, canonical refs, cleanup and provider policy, recomputes the
   digest and checks GitHub remote identity. It writes only JSON to stdout; it changes no trust.
3. Commit and push the bootstrap profile on the fork:
   ```sh
   git add .agentic-os.json
   AGENTIC_OS_ALLOW_CANONICAL_WRITE=1 git commit -m "chore: initialize fork identity"
   AGENTIC_OS_ALLOW_CANONICAL_WRITE=1 git push origin main
   git fetch origin
   ```
   This explicit one-time bootstrap is for a fork you own, before normal lane admission. A protected
   fork may require its own bootstrap PR. The environment flag cannot bypass hosted protection.
4. Run `npm install` and `npm run setup`. Setup refuses a remote/profile mismatch before creating
   trust or configuring hooks. Existing trust is never overwritten. A fork with an old upstream
   trust anchor needs a fresh clone or its separately authorized trust-rotation process.
5. Run `gh auth status` and `npm run doctor`. Configure the fork's required GitHub protections to
   match its selected profile; setup does not create provider policy. An unavailable required
   provider remains a failure. A profile without provider-dependent policy can warn when gh is absent.
6. Open a normal lane: `npm run lane -- first-change --write=README.md`. Author and check in the
   printed worktree, then `npm run land -- --message="docs: introduce this fork"` for protected handoff.

For an ecosystem fork, update `catalog/composition-source-lock.json`: `repository` names the harness,
`owners` names each product repository and its exact revision/tree. The executing harness catalog
supplies composition identities; candidate files cannot select a different trusted owner. Existing
contract, artifact-blob, lockfile and source-byte checks still apply. Product profile and package
pins must match those owners. `test/repositories.json` and hosted authority policies describe this
upstream deployment; configure equivalent owner policy in your fork before using those surfaces.

Use `github:OWNER/REPO#FULL_40_HEX_REVISION` for new consumer pins. Check a consumer against the fetched
harness revision with `node bin/agentic-os.mjs pin --consumer=/absolute/consumer/root`; select another
locally resolvable revision with `--revision=<40-hex>`. The check reports revision, format and lockfile
drift without editing a consumer. Older tarball consumers remain inspectable by composition checks;
migrate each through its owner checks and protected workflow before claiming one shared revision.

Set `AGENTIC_OS_DEVICE=office` for a stable public device alias, or pass `--device=office` to lane/status.
The default is a short hostname hash, which hides the literal hostname but is not an anonymity guarantee.
Existing hostname-based refs remain valid; use `status --device=<old-device>` to inspect them.

`npm run check` and `npm test` select affected tests plus readiness/doc/module evaluators from the
merge base with `origin/main`. Use `check:plan` to inspect selection or pass `-- --base=<ref>` for a
different canonical ref. `npm run land` uses the same check and may reuse an unchanged local receipt.
`test:fast` and `test:git` retain their explicit development subsets; `check:all` runs the full canary.
See [validation economy](VALIDATION-ECONOMY.md) for impact contracts, receipts and CI behavior.

<!-- airvio instructions -->
# First change with a local Git remote

Start in a clean primary checkout whose branch tracks the default branch of a local bare Git remote.
Git, Node.js 20.11+ and npm must be installed.
Repository scripts run with network access denied by the macOS system sandbox or Linux Bubblewrap.
Script checks use the exact tracked files from the candidate, up to 512 regular files and 8 MB.
Each required script has a 60-second limit and must run from the checkout and installed system tools.
The pinned package archive can be supplied offline. These five commands include installation.

1. In the primary checkout, install the archive.
   ```sh
   npm install --offline --ignore-scripts --no-save --package-lock=false /path/to/airvio-0.1.0.tgz
   ```
2. Review the generated profile and enter its displayed digest at the prompt. This commits the reviewed
   profile, advances the matching local bare branch, and sets up managed hooks.
   ```sh
   ./node_modules/.bin/airvio setup --adopt
   ```
3. Open a lane and give it the file you want to change.
   ```sh
   ./node_modules/.bin/airvio start first-change --write=README.md
   ```
4. Edit README.md in the printed worktree. From a terminal in that worktree, invoke the installed binary by
   its absolute path in the primary checkout. LAND checks the candidate and prints its full commit ID.
   ```sh
   /path/to/primary/node_modules/.bin/airvio land --message="Document the first change"
   ```
5. Review the published change and its check result. In the primary checkout, use the exact ref and full
   head printed by LAND to record your approval and advance the local bare branch.
   ```sh
   ./node_modules/.bin/airvio approve --ref=<lane> --expected-head=<commit> --integrate
   ```

`profile init` prints a proposal for manual enrollment. `status --pipeline` prints the committed stages,
checks and gates. `approve` without `--integrate` records approval separately. `integrate` requires a matching
approval. Any process with the operator's filesystem permissions can act as that operator.
The integration receipt identifies the remote commit. The primary checkout can then fast-forward to that commit.


## Upgrade a pinned installation

For a registry installation, retain the exact version in the manifest, the matching lockfile and the
cached release archives. After installing the reviewed successor lockfile, run
`./node_modules/.bin/airvio setup` once in the primary checkout. Use `doctor` to verify the repaired
runtime. The `pin --consumer=<checkout>` command verifies the locked archive from the local npm cache
or from `--archive=<path>`. Source installations continue to accept a full commit ID.
