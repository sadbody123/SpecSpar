// Records the explicitly labeled, hand-authored replay. No model is called.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
mkdirSync(path.join(root, ".cache"), { recursive: true });
const data = mkdtempSync(path.join(root, ".cache/demo-"));
const assets = path.join(root, "docs/assets/rehearsal");
mkdirSync(assets, { recursive: true });
const server = spawn(
  path.join(
    root,
    `dist/specspar${process.platform === "win32" ? ".exe" : ""}`,
  ),
  ["-listen", "127.0.0.1:8790"],
  {
    env: {
      ...process.env,
      STUDIO_DATA_DIR: data,
      STUDIO_MODEL_URL: "",
      STUDIO_MODEL: "",
      STUDIO_MODEL_KEY: "",
      STUDIO_ACCESS_TOKEN: "",
      STUDIO_PUBLIC_ORIGIN: "",
    },
    stdio: "inherit",
    windowsHide: true,
  },
);
let browser;
try {
  const deadline = Date.now() + 15000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      if ((await fetch("http://127.0.0.1:8790/api/config")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!ready) throw Error("Demo server failed to start");
  browser = await chromium.launch({
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    recordVideo: { dir: data, size: { width: 1440, height: 960 } },
  });
  const page = await context.newPage();
  const video = page.video();
  await page.goto("http://127.0.0.1:8790");
  await page.getByRole("heading", { name: /Rehearse your RFC/ }).waitFor();
  await page.screenshot({
    path: path.join(assets, "home.png"),
    fullPage: true,
  });
  await page.waitForTimeout(10000);
  await page.getByRole("link", { name: /Explore a recorded example/ }).click();
  for (const duration of [15000, 10000, 12000, 13000]) {
    await page.waitForTimeout(duration);
    await page.getByRole("button", { name: "Next step" }).click();
  }
  await page.screenshot({
    path: path.join(assets, "revision-replay.png"),
    fullPage: true,
  });
  await page.waitForTimeout(15000);
  await context.close();
  copyFileSync(await video.path(), path.join(assets, "workflow-replay.webm"));
  console.log(
    "Recorded ~75 seconds, docs/assets/rehearsal/workflow-replay.webm (hand-authored replay, not live AI).",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
  await new Promise((r) =>
    server.exitCode !== null ? r() : server.once("exit", r),
  );
}
