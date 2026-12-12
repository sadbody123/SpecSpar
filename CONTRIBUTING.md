# Contributing / 贡献指南

SpecSpar helps RFC authors rehearse a design review. We welcome issues and pull requests in English or Chinese. Try the [public replay](https://sadbody123.github.io/SpecSpar/) or [run the workspace locally](QUICKSTART.md).

欢迎用中文或英文提交问题、案例、翻译和代码。反馈演练结果时，请注明使用的是公开回放、测试替身还是真实模型。请勿提交私有文档、凭据、数据库或可识别试用者的信息。

## Submitting a change / 提交改动

Fork the repository, work on a branch in your fork and open a pull request against `main`. The repository owner, @sadbody123, reviews contributions. If you push changes after approval, request another review.

请先 Fork 仓库，在自己的分支上修改，然后向本仓库的 `main` 提交 PR。外部贡献由仓库所有者 @sadbody123 审核。获批后如果又提交了修改，请重新请求审核。

## Before changing behavior

Read the [architecture](docs/architecture.md) and the [roadmap](docs/roadmap.md). Preserve evidence links across revisions. Authors decide which issues are resolved. Keep failure visible and retry explicit.

Business rules, provider calls, import and export belong in Go. React owns presentation and browser form state. Change `api/openapi.json` first, then regenerate Go and TypeScript types. Keep API keys in Go process configuration. Changes to model selection must preserve session binding to the original endpoint and model ID.

## Checks

```sh
cd frontend && npm ci
cd ../backend-go
go generate ./internal/contract
go vet ./...
go test ./...
go run ./cmd/eval -mode validate
cd ../frontend
npm run generate
npm run quality:guard
npx playwright install chromium
npm run e2e
```

E2E builds the Go server and uses a separate deterministic protocol endpoint. Some browser tests simulate network errors. Model quality requires [separate acceptance](docs/provider_acceptance.md). With Edge installed, set `E2E_BROWSER_CHANNEL=msedge` to use it instead of installing Chromium. Test data goes to isolated `.cache/rehearsal-e2e-*` directories.

Use focused tests for meaningful state, provenance or failure risks. Explain validation and limitations in the PR. A changed model prompt requires versioning and comparison against both false-positive and defect cases.

## Case contributions

Provide a short original RFC, constraints, the consequential issue (or justified tradeoff), an author explanation, and a revised or cosmetic version. Identify the source and license. Never submit confidential employer documents, credentials or identifiable trial participants. Project-authored material is CC BY 4.0; outside material retains its original license and permission record.

案例也欢迎中文。请明确“真实缺陷”和“合理取舍”的区别，引用存在不等于能够支持结论。不要只提交模型表现好的案例；误报、错误关闭和未能完成的演练同样重要。

## Licensing

Code contributions use [AGPL-3.0-only](LICENSE). Original project scenarios use [CC BY 4.0](evals/LICENSE.md).
