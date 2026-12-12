import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const cache = path.join(root, ".cache");
mkdirSync(cache, { recursive: true });
const runDir = mkdtempSync(path.join(cache, "rehearsal-e2e-"));
const suffix = process.platform === "win32" ? ".exe" : "";
function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32" && cmd === "npx",
  });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
run(process.execPath, [path.join(root, "scripts/build.mjs")], root);
const fixture = path.join(runDir, `testprovider${suffix}`);
run(
  "go",
  ["build", "-o", fixture, "./cmd/testprovider"],
  path.join(root, "backend-go"),
);
const port = Number(process.env.E2E_FRONTEND_PORT || 4175);
const fixturePort = Number(process.env.E2E_PROVIDER_PORT || 8799);
const children = [];
function start(cmd, args, env) {
  const child = spawn(cmd, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: "inherit",
    windowsHide: true,
  });
  children.push(child);
  return child;
}
async function ready(url, child) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw Error(`Server exited: ${child.exitCode}`);
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw Error(`Server did not become ready: ${url}`);
}
try {
  const model = start(fixture, [], {
    FIXTURE_ADDR: `127.0.0.1:${fixturePort}`,
  });
  await ready(`http://127.0.0.1:${fixturePort}/health`, model);
  const server = start(
    path.join(root, `dist/specspar${suffix}`),
    ["-listen", `127.0.0.1:${port}`],
    {
      STUDIO_DATA_DIR: path.join(runDir, "data"),
      STUDIO_MODEL_URL: `http://127.0.0.1:${fixturePort}/v1`,
      STUDIO_MODEL: "protocol-fixture",
      STUDIO_MODEL_KEY: "",
      STUDIO_ACCESS_TOKEN: "",
      STUDIO_PUBLIC_ORIGIN: "",
    },
  );
  await ready(`http://127.0.0.1:${port}/api/config`, server);
  const test = spawn(
    process.execPath,
    [
      path.join(root, "frontend/node_modules/@playwright/test/cli.js"),
      "test",
      ...process.argv.slice(2),
    ],
    {
      cwd: path.join(root, "frontend"),
      env: { ...process.env, E2E_FRONTEND_PORT: String(port) },
      stdio: "inherit",
      windowsHide: true,
    },
  );
  process.exitCode = await new Promise((resolve, reject) => {
    test.on("error", reject);
    test.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  for (const child of children.reverse()) {
    child.kill();
    await new Promise((r) =>
      child.exitCode !== null ? r() : child.once("exit", r),
    );
  }
}
