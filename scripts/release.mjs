import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const build = spawnSync(
  process.execPath,
  [path.join(root, "scripts/build.mjs")],
  { cwd: root, stdio: "inherit", windowsHide: true },
);
if (build.status !== 0) process.exit(build.status ?? 1);
const sums = [];
for (const [os, arch] of [
  ["windows", "amd64"],
  ["linux", "amd64"],
  ["linux", "arm64"],
  ["darwin", "amd64"],
  ["darwin", "arm64"],
]) {
  const name = `specspar-${os}-${arch}${os === "windows" ? ".exe" : ""}`;
  const target = path.join(root, "dist", name);
  const r = spawnSync(
    "go",
    ["build", "-trimpath", "-ldflags=-s -w", "-o", target, "./cmd/server"],
    {
      cwd: path.join(root, "backend-go"),
      env: { ...process.env, GOOS: os, GOARCH: arch, CGO_ENABLED: "0" },
      stdio: "inherit",
      windowsHide: true,
    },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
  sums.push(
    `${createHash("sha256").update(readFileSync(target)).digest("hex")}  ${name}`,
  );
}
writeFileSync(path.join(root, "dist/SHA256SUMS"), sums.join("\n") + "\n");
for (const file of [
  "LICENSE",
  "NOTICE",
  "THIRD_PARTY_NOTICES.md",
  "QUICKSTART.md",
])
  cpSync(path.join(root, file), path.join(root, "dist", file));
console.log(
  "Cross-compiled release files and checksums in dist/. Validate on each target OS before publishing.",
);
