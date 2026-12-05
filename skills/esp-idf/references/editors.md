# Optional editors and navigation

Keep one firmware project, SDK pin, target, component lock, and `sdkconfig` source of truth. Editor
and IDE files (`.vscode/`, `.idea/`, debug profiles) are optional, non-authoritative projections of
native `CMakeLists.txt`, `sdkconfig`, and generated `compile_commands.json`; native `idf.py` CLI
builds and a plain FOSS text editor always provide the complete authoritative fallback.

## CLion

Follow the [current integration guide](https://www.jetbrains.com/help/clion/esp-idf.html). Open the
**application** `CMakeLists.txt` project, source the pinned SDK's environment export script, and
bind the exact same target, `SDKCONFIG`, and build directory used by the shell so editor and CLI do
not create competing build writers. Keep machine-specific paths, serial ports, and local IDE state
out of shared version control.

Reuse native `build`, `flash`, `size`, and `reconfigure` targets, and keep serial monitoring as a
separate action without an implicit flash step. CLion 2026.2 configures hardware debugging through
[Debug Profiles](https://www.jetbrains.com/help/clion/debug-servers.html) rather than legacy Debug
Servers pages; match the installed IDE version and actual board/probe instead of copying tutorial
paths. Proprietary IDEs require an existing user entitlement and are never a skill dependency (`$0`
default; no license purchase or plugin lock-in is selected).

## VS Code

Use the
[official ESP-IDF extension](https://docs.espressif.com/projects/vscode-esp-idf-extension/en/latest/)
only as a thin UI over the existing SDK installation, target configuration, Doctor diagnostics, and
native tasks. Point it at the already-installed SDK and Python environment rather than downloading a
duplicate toolchain copy. Optional editor chat or cloud extensions are unnecessary for local firmware
development.

## Compiler metadata and parity

Run `idf.py reconfigure` to emit the active build directory's `compile_commands.json`, and point one
language server (`clangd` or the IDE indexer) at that file alongside the target compiler from the
pinned SDK. Refresh `compile_commands.json` after target, component, or Kconfig changes. Never alter
firmware compiler flags just to silence an indexer warning on architecture-specific flags; filter
unsupported flags in local indexer config instead, and never commit generated databases containing
absolute workstation paths.

Verify parity by resolving one component symbol and confirming identical SDK commit, chip target,
`sdkconfig` digest, `dependencies.lock`, and build output paths between editor and shell. Separate
build profiles use distinct `-B` directories and never share concurrent writers. Clean editor
squiggles never substitute for a native compiler exit code.

Historical IDE integrations such as the
[paoloach/ESP32 plugin](https://github.com/paoloach/ESP32/blob/e5be05f1baea4a40ab81d0b1fc8e7756ee34c6f9/build.gradle)
targeted CLion 2020.3; borrow action-grouping ideas only, never obsolete plugin code. PlatformIO
introduces a separate package/build owner; adopt it only when explicitly requested after verifying
exact ESP-IDF release parity and maintenance cost.
