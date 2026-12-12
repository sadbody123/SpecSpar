import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { useMemo } from "react";
import type { Source } from "../api/client";
import { sourceAnchors } from "./sourceAnchors";

// Document links are data, never application navigation or executable URLs.
// Relative files are not served by the application, so keep them as plain text.
function documentURL(url: string) {
  return (/^(https?:\/\/|mailto:)/i.test(url) || url.startsWith("#")) &&
    !/[\u0000-\u0020\u007f]/.test(url)
    ? url
    : "";
}

const components: Components = {
  a: ({ href, children }) =>
    href?.startsWith("#") ? (
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault();
          let id = href.slice(1);
          try {
            id = decodeURIComponent(id);
          } catch {
            /* Keep malformed identifiers literal. */
          }
          const target = Array.from(
            event.currentTarget
              .closest(".markdown-content")
              ?.querySelectorAll<HTMLElement>("[id]") || [],
          ).find((element) => element.id === id);
          if (target) {
            target.tabIndex = -1;
            target.focus({ preventScroll: true });
            target.scrollIntoView?.({ block: "nearest", behavior: "instant" });
          }
        }}
      >
        {children}
      </a>
    ) : href ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // Even same-origin images may trigger a request with sensitive credentials.
  // Never emit an img/src, including for data URLs or images inside links.
  img: ({ alt }) => <span className="blocked-image">[{alt || "image"}]</span>,
  table: ({ children }) => (
    <div className="markdown-table-scroll" tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
};

export function MarkdownContent({
  markdown,
  blocks,
  highlight,
}: {
  markdown: string;
  blocks?: Source["blocks"];
  highlight?: string;
}) {
  const anchors = useMemo(
    () => (blocks ? [sourceAnchors(blocks, highlight)] : []),
    [blocks, highlight],
  );
  return (
    <div className="markdown-content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={anchors}
        skipHtml
        urlTransform={documentURL}
        components={components}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
