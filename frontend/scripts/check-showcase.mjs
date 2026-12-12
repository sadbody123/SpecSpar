// Exercise the built static site without contacting a Go service or a model.
import { chromium } from "@playwright/test";
import { preview } from "vite";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const remote = process.argv[2];
const server = remote
  ? null
  : await preview({
      configFile: false,
      preview: { host: "127.0.0.1", port: 4192, strictPort: true },
      build: { outDir: path.join(root, ".cache/showcase") },
    });
const url = remote || "http://127.0.0.1:4192/";
const errors = [];
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (res) => {
    if (res.status() >= 400) errors.push(res.url());
  });
  await page.route("**/*", (route) => {
    const href = route.request().url();
    if (!href.startsWith(url) || new URL(href).pathname.includes("/api/")) {
      errors.push(href);
      return route.abort();
    }
    return route.continue();
  });
  async function capture(name) {
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
      name,
    );
    await page.screenshot({
      path: path.join(root, ".cache", name + ".png"),
      fullPage: true,
    });
  }
  await page.goto(url);
  await page.getByRole("heading", { name: /Rehearse your RFC/ }).waitFor();
  await capture("site");
  for (const [i, id] of [
    "event-delivery",
    "zero-downtime",
    "tenant-isolation",
  ].entries()) {
    await page.locator(`.example-card[href="#/demo/${id}"]`).click();
    await page.getByText("RECORDED EXAMPLE — NOT LIVE AI").waitFor();
    for (let step = 0; step < 4; step++)
      await page.getByRole("button", { name: "Next step" }).click();
    await page.getByRole("button", { name: "View changes" }).click();
    await page.locator(".diff-added").first().waitFor();
    if (!i) await capture("site-diff");
    await page.getByRole("link", { name: "Browse examples" }).click();
  }
  await page.getByRole("button", { name: "简体中文" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("site-mobile");
  await page.getByRole("link", { name: "查看案例回放" }).click();
  await page.getByRole("button", { name: "下一步" }).click();
  await page.getByRole("heading", { name: "可靠的订单事件" }).waitFor();
  assert.match(await page.locator(".source-panel").innerText(), /订单/);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture("site-replay-mobile");
  for (const route of ["new", "sessions/private"]) {
    await page.goto(url + "#/" + route);
    await page.locator(".example-grid").waitFor();
    assert.equal(await page.locator("input, textarea").count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Verified three static replays, diffs, mobile and private-route isolation at",
    url,
  );
} finally {
  await browser?.close();
  await server?.close();
}
