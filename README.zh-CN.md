# SpecSpar

**在正式评审前，用自己的 RFC 演练一次技术方案评审。**

[在线体验](https://sadbody123.github.io/SpecSpar/) · [English](README.md) · [快速启动](QUICKSTART.md) · [系统架构](docs/architecture.md) · [参与贡献](CONTRIBUTING.md)

> 方案写着「订单写入数据库后，API 将事件发送到消息队列」。如果进程在这两步之间崩溃，谁来补发事件？

SpecSpar 帮助方案作者把问题定位到原文，解释取舍，修改文档后逐项复核，最后导出附有依据、回应和验证待办的 Markdown 准备稿。

![问题列表、带引用高亮的 RFC 和回应草稿](docs/assets/workbench.png)

当前为**工程预览版**。截图来自真实工作台，问题由测试服务提供。公开网页只提供手写案例回放，无需登录、密钥或上传文件。可直接体验[订单事件投递](https://sadbody123.github.io/SpecSpar/#/demo/event-delivery)、[零停机迁移](https://sadbody123.github.io/SpecSpar/#/demo/zero-downtime)和[多租户缓存隔离](https://sadbody123.github.io/SpecSpar/#/demo/tenant-isolation)。右上角可切换中文。

[观看 75 秒案例回放](docs/assets/rehearsal/workflow-replay.webm) · [查看修订效果](docs/assets/rehearsal/revision-replay.png)

## 一条问题如何走完评审

1. 导入 Markdown 方案和选定的附件，写清目标与约束。确认模型端点和材料去向。
2. 逐个处理最多三个问题。可以定位原文、解释取舍或记录未知项，每题最多一次追问。
3. 在原编辑器中修改 RFC 并提交新版本。[对照实际差异](docs/assets/recheck.png)，沿用原问题和历史引用复核。
4. 由作者确认文档已回应、仍需证据或接受风险。模型无法替作者关闭问题。导出 Markdown 后，可带着未验证事项进入正式评审。

在订单案例里，作者补上事务发件箱后，又需要说明重复投递时如何防止重复记账。修订稿增加了消费者去重方案，故障注入测试仍保留在待办中。

## 在本地运行

构建需要 Go 1.26+ 和 Node.js 22.12+。运行时只需要一个 Go 程序。

```sh
git clone https://github.com/sadbody123/SpecSpar.git
cd SpecSpar
npm ci --prefix frontend
node scripts/build.mjs
./dist/specspar
```

Windows 下运行 ` .\dist\specspar.exe `，打开 [127.0.0.1:8787](http://127.0.0.1:8787)。内置回放无需模型。

**演练自己的 RFC** 时，在 Go 服务进程的环境中设置 `STUDIO_MODEL_URL`、`STUDIO_MODEL` 和按需设置的 `STUDIO_MODEL_KEY`，然后重启服务。端点需支持流式 Chat Completions 和 JSON 输出，基础地址通常以 `/v1` 结尾。本机 Ollama 可尝试 `http://localhost:11434/v1`。程序直接读取环境变量，请勿将密钥写入前端。

**使用 Docker Compose** 时，将 `.env.example` 复制为 `.env`，设置至少 24 个字符的随机 `STUDIO_ACCESS_TOKEN`，运行 `docker compose up --build`。访问时可输入任意用户名，密码为该令牌。默认仅映射本机回环端口。详见[部署、模型连接与备份](docs/operations.md)。

## 使用边界

- 单用户自托管，默认无遥测。所选材料、约束和回答会发给你确认的模型端点，私有文档请先检查供应商政策。变更端点或型号后，旧会话仍可查看和导出，后续提交会被阻止。
- 服务端保留原始 Markdown、SHA-256 及按版本绑定的引用。引用存在性检查无法判断论证是否成立，仍需作者复核。
- 每次支持一份 Markdown RFC 和最多四个附件，合计 48,000 个 UTF-8 字节。每份 RFC 最多 20 版，同一服务同时运行一个生成任务。
- [工程验收](docs/validation.md)使用可复现的协议测试服务。**真实云端模型、Ollama、问题质量和用户复用情况仍待验证。** 详见[模型验收清单](docs/provider_acceptance.md)和[评测集](evals/README.md)。

## 参与贡献

项目使用 Go、SQLite/FTS5、React、TypeScript 和 Vite。前后端类型从[同一份 OpenAPI 契约](api/openapi.json)生成。

欢迎提交可公开的 RFC、误报反例、只改措辞的无效修订、译文或代码。[支持中英文 Issue 和 PR](CONTRIBUTING.md)。[路线图](docs/roadmap.md) · [安全反馈](SECURITY.md)

代码采用 [AGPL-3.0-only](LICENSE)，自编案例采用 [CC BY 4.0](evals/LICENSE.md)。另见[第三方声明](THIRD_PARTY_NOTICES.md)。
