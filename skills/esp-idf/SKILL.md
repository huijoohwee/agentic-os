---
name: esp-idf
description: Build, flash, slice logs, and calibrate ESP32 ESP-IDF firmware; never claim unverified hardware.
---

# ESP-IDF firmware development

Use the user's firmware project and pinned SDK as build authority. This skill is an on-demand
instruction asset (`authority: false`); it requires neither a harness runtime nor an IDE. The host
supplies file and process tools; discover their documented interface instead of inventing a firmware
MCP server, and operate strictly within the authorized workspace scope.

## Establish the project and board contract

Read the project's instructions, CMake/component manifests, SDK pin, `sdkconfig.defaults`, partition
table, and existing tests. Distinguish chip target from physical board: record board revision, flash
size, USB bridge/interface, pinout, and intended peripheral behavior. When hardware is unidentified
or absent, continue build-only work with a labelled compile target; never guess an LED GPIO, pick an
arbitrary serial port, or claim physical device verification.

Inspect `IDF_PATH`, `idf.py`, the Python environment, CMake, Ninja, and the target compiler. Missing
`PATH` entries often indicate an inactive SDK environment. Activate the pinned SDK through its
documented export script and report missing prerequisites before installing anything. Reuse official
examples or board support packages matching the identified hardware, pin SDK/component revisions,
and retain the native component lock without copying legacy IDE plugins.

## Run the smallest non-interactive native loop

Use explicit project (`-C`) and build (`-B`) paths, one target/configuration per build directory,
and argument arrays through the host's process runner. Reuse incremental builds (`idf.py build`,
`size`, `reconfigure`) and avoid running `set-target` on routine edits because it resets build and
configuration state. Consult the pinned SDK's release docs for version-specific flags.

Enforce a **strict non-interactive CLI boundary** in automated or agent-driven runs:

- Never invoke interactive TUI, REPL, or unbounded streaming commands (`idf.py menuconfig`,
  unbounded `idf.py monitor`, interactive `gdb`, or prompt-blocking erase commands) that hang
  headless execution.
- Express Kconfig changes declaratively in `sdkconfig.defaults` (or profile-specific defaults) and
  apply them with `idf.py reconfigure`; run serial capture with explicit time/line ceilings and
  deterministic port release.

Before flashing, verify the exact target and board match the latest successful build. Record source
and working-diff identity, SDK version, configuration/lock digests, and binary/ELF/map SHA-256
hashes alongside command exit codes and bounded boot logs. Reuse existing project check scripts
rather than adding wrappers or background daemons.

Serialize flash, monitor, and debug access per physical device. Release owned child processes and
serial ports on completion or cancellation, and never kill another owner's monitor session. Keep
Monitor separate from Flash so reading serial output never silently mutates firmware. Use bounded
ceilings (`10 min` build, `120 s` flash, `60 s` capture, `30 s` port-contention wait), inspect board
boot state before retrying a timeout/disconnect, and stop after three repair attempts or two
identical failures without new evidence.

Verify boot markers and physical peripheral responses separately; mocks, QEMU, and heartbeat logs
do not prove physical wiring or radio behavior. Keep bounded logs local, redact secrets before
sharing, and never run whole-flash erase, eFuse writes, or fleet OTA as routine recovery.

## Calibrate least-privilege unattended runs

Before activating scheduled builds, CI jobs, or unattended hardware-in-the-loop (HIL) runs, execute
one foreground dry-run to calibrate exact least-privilege grants empirically:

- Pin the resolved `IDF_PATH`, Python environment, explicit build directory, exact `idf.py`
  subcommand argv allowlist, and (when physical HIL is authorized) the exact verified serial device
  path and board identity.
- Forbid `*` command/path wildcards, `/dev/cu.*` or `/dev/ttyUSB*` port globs, automatic switching
  to another attached board, and `flash`/`erase-flash` grants in build-only or monitor-only jobs.
- Write scheduled configurations disabled by default so an operator reviews and enables them.

## Load details only when needed

- [Editors and navigation](references/editors.md): optional IDE setup and `compile_commands.json`
  parity while keeping native CLI compilation authoritative.
- [Debugging and failures](references/debugging.md): bounded failure-log slicing, port/flash
  recovery, ELF crash symbolization, QEMU, and hardware JTAG debugging.

Report changed files, exact passed/failed checks, and any unexercised hardware evidence. A green
compile is build proof only; this skill grants no publication, purchasing, or provisioning rights.
