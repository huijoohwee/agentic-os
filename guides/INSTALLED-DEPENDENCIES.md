# Installed dependency verification

Run `node node_modules/agentic-os/bin/installed-dependencies.mjs` from the npm workspace root before starting a consumer runtime. The check reads the workspace manifests and npm v3 lockfile, verifies the cached package archives against their recorded integrity, and compares installed files with the archived package contents. Workspace links are checked against their declared targets. Missing optional packages are allowed.

Archive hashing and package-file comparison use bounded 64 KiB reads. Large installations are checked by at most four workers, with generated binary evidence reconciled after all workers finish. Verification is proportional to the installed package contents and can take significant time in large workspaces.

Full Git revisions declared with a `#` fragment or a GitHub codeload `tar.gz` URL must match the resolved lock entry. Other dependency specifications are checked through their lockfile archive integrity.

For esbuild and workerd, the optimized executable may be copied from the exact locked platform dependency. The check verifies its bytes against that dependency's archived binary. Other changes to packaged files fail until a verifiable install-output rule is available. A missing npm cache archive also fails; restore it with an appropriate npm install. Unexpected package files and visible packages absent from the lockfile fail the check. Hidden entries in `node_modules`, including `.bin` command shims, are not verified. npm’s `.gitignore` to `.npmignore` archive rename is verified against the original bytes.
