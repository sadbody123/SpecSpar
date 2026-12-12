# Operations, privacy and recovery

## Local run

Follow the [quick start](../QUICKSTART.md) to build `specspar`. Run it without flags to serve http://127.0.0.1:8787. Use `-listen 127.0.0.1:PORT` to change the local port.

The default directory is `SpecSpar` under the OS configuration directory. Override it with `STUDIO_DATA_DIR` or `-data-dir ABSOLUTE_PATH`. The flag takes precedence. Choose a private local directory dedicated to this application. An OS lock enforces one server per data directory and releases on process exit, including a crash. Leave the lock file in place and avoid network or multi-host volumes.

## Model connection

Set `STUDIO_MODEL_URL` to an OpenAI-compatible base URL ending in the appropriate API prefix (often `/v1`), `STUDIO_MODEL` to an available model ID, and optionally `STUDIO_MODEL_KEY`. The server adds `/chat/completions`. Go reads process variables directly. Docker Compose can supply these variables from `.env`. Keep provider secrets out of frontend builds and URL paths.

For host-native Ollama, the candidate URL is `http://localhost:11434/v1`. Inside a container, localhost refers to that container. The adapter rejects cleartext non-loopback provider URLs, including HTTP on `host.docker.internal`. Run SpecSpar on the host or use an HTTPS model endpoint. [Real-provider acceptance](provider_acceptance.md) remains pending.

**Check the destination before starting a session.** SpecSpar sends the selected materials, goals, constraints and answers to that endpoint. The provider controls its retention policy and billing. A local proxy may forward requests elsewhere. The app has no telemetry. Drafts use the current tab's `sessionStorage` when available. Submitted materials live on the server. Treat browser drafts, exports and backups as private.

SpecSpar stores a hash of the session ID, endpoint and model ID to bind the session to its original destination. Rotating the API key alone preserves this binding. If the endpoint or model changes or the binding is missing, you can still view, export or delete the session. Replies, revisions, generation retries and decisions are blocked. Restore the original endpoint and model settings and restart the server to continue a bound session. For an unbound session or a different provider, export the old record and start a new rehearsal with the source Markdown after checking the new destination.

## Docker and remote access

Copy `.env.example` to `.env` in the repository root and set an unpredictable `STUDIO_ACCESS_TOKEN` of at least 24 characters. Leave the three model variables empty for replay only. Run `docker compose up --build`. Open http://127.0.0.1:8787 and use any Basic Auth username with the token as the password. API clients can send `Authorization: Bearer ...`.

Compose publishes only on loopback, stores data in a named volume and runs as a non-root container user. The default public origin is a placeholder. For local use the browser connects over loopback HTTP.

For remote use, set `STUDIO_PUBLIC_ORIGIN=https://your-host.example`, configure TLS and preserve the original Host and Origin at your reverse proxy. Disable buffering for `/api/sessions/*/events`, allow long SSE responses and keep the raw HTTP port private. Protect both frontend and API. All authenticated clients share a single user's workspace.

## Backup / restore

Stop the server, then copy the **whole data directory**, including `rehearsal.db` and `originals/`, into a protected backup. Copying only the DB loses original material. Restore into a new private directory while the server is stopped, then start with that directory. Keep the previous copy until you have opened and exported a restored rehearsal successfully. There is no live backup endpoint in this release.

Deletion removes the session, active request ledger, search entries and managed original files. Minimal records retain IDs, timestamps and request hashes to finish cleanup after a crash and prevent delayed retries from recreating data. They contain no source text or answers. Your imported file, backups and exported Markdown remain untouched. Deletion cannot guarantee forensic erasure.

## Failures

| Symptom | Recovery |
| --- | --- |
| Provider rate limit, timeout, broken stream or malformed JSON | Submitted inputs are saved. Resolve the provider issue and retry explicitly. |
| 409 conflict | Another generation may be running. Wait, refresh and compare the saved state before resubmitting. |
| 410 deleted request | A delayed retry targets a deleted session. Start a new rehearsal if needed. |
| 412 provider mismatch | Check the [model binding](#model-connection) before continuing. |
| Interrupted generation after restart | Inspect the saved session and retry explicitly. Partial responses are discarded. |
| Storage error | Check permissions and free space. Restore checksum failures from a matching whole-directory backup. Never edit managed originals. |
| One damaged session | Other sessions can still open. Keep a backup for investigation before deleting affected data. |
| Unconfigured model | Recorded examples remain available. Configure a model before creating a session. |

To update, stop, back up, replace the binary and restart. SQLite migrations are additive and recorded with checksums. A rollback to an older binary should use a corresponding old backup rather than downgrade the database in place.

## Reproduce container acceptance

Run `node scripts/docker-acceptance.mjs` from the repository root with Docker running and Node 22.12+. It builds the production and test fixture images and runs Go tests, vet and race checks in Linux. With disposable containers and volumes it checks authentication, source bytes, SSE, the complete rehearsal, SIGKILL/restart, request deduplication, concurrent-writer rejection, offline backup/restore and deletion. It removes its own containers and volumes, retains the images and build cache, and writes `.cache/docker-acceptance/latest.json`.

If the default Go module proxy is unavailable, set `STUDIO_BUILD_GOPROXY` to a trusted mirror or pass `--build-arg GOPROXY=...` to `docker build`. Module checksums remain enforced. Use `--skip-build` only with unchanged sources and existing images. `STUDIO_TEST_IMAGE` can select a different tag. This test covers the protocol. Cloud and Ollama models require separate acceptance.
