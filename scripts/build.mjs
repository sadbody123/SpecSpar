import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run(
  process.execPath,
  [path.join(root, "frontend/node_modules/typescript/bin/tsc"), "-b"],
  path.join(root, "frontend"),
);
run(
  process.execPath,
  [path.join(root, "frontend/node_modules/vite/bin/vite.js"), "build"],
  path.join(root, "frontend"),
);
const embedded = path.join(root, "backend-go/cmd/server/web/dist");
if (
  path.relative(root, embedded) !==
  path.join("backend-go", "cmd", "server", "web", "dist")
)
  throw Error("Unexpected embedded output path");
rmSync(embedded, { recursive: true, force: true });
mkdirSync(embedded, { recursive: true });
writeFileSync(path.join(embedded, ".gitkeep"), "");
cpSync(path.join(root, "frontend/dist"), embedded, { recursive: true });
mkdirSync(path.join(root, "dist"), { recursive: true });
run(
  "go",
  [
    "build",
    "-trimpath",
    "-o",
    path.join(
      root,
      "dist",
      process.platform === "win32"
        ? "specspar.exe"
        : "specspar",
    ),
    "./cmd/server",
  ],
  path.join(root, "backend-go"),
);
