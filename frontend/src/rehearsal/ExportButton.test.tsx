import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ExportButton, exportFilename } from "./ExportButton";
import { translator } from "./i18n";

const t = translator("en");
const markdown =
  "# Server-produced review\n\nAuthor decision: needs evidence. 待补证据。";
const markdownResponse = () =>
  new Response(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": 'attachment; filename="review-preparation.md"',
    },
  });
function downloadSpies() {
  const create = vi.fn((_object: Blob | MediaSource) => "blob:export-test"),
    revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  const clicks: { href: string; filename: string }[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({ href: this.href, filename: this.download });
  });
  return { create, revoke, clicks };
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a failed export stays on the page without downloading and can be retried explicitly", async () => {
  const downloads = downloadSpies(),
    before = window.location.href;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Original file unavailable" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }),
    )
    .mockResolvedValueOnce(markdownResponse());
  vi.stubGlobal("fetch", fetcher);
  render(<ExportButton id="session-1" t={t} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Export record" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The service could not complete this request.",
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(downloads.create).not.toHaveBeenCalled();
  expect(downloads.clicks).toHaveLength(0);
  expect(window.location.href).toBe(before);
  await user.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Download started",
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(downloads.clicks).toEqual([
    { href: "blob:export-test", filename: "review-preparation.md" },
  ]);
  await waitFor(() =>
    expect(downloads.revoke).toHaveBeenCalledWith("blob:export-test"),
  );
});

test("successful export downloads the server Markdown once without automatic retries", async () => {
  const downloads = downloadSpies();
  const response = markdownResponse();
  const readBlob = vi.spyOn(response, "blob");
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => response);
  vi.stubGlobal("fetch", fetcher);
  render(<ExportButton id="session / 2" t={t} />);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Export record" }));
  await screen.findByText("Download started");
  await waitFor(() => expect(downloads.revoke).toHaveBeenCalledTimes(1));
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "/api/sessions/session%20%2F%202/export",
  );
  // Node fetch and jsdom can have distinct Blob constructors. The download
  // must receive the exact object returned by fetch, with its UTF-8 bytes.
  expect(readBlob).toHaveBeenCalledTimes(1);
  const served = await readBlob.mock.results[0].value;
  expect(downloads.create).toHaveBeenCalledTimes(1);
  expect(downloads.create.mock.calls[0][0]).toBe(served);
  expect(served.type).toMatch(/^text\/markdown\b/);
  expect(served.size).toBe(new TextEncoder().encode(markdown).byteLength);
  expect(downloads.clicks).toHaveLength(1);
  expect(document.querySelector("a[download]")).toBeNull();
});

test("an unexpected successful HTML response does not download a misleading Markdown file", async () => {
  const downloads = downloadSpies();
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response("<html>Sign in</html>", {
          headers: { "Content-Type": "text/html" },
        }),
    ),
  );
  render(<ExportButton id="session-1" t={t} />);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Export record" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "unexpected export format",
  );
  expect(downloads.clicks).toHaveLength(0);
  expect(downloads.create).not.toHaveBeenCalled();
});

test("download filenames accept safe server names and reject paths or executable extensions", () => {
  expect(exportFilename('attachment; filename="review.md"')).toBe("review.md");
  expect(
    exportFilename("attachment; filename*=UTF-8''%E8%AF%84%E5%AE%A1.md"),
  ).toBe("评审.md");
  expect(exportFilename('attachment; filename="../../review.md"')).toBe(
    "review-preparation.md",
  );
  expect(exportFilename('attachment; filename="report.exe"')).toBe(
    "review-preparation.md",
  );
  expect(exportFilename('attachment; filename="CON.md"')).toBe(
    "review-preparation.md",
  );
  expect(exportFilename("attachment; filename*=UTF-8''%ZZ.md")).toBe(
    "review-preparation.md",
  );
});
