# Diagnose the observed failure

Preserve the failing command argv, input/build identity, exit code, and a bounded diagnostic slice
before editing source. Prefer the smallest next observation; avoid `idf.py fullclean` or SDK
reinstallation unless evidence proves stale CMake cache paths or an incompatible toolchain.

## Bounded failure-log slicing

Never dump multi-megabyte Ninja build logs or raw serial streams into context, and never rerun an
identical failing build or flash command without a new observation:

- **Compile, link, or size failures**: capture the nonzero exit code and slice only the first
  relevant compiler/linker error block (`<= 80` lines: file, line, missing header, undefined symbol,
  or IRAM/DRAM/flash section overflow table from `idf.py size`).
- **Boot loops, panics, or watchdog resets**: capture a bounded serial window (`<= 80` lines) around
  the reset reason, `Guru Meditation Error`, register dump, and `Backtrace:` addresses, then decode
  offline against the exact matching `.elf` (verified by SHA-256) using the pinned SDK's `addr2line`
  or panic/coredump decoder.
- **Retain raw logs on disk**: keep full build and serial logs at a local scratch path with byte
  count and digest so later turns can slice a different section without recompiling or reflashing.

## Symptom and recovery matrix

| Symptom | Next bounded observation and recovery |
|---|---|
| Tool missing | Check SDK export script and target compiler path; never silently install another release. |
| Build/link error | Slice first error block, check `REQUIRES`/`PRIV_REQUIRES` and Kconfig, then rebuild. |
| Port missing | Check power, data cable, USB bridge, and exact port path; never auto-switch boards. |
| Port busy | Identify owning monitor/debug PID and release through its owner; end wait as `busy`. |
| Flash timeout | Retain uncertain state; check power/boot pins before retry; never default to `erase-flash`. |
| Panic or reset | Match `.elf`/`.map` digest to flashed binary, decode `Backtrace:`, check stack/heap/WDT. |
| Indexer mismatch | Run `idf.py reconfigure` for `compile_commands.json` and align indexer; keep build flags. |

## Hardware debugger

Confirm whether the exact board exposes built-in USB Serial/JTAG or requires an external JTAG probe
and pin strapping; a USB serial port alone does not prove JTAG routing. Use Espressif OpenOCD, the
target's pinned GDB binary, matching board/probe configuration, and the exact build `.elf`. Run
automated GDB checks in batch/non-interactive mode (`--batch` with explicit commands) rather than an
interactive prompt, terminate only owned OpenOCD/GDB processes, and release device locks on exit.

Prove a debug configuration by hitting a known breakpoint in batch/scripted mode, reading one
symbol, resuming, and detaching cleanly. For crash localization, trigger a controlled development
fault and verify decoded `file:line` parity. Serial log inspection alone is not hardware-debugger
evidence. Check `idf.py size` before proposing memory budgets rather than inventing fixed cutoffs.

## Hardware-independent checks

Build-only CI verifies compilation, Kconfig consistency, and binary section sizes. Host unit tests or
[Espressif QEMU](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-guides/tools/qemu.html)
can exercise supported non-radio software paths when target and peripheral emulation match. Neither
substitutes for selected-device boot, RF behavior, electrical timing, power draw, pin wiring, or
repeated physical stimulus/response verification; label unexercised hardware checks explicitly.
