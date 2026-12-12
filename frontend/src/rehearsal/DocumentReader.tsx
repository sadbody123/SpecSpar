import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, FileText } from "lucide-react";
import type { Source } from "../api/client";
import type { Translate } from "./i18n";
import { MarkdownContent } from "./MarkdownContent";

type Props = {
  source: Source;
  currentRevision: number;
  highlight?: string;
  issueNumber?: number;
  onCurrent?: () => void;
  onReturn?: () => void;
  t: Translate;
};

function rawPassages(source: Source) {
  const lines = source.markdown.split("\n");
  const offsets: number[] = [];
  let offset = 0;
  for (const line of lines) {
    offsets.push(offset);
    offset += line.length + 1;
  }
  const passages: { text: string; block?: Source["blocks"][number] }[] = [];
  let cursor = 0;
  for (const block of source.blocks) {
    const first = block.line - 1;
    const last = first + block.text.split("\n").length - 1;
    if (first < 0 || last >= lines.length || offsets[first] < cursor) continue;
    const start = offsets[first];
    const end = offsets[last] + lines[last].length;
    if (start > cursor)
      passages.push({ text: source.markdown.slice(cursor, start) });
    passages.push({ block, text: source.markdown.slice(start, end) });
    cursor = end;
  }
  if (cursor < source.markdown.length)
    passages.push({ text: source.markdown.slice(cursor) });
  return passages;
}

export function DocumentReader({
  source,
  currentRevision,
  highlight,
  issueNumber,
  onCurrent,
  onReturn,
  t,
}: Props) {
  const [mode, setMode] = useState<"reading" | "raw">("reading");
  const scroll = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const positionKey = `${source.id}:${mode}`;
  const historical = source.is_primary && source.revision !== currentRevision;
  useLayoutEffect(() => {
    if (scroll.current)
      scroll.current.scrollTop = positions.current.get(positionKey) || 0;
  }, [positionKey]);
  const passages = useMemo(() => rawPassages(source), [source]);

  return (
    <div className="document-reader" data-document-id={source.id}>
      <div className="document-reader-toolbar">
        <span className="reader-filename">
          <FileText size={16} aria-hidden="true" />
          {source.name}
        </span>
        <div
          className="reader-modes"
          aria-label={t("Document display", "文档显示方式")}
        >
          <button
            type="button"
            aria-pressed={mode === "reading"}
            onClick={() => setMode("reading")}
          >
            {t("Read", "阅读")}
          </button>
          <button
            type="button"
            aria-pressed={mode === "raw"}
            onClick={() => setMode("raw")}
          >
            {t("Original", "原文")}
          </button>
        </div>
      </div>
      {historical && (
        <div className="historical-notice" role="status">
          <span>
            {t("Viewing historical", "正在查看历史")} v{source.revision} ·{" "}
            {t("Current", "当前")} v{currentRevision}
          </span>
          {onCurrent && (
            <button type="button" className="text-link" onClick={onCurrent}>
              {t("Return to current", "返回当前版本")} v{currentRevision}
            </button>
          )}
        </div>
      )}
      {onReturn && (
        <button
          type="button"
          className="text-link reader-return"
          onClick={onReturn}
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {t("Return to question", "返回问题")}
          {issueNumber ? ` ${String(issueNumber).padStart(2, "0")}` : ""}
        </button>
      )}
      <div
        ref={scroll}
        className="source-blocks document-scroll"
        role="region"
        aria-label={t("Document content", "文档内容")}
        tabIndex={0}
        onScroll={(event) =>
          positions.current.set(positionKey, event.currentTarget.scrollTop)
        }
      >
        {mode === "raw" ? (
          <pre className="source-raw">
            <code>
              {passages.map(({ block, text }, index) =>
                block ? (
                  <span
                    key={block.id}
                    id={`block-${block.id}`}
                    tabIndex={-1}
                    className={`raw-line${highlight === block.id ? " is-highlighted" : ""}`}
                    data-block-id={block.id}
                  >
                    {text}
                  </span>
                ) : (
                  <Fragment key={`gap-${index}`}>{text}</Fragment>
                ),
              )}
            </code>
          </pre>
        ) : (
          <MarkdownContent
            markdown={source.markdown}
            blocks={source.blocks}
            highlight={highlight}
          />
        )}
      </div>
      <div className="reader-source-details">
        <span>
          {source.is_primary ? `v${source.revision}` : t("Attachment", "附件")}
          {highlight &&
            ` · ${t("Containing structure highlighted; not an exact quote range", "已高亮包含引用的结构，并非精确引文范围")}`}
        </span>
        <details>
          <summary>{t("Source details", "来源详情")}</summary>
          <span className="source-hash">SHA-256 {source.sha256}</span>
        </details>
      </div>
    </div>
  );
}
