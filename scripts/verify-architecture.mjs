import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const root = fileURLToPath(new URL("../", import.meta.url));
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
}
const active = files(path.join(root, "frontend/src")).filter(
  (p) => /\.(tsx?|js)$/.test(p) && !p.includes(`${path.sep}wailsjs${path.sep}`),
);
for (const file of active) {
  const source = readFileSync(file, "utf8");
  if (
    /from\s+['"][^'"]*wails|window\.go|VITE_.*(?:KEY|TOKEN)|localStorage.*(?:api.?key|model.?key)/i.test(
      source,
    )
  )
    throw Error(`Unsupported browser dependency or secret: ${file}`);
}
const spec = JSON.parse(
  readFileSync(path.join(root, "api/openapi.json"), "utf8"),
);
if (spec.openapi !== "3.0.3")
  throw Error("One OpenAPI 3.0 contract is required");
for (const field of [
  "ReviewSession",
  "DocumentRevision",
  "Issue",
  "Turn",
  "EvidenceRef",
])
  if (!spec.components.schemas[field]) throw Error(`Missing ${field}`);
console.log(
  "Architecture: browser HTTP client, server-held model configuration, one OpenAPI contract.",
);
const dependencies = execFileSync("go", ["list", "-deps", "./cmd/server"], {
  cwd: path.join(root, "backend-go"),
  encoding: "utf8",
});
if (
  /internal\/(application\/desktop|infrastructure\/legacysqlite)|wailsapp|gogf\//.test(
    dependencies,
  )
)
  throw Error(
    "Production server must not import legacy desktop business logic or another web framework",
  );
console.log(
  "Production dependency graph: Go HTTP + rehearsal storage; no legacy desktop runtime.",
);
