# Installed dependency verification

Run `node node_modules/agentic-os/bin/installed-dependencies.mjs` from the npm workspace root before starting a consumer runtime. The check reads the workspace manifests and npm v3 lockfile, verifies the cached package archives against their recorded integrity, and compares installed files with the archived package contents. Workspace links are checked against their declared targets. Missing optional packages are allowed.

For esbuild, the optimized executable may be copied from the exact locked platform dependency. The check verifies its bytes against that dependency's archived binary. Other changes to packaged files fail until a verifiable install-output rule is available. A missing npm cache archive also fails; run `npm ci` to restore it. Unexpected files and packages absent from the lockfile fail the check. npm’s `.gitignore` to `.npmignore` archive rename is verified against the original bytes.
