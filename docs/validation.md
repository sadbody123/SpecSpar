# Engineering preview checks

Local run on 2026-12-12 with Windows, Go 1.26, Node 24, Playwright driving Edge, and Docker Desktop (Linux amd64). The public demo is a scripted replay. The browser and container tests exercise the Go service against a deterministic protocol fixture, without a real model or personal documents.

| Check | Result |
| --- | --- |
| Go | `go vet ./...`, `go test -count=1 ./...` passed. Tests include noncanonical session IDs, provider changes, storage failure, evidence provenance, interruption and recovery. |
| Evaluation tools | 12 authored RFCs and 10 constraint pairs validated. `node scripts/eval-smoke.mjs` exercised the three comparison paths and one pair. |
| Web client | `npm --prefix frontend run quality:guard` passed architecture checks, 31 tests, TypeScript and Vite builds. |
| Browser | 11 Playwright scenarios passed. They include the complete rehearsal with a real download, cancellation, bad citations, rate limits, draft isolation, reconfirmation, historical references, mobile recovery, keyboard controls and failed exports. |
| Public build | Three examples completed with a real text diff. English and Chinese UI, Chinese sample content, mobile layout, disabled live routes and no API requests were checked in the static build. |
| Docker | [All 11 checks passed](docker-acceptance.json), including Linux race detection, a read-only non-root container, same-volume lock, forced restart, recovery, backup and deletion. |

Test widths include 320, 390, 720 and 1440 CSS pixels. The 720 × 450 test checks reflow equivalent to a 1440 × 900 window at 200% zoom. Native zoom, assistive technologies and every browser engine have not been independently tested.

## Reproduce

Start from [the build instructions](../QUICKSTART.md). The Playwright scripts default to Chromium. Set `E2E_BROWSER_CHANNEL=msedge` if using an installed Edge.

```sh
make quality
cd frontend
npx playwright install chromium
npm run e2e
npm run build:demo
node scripts/check-showcase.mjs
cd ..
node scripts/eval-smoke.mjs
node scripts/docker-acceptance.mjs
```

[Public landing page](assets/showcase.png) · [Chinese mobile replay](assets/mobile.png) · [Workspace](assets/workbench.png) · [Revision check](assets/recheck.png)

## Still open

Real cloud and local Ollama compatibility, evidence quality, missed defects, false closure suggestions and actual adoption all require separate evaluation. See the [provider checklist](provider_acceptance.md), [evaluation set](../evals/README.md) and [roadmap](roadmap.md).
