# SpecSpar

**Rehearse your design review before you submit the RFC.**

[Try the interactive demo](https://sadbody123.github.io/SpecSpar/) · [简体中文](README.zh-CN.md) · [Quick start](QUICKSTART.md) · [How it works](docs/architecture.md) · [Contribute](CONTRIBUTING.md)

> Your RFC says “After committing the order row, the API publishes the event to the broker.”
>
> What delivers the event if the process stops between those steps?

SpecSpar helps the author work through that question, explain the tradeoff and check what actually changed in the next draft. Export the answers, citations and remaining work as Markdown for the real review.

![SpecSpar showing an RFC passage next to the question it prompted and the author's draft response](docs/assets/workbench.png)

*Engineering preview.* This screenshot uses the real workspace with a scripted test provider. The [public demo](https://sadbody123.github.io/SpecSpar/) contains only hand-written examples. Try [event delivery](https://sadbody123.github.io/SpecSpar/#/demo/event-delivery), [rolling migrations](https://sadbody123.github.io/SpecSpar/#/demo/zero-downtime) or [tenant isolation](https://sadbody123.github.io/SpecSpar/#/demo/tenant-isolation) without a key, account or upload.

[Watch the 75-second replay](docs/assets/rehearsal/workflow-replay.webm) · [See the revision](docs/assets/rehearsal/revision-replay.png)

## What happens to a question?

1. **Start with your draft.** Import Markdown, select any attachments and state your goals and constraints. Check the model destination before sending.
2. **Answer up to three questions.** Jump to the cited version, explain a decision or record an unknown. Each question can receive one follow-up.
3. **Revise in your editor.** Submit the new document and [compare the actual changes](docs/assets/recheck.png). The original questions keep their IDs and references.
4. **Make the decision.** A suggestion stays separate from your confirmation. Record missing evidence, accept a risk or mark a concern addressed. Export the preparation notes.

In the order example, the author adds an outbox to make the write atomic. That opens another question about duplicate delivery. The revised RFC explains consumer deduplication and leaves a crash test on the checklist.

## Run locally

Go 1.26+ and Node.js 22.12+ are needed to build. Only the Go executable is needed to run.

```sh
git clone https://github.com/sadbody123/SpecSpar.git
cd SpecSpar
npm ci --prefix frontend
node scripts/build.mjs
./dist/specspar
```

On Windows, start ` .\dist\specspar.exe `. Open [127.0.0.1:8787](http://127.0.0.1:8787). The three examples run entirely without a model.

**To review your own RFC**, restart the Go service with `STUDIO_MODEL_URL` (the OpenAI-compatible base URL, typically ending in `/v1`), `STUDIO_MODEL` and optionally `STUDIO_MODEL_KEY` in its environment. It uses streamed Chat Completions with JSON output. For host-native Ollama the candidate base URL is `http://localhost:11434/v1`. Keep keys on the server. The executable reads environment variables directly.

**Docker Compose** users can copy `.env.example` to `.env`, set a random `STUDIO_ACCESS_TOKEN` of at least 24 characters and run `docker compose up --build`. Use any username and the token as the password. The default published port is loopback only. See [deployment, endpoint configuration and backups](docs/operations.md).

## Boundaries

- This is a single-user, self-hosted workspace. Your chosen model provider receives the selected materials, constraints and answers. Check its data policy before using private documents. SpecSpar has no telemetry. Changing endpoint or model blocks further submissions to old sessions. They remain readable and exportable.
- The server keeps immutable originals, SHA-256 hashes and revision-specific citations. A matching quote proves that the passage exists. Whether it supports the conclusion takes judgment.
- One Markdown RFC, up to four attachments, 48,000 combined UTF-8 bytes, 20 revisions and one active generation per service. There is no automated approval or engineering score.
- [Engineering checks](docs/validation.md) use a deterministic provider. **Live cloud and Ollama compatibility, review quality and repeat use remain unverified.** See the [provider checklist](docs/provider_acceptance.md) and [evaluation cases](evals/README.md).

## Development

One Go HTTP service embeds React, TypeScript and Vite output. SQLite with FTS5, saved request IDs and explicit retries support recovery. Go and TypeScript types come from [one OpenAPI contract](api/openapi.json).

```sh
make quality
cd frontend && npx playwright install chromium && cd ..
npm --prefix frontend run e2e
node scripts/docker-acceptance.mjs
```

A shareable RFC, a false alarm or a cosmetic revision that should stay open makes a valuable contribution. [English and Chinese issues and PRs are welcome](CONTRIBUTING.md). [Roadmap](docs/roadmap.md) · [Security](SECURITY.md)

Code [AGPL-3.0-only](LICENSE) · Authored examples [CC BY 4.0](evals/LICENSE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
