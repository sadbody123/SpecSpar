# SpecSpar architecture

The self-hosted Go process serves the React/TypeScript UI, handles same-origin HTTP and server-sent events (SSE), owns SQLite and Markdown storage, and calls one configured model endpoint. React Query manages browser state. Provider keys stay on the server.

The [public demo](https://sadbody123.github.io/SpecSpar/) is a static replay of authored examples. Live document review requires a self-hosted server.

## Ownership and contract

- `api/openapi.json` is the OpenAPI 3.0.3 source of truth. `oapi-codegen` v2.5.1 generates Go types and routing; `openapi-typescript` generates browser types. Generated output is checked in and checked for drift in CI.
- `internal/rehearsal` owns imports, scope, evidence validation, state transitions, orchestration, prompts and export.
- `internal/rehearsalhttp` adapts the contract to the application, streams durable state changes and protects local/remote access.
- `internal/infrastructure/sqlite` owns persistence and the complete migration sequence. Migration 0011 adds rehearsal sessions, request deduplication, selected-source FTS5 and deletion records. Migration 0012 retains deleted request IDs and hashes so delayed retries cannot recreate deleted data.
- `cmd/server` produces the single `specspar` executable. `cmd/eval` collects evaluation data. `cmd/testprovider` is a deterministic test fixture excluded from the production image.

## State and reliability

Each `ReviewSession` contains the `DocumentRevision` records selected by its author. A revised RFC gets a new ID and a higher revision number. Attachments stay fixed. The server stores original UTF-8 bytes separately and checks SHA-256 on read. Parsing tracks headings, paragraphs and fenced code by line. CRLF normalization applies only to retrieval blocks. FTS5 indexes the current revision and selected attachments.

Each issue preserves its ID, original revision, block references, author turns and author-confirmed status history. Recheck validates one assessment per original issue before changing state. Each reference must contain an exact quote from an allowed block and revision. The author still needs to judge whether the passage supports the claim.

Only authors confirm decisions. If a decision to resolve an issue or accept risk predates the current RFC, the UI and export flag it for confirmation.

An OS lock enforces one process per data directory before migration and recovery. The service serializes writes and permits one model generation per server. A persistent `request_id` and payload hash let identical retries return the session without repeating the write. Reusing a key for another payload returns a conflict. Deleted request IDs return 410. The `expected_version` check protects against stale tabs.

Request ledger, session state and FTS updates commit together. Files are flushed before SQLite references them. Unix writes sync parent directories. Windows uses write-through rename with OS-managed directory metadata durability. Failed writes and startup recovery remove only generated, unreferenced source files after checking committed metadata. Unknown files and unreadable metadata are retained.

Generation runs outside the write lock with a 120-second timeout. Follow-up jobs persist their target author turn ID so retries use the same answer. Cancellation saves a terminal state before interrupting the network request. Results commit only for the current running generation. Failed saves surface on the next successful read. On startup, interrupted jobs require explicit retry and submitted answers remain. Recovery reads metadata separately so one damaged original cannot block every session.

SSE sends an initial version, changed state and heartbeats. Reconnecting retrieves the current state. The UI refetches the session and polls during generation. The adapter requires a complete structured response, validates source scope and rejects unknown fields. Failures remain visible. Partial model JSON is never committed.

## Limits and trust

The workspace accepts one RFC and up to four attachments totaling 48,000 UTF-8 bytes. Each answer may use 8,000 bytes. The session allows 20 RFC revisions. Generation requests up to 4,096 output tokens and limits the response size. Previous turns and the previous RFC during recheck also consume model context. If the provider rejects the context length, reduce the material.

The prompt treats documents and author responses as untrusted content. No document can select a model endpoint or invoke a tool. The Markdown reader skips raw HTML and automatic image loads. Embedded instructions can still influence model reasoning.

Each new session binds to its configured endpoint and model ID. A changed or missing binding blocks replies, revisions, generation retries and decisions. Reading, exporting and deleting remain available. See [recovery instructions](operations.md#model-connection).

Provider URLs require HTTPS outside loopback. The Go client rejects redirects and embedded credentials. A local endpoint can relay to cloud services, so the hostname alone cannot establish where inference runs.

The default listener is loopback. Non-loopback binding requires a token of at least 24 characters and an HTTPS public origin. The server checks Host, Origin and fetch-site headers. Basic Auth supports browser and SSE access. API clients may use Bearer authentication. The workspace is single-user.

## Migration

The default data directory is `SpecSpar` under the OS configuration directory. Back up `rehearsal.db` and `originals/` together. SpecSpar does not automatically open databases from other applications. Import Markdown explicitly.

Migration checksums use canonical LF and accept the equivalent historical CRLF checksum, so Windows and Linux packaging can open the same backup. Actual SQL changes still fail checksum verification. This normalization applies only to migration scripts, never imported Markdown originals.
