# SpecSpar · Quick start / 快速开始

[Try the public replay / 体验公开回放](https://sadbody123.github.io/SpecSpar/) · No installation, account or model key required. Run the workspace locally to review your own RFC.

公开页面只展示预设案例，无需安装、注册或模型密钥。要评审自己的 RFC，请在本地运行。

## Local build / 本地构建

Install Go 1.26+ and Node.js 22.12+. 安装 Go 1.26+ 和 Node.js 22.12+ 后执行以下命令。

```sh
git clone https://github.com/sadbody123/SpecSpar.git
cd SpecSpar
npm ci --prefix frontend
node scripts/build.mjs
```

| Platform / 平台 | Run / 启动命令 |
| --- | --- |
| macOS / Linux | `./dist/specspar` |
| Windows PowerShell | `.\dist\specspar.exe` |

Open [127.0.0.1:8787](http://127.0.0.1:8787) to try a recorded example. 在浏览器中打开此地址即可体验本地回放，无需模型。

## Your own RFC / 导入自己的 RFC

Set `STUDIO_MODEL_URL`, `STUDIO_MODEL` and, if needed, `STUDIO_MODEL_KEY` in the server environment, then restart. The Go executable reads process variables directly. Keep keys out of frontend builds. Verify the endpoint before you send any material.

请在服务器进程环境中配置模型后重启。原文、约束和回答会发送给所选端点。会话绑定端点和模型，变更后原会话仍可查看、导出和删除。默认数据位于系统配置目录下的 `SpecSpar` 文件夹。

[English setup](README.md) · [中文说明](README.zh-CN.md) · [Docker and backup](docs/operations.md) · [Model acceptance status](docs/provider_acceptance.md)
