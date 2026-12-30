# Consumer release enforcement

`agentic-os` owns the consumer release contract. Its pinned `owner-reuse` GitHub Action runs the shared check in the consumer's required CI job; products do not copy the checker.

For each candidate, the action reads `.agentic-os.json` from the protected base commit, validates that the candidate preserves that profile, and binds it to the GitHub repository identity. It then checks the consumer's required workflow job names (using the job ID when a job has no explicit `name:`), lifecycle script aliases, SHA-pinned AOS action, and matching exact AOS package/lockfile pin with integrity. Any missing or conflicting binding fails the check with a direct repair message.

When a PR changes `end` or `finish`, CI requires exactly `"end": "agentic-os release-common complete-adlc --apply"` and no `finish` script. Do not bake wait overrides into the script. Unchanged legacy scripts do not block unrelated PRs.

For consumers that adopted the owner-reuse action or declared `agentic-os` in `devDependencies`, local `doctor` checks for a
single full action SHA and matching package/lock pin. When only the runtime dependency is declared, it derives the expected
revision from the exact package spec and reports the missing action pin. LAND and END require one exact action pin matching
the package and lockfile before effects. START remains available for repair when `package.json`, `package-lock.json`, and
`.github/workflows` are reserved together. Unrelated GitHub repositories without either opt-in remain unaffected.

The protected base profile prevents a pull request from weakening its own policy in the same change. A profile migration must land separately under the repository's normal protected review. The shared action is source enforcement; Production publication remains a separately authorized effect.

Consumers may select `remove-clean` or explicitly opted-in `quarantine` for both worktree projection and registration. The shared check validates the selected policy and its matching capability.

Pin the shared action to its exact reviewed AOS commit. Install the lifecycle runtime from that revision or use the qualified SHA and archive integrity in the [shared checker](../lib/consumer-release-enforcement.mjs). Refresh the workflow action ref, `package.json`, and `package-lock.json` together in one reviewed consumer change; run `npm ci` after updating the lock so local commands execute the selected runtime. The shared check runs before installation and uses the same policy for every change type. A consumer adopts the check by upgrading the action in its required job. The local review and explicit merge grant still bind the candidate SHA. [Candidate review](REVIEW-PREVIEW.md)

This is an exact compatibility check, not a network lookup for the newest upstream commit. Consumers advance to a newer runtime through the paired, reviewed pin refresh above.

## Automated consumer pin preparation

From a clean registered consumer lane, run the shared owner tool:

```sh
node <reviewed-agentic-os-checkout>/scripts/promote-consumer-pin.mjs <consumer-lane>
```

The tool selects the exact protected owner release with successful push CI and prepares matching package,
lockfile and owner-action pins. It also advances the `agentic-os` entry in `scripts/owner-revisions.json`
or `owners.json` when a consumer keeps one of them. An enrolled projection can advance its metadata when its bytes already match
the owner catalog. Otherwise regenerate it through its owner before retrying. Graph's preparation
adapter advances its runtime docs, authority, and CI bindings together with its package pin.

Install a new pin with `npm ci`. Releases share one package version, so a plain `npm install` can record
the new revision and leave the previous files in `node_modules`.

The protected Agentic OS fleet workflow sends version updates once a day, not after every merge. Each round
reads the active repository registry, selects the newest `main` revision with successful push CI, and keeps
it while `main` moves on. GitHub can start a scheduled round hours late. To send a change sooner, start a
round by hand for one repository, or leave out `-f` to check them all:

```sh
gh workflow run promote-consumer-pins.yml --repo huijoohwee/agentic-os -f repository=agentic-graph
```

The workflow prepares each candidate before minting an installation token limited to that
repository. The publisher matches the consumer's protected check names to its release profile and
reuses one exact candidate. It retains branches when it closes an untouched superseded candidate.

Some products embed a view that another product builds, and accept it only with the stylesheet they use themselves.
So a new shared stylesheet reaches Base first, then Graph and Sheets, then Commerce. A product whose owner has not
moved yet waits for a later round. Each takes its part from protected `main` of the owner, in the same pull request:

- Graph moves its Base package. When a token file changed, it also derives its run-time token values again.
- Sheets and Commerce copy the view that Base built.
- Commerce rebuilds its Graph view when any Design System file in it changed. If no stylesheet differs, it does not
  wait for Graph and the view catches up in a later round. A view that imports React from Base's artifact is rebuilt
  that way.

The workflow moves owner packages that a consumer pins by Git revision. A package pinned as a GitHub archive moves
only when `archivePackages` in [the pin rules](../scripts/consumer-pin-inputs.mjs) lists it for that consumer; today
that is the Design System in Canvas OS, Gateway and Graph, and Base's views in Graph as described above. Add another
only after that consumer's checks pass with it. If a consumer already uses a newer archive than the catalog lists,
the workflow leaves it there.

Configure the private publisher with `AOS_FLEET_PIN_APP_CLIENT_ID` and `AOS_FLEET_PIN_APP_PRIVATE_KEY` on Agentic OS.
Use selected installation repositories, list the same repositories in `AOS_FLEET_PIN_REPOSITORIES`,
and grant Contents, Pull requests, and Workflows write access.
Enable squash and auto-merge on each admitted repository. Provider check and review requirements remain in force.
Confirm a new repository in the installation's own repository list. A single-repository run whose pin is already
current passes without requesting a token, so it does not prove App access. The first published pin does.
The fleet publisher defers to repositories that own a native pin workflow.
Graph uses the fleet publisher as its sole publisher. Add Graph to the repository list after
its local schedule is retired, then verify a Graph-only run of the fleet workflow.

## Default Dev release

1. Check the published PR head against the current protected base. Wait for all required checks and reviews to pass.
   If the base moves and protection requires an update, refresh the same PR and check the new head.
2. Merge the checked head under its existing grant. Record the merge SHA from the provider.
3. Sync the canonical checkout. For the merged SHA and any newer serving SHA, require the latest
   protected `main` push run in the repository's CI workflow and successful required jobs in that attempt.
4. Verify the runtime revision on the canonical local Dev port. Headless owners verify the clean protected
   checkout. Recheck the protected tip after reading the port. Keep the run URL, attempt and revision in the Dev receipt.

For the repositories below, default END and explicit merge/sync closeout verify this gate
before cleanup. A missing or failed check, an offline or stale preview, or revision drift returns exit 2
with `verify-dev-release`. Refresh the preview when needed and retry the same closeout. Ordinary preview
startup remains available during development. Production delivery retains its own receipts.

| Repository | Local Dev evidence after protected CI |
| --- | --- |
| Graph | Canonical `npm run turn:end -- --json` receipt on 5173 |
| Base, Sheets | Demo on 4174, Sheets artifact manifest on 4177 |
| Gateway, Design System | Gateway pin on 4178, design catalog on 4180 |
| Trading Platform | Desk stylesheet on 4181 |
| msme-launch | Local edition on 4179 |
| Canvas OS | Public observability workspace manifest on 5175, with the Canvas OS startup revision |
| Commerce OS | Local-first asset on the fresh loopback port printed by `npm run dev`. Supply that port as `PORT` to closeout. |
| OS, Geo, joohwee, huijoohwee.github.io | Canonical source checkout and protected CI. Pages verifies its sealed artifact separately during authorized delivery. |
| agentic-skills | Canonical source checkout and protected CI; no runtime deployment is declared. |
| agentic-database | Canonical source checkout and protected CI; no runtime deployment is declared. |
| agentic-data | Private canonical source checkout and its hosted check; no runtime deployment is declared. GitHub offers no branch protection for it, so END cannot merge there. |

Use the owner-reported port when verifying a configured preview override.
If the protected tip advances during verification, keep the merge SHA and its CI result, sync to the new tip,
and verify the serving revision and its push CI before reporting the port current.
