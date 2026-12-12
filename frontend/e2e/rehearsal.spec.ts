import { test, expect, type Page } from "@playwright/test";
const original =
  "# Event delivery\n\nOrders must not be lost.\n\nAfter committing the order row, the API publishes the event to the broker.\n";
const revised =
  "# Event delivery\n\nOrders and outbox rows commit in one database transaction.\n\nA worker retries until acknowledged. Consumers deduplicate using event_id.\n";
async function create(page: Page, title: string) {
  await page.goto("/#/new");
  await page.getByLabel("Rehearsal title").fill(title);
  await page
    .getByLabel("What decision are you preparing?")
    .fill("Choose reliable event delivery");
  await page
    .getByLabel("Constraints and accepted tradeoffs")
    .fill("One PostgreSQL database; at-least-once delivery is acceptable.");
  await page
    .getByRole("textbox", { name: "RFC Markdown", exact: true })
    .fill(original);
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Start rehearsal", exact: true })
    .click();
  await expect(page).toHaveURL(/sessions\//);
}
test("real Go HTTP lifecycle: evidence, drafts, revision, human decision, export, deletion", async ({
  page,
  request,
}) => {
  await create(page, "Order events integration");
  await expect(
    page.getByRole("heading", {
      name: "What happens if the process stops between committing and publishing?",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Open source passage/ }).click();
  await expect(page.locator(".source-block.highlight")).toContainText(
    "publishes",
  );
  await page
    .getByLabel("Your response", { exact: true })
    .fill("We will use a transactional outbox.");
  await page.reload();
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    "We will use a transactional outbox.",
  );
  await page.getByRole("button", { name: "Save answer" }).click();
  await expect(page.locator(".turn.reviewer")).toBeVisible();
  await page
    .getByLabel("Your response", { exact: true })
    .fill("Consumers deduplicate by event_id; a crash test remains to be run.");
  await page.getByRole("button", { name: "Save answer" }).click();
  await expect(page.locator(".turn.author")).toHaveCount(2);
  const id = page.url().split("/").pop()!;
  const before = await (await request.get(`/api/sessions/${id}`)).json();
  await page
    .getByRole("button", { name: "Revise & recheck", exact: true })
    .click();
  await page.getByLabel("Revised RFC", { exact: true }).fill(revised);
  await page.getByRole("button", { name: "Save revision & recheck" }).click();
  await expect(page.locator(".workspace-heading")).toContainText("v2");
  await expect(page.locator(".diff-added").first()).toBeVisible();
  await expect(page.locator(".assessment")).toBeVisible();
  const after = await (await request.get(`/api/sessions/${id}`)).json();
  expect(after.issues[0].id).toBe(before.issues[0].id);
  expect(after.issues[0].status).toBe("open");
  await expect(
    page
      .locator(".decision")
      .getByText("Your decision needed", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Author-confirmed state")
    .selectOption("needs_evidence");
  await page
    .getByLabel("Decision note")
    .fill("Implementation described; crash test still required.");
  await page.getByRole("button", { name: "Confirm decision" }).click();
  await expect(page.locator(".decision-history")).toContainText(
    "crash test still required",
  );
  const exported = await request.get(`/api/sessions/${id}/export`);
  expect(await exported.text()).toContain(
    "Implementation described; crash test still required.",
  );
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export record", exact: true })
    .click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/\.md$/);
  expect(await download.path()).not.toBeNull();
  await expect(
    page.getByRole("status").filter({ hasText: "Download started" }),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "../.cache/rehearsal-workspace.png",
    fullPage: true,
  });
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByText("More", { exact: true }).click();
  await page.getByRole("button", { name: "Delete rehearsal" }).click();
  await expect(page).toHaveURL(/#\/$/);
  expect((await request.get(`/api/sessions/${id}`)).status()).toBe(404);
});
test("cancel and reload keep a saved session; retry stays explicit", async ({
  page,
}) => {
  await create(page, "[slow] cancel rehearsal");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Retry generation" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Retry generation" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry generation" }).click();
  await expect(page.locator(".issue-view")).toBeVisible({ timeout: 12000 });
});
test("invalid citation and rate limiting show real failures", async ({
  page,
}) => {
  await create(page, "[bad-citation] invalid reference");
  await expect(
    page.getByRole("button", { name: "Retry generation" }),
  ).toBeVisible();
  await expect(page.locator(".issue-view")).toHaveCount(0);
  await create(page, "[rate-limit] provider busy");
  await expect(page.getByRole("alert")).toContainText(
    "Generation did not finish",
  );
  await page.getByText("Diagnostic details", { exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("HTTP 429");
});
test("recorded demo is explicit and bilingual, including mobile", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Rehearse your RFC/ }),
  ).toBeVisible();
  await page.screenshot({
    path: "../.cache/rehearsal-home.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: /Explore a recorded example/ }).click();
  await expect(page.getByText("RECORDED EXAMPLE — NOT LIVE AI")).toBeVisible();
  for (let i = 0; i < 4; i++)
    await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.locator(".source-panel")).toContainText("outbox");
  await page.getByRole("button", { name: "简体中文" }).click();
  await expect(page.getByText("案例回放 — 非实时 AI")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "上一步" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
