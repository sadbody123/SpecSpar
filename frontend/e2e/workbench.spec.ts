import {
  test,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

const markdown =
  "# Order event delivery\n\n## Goal\nOrders must not be lost.\n\n## Delivery\nAfter committing the order row, the API publishes the event to the broker.\n";
const revised =
  "# Order event delivery\n\n## Goal\nOrders must not be lost.\n\n## Delivery\nOrders and outbox records commit in the same transaction. A durable worker retries delivery. Consumers deduplicate by event_id.\n";
async function savedSession(request: APIRequestContext, title: string) {
  const result = await request.post("/api/sessions", {
    data: {
      request_id: crypto.randomUUID(),
      title,
      goal: "Prepare the event delivery design",
      constraints: "One service owner",
      language: "en",
      primary: { name: "events.md", markdown },
      attachments: [],
    },
  });
  expect(result.ok()).toBeTruthy();
  const initial = await result.json();
  await expect
    .poll(
      async () =>
        (await (await request.get(`/api/sessions/${initial.id}`)).json())
          .generation.status,
    )
    .not.toBe("running");
  return (await request.get(`/api/sessions/${initial.id}`)).json();
}
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((node) => node === document.activeElement))
      return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}
async function noPageOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
}

test("three questions stay identifiable; wide reading preserves per-question drafts", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await savedSession(request, "Order event delivery");
  await page.goto(`/#/sessions/${session.id}`);
  await expect(page.locator(".issue-nav-item")).toHaveCount(3);
  await expect(page.locator(".issue-nav-item").nth(1)).toContainText(
    "What prevents duplicate processing?",
  );
  await page
    .getByLabel("Your response", { exact: true })
    .fill(
      "We can commit the order and an outbox record in one transaction, then retry delivery from a worker.",
    );
  await page.locator(".issue-nav-item").nth(1).click();
  await page
    .getByLabel("Your response", { exact: true })
    .fill("A separate draft about idempotency.");
  await page.locator(".issue-nav-item").first().click();
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    "We can commit the order and an outbox record in one transaction, then retry delivery from a worker.",
  );
  const before = await page
    .locator(".document-pane")
    .evaluate((node) => node.getBoundingClientRect().width);
  await page
    .getByRole("button", { name: "Collapse question navigation" })
    .click();
  await expect(page.locator(".issue-nav")).toBeHidden();
  expect(
    await page
      .locator(".document-pane")
      .evaluate((node) => node.getBoundingClientRect().width),
  ).toBeGreaterThan(before);
  await page
    .getByLabel("Current question", { exact: true })
    .selectOption(session.issues[1].id);
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    "A separate draft about idempotency.",
  );
  await page.reload();
  await expect(page.locator(".issue-nav")).toBeHidden();
  await page
    .getByLabel("Current question", { exact: true })
    .selectOption(session.issues[1].id);
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    "A separate draft about idempotency.",
  );
  await page
    .getByRole("button", { name: "Expand question navigation" })
    .click();
  await page.locator(".issue-nav-item").first().click();
  await page.locator(".references .reference").first().click();
  await expect(page.locator(".source-block.highlight")).toContainText(
    "publishes the event",
  );
  await expect(page.locator(".source-block.highlight .line-no")).toHaveText(
    "6",
  );
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await noPageOverflow(page);
  await page.screenshot({
    path: "../.cache/workbench-desktop.png",
    fullPage: true,
  });
});

test("historical evidence has an explicit return and old decisions need reconfirmation", async ({
  page,
  request,
}) => {
  const s = await savedSession(request, "Order event delivery");
  const decision = await request.patch(
    `/api/sessions/${s.id}/issues/${s.issues[0].id}`,
    {
      data: {
        request_id: crypto.randomUUID(),
        expected_version: s.version,
        status: "accepted_risk",
        note: "Accept the original tradeoff for this revision.",
      },
    },
  );
  expect(decision.ok()).toBeTruthy();
  const decided = await decision.json();
  const revision = await request.post(`/api/sessions/${s.id}/revisions`, {
    data: {
      request_id: crypto.randomUUID(),
      expected_version: decided.version,
      primary: { name: "events.md", markdown: revised },
    },
  });
  expect(revision.ok()).toBeTruthy();
  await expect
    .poll(
      async () =>
        (await (await request.get(`/api/sessions/${s.id}`)).json()).generation
          .status,
    )
    .toBe("completed");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/#/sessions/${s.id}`);
  await expect(page.locator(".issue-nav-item").first()).toContainText(
    "Confirm again",
  );
  await expect(page.locator(".assessment")).not.toContainText(
    "Resolved by author",
  );
  await page.locator(".references .reference").first().click();
  await expect(page.locator(".historical-notice")).toContainText(
    "Viewing historical v1",
  );
  await expect(page.locator(".source-block.highlight")).toContainText(
    "publishes the event",
  );
  await expect(page.locator(".source-block.highlight")).toBeFocused();
  await page.getByRole("button", { name: "Return to current v2" }).click();
  await expect(page.locator(".historical-notice")).toHaveCount(0);
  await expect(page.locator(".document-pane")).toContainText("outbox records");
  await page
    .getByRole("button", { name: "Changes v1 → v2", exact: true })
    .click();
  await expect(page.locator(".diff-added")).toContainText(["outbox records"]);
  await page.screenshot({
    path: "../.cache/workbench-recheck.png",
    fullPage: true,
  });
});

test("narrow failure recovery keeps the saved response and returns keyboard focus from evidence", async ({
  page,
  request,
}) => {
  const s = await savedSession(
    request,
    "[three] [followup-fail] narrow recovery",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/#/sessions/${s.id}`);
  await expect(page.locator(".issue-nav")).toBeHidden();
  await page
    .getByLabel("Your response", { exact: true })
    .fill("We will use a transactional outbox.");
  await page.getByRole("button", { name: "Save answer", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Your submitted response is saved",
  );
  await expect(page.locator(".turn.author")).toHaveCount(1);
  const evidence = page.locator(".reference").first();
  await evidence.click();
  await expect(page.locator(".document-pane")).toBeVisible();
  await expect(page.locator(".discussion-pane")).toBeHidden();
  await expect(page.locator(".source-block.highlight")).toBeFocused();
  await page
    .getByRole("button", { name: "Return to question 01", exact: true })
    .click();
  await expect(page.locator(".discussion-pane")).toBeVisible();
  await expect(evidence).toBeFocused();
  await page
    .getByRole("button", { name: "Retry generation", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Your submitted response is saved",
  );
  const after = await (await request.get(`/api/sessions/${s.id}`)).json();
  expect(
    after.turns.filter((turn: { role: string }) => turn.role === "author"),
  ).toHaveLength(1);
  await page.reload();
  await expect(page.locator(".turn.author")).toContainText(
    "transactional outbox",
  );
  await noPageOverflow(page);
  await page.screenshot({
    path: "../.cache/workbench-mobile-recovery.png",
    fullPage: true,
  });
});

test("keyboard-only workspace navigation and 200 percent equivalent reflow", async ({
  page,
  request,
}) => {
  const s = await savedSession(request, "[three] keyboard navigation");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/#/sessions/${s.id}`);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
  const second = page.locator(".issue-nav-item").nth(1);
  await tabTo(page, second);
  await page.keyboard.press("Enter");
  await expect(page.locator(".issue-title")).toHaveText(
    "What prevents duplicate processing?",
  );
  const response = page.getByLabel("Your response", { exact: true });
  await tabTo(page, response);
  await page.keyboard.type("Keyboard draft. j and k remain input characters.");
  await expect(response).toHaveValue(
    "Keyboard draft. j and k remain input characters.",
  );
  // Half the CSS viewport gives the reflow constraint of a 1440px window at 200%.
  await page.setViewportSize({ width: 720, height: 450 });
  await expect(page.locator(".issue-nav")).toBeHidden();
  await expect(page.locator(".nav-toggle")).toBeHidden();
  await noPageOverflow(page);
  await expect(response).toHaveValue(
    "Keyboard draft. j and k remain input characters.",
  );
  await page.setViewportSize({ width: 320, height: 600 });
  await noPageOverflow(page);
  await expect(
    page.getByRole("button", { name: "Save answer", exact: true }),
  ).toBeVisible();
});

test("query failures retain truthful loading and error states", async ({
  page,
}) => {
  await page.route("**/api/config", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "fixture unavailable" }),
    }),
  );
  await page.goto("/#/new");
  await expect(
    page.getByText("Could not load model configuration", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("No model connected", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Start rehearsal", exact: true }),
  ).toBeDisabled();
  await page.route("**/api/sessions", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "fixture history unavailable" }),
    }),
  );
  await page.goto("/#/");
  await expect(
    page.locator(".recent-section").getByRole("alert"),
  ).toBeVisible();
  await expect(
    page.getByText("Your next design starts here.", { exact: true }),
  ).toHaveCount(0);
});

test("export failure stays in the workspace and retries only when requested", async ({
  page,
  request,
}) => {
  const session = await savedSession(
    request,
    "Export recovery browser acceptance",
  );
  await page.goto(`/#/sessions/${session.id}`);
  let calls = 0;
  await page.route(`**/api/sessions/${session.id}/export`, (route) => {
    calls++;
    return route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "fixture unavailable" }),
    });
  });
  await page
    .getByRole("button", { name: "Export record", exact: true })
    .click();
  await expect(
    page.locator(".export-control").getByRole("alert"),
  ).toBeVisible();
  await expect(page).toHaveURL(new RegExp(session.id));
  expect(calls).toBe(1);
  await page.unroute(`**/api/sessions/${session.id}/export`);
  const download = page.waitForEvent("download");
  await page
    .locator(".export-control")
    .getByRole("button", { name: "Retry", exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.md$/);
  expect(await file.path()).not.toBeNull();
  await expect(page.locator(".issue-title")).toBeVisible();
});

test("long RFC keeps original mode and reading position across revision preview", async ({
  page,
  request,
}) => {
  const longMarkdown =
    "# Long RFC\n\n" +
    Array.from(
      { length: 160 },
      (_, i) =>
        `## Section ${i + 1}\nThis paragraph describes a concrete constraint and its evidence.\n\n`,
    ).join("") +
    "## Delivery\nAfter committing the order row, the API publishes the event to the broker.\n";
  const response = await request.post("/api/sessions", {
    data: {
      request_id: crypto.randomUUID(),
      title: "Long RFC reading acceptance",
      goal: "Review the delivery boundary",
      constraints: "",
      language: "en",
      primary: { name: "long-rfc.md", markdown: longMarkdown },
      attachments: [],
    },
  });
  expect(response.ok()).toBeTruthy();
  const session = await response.json();
  await expect
    .poll(
      async () =>
        (await (await request.get(`/api/sessions/${session.id}`)).json())
          .generation.status,
    )
    .toBe("completed");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/#/sessions/${session.id}`);
  await page.getByRole("button", { name: "Original", exact: true }).click();
  const reader = page.locator(".document-scroll");
  await reader.evaluate((node) => {
    node.scrollTop = 600;
  });
  const position = await reader.evaluate((node) => node.scrollTop);
  expect(position).toBeGreaterThan(300);
  await page
    .getByRole("button", { name: "Revise & recheck", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Back to questions; keep draft", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Original", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(await reader.evaluate((node) => node.scrollTop)).toBe(position);
  await noPageOverflow(page);
});
