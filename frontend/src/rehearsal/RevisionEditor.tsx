import { useEffect, useRef, useState } from "react";
import { ArrowRight, Upload } from "lucide-react";
import { api, type Session } from "../api/client";
import { type Translate } from "./i18n";
import { readMarkdown } from "./markdown";
import { sendMutation } from "./mutation";
import { useDraft } from "./useDraft";
import { utf8Bytes, type Mutate } from "./workspaceState";
import { ErrorNotice } from "./errors";

export function RevisionEditor({
  s,
  t,
  disabled,
  mutate,
  onPreview,
  onDone,
  onCancel,
}: {
  s: Session;
  t: Translate;
  disabled: boolean;
  mutate: Mutate;
  onPreview: (text: string) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const doc = s.documents.find(
    (d) => d.is_primary && d.revision === s.revision,
  )!;
  const key = `studio-${s.id}-revision-${s.revision}`;
  const [text, setText, saved] = useDraft(key, doc.markdown);
  const [error, setError] = useState<unknown>();
  const submitting = useRef(false);
  const bytes =
    utf8Bytes(text) +
    s.documents
      .filter((d) => !d.is_primary)
      .reduce((size, d) => size + utf8Bytes(d.markdown), 0);
  const unchanged = text === doc.markdown;
  useEffect(() => {
    onPreview(text);
  }, [text, onPreview]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (
      submitting.current ||
      disabled ||
      !text.trim() ||
      unchanged ||
      bytes > 48000
    )
      return;
    submitting.current = true;
    try {
      if (
        await mutate(() =>
          sendMutation(
            `${key}-request`,
            {
              expected_version: s.version,
              primary: { name: doc.name, markdown: text },
            },
            (input) => api.revise(s.id, input),
          ),
        )
      ) {
        setText("");
        onDone();
      }
    } finally {
      submitting.current = false;
    }
  }
  async function load(file?: File) {
    if (!file) return;
    try {
      if (file.size > 48000 || !file.name.toLowerCase().endsWith(".md"))
        throw new Error(
          t(
            "Use a .md file of at most 48,000 bytes.",
            "请使用不超过 48,000 字节的 .md 文件。",
          ),
        );
      setText(await readMarkdown(file));
      setError(undefined);
    } catch (err) {
      setError(err);
    }
  }
  return (
    <form className="revision-form" onSubmit={submit}>
      <div className="section-heading">
        <h2>{t("Bring the revised RFC.", "提交修订后的 RFC。")}</h2>
      </div>
      <p>
        {t(
          "Edit in your usual editor, then load or paste the new version. Compare the actual changes before submitting.",
          "在熟悉的编辑器中修改，再读取或粘贴新版本。提交前可核对实际变化。",
        )}
      </p>
      <label className="upload button secondary">
        <Upload size={16} />
        {t("Load revised Markdown", "读取修订后的 Markdown")}
        <input
          type="file"
          disabled={disabled}
          accept=".md"
          onChange={(event) => {
            void load(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      <label>
        {t("Revised RFC", "修订后的 RFC")}
        <textarea
          aria-label={t("Revised RFC", "修订后的 RFC")}
          disabled={disabled}
          className="code-input"
          rows={14}
          value={text}
          spellCheck={false}
          required
          onChange={(event) => setText(event.target.value)}
          aria-invalid={bytes > 48000}
          aria-describedby="revision-budget"
        />
      </label>
      <div className="draft-row">
        <small
          className={saved ? "draft-status" : "draft-status draft-warning"}
          role="status"
        >
          {saved
            ? t("Draft saved in this tab", "当前标签页草稿已保存")
            : t(
                "Draft could not be saved. Your input remains on this page.",
                "草稿保存失败，输入仍保留在当前页面。",
              )}
        </small>
        <small
          id="revision-budget"
          className={bytes > 48000 ? "field-error" : "field-budget"}
        >
          {bytes.toLocaleString()} / 48,000{" "}
          {t("UTF-8 bytes including attachments", "UTF-8 字节（含附件）")}
        </small>
      </div>
      {bytes > 48000 && (
        <p className="field-error" role="alert">
          {t(
            "The RFC and attachments exceed 48,000 UTF-8 bytes. Shorten the revised RFC.",
            "RFC 与附件合计超过 48,000 UTF-8 字节，请缩短修订内容。",
          )}
        </p>
      )}
      {unchanged && (
        <p className="fine-print">
          {t(
            "Make a change before saving a new revision.",
            "修改内容后才能保存新版本。",
          )}
        </p>
      )}
      {error != null && <ErrorNotice error={error} t={t} />}
      <button
        className="button primary"
        disabled={disabled || !text.trim() || unchanged || bytes > 48000}
      >
        {t("Save revision & recheck", "保存版本并复核")}
        <ArrowRight size={16} />
      </button>
      <button
        className="text-link"
        type="button"
        disabled={disabled}
        onClick={onCancel}
      >
        {t("Back to questions; keep draft", "返回问题并保留草稿")}
      </button>
      <p className="fine-print">
        {t(
          "Questions keep their IDs. Only you confirm an issue's resolution.",
          "已有问题保留 ID，是否处理完成由你确认。",
        )}
      </p>
    </form>
  );
}
