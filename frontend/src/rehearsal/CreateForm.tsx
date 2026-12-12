import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, FileText, Plus, Upload, X } from "lucide-react";
import { api, APIError, type Config, type CreateInput } from "../api/client";
import { readMarkdown } from "./markdown";
import { MarkdownContent } from "./MarkdownContent";
import { ErrorNotice } from "./errors";
import type { Language, Translate } from "./i18n";

type Draft = Omit<CreateInput, "request_id" | "language" | "expected_provider">;
export const materialBytes = (value: string) =>
  new TextEncoder().encode(value).length;
export function createProblems(draft: Draft, t: Translate) {
  const errors: Partial<
    Record<
      "title" | "goal" | "constraints" | "name" | "markdown" | "attachments",
      string
    >
  > = {};
  if (!draft.title.trim())
    errors.title = t("Enter a rehearsal title.", "请输入演练标题。");
  else if (materialBytes(draft.title) > 200)
    errors.title = t(
      "Use at most 200 UTF-8 bytes for the title.",
      "标题最多 200 个 UTF-8 字节。",
    );
  if (!draft.goal.trim())
    errors.goal = t(
      "Describe the decision you are preparing.",
      "请描述这次评审希望解决的决策。",
    );
  else if (materialBytes(draft.goal) > 4000)
    errors.goal = t(
      "Use at most 4,000 UTF-8 bytes for the goal.",
      "目标最多 4,000 个 UTF-8 字节。",
    );
  if (materialBytes(draft.constraints) > 8000)
    errors.constraints = t(
      "Use at most 8,000 UTF-8 bytes for the constraints.",
      "约束最多 8,000 个 UTF-8 字节。",
    );
  const validName = (name: string) =>
    materialBytes(name) <= 200 && !/[\\/]/.test(name) && /\.md$/i.test(name);
  if (!validName(draft.primary.name))
    errors.name = t(
      "Use a Markdown filename of at most 200 UTF-8 bytes without a path.",
      "请使用不含路径、最多 200 个 UTF-8 字节的 .md 文件名。",
    );
  if (!draft.primary.markdown.trim())
    errors.markdown = t(
      "Upload or paste a Markdown RFC.",
      "请上传或粘贴 Markdown RFC。",
    );
  else if (draft.primary.markdown.includes("\0"))
    errors.markdown = t(
      "The RFC contains a null character. Remove it before starting.",
      "RFC 含有空字符，请先移除。",
    );
  const total =
    materialBytes(draft.primary.markdown) +
    draft.attachments.reduce((n, a) => n + materialBytes(a.markdown), 0);
  if (total > 48000)
    errors.markdown = t(
      "Selected materials exceed 48,000 UTF-8 bytes. Remove or shorten material; nothing is truncated.",
      "所选材料超过 48,000 个 UTF-8 字节，请减少内容；系统不会截断。",
    );
  if (
    draft.attachments.length > 4 ||
    draft.attachments.some(
      (a) =>
        !validName(a.name) || !a.markdown.trim() || a.markdown.includes("\0"),
    )
  )
    errors.attachments = t(
      "Use up to four non-empty Markdown attachments with valid filenames.",
      "最多添加四份内容非空、文件名有效的 Markdown 附件。",
    );
  return errors;
}

function readDraft(): Draft | null {
  try {
    const value = JSON.parse(
      sessionStorage.getItem("studio-new-draft") || "null",
    ) as Draft | null;
    if (
      !value ||
      typeof value.title !== "string" ||
      typeof value.goal !== "string" ||
      typeof value.constraints !== "string" ||
      typeof value.primary?.name !== "string" ||
      typeof value.primary?.markdown !== "string" ||
      !Array.isArray(value.attachments) ||
      value.attachments.some(
        (a) => typeof a?.name !== "string" || typeof a?.markdown !== "string",
      )
    )
      return null;
    return value;
  } catch {
    return null;
  }
}

export function ProviderStatus({
  config,
  t,
}: {
  config: UseQueryResult<Config, Error>;
  t: Translate;
}) {
  if (config.isPending)
    return (
      <div className="provider-status" role="status">
        {t("Loading model configuration…", "正在加载模型配置……")}
      </div>
    );
  if (config.error)
    return (
      <div className="provider-status">
        <strong>
          {t("Could not load model configuration", "无法获取模型配置")}
        </strong>
        <ErrorNotice
          error={config.error}
          onRetry={() => void config.refetch()}
          t={t}
        />
      </div>
    );
  return (
    <div
      className={
        "provider-status " + (config.data?.configured ? "ready" : "warning")
      }
    >
      <div>
        <strong>
          {config.data?.configured
            ? t("Model endpoint configured", "已配置模型端点")
            : t("No model connected", "尚未配置模型")}
        </strong>
        <p>
          {config.data?.configured ? (
            <>
              {config.data.model} · <code>{config.data.endpoint}</code>
              <br />
              {t(
                "Configuration is present; availability is checked when you start. Selected materials and answers are sent to this endpoint.",
                "配置已存在，可用性将在开始时检查。所选材料与回答会发送到此端点。",
              )}
            </>
          ) : (
            t(
              "Prepare your materials now. Configure a model on the Go service before starting.",
              "你可以先准备材料。开始演练前，请在 Go 服务端配置模型。",
            )
          )}
        </p>
      </div>
      <details className="setup-help">
        <summary>
          {t("Model setup & data destination", "模型配置与材料去向")}
        </summary>
        <p>
          {t(
            "Set STUDIO_MODEL_URL, STUDIO_MODEL and, if required, STUDIO_MODEL_KEY on the Go service, then restart it and reload this page. Keys stay on the service.",
            "在 Go 服务端设置 STUDIO_MODEL_URL、STUDIO_MODEL 和需要时的 STUDIO_MODEL_KEY，重启服务并刷新本页。密钥只保存在服务端。",
          )}
        </p>
        <p>
          {t(
            "A local endpoint can relay requests to cloud services. Check your provider before sending private material.",
            "本地端点也可能将请求转发到云端，发送私有材料前请确认端点的实际行为。",
          )}
        </p>
      </details>
    </div>
  );
}

export function CreateForm({
  config,
  language,
  t,
}: {
  config: UseQueryResult<Config, Error>;
  language: Language;
  t: Translate;
}) {
  const navigate = useNavigate(),
    cache = useQueryClient();
  const [initial] = useState(readDraft);
  const [title, setTitle] = useState(initial?.title || "");
  const [goal, setGoal] = useState(initial?.goal || "");
  const [constraints, setConstraints] = useState(initial?.constraints || "");
  const [markdown, setMarkdown] = useState(initial?.primary.markdown || "");
  const [name, setName] = useState(initial?.primary.name || "design.md");
  const [attachments, setAttachments] = useState(initial?.attachments || []);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null);
  const [confirmed, setConfirmed] =
      useState<CreateInput["expected_provider"]>(),
    [attempted, setAttempted] = useState(false);
  const consent =
    !!confirmed &&
    confirmed.endpoint === config.data?.endpoint &&
    confirmed.model === config.data?.model;
  const [draftSaved, setDraftSaved] = useState(true),
    [previewRaw, setPreviewRaw] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const draft: Draft = {
    title,
    goal,
    constraints,
    primary: { name, markdown },
    attachments,
  };
  const problems = createProblems(draft, t);
  const total =
    materialBytes(markdown) +
    attachments.reduce((n, a) => n + materialBytes(a.markdown), 0);
  useEffect(() => {
    try {
      sessionStorage.setItem(
        "studio-new-draft",
        JSON.stringify({
          title,
          goal,
          constraints,
          primary: { name, markdown },
          attachments,
        }),
      );
      setDraftSaved(true);
    } catch {
      setDraftSaved(false);
    }
  }, [title, goal, constraints, name, markdown, attachments]);
  useEffect(
    () => setConfirmed(undefined),
    [config.data?.endpoint, config.data?.model],
  );
  function fieldError(field: keyof typeof problems, value: string) {
    return attempted || value.length > 0 ? problems[field] : undefined;
  }
  async function load(files: FileList | null, attachment = false) {
    if (!files) return;
    try {
      const values = await Promise.all(
        Array.from(files).map(async (file) => {
          if (file.size > 48000 || !/\.md$/i.test(file.name))
            throw new Error(
              t(
                "Use .md files of at most 48,000 bytes.",
                "请使用最多 48,000 字节的 .md 文件。",
              ),
            );
          return { name: file.name, markdown: await readMarkdown(file) };
        }),
      );
      if (attachment) {
        if (values.length + attachments.length > 4)
          throw new Error(t("Up to four attachments.", "最多四份附件。"));
        setAttachments((v) => [...v, ...values]);
      } else if (values[0]) {
        setName(values[0].name);
        setMarkdown(values[0].markdown);
        if (!title) setTitle(values[0].name.replace(/\.md$/i, ""));
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  async function create(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    setError(null);
    if (Object.keys(problems).length) {
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    if (!config.data?.configured || !consent || !confirmed || config.error)
      return;
    setBusy(true);
    try {
      const payload = { ...draft, language, expected_provider: confirmed },
        fingerprint = JSON.stringify(payload);
      let requestID: string;
      try {
        const pending = JSON.parse(
          sessionStorage.getItem("studio-create-request") || "null",
        ) as { fingerprint: string; id: string } | null;
        requestID =
          pending?.fingerprint === fingerprint && typeof pending.id === "string"
            ? pending.id
            : crypto.randomUUID();
        const record = JSON.stringify({ fingerprint, id: requestID });
        sessionStorage.setItem("studio-create-request", record);
        if (sessionStorage.getItem("studio-create-request") !== record)
          throw new Error("Storage unavailable");
      } catch {
        throw new Error(
          t(
            "Cannot start safely because request recovery storage is unavailable. Keep this page open and enable tab storage before trying again.",
            "当前标签页无法保存安全重试标识，暂不能开始。请保留页面，启用存储后重试。",
          ),
        );
      }
      const result = await api.create({ ...payload, request_id: requestID });
      try {
        sessionStorage.removeItem("studio-new-draft");
        sessionStorage.removeItem("studio-create-request");
      } catch {
        /* The server has saved the session. Navigation must still succeed. */
      }
      void cache.invalidateQueries({ queryKey: ["sessions"] });
      navigate("/sessions/" + result.id);
    } catch (e) {
      if (
        e instanceof APIError &&
        [400, 404, 409, 410, 412].includes(e.status)
      ) {
        try {
          sessionStorage.removeItem("studio-create-request");
        } catch {
          /* Preserve the visible draft. */
        }
      }
      if (e instanceof APIError && e.status === 412) {
        setConfirmed(undefined);
        setError(
          t(
            "The model destination changed. No materials were sent to a model. Check the updated endpoint and model, then confirm again.",
            "模型发送目标已变化，材料未发送给模型。请核对更新后的端点和模型，再次确认。",
          ),
        );
        await config.refetch();
        return;
      }
      setError(
        e instanceof APIError || e instanceof TypeError
          ? e
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="create-page">
      <Link className="text-link back-link" to="/">
        <ArrowLeft size={16} />
        {t("All rehearsals", "所有演练")}
      </Link>
      <div className="page-heading">
        <h1>{t("Prepare your design review", "准备你的设计评审")}</h1>
        <p className="lead">
          {t(
            "Import an RFC and explain the decision and constraints. Focus on up to three useful questions.",
            "导入 RFC，说明目标和约束。一次聚焦最多三个值得讨论的问题。",
          )}
        </p>
      </div>
      <ProviderStatus config={config} t={t} />
      <form
        ref={form}
        onSubmit={(e) => void create(e)}
        className="create-form"
        noValidate
      >
        <fieldset className="import-grid" disabled={busy}>
          <div className="import-fields">
            <label>
              {t("Rehearsal title", "演练标题")}
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-invalid={!!fieldError("title", title)}
                aria-describedby={
                  fieldError("title", title) ? "title-error" : undefined
                }
              />
              {fieldError("title", title) && (
                <span className="field-error" id="title-error">
                  {problems.title}
                </span>
              )}
            </label>
            <div className="section-heading">
              <h2>{t("RFC document", "RFC 文档")}</h2>
              <label className="upload button secondary">
                <Upload size={16} />
                {t("Load Markdown", "读取 Markdown")}
                <input
                  type="file"
                  accept=".md"
                  aria-label={t("Load Markdown", "读取 Markdown")}
                  onChange={(e) => void load(e.target.files)}
                />
              </label>
            </div>
            <label>
              {t("Filename", "文件名")}
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                aria-invalid={!!fieldError("name", name)}
                aria-describedby={
                  fieldError("name", name) ? "name-error" : undefined
                }
              />
              {fieldError("name", name) && (
                <span className="field-error" id="name-error">
                  {problems.name}
                </span>
              )}
            </label>
            <label>
              {t("RFC Markdown", "RFC Markdown")}
              <textarea
                className="code-input"
                value={markdown}
                onChange={(e) => setMarkdown(e.target.value)}
                required
                rows={8}
                spellCheck={false}
                placeholder="# Design proposal"
                aria-invalid={!!fieldError("markdown", markdown)}
                aria-describedby={
                  fieldError("markdown", markdown)
                    ? "material-budget markdown-error"
                    : "material-budget"
                }
              />
            </label>
            {fieldError("markdown", markdown) && (
              <p id="markdown-error" className="field-error">
                {problems.markdown}
              </p>
            )}
            <div className="attachment-row">
              <label className="upload text-link">
                <Plus size={15} />
                {t("Add supporting Markdown", "添加 Markdown 附件")}
                <input
                  type="file"
                  multiple
                  accept=".md"
                  aria-label={t(
                    "Add supporting Markdown",
                    "添加 Markdown 附件",
                  )}
                  onChange={(e) => void load(e.target.files, true)}
                />
              </label>
            </div>
            {attachments.map((a, i) => (
              <div className="attachment" key={a.name + i}>
                <FileText size={15} />
                <span>
                  {a.name}
                  <small>
                    {materialBytes(a.markdown).toLocaleString()}{" "}
                    {t("bytes", "字节")}
                  </small>
                </span>
                <button
                  type="button"
                  aria-label={t("Remove attachment", "移除附件") + " " + a.name}
                  onClick={() =>
                    setAttachments((v) => v.filter((_, n) => n !== i))
                  }
                >
                  <X size={17} />
                </button>
              </div>
            ))}
            <p
              id="material-budget"
              className={
                "material-budget" + (total > 48000 ? " field-error" : "")
              }
            >
              {t("Selected materials", "材料合计")} {total.toLocaleString()} /
              48,000 UTF-8 {t("bytes", "字节")}
            </p>
            {problems.attachments && (
              <p className="field-error">{problems.attachments}</p>
            )}
            <p className="fine-print">
              {t(
                "Only the RFC and attachments selected here are used for this rehearsal.",
                "只有这里选择的 RFC 和附件会用于本次演练。",
              )}
            </p>
            <label>
              {t("What decision are you preparing?", "这次评审希望解决什么？")}
              <textarea
                required
                rows={2}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                aria-invalid={!!fieldError("goal", goal)}
                aria-describedby={
                  fieldError("goal", goal) ? "goal-error" : undefined
                }
              />
              {fieldError("goal", goal) && (
                <span className="field-error" id="goal-error">
                  {problems.goal}
                </span>
              )}
            </label>
            <label>
              {t("Constraints and accepted tradeoffs", "哪些约束不能改变？")}
              <textarea
                rows={3}
                value={constraints}
                onChange={(e) => setConstraints(e.target.value)}
                aria-invalid={!!fieldError("constraints", constraints)}
                aria-describedby={
                  fieldError("constraints", constraints)
                    ? "constraints-error"
                    : undefined
                }
                placeholder={t(
                  "Budget, compatibility, operating environment, team size…",
                  "预算、兼容性、运行环境、团队规模……",
                )}
              />
              {fieldError("constraints", constraints) && (
                <span className="field-error" id="constraints-error">
                  {problems.constraints}
                </span>
              )}
            </label>
          </div>
          <section
            className="import-preview"
            aria-label={t("Document preview", "文档预览")}
          >
            <div className="panel-bar">
              <span>{t("Document preview", "文档预览")}</span>
              <button
                type="button"
                className="text-link"
                aria-pressed={previewRaw}
                onClick={() => setPreviewRaw(!previewRaw)}
              >
                {previewRaw
                  ? t("Read document", "阅读文档")
                  : t("View original", "查看原文")}
              </button>
            </div>
            {markdown ? (
              previewRaw ? (
                <pre className="original-markdown">{markdown}</pre>
              ) : (
                <MarkdownContent markdown={markdown} />
              )
            ) : (
              <div className="empty-state">
                <FileText size={30} />
                <p>
                  {t(
                    "Upload or paste your RFC to preview it here.",
                    "上传或粘贴 RFC 后可在这里预览。",
                  )}
                </p>
              </div>
            )}
            <p className="fine-print">
              {t(
                "The original Markdown is preserved without rewriting.",
                "原始 Markdown 会完整保留。",
              )}
            </p>
          </section>
        </fieldset>
        <div className="form-actions">
          <p
            className={"draft-status" + (!draftSaved ? " warning" : "")}
            role="status"
          >
            {draftSaved
              ? t("Draft saved in this tab.", "当前标签页草稿已保存。")
              : t(
                  "Draft storage failed. Your input is still on this page; keep it open.",
                  "草稿保存失败。输入仍在当前页面，请保留页面。",
                )}
          </p>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                if (e.target.checked && config.data?.configured) {
                  const { endpoint, model } = config.data;
                  setConfirmed({ endpoint, model });
                  setError(null);
                } else {
                  setConfirmed(undefined);
                }
              }}
              disabled={busy || !config.data?.configured || !!config.error}
            />
            <span style={{ overflowWrap: "anywhere" }}>
              {t(
                "Send the selected materials and my answers to this endpoint. A local endpoint may relay to cloud services.",
                "将所选材料和回答发送到此端点。本地端点也可能转发到云端服务。",
              )}
              {config.data?.configured && (
                <>
                  <br />
                  <code>
                    {config.data.model} · {config.data.endpoint}
                  </code>
                </>
              )}
            </span>
          </label>
          {!!error && <ErrorNotice error={error} t={t} />}
          <button
            className="button primary"
            disabled={
              busy || !config.data?.configured || !!config.error || !consent
            }
            aria-describedby="start-help"
          >
            {busy
              ? t("Starting…", "正在启动……")
              : t("Start rehearsal", "开始演练")}
            <ArrowRight size={16} />
          </button>
          <p id="start-help" className="fine-print">
            {config.isPending
              ? t(
                  "Wait for the model configuration to load.",
                  "请等待模型配置加载完成。",
                )
              : config.error
                ? t(
                    "Reload the model configuration before starting.",
                    "请先重新获取模型配置。",
                  )
                : !config.data?.configured
                  ? t(
                      "Configure a model before starting; materials can be prepared now.",
                      "配置模型后即可开始，现在可以先准备材料。",
                    )
                  : !consent
                    ? t(
                        "Confirm the destination above to start.",
                        "请先确认上方材料发送范围。",
                      )
                    : t(
                        "Questions are suggestions. You make the final decisions.",
                        "问题用于辅助思考，最终决定由你作出。",
                      )}
          </p>
        </div>
      </form>
    </div>
  );
}
