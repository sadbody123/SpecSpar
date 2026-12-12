# SpecSpar security and private materials

Report sensitive vulnerabilities privately through the repository's available security reporting channel. Do not include provider keys, private RFCs, database files or identifiable trial participants in public issues. If no private channel is configured, ask the maintainer for a secure contact before sharing exploit details.

The [public demo](https://sadbody123.github.io/SpecSpar/) only replays authored examples. Use a self-hosted instance for your own RFCs. The workspace is single-user. The default listener binds loopback and allows local access without a token. Set `STUDIO_ACCESS_TOKEN` on shared machines. A non-loopback listener requires a token of at least 24 characters and an HTTPS public origin behind a TLS reverse proxy. Basic Auth protects browser resources and SSE. API clients may use Bearer authentication.

The Go server owns provider credentials. Selected materials, constraints and answers go to the configured endpoint. A local endpoint may relay to a cloud service. The app has no telemetry. Check the destination before creating a rehearsal. If the endpoint or model changes, or a saved session lacks a binding, SpecSpar blocks replies, revisions, retries and decisions. You can still view, export or delete that session. The binding cannot detect changes behind the same URL and model ID.

Treat imported Markdown, model output and exported Markdown as untrusted. The reader skips raw HTML and automatic image loading. Review exports before opening them in another renderer or publishing them. Citation validation checks the source location. Check the meaning of every quote yourself. Instructions embedded in documents can influence a model's reasoning.

Back up the whole private data directory while the server is stopped. Deletion removes the session and its managed files. Minimal deletion records prevent delayed requests from recreating the session. Protect browser drafts, external exports and backups separately.

See [operations](docs/operations.md), [architecture](docs/architecture.md) and [provider acceptance](docs/provider_acceptance.md). Never treat a model assessment as an engineering approval.
