# Workspace Kanban Snapshot

`agentic-os workspace kanban` prints the board at one local owner revision.
It returns `.todo/docs/kanban.md` as UTF-8 and does not fetch or write.

Output binds config/source revisions, path/blob, SHA-256 and size.
Freshness is `offline-local` and may lag remote; `grantsAuthority` is false.

Read requires `.todo/docs/TODO.md`, a regular blob, valid UTF-8 and at most 64 KiB.
Rows remain owner data. Writes and project, cycle or triage fields need a revision-checked owner port.
