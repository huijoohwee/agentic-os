---
name: evidence-ledgers-and-artifacts
description: Summary-first evidence chains, passive API grouping, and multi-sample binary layouts.
authority: false
---

# Evidence ledgers and artifact analysis

Use this reference (`authority: false`) when `SKILL.md` requires retained-evidence lineage, passive
network surface normalization, or bounded binary and container layout analysis. Never execute target
artifacts, replay mutating traffic, or treat truncated previews as authoritative payloads.

## Summary-first retained evidence composition

Keep working context lean while preserving exact auditability across every forensic record:

- **Summary-first records with lineage:** emit a concise structured summary inline (`evidence_id`,
  `kind`, `captured_at`, `scope`, compact findings) and link derived slices or normalized rollups to
  their raw capture via `parent_evidence_id` rather than duplicating raw bodies in prompts.
- **Completeness versus pagination:** track two distinct booleans on every read or capture record:
  - `source_complete`: `true` only when the underlying file, response, or trace was captured end to
    end without byte-cap truncation, ring-buffer drop, or sampling loss.
  - `page_exhausted`: `true` when paged line, cursor, or search iteration read through the final
    page (`false` when stopped at a `limit` bound, even if `source_complete` is `true`).
- **Exact byte and line digests:** record UTF-8 byte length, 1-based `[start_line, end_line]` or
  `[start_offset, end_offset)` bounds, Git revision/dirty flag, and SHA-256 digest for each slice.
- **Refuse truncated-preview parsing:** never parse ellipsized CLI output, truncated tool previews,
  or mid-utf8 stream cuts as canonical JSON, YAML, or complete schemas. Re-read bounded slices from
  the retained source by offset/line or record the field shape as `partial` with explicit bounds.

## Passive API-surface grouping and read corroboration

When passive browser or host network logs are available within the allowlisted scope, summarize the
interface as data without probing or replaying calls:

- **Normalized `api-surface` inventory:** group observed requests by protocol/method (such as `GET`,
  `POST`, or RPC method), origin, and normalized path template (replacing UUIDs, numeric keys,
  hashes, and slugs with typed placeholders such as `/{collection}/{id}`).
- **Redacted contract metadata:** for each `api-surface` group, retain sample count, status-code
  distribution, request/response `Content-Type`, pagination/filter parameter names, cache/CSP header
  presence, and structural field types with all values, tokens, cookies, and identifiers redacted.
- **Read-corroborated write effects:** never issue or replay `POST`, `PUT`, `PATCH`, `DELETE`, or
  paid/mutating RPC calls to test hypotheses. If passive observation witnesses a user-initiated
  mutation, corroborate its effect only through subsequent read responses and visible UI state diffs,
  linking the read `evidence_id` back to the observed action via `parent_evidence_id`.

## Multi-sample binary and container layout discipline

Analyze unrecognized or native binary, archive, and serialized container files strictly as inert
byte sequences within upfront resource bounds:

- **Upfront resource bounds:** declare maximum file count, per-file byte read cap, container nesting
  depth, and in-memory allocation ceiling before opening inputs. Refuse unbounded decompression,
  recursive archive expansion, dynamic loading, emulation, disassembly, or remote parser calls.
- **Multi-sample boundary verification:** compare candidate magic bytes, version fields, endianness,
  length prefixes, record strides, and checksums across multiple known-input samples (ideally pairs
  differing in one known property) before assigning a semantic field name in the layout table. A
  pattern seen in a single sample remains a tentative hypothesis, not a confirmed field contract.
- **Raw unknown-region preservation:** represent every unexplained header gap, flags word, padding
  run, or opaque payload as an explicit `unknown_region` record carrying `[start_offset, end_offset)`,
  byte length, SHA-256 digest, and observed entropy or byte-class notes instead of guessing meaning.

## Residual unknowns register

Maintain one explicit unknowns table across UI, source, network, and binary tiers so open questions
never disappear into prose or turn silently into negative claims:

- `answered`: closed by cited `evidence_id` records whose `source_complete` and verification scope
  cover the question without unverified assumptions.
- `partial`: narrowed to bounded behavior or candidate offsets, with remaining unexercised states,
  truncated pages (`page_exhausted: false`), or single-sample limits stated explicitly.
- `unresolved`: blocked by read-only safety boundaries, missing credentials/entitlements, offline
  isolation, or absent host capabilities, naming the exact safe evidence required to resolve it.

## Preflight record, recheck, and dossier outcome

- **Preflight record:** before analysis, list each available adapter, the target kinds it accepts, and
  its size caps. A missing adapter becomes an `unresolved` unknown, never a silent skip.
- **Snapshot recheck:** to re-verify a saved dossier, re-read each cited slice from its retained
  source and compare digests. Mark any record whose digest differs `stale`, and do not reuse its claims.
- **Exit outcome:** end every dossier as `complete` (all unknowns `answered`), `refused` (scope or
  safety bounds blocked the work), or otherwise `partial` (any `partial` or `unresolved` unknown).
  Derive it from the register; never state it by hand.
