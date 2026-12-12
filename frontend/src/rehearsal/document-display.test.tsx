import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Source } from "../api/client";
import { DocumentReader } from "./DocumentReader";
import { MarkdownContent } from "./MarkdownContent";
import { RevisionDiff } from "./RevisionDiff";
import { translator } from "./i18n";

afterEach(cleanup);
const t = translator("en");
const original =
  "\ufeff# Design\r\n\r\n```yaml\r\n  key: value\r\n\r\n  # stays in code\r\n```\r\n";
const source: Source = {
  id: "document-v1",
  name: "design.md",
  markdown: original,
  sha256: "abcd",
  revision: 1,
  is_primary: true,
  blocks: [
    { id: "b1", line: 1, heading: "Design", text: "\ufeff# Design" },
    {
      id: "b2",
      line: 3,
      heading: "Design",
      text: "```yaml\n  key: value\n\n  # stays in code\n```",
    },
  ],
};

describe("safe RFC presentation", () => {
  it("keeps a Go source block containing a heading and paragraph in one highlighted passage", () => {
    const markdown =
      "## Delivery\nAfter committing the order row, publish the event.\n\n## Operations\nLog failures.\n";
    const full: Source = {
      ...source,
      markdown,
      blocks: [
        {
          id: "b1",
          line: 1,
          heading: "Delivery",
          text: "## Delivery\nAfter committing the order row, publish the event.",
        },
        {
          id: "b2",
          line: 4,
          heading: "Operations",
          text: "## Operations\nLog failures.\n",
        },
      ],
    };
    const { container } = render(
      <DocumentReader
        source={full}
        currentRevision={1}
        highlight="b1"
        issueNumber={1}
        t={t}
      />,
    );
    const passage = container.querySelector("#block-b1");
    expect(container.querySelectorAll(".source-block.highlight")).toHaveLength(
      1,
    );
    expect(passage).toHaveTextContent(
      "Delivery After committing the order row, publish the event.",
    );
    expect(passage?.querySelectorAll(".line-no")).toHaveLength(1);
    expect(passage?.querySelector("h2")).toHaveTextContent("Delivery");
    expect(passage?.querySelector("p")).toHaveTextContent("After committing");
    expect(container.querySelectorAll(".source-block")).toHaveLength(2);
  });

  it("keeps cross-passage references, footnotes and loose lists in one Markdown document", () => {
    const markdown =
      "# Decision\n\nSee [delivery guide][guide] and the recovery note[^retry].\n\n- Store the order.\n\n- Enqueue the event.\n\n[guide]: https://example.org/delivery\n\n[^retry]: Retry pending records after a restart.\n";
    const lines = markdown.split("\n");
    const full: Source = {
      ...source,
      markdown,
      blocks: [1, 3, 5, 7, 9, 11].map((line, index) => ({
        id: `b${index + 1}`,
        line,
        heading: "Decision",
        text: lines[line - 1],
      })),
    };
    const { container } = render(
      <DocumentReader
        source={full}
        currentRevision={1}
        highlight="b4"
        issueNumber={2}
        t={t}
      />,
    );
    expect(
      screen.getByRole("link", { name: "delivery guide" }),
    ).toHaveAttribute("href", "https://example.org/delivery");
    const lists = container.querySelectorAll(".markdown-content ul");
    expect(lists).toHaveLength(1);
    expect(lists[0].querySelectorAll("li")).toHaveLength(2);
    const continuation = container.querySelector("#block-b4");
    expect(continuation).toHaveAttribute("tabindex", "-1");
    expect(continuation?.closest(".source-block")).toHaveClass("highlight");
    expect(container.querySelectorAll('[id="block-b4"]')).toHaveLength(1);
    expect(
      screen.getByText("Retry pending records after a restart."),
    ).toBeVisible();
    const hash = window.location.hash;
    const footnote = container.querySelector<HTMLAnchorElement>(
      'a[href="#user-content-fn-retry"]',
    );
    expect(footnote).not.toBeNull();
    fireEvent.click(footnote!);
    expect(window.location.hash).toBe(hash);
    expect(document.activeElement?.id).toBe("user-content-fn-retry");
  });

  it("renders prose, tables and fenced code without executing HTML, URLs or fetching images", () => {
    const { container } = render(
      <MarkdownContent
        markdown={[
          "# Architecture",
          "",
          "**Tradeoffs**",
          "",
          "| A | B |",
          "| - | - |",
          "| cost | latency |",
          "",
          "```yaml",
          "  nested: value",
          "",
          "  # not a heading",
          "```",
          "",
          '<script>alert("unsafe")</script>',
          '<img src="/api/sessions" onerror="alert(1)">',
          "",
          "![diagram](https://example.org/tracker.png)",
          "![inline](data:image/svg+xml;base64,xyz)",
          "",
          "[bad](javascript:alert(1)) [bad entity](java&#x73;cript:alert(1)) [relative](/api/sessions)",
          "[reference](https://example.org/design)",
        ].join("\n")}
      />,
    );
    expect(screen.getByRole("heading", { name: "Architecture" })).toBeVisible();
    expect(screen.getByRole("table")).toHaveTextContent("latency");
    expect(container.querySelector("pre code")?.textContent).toBe(
      "  nested: value\n\n  # not a heading\n",
    );
    expect(container.querySelector("script, img, iframe")).toBeNull();
    expect(container.querySelector('[href^="javascript:"]')).toBeNull();
    expect(container.querySelector('[href="/api/sessions"]')).toBeNull();
    expect(screen.getByRole("link", { name: "reference" })).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("retains exact originals including BOM, CRLF, indentation and blank lines in raw mode", () => {
    const { container } = render(
      <DocumentReader
        source={source}
        currentRevision={1}
        highlight="b2"
        issueNumber={1}
        t={t}
      />,
    );
    expect(container.querySelector("#block-b2")).toHaveAttribute(
      "tabindex",
      "-1",
    );
    expect(container.querySelector("#block-b2")).toHaveClass("highlight");
    fireEvent.click(screen.getByRole("button", { name: "Original" }));
    expect(container.querySelector(".source-raw code")?.textContent).toBe(
      original,
    );
    expect(container.querySelector("#block-b2")).toHaveClass("is-highlighted");
    expect(screen.getByRole("button", { name: "Original" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(source.markdown).toBe(original);
  });

  it("keeps version-specific content and reading positions while warning about historical evidence", () => {
    const newer: Source = {
      ...source,
      id: "document-v2",
      revision: 2,
      markdown: "# Updated",
      blocks: [{ id: "b1", heading: "Updated", line: 1, text: "# Updated" }],
    };
    const { rerender, container } = render(
      <DocumentReader
        source={source}
        currentRevision={2}
        onCurrent={() => {}}
        onReturn={() => {}}
        issueNumber={1}
        t={t}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Viewing historical v1 · Current v2",
    );
    expect(
      screen.getByRole("button", { name: "Return to current v2" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Return to question 01" }),
    ).toBeVisible();
    const scroll = screen.getByRole("region", { name: "Document content" });
    scroll.scrollTop = 125;
    fireEvent.scroll(scroll);
    rerender(<DocumentReader source={newer} currentRevision={2} t={t} />);
    expect(container.querySelector("#block-b1")).toHaveTextContent("Updated");
    expect(screen.queryByRole("status")).toBeNull();
    expect(scroll.scrollTop).toBe(0);
    scroll.scrollTop = 40;
    fireEvent.scroll(scroll);
    rerender(<DocumentReader source={source} currentRevision={2} t={t} />);
    expect(scroll.scrollTop).toBe(125);
    expect(container.querySelector(".document-reader")).toHaveAttribute(
      "data-document-id",
      "document-v1",
    );
  });
});

describe("revision text comparison", () => {
  it("shows exact added and removed text with line numbers and preserves whitespace changes", () => {
    const { container } = render(
      <RevisionDiff
        before={"# Design\n  transaction: absent\n"}
        after={"# Design\ntransaction: outbox\n<script>no execution</script>"}
        t={t}
      />,
    );
    expect(screen.getByText("Text comparison · +2 / −1")).toBeVisible();
    expect(container.querySelector(".diff-removed code")?.textContent).toBe(
      "  transaction: absent",
    );
    expect(container.querySelector(".diff-added code")?.textContent).toBe(
      "transaction: outbox",
    );
    expect(screen.getByText(/No final newline/)).toBeVisible();
    expect(container.querySelector("script")).toBeNull();
    expect(
      screen.getByRole("region", { name: "Revision text comparison" }),
    ).toHaveAttribute("tabindex", "0");
  });
  it("distinguishes no change from line-ending changes", () => {
    const { rerender, container } = render(
      <RevisionDiff before="unchanged" after="unchanged" t={t} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("No text changes.");
    rerender(<RevisionDiff before={"line\r\n"} after={"line\n"} t={t} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(
      container.querySelector(".diff-removed .diff-ending"),
    ).toHaveTextContent("CRLF");
    expect(container.querySelectorAll(".diff-added")).toHaveLength(1);
  });
});
