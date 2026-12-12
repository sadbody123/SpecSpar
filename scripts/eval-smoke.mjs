// Exercise the Go comparison collector with an explicit protocol fixture.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
mkdirSync(path.join(root, ".cache"), { recursive: true });
const dir = mkdtempSync(path.join(root, ".cache/eval-smoke-"));
const binary = path.join(
  dir,
  process.platform === "win32" ? "fixture.exe" : "fixture",
);
const build = spawnSync("go", ["build", "-o", binary, "./cmd/testprovider"], {
  cwd: path.join(root, "backend-go"),
  stdio: "inherit",
  windowsHide: true,
});
if (build.status !== 0) process.exit(build.status ?? 1);
const server = spawn(binary, [], {
  env: { ...process.env, FIXTURE_ADDR: "127.0.0.1:8791" },
  stdio: "inherit",
  windowsHide: true,
});
try {
  const deadline = Date.now() + 10000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      if ((await fetch("http://127.0.0.1:8791/health")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!ready) throw Error("Fixture unavailable");
  const result = spawnSync(
    "go",
    ["run", "./cmd/eval", "-mode", "run", "-limit", "1", "-out", dir],
    {
      cwd: path.join(root, "backend-go"),
      env: {
        ...process.env,
        STUDIO_MODEL_URL: "http://127.0.0.1:8791/v1",
        STUDIO_MODEL: "protocol-fixture",
        STUDIO_MODEL_KEY: "",
      },
      stdio: "inherit",
      windowsHide: true,
    },
  );
  if (result.status !== 0) throw Error("Evaluation command failed");
  const runDir = readdirSync(dir, { withFileTypes: true }).find((d) =>
    d.isDirectory(),
  );
  const runs = JSON.parse(
    readFileSync(path.join(dir, runDir.name, "private-runs.json"), "utf8"),
  );
  if (
    runs.length !== 5 ||
    runs.some((r) => r.error || r.input_tokens < 0 || r.cost_usd !== null)
  )
    throw Error("Evaluation collector lost a result, metric or failure");
  console.log(
    "Protocol-only comparison smoke passed. No model quality was measured.",
  );
} finally {
  server.kill();
  await new Promise((r) =>
    server.exitCode !== null ? r() : server.once("exit", r),
  );
}
