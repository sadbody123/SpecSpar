// Reproducible container acceptance. Uses a separate, explicitly labelled Go
// protocol fixture; no real provider credentials, Python, or public service.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const image = process.env.STUDIO_TEST_IMAGE || "specspar:review";
const fixtureImage = `${image}-protocol`;
const buildArgs = process.env.STUDIO_BUILD_GOPROXY
  ? ["--build-arg", `GOPROXY=${process.env.STUDIO_BUILD_GOPROXY}`]
  : [];
const prefix = `studio-acceptance-${randomUUID().slice(0, 8)}`;
const app = `${prefix}-app`,
  fixture = `${prefix}-fixture`;
const volume = `${prefix}-data`,
  backup = `${prefix}-backup`;
const token = `test-only-${randomUUID()}`;
const containers = new Set(),
  volumes = new Set();
const report = {
  at: new Date().toISOString(),
  image,
  protocolOnly: true,
  checks: [],
  passed: false,
};
let base;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function docker(...args) {
  const { stdout } = await exec("docker", args, {
    cwd: root,
    windowsHide: true,
    timeout: 600000,
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout.trim();
}
function checked(name) {
  report.checks.push(name);
  console.log(`PASS ${name}`);
}
async function remove(name) {
  if (containers.has(name)) {
    await docker("rm", "-f", name);
    containers.delete(name);
  }
}
const config = [
  "-e",
  `STUDIO_ACCESS_TOKEN=${token}`,
  "-e",
  "STUDIO_PUBLIC_ORIGIN=https://localhost",
  "-e",
  "STUDIO_MODEL_URL=http://127.0.0.1:8799/v1",
  "-e",
  "STUDIO_MODEL=protocol-fixture",
];
async function start(data = volume) {
  await remove(fixture);
  await remove(app);
  await docker(
    "run",
    "-d",
    "--name",
    app,
    "--read-only",
    "--tmpfs",
    "/tmp",
    "-p",
    "127.0.0.1::8787",
    "-v",
    `${data}:/data`,
    ...config,
    image,
  );
  containers.add(app);
  base = `http://${await docker("port", app, "8787/tcp")}`;
  for (let n = 0; n < 100; n++) {
    try {
      if ((await request("/api/config")).ok) break;
    } catch {}
    if (n === 99) throw Error("Container did not become ready");
    await pause(200);
  }
  await docker(
    "run",
    "-d",
    "--name",
    fixture,
    "--network",
    `container:${app}`,
    "--read-only",
    fixtureImage,
  );
  containers.add(fixture);
  // The fixture is tiny but wait for its explicit listening log before inference.
  for (let n = 0; n < 50; n++) {
    const result = await exec("docker", ["logs", fixture], {
      windowsHide: true,
    });
    if ((result.stdout + result.stderr).includes("TEST PROTOCOL FIXTURE ONLY"))
      return;
    await pause(100);
  }
  throw Error("Protocol fixture failed to start");
}
async function request(path, method = "GET", body, auth = true) {
  return fetch(base + path, {
    method,
    headers: {
      ...(auth ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
}
async function json(path, method = "GET", body) {
  const response = await request(path, method, body);
  const value = await response.json();
  assert.equal(response.status, 200, JSON.stringify(value));
  return value;
}
async function done(id) {
  for (let n = 0; n < 100; n++) {
    const s = await json(`/api/sessions/${id}`);
    if (s.generation.status !== "running") {
      assert.equal(
        s.generation.status,
        "completed",
        JSON.stringify(s.generation),
      );
      return s;
    }
    await pause(150);
  }
  throw Error("Generation timed out");
}
try {
  if (!process.argv.includes("--skip-build"))
    await docker("build", ...buildArgs, "-t", image, ".");
  await docker("build", ...buildArgs, "--target", "verification", ".");
  checked("Linux Go tests, vet and storage/generation race detector in the build image");
  await docker(
    "build",
    ...buildArgs,
    "--target",
    "protocol-fixture",
    "-t",
    fixtureImage,
    ".",
  );
  report.imageID = await docker(
    "image",
    "inspect",
    image,
    "--format",
    "{{.Id}}",
  );
  report.platform = await docker(
    "image",
    "inspect",
    image,
    "--format",
    "{{.Os}}/{{.Architecture}}",
  );
  checked("production and separate protocol-fixture image builds");
  for (const name of [volume, backup]) {
    await docker("volume", "create", name);
    volumes.add(name);
  }
  const rejected = `${prefix}-rejected`;
  containers.add(rejected);
  await assert.rejects(
    docker("run", "--name", rejected, "--tmpfs", "/data", image),
    /remote binding requires/,
  );
  await remove(rejected);
  checked("remote binding without access protection fails closed");
  await start();
  assert.equal(
    (await request("/api/config", "GET", undefined, false)).status,
    401,
  );
  assert.equal(await docker("exec", app, "id", "-u"), "10001");
  await docker(
    "exec",
    app,
    "sh",
    "-c",
    "! command -v node && ! command -v python && ! command -v protocol-fixture",
  );
  const html = await (await request("/")).text();
  assert.match(html, /<div id="root">/);
  const asset = html.match(/src="([^"]+\.js)"/)[1];
  assert.equal((await request(asset)).status, 200);
  assert.equal((await json("/api/config")).model, "protocol-fixture");
  checked(
    "authenticated embedded frontend; non-root, read-only, Go-only runtime",
  );
  const duplicate = `${prefix}-duplicate`;
  containers.add(duplicate);
  await assert.rejects(
    docker(
      "run",
      "--name",
      duplicate,
      "-v",
      `${volume}:/data`,
      ...config,
      image,
    ),
    /already in use/,
  );
  await remove(duplicate);
  checked("concurrent process on the same data volume rejected");

  const input = {
    request_id: randomUUID(),
    title: "Container recovery [slow]",
    goal: "Reliable delivery",
    constraints: "One worker",
    language: "en",
    primary: {
      name: "design.md",
      markdown:
        "\ufeff# 订单事件\r\n\r\nCommit the order, then publish the event.\r\n\r\n```yaml\r\n  delivery: direct\r\n```\r\n",
    },
    attachments: [
      {
        name: "constraints.md",
        markdown: "# Constraints\n\nNo planned downtime.",
      },
    ],
  };
  let s = await json("/api/sessions", "POST", input);
  const id = s.id;
  const stream = await request(`/api/sessions/${id}/events`);
  const reader = stream.body.getReader();
  assert.match(
    new TextDecoder().decode((await reader.read()).value),
    /event: state/,
  );
  await reader.cancel();
  s = await done(id);
  assert.equal(s.documents[0].markdown, input.primary.markdown);
  assert.equal(s.issues.length, 1);
  assert.equal((await json("/api/sessions", "POST", input)).id, id);
  assert.equal(
    (
      await request("/api/sessions", "POST", {
        ...input,
        title: "conflicting request",
      })
    ).status,
    409,
  );
  checked(
    "UTF-8/BOM/CRLF source integrity, scoped citations, SSE and create deduplication",
  );
  const issueID = s.issues[0].id;
  const reply = {
    request_id: randomUUID(),
    expected_version: s.version,
    issue_id: issueID,
    text: "Commit an outbox row in the same transaction.",
  };
  s = await json(`/api/sessions/${id}/replies`, "POST", reply);
  assert.equal(s.generation.status, "running");
  const target = s.generation.target_turn_id;
  await docker("kill", "--signal", "KILL", app);
  await start();
  s = await json(`/api/sessions/${id}`);
  assert.equal(s.generation.status, "failed");
  assert.equal(s.turns.length, 1);
  assert.equal(s.turns[0].text, reply.text);
  assert.equal(s.generation.target_turn_id, target);
  assert.equal(
    (await json(`/api/sessions/${id}/replies`, "POST", reply)).turns.length,
    1,
  );
  await json(`/api/sessions/${id}/retry`, "POST");
  s = await done(id);
  assert.equal(s.turns.length, 2);
  assert.equal(s.turns[1].issue_id, issueID);
  checked(
    "SIGKILL + container recreation preserves answers, request ledger and follow-up target",
  );
  const revision = {
    request_id: randomUUID(),
    expected_version: s.version,
    primary: {
      name: "design.md",
      markdown:
        "# Revised\n\nCommit order and outbox atomically; consumers deduplicate events.\n",
    },
  };
  await json(`/api/sessions/${id}/revisions`, "POST", revision);
  s = await done(id);
  assert.equal(s.issues[0].id, issueID);
  assert.equal(s.issues[0].status, "open");
  assert.equal(s.issues[0].suggested_status, "resolved");
  s = await json(`/api/sessions/${id}/issues/${issueID}`, "PATCH", {
    request_id: randomUUID(),
    expected_version: s.version,
    status: "needs_evidence",
    note: "Verify crash scenarios before closure.",
  });
  const exported = await (await request(`/api/sessions/${id}/export`)).text();
  assert.match(exported, /Verify crash scenarios/);
  assert.match(exported, /SHA-256/);
  checked(
    "revision recheck retains issue IDs; author confirms; Markdown export contains provenance",
  );

  const cancelledInput = { ...input, request_id: randomUUID() };
  const cancelled = await json("/api/sessions", "POST", cancelledInput);
  assert.equal(
    (await json(`/api/sessions/${cancelled.id}/cancel`, "POST")).generation
      .status,
    "cancelled",
  );
  await pause(300);
  assert.equal(
    (await json(`/api/sessions/${cancelled.id}`)).generation.status,
    "cancelled",
  );
  await json(`/api/sessions/${cancelled.id}`, "DELETE");
  checked("cancellation survives late output and deletion");

  await remove(fixture);
  await docker("stop", "-t", "10", app);
  // Consistent offline backup of the complete data directory, not just the DB.
  await docker(
    "run",
    "--rm",
    "--entrypoint",
    "sh",
    "-v",
    `${volume}:/source:ro`,
    "-v",
    `${backup}:/data`,
    image,
    "-c",
    "cp -a /source/. /data/",
  );
  await start(backup);
  assert.equal(
    await (await request(`/api/sessions/${id}/export`)).text(),
    exported,
  );
  assert.equal((await json("/api/sessions", "POST", input)).id, id);
  checked(
    "offline whole-directory backup/restore preserves export and idempotency",
  );
  await json(`/api/sessions/${id}`, "DELETE");
  assert.equal((await request(`/api/sessions/${id}`)).status, 404);
  await start(backup);
  assert.equal((await json("/api/sessions")).length, 0);
  assert.equal((await request("/api/sessions", "POST", input)).status, 410);
  await docker("exec", app, "test", "!", "-e", `/data/originals/${id}`);
  checked("deletion persists through restart and removes original files");
  report.passed = true;
} catch (error) {
  report.error = String(error);
  for (const name of containers) {
    try {
      const logs = await exec("docker", ["logs", "--tail", "20", name], {
        windowsHide: true,
      });
      console.error(logs.stdout, logs.stderr);
    } catch {}
  }
  throw error;
} finally {
  for (const name of [...containers].reverse()) {
    try {
      await remove(name);
    } catch (error) {
      console.error(`Cleanup ${name}: ${error}`);
    }
  }
  for (const name of volumes) {
    try {
      await docker("volume", "rm", name);
    } catch (error) {
      console.error(`Cleanup ${name}: ${error}`);
    }
  }
  const out = new URL("../.cache/docker-acceptance/", import.meta.url);
  mkdirSync(out, { recursive: true });
  writeFileSync(
    new URL("latest.json", out),
    JSON.stringify(report, null, 2) + "\n",
  );
}
