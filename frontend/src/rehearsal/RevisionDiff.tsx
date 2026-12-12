import { useMemo } from "react";
import { diffLines } from "diff";
import type { Translate } from "./i18n";

type Row = {
  kind: "added" | "removed" | "context";
  text: string;
  old: number | null;
  next: number | null;
  ending: "CRLF" | "LF" | "none";
};

function comparison(before: string, after: string) {
  // Bound expensive comparisons. If the limit is reached, still show the exact
  // old and new text; never invent matching context or a model-written summary.
  const changes = diffLines(before, after, {
    timeout: 60,
    maxEditLength: 5000,
  });
  const parts = changes || [
    { value: before, removed: true, added: false },
    { value: after, added: true, removed: false },
  ];
  let old = 1,
    next = 1;
  const rows: Row[] = [];
  for (const part of parts) {
    const kind = part.added ? "added" : part.removed ? "removed" : "context";
    for (const line of part.value.match(/[^\n]*\n|[^\n]+$/g) || []) {
      rows.push({
        kind,
        text: line.replace(/\r?\n$/, ""),
        old: part.added ? null : old++,
        next: part.removed ? null : next++,
        ending: line.endsWith("\r\n")
          ? "CRLF"
          : line.endsWith("\n")
            ? "LF"
            : "none",
      });
    }
  }
  return { rows, bounded: !changes };
}

export function RevisionDiff({
  before,
  after,
  t,
}: {
  before: string;
  after: string;
  t: Translate;
}) {
  const { rows, bounded } = useMemo(
    () => comparison(before, after),
    [before, after],
  );
  const added = rows.filter((row) => row.kind === "added").length;
  const removed = rows.filter((row) => row.kind === "removed").length;
  if (before === after)
    return (
      <p className="diff-summary" role="status">
        {t("No text changes.", "文本没有变化。")}
      </p>
    );
  return (
    <div className="revision-diff">
      <p className="diff-summary">
        {t("Text comparison", "原文差异")} · +{added} / −{removed}
      </p>
      {bounded && (
        <p className="diff-notice">
          {t(
            "Large change: showing both complete versions instead of matching individual lines.",
            "修改较大：显示完整旧版与新版，未逐行匹配相同内容。",
          )}
        </p>
      )}
      <p className="diff-legend">
        {t(
          "− Removed · + Added · whitespace and line endings are included",
          "− 删除 · + 新增 · 包含空白与换行符变化",
        )}
      </p>
      <div
        className="diff-lines"
        role="region"
        tabIndex={0}
        aria-label={t("Revision text comparison", "修订原文差异")}
      >
        {rows.map((row, index) => (
          <div className={`diff-line diff-${row.kind}`} key={index}>
            <span className="sr-only">
              {row.kind === "added"
                ? t("Added", "新增")
                : row.kind === "removed"
                  ? t("Removed", "删除")
                  : t("Unchanged", "未变")}{" "}
            </span>
            <span
              className="diff-line-number"
              aria-label={t("Old line", "旧版行号")}
            >
              {row.old || ""}
            </span>
            <span
              className="diff-line-number"
              aria-label={t("New line", "新版行号")}
            >
              {row.next || ""}
            </span>
            <span className="diff-sign" aria-hidden="true">
              {row.kind === "added" ? "+" : row.kind === "removed" ? "−" : " "}
            </span>
            <code>
              {row.text}
              {row.ending === "none" && (
                <span className="diff-ending">
                  {" "}
                  {t("[No final newline]", "[末尾无换行]")}
                </span>
              )}
              {row.ending === "CRLF" && (
                <span className="diff-ending"> CRLF</span>
              )}
            </code>
          </div>
        ))}
      </div>
    </div>
  );
}
