import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import { api, type Evidence, type Session } from "../api/client";
import { stateLabel, type Translate } from "./i18n";
import { DraftProvider } from "./useDraft";
import { IssueView } from "./IssueView";
import { RevisionEditor } from "./RevisionEditor";
import { DocumentReader } from "./DocumentReader";
import { RevisionDiff } from "./RevisionDiff";
import { ErrorNotice } from "./errors";
import { ExportButton } from "./ExportButton";
import {
  generationLabel,
  issueTask,
  needsReconfirmation,
} from "./workspaceState";

export function Workspace(props: { id: string; t: Translate }) {
  return (
    <DraftProvider>
      <WorkspaceContent {...props} />
    </DraftProvider>
  );
}

function WorkspaceContent({ id, t }: { id: string; t: Translate }) {
  const cache = useQueryClient(),
    navigate = useNavigate();
  const [connectionLost, setConnectionLost] = useState(false);
  const session = useQuery({
    queryKey: ["session", id],
    queryFn: () => api.get(id),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.generation.status === "running"
        ? 3000
        : connectionLost
          ? 5000
          : false,
  });
  const [selectedIssue, setSelectedIssue] = useState("");
  const [selectedSource, setSelectedSource] = useState("");
  const [highlight, setHighlight] = useState("");
  const [referenceSequence, setReferenceSequence] = useState(0);
  const [tab, setTab] = useState<"discussion" | "revision">("discussion");
  const [documentMode, setDocumentMode] = useState<"document" | "changes">(
    "document",
  );
  const [revisionPreview, setRevisionPreview] = useState("");
  const [mobileView, setMobileView] = useState<"source" | "discussion">(
    "discussion",
  );
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return sessionStorage.getItem("studio-nav-collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const mutationLock = useRef(false),
    discussionPane = useRef<HTMLElement>(null);
  const returnTarget = useRef<HTMLButtonElement | null>(null);
  const returnScroll = useRef({ page: 0, pane: 0 });
  useEffect(() => {
    try {
      sessionStorage.setItem("studio-nav-collapsed", String(collapsed));
    } catch {
      /* Preference only; the control remains usable. */
    }
  }, [collapsed]);
  useEffect(() => {
    const events = new EventSource(`/api/sessions/${id}/events`);
    events.onopen = () => setConnectionLost(false);
    events.onerror = () => setConnectionLost(true);
    events.addEventListener("state", () => {
      setConnectionLost(false);
      void cache.invalidateQueries({ queryKey: ["session", id] });
      void cache.invalidateQueries({ queryKey: ["sessions"] });
    });
    return () => events.close();
  }, [id, cache]);
  const s = session.data;
  async function mutate(action: () => Promise<Session>) {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const value = await action();
      cache.setQueryData(["session", id], value);
      void cache.invalidateQueries({ queryKey: ["sessions"] });
      return true;
    } catch (err) {
      setError(err);
      void cache.invalidateQueries({ queryKey: ["session", id] });
      return false;
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  }
  async function remove() {
    if (
      mutationLock.current ||
      !window.confirm(
        t(
          "Delete this rehearsal, its answers and all app-managed original files? Your imported files are not changed.",
          "删除本次演练、回答和应用保存的原文？你导入的原始文件不会被修改。",
        ),
      )
    )
      return;
    mutationLock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await api.remove(id);
      cache.removeQueries({ queryKey: ["session", id] });
      try {
        for (const key of Object.keys(sessionStorage))
          if (key.startsWith(`studio-${id}-`)) sessionStorage.removeItem(key);
      } catch {
        /* Deletion on the service has succeeded. */
      }
      await cache.invalidateQueries({ queryKey: ["sessions"] });
      navigate("/");
    } catch (err) {
      setError(err);
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  }
  function focusEvidence(ref: Evidence, trigger: HTMLButtonElement) {
    returnTarget.current = trigger;
    returnScroll.current = {
      page: window.scrollY,
      pane: discussionPane.current?.scrollTop ?? 0,
    };
    setSelectedSource(ref.document_id);
    setHighlight(ref.block_id);
    setDocumentMode("document");
    setMobileView("source");
    setReferenceSequence((value) => value + 1);
  }
  useEffect(() => {
    if (!highlight) return;
    const frame = requestAnimationFrame(() => {
      const block = document.getElementById(`block-${highlight}`);
      block?.focus({ preventScroll: true });
      block?.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [highlight, selectedSource, referenceSequence]);
  function returnToIssue() {
    setMobileView("discussion");
    requestAnimationFrame(() => {
      if (discussionPane.current)
        discussionPane.current.scrollTop = returnScroll.current.pane;
      window.scrollTo({ top: returnScroll.current.page, behavior: "instant" });
      if (returnTarget.current?.isConnected)
        returnTarget.current.focus({ preventScroll: true });
      else
        document
          .getElementById(`issue-title-${selectedIssue || s?.issues[0]?.id}`)
          ?.focus({ preventScroll: true });
    });
  }
  function selectIssue(issueID: string, focusHeading = false) {
    if (mutationLock.current) return;
    setSelectedIssue(issueID);
    setTab("discussion");
    setMobileView("discussion");
    setHighlight("");
    returnTarget.current = null;
    requestAnimationFrame(() => {
      if (discussionPane.current) discussionPane.current.scrollTop = 0;
      if (focusHeading)
        document
          .getElementById(`issue-title-${issueID}`)
          ?.focus({ preventScroll: true });
    });
  }
  if (!s)
    return (
      <div className="workspace-opening">
        <Link className="text-link" to="/">
          <ArrowLeft size={16} />
          {t("All rehearsals", "所有演练")}
        </Link>
        {session.error ? (
          <ErrorNotice
            error={session.error}
            onRetry={() => void session.refetch()}
            t={t}
          />
        ) : (
          <p role="status">{t("Opening rehearsal…", "正在打开演练……")}</p>
        )}
      </div>
    );
  const running = s.generation.status === "running",
    disabled = busy || running || Boolean(session.error);
  const issue =
    s.issues.find((item) => item.id === selectedIssue) || s.issues[0];
  const issueIndex = s.issues.findIndex((item) => item.id === issue?.id);
  const currentSource = s.documents.find(
    (doc) => doc.is_primary && doc.revision === s.revision,
  )!;
  const source =
    s.documents.find((doc) => doc.id === selectedSource) || currentSource;
  const previousSource = s.documents.find(
    (doc) => doc.is_primary && doc.revision === s.revision - 1,
  );
  const awaiting = s.issues.filter(
    (item) =>
      needsReconfirmation(item, s.revision) ||
      (item.assessment &&
        (item.history[item.history.length - 1]?.revision ?? 0) < s.revision),
  ).length;
  const recoverable = ["failed", "cancelled"].includes(s.generation.status);
  return (
    <div className={`workbench ${collapsed ? "nav-collapsed" : ""}`}>
      <aside
        className="issue-nav"
        id="issue-navigation"
        aria-label={t("Review questions", "演练问题")}
      >
        <Link className="back-link" to="/">
          <ArrowLeft size={16} />
          {t("All rehearsals", "所有演练")}
        </Link>
        <div className="issue-nav-heading">
          <h2>{t("This rehearsal", "本次演练")}</h2>
          <p>
            {s.issues.length} {t("questions", "个问题")}
            {awaiting > 0 &&
              ` · ${awaiting} ${t("need your decision", "个待确认")}`}
          </p>
        </div>
        <nav
          className="issue-list"
          aria-label={t("Question navigation", "问题导航")}
        >
          {s.issues.map((item, index) => (
            <button
              type="button"
              key={item.id}
              disabled={busy}
              aria-pressed={issue?.id === item.id}
              className={
                issue?.id === item.id
                  ? "issue-nav-item selected"
                  : "issue-nav-item"
              }
              onClick={() => selectIssue(item.id)}
            >
              <span className="issue-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>
                <strong>{item.question}</strong>
                <small>
                  {issueTask(item, s, t)} · {stateLabel(item.lens, t)}
                </small>
              </span>
            </button>
          ))}
        </nav>
        <div className="nav-context">
          <details>
            <summary>{t("Goal & constraints", "目标与约束")}</summary>
            <p>{s.goal}</p>
            <p>
              {s.constraints ||
                t("No additional constraints supplied.", "未补充其他约束。")}
            </p>
          </details>
          <details className="run-details">
            <summary>{t("Materials & run details", "资料与运行信息")}</summary>
            <p>
              {
                s.documents.filter(
                  (d) => !d.is_primary || d.revision === s.revision,
                ).length
              }{" "}
              {t("selected documents", "份所选材料")}
            </p>
            <p>
              {s.generation.model} · {s.generation.prompt_version}
            </p>
            <p>
              {s.generation.duration_ms > 0
                ? `${(s.generation.duration_ms / 1000).toFixed(1)}s`
                : ""}
              {s.generation.input_tokens >= 0
                ? ` · ${s.generation.input_tokens}/${s.generation.output_tokens} tokens`
                : t("Token usage not reported", "服务未报告 token 用量")}
            </p>
            <p>
              {t("Original SHA-256", "原文 SHA-256")}
              <br />
              <code>{source.sha256}</code>
            </p>
          </details>
        </div>
      </aside>
      <div className="workbench-main">
        <header className="workspace-toolbar workspace-heading">
          <div className="workspace-title-row">
            <button
              type="button"
              className="icon-button nav-toggle"
              aria-label={
                collapsed
                  ? t("Expand question navigation", "展开问题导航")
                  : t("Collapse question navigation", "收起问题导航")
              }
              aria-expanded={!collapsed}
              aria-controls="issue-navigation"
              onClick={() => setCollapsed((value) => !value)}
            >
              {collapsed ? (
                <PanelLeftOpen size={20} />
              ) : (
                <PanelLeftClose size={20} />
              )}
            </button>
            <div>
              <h1>{s.title}</h1>
              <p>
                {t("Current document", "当前文档")} v{s.revision}
              </p>
            </div>
          </div>
          <div className="button-row workspace-actions">
            <button
              className="button secondary"
              type="button"
              disabled={disabled || !s.issues.length}
              onClick={() => {
                setTab("revision");
                setMobileView("discussion");
              }}
            >
              {t("Revise & recheck", "修订与复核")}
            </button>
            <ExportButton id={id} t={t} disabled={busy} />
            <details className="workspace-more">
              <summary>{t("More", "更多")}</summary>
              <button
                className="text-link danger"
                type="button"
                disabled={busy}
                onClick={() => void remove()}
              >
                <Trash2 size={16} />
                {t("Delete rehearsal", "删除演练")}
              </button>
            </details>
          </div>
        </header>
        <div className="generation-row">
          <div
            className={`generation ${running ? "running" : ""}`}
            role="status"
          >
            <span className="status-dot" />
            <strong>
              {busy
                ? t("Saving changes…", "正在保存更改……")
                : running
                  ? generationLabel(s, t)
                  : recoverable
                    ? t("Generation needs attention", "生成需要处理")
                    : t("Saved to this service", "已保存到当前服务")}
            </strong>
            {running && (
              <button
                type="button"
                className="text-link"
                disabled={busy}
                onClick={() => void mutate(() => api.cancel(id))}
              >
                <Square size={13} />
                {t("Cancel", "取消")}
              </button>
            )}
            {recoverable && (
              <button
                type="button"
                className="text-link"
                disabled={busy}
                onClick={() => void mutate(() => api.retry(id))}
              >
                <RotateCcw size={15} />
                {t("Retry generation", "重试生成")}
              </button>
            )}
          </div>
          {connectionLost && (
            <span className="connection-notice" role="status">
              {t(
                "Live updates interrupted; checking for saved changes.",
                "实时更新已中断，正在检查已保存的变化。",
              )}
            </span>
          )}
        </div>
        {recoverable && (
          <div className="generation-failure" role="alert">
            <p>
              {s.generation.kind === "followup"
                ? t(
                    "The follow-up did not finish. Your submitted response is saved; retry continues it without submitting another answer.",
                    "追问未完成。已提交的回应已保存，重试会继续这条回应，不会重复提交回答。",
                  )
                : t(
                    "Generation did not finish. Existing documents and responses remain saved.",
                    "生成未完成，已有文档与回应仍已保存。",
                  )}
            </p>
            {s.generation.error && (
              <details>
                <summary>{t("Diagnostic details", "诊断详情")}</summary>
                <pre>{s.generation.error}</pre>
              </details>
            )}
          </div>
        )}
        {session.error && (
          <ErrorNotice
            error={session.error}
            onRetry={() => void session.refetch()}
            t={t}
          />
        )}
        {error != null && <ErrorNotice error={error} t={t} />}
        <div
          className="mobile-view-switch"
          role="group"
          aria-label={t("Workspace view", "工作台视图")}
        >
          <button
            type="button"
            aria-pressed={mobileView === "source"}
            onClick={() => setMobileView("source")}
          >
            {tab === "revision"
              ? t("Change preview", "变化预览")
              : t("Source", "原文")}
          </button>
          <button
            type="button"
            aria-pressed={mobileView === "discussion"}
            onClick={() => setMobileView("discussion")}
          >
            {tab === "revision"
              ? t("Revised RFC", "修订后的 RFC")
              : t("Questions & answers", "问题与回应")}
          </button>
        </div>
        {s.issues.length > 0 && (
          <label className="compact-issue-picker">
            {t("Current question", "当前问题")}
            <select
              aria-label={t("Current question", "当前问题")}
              value={issue?.id || ""}
              disabled={busy}
              onChange={(event) => selectIssue(event.target.value)}
            >
              {s.issues.map((item, index) => (
                <option key={item.id} value={item.id}>
                  {index + 1}. {item.question} · {issueTask(item, s, t)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div
          className={`workspace-panes ${tab === "revision" ? "revision-mode" : ""}`}
        >
          <section
            className={`document-pane source-panel mobile-source ${mobileView === "source" ? "mobile-active" : "mobile-inactive"}`}
            aria-label={t("RFC document", "RFC 文档")}
          >
            <div className="revision-preview" hidden={tab !== "revision"}>
              <div className="panel-bar">
                <FileText size={16} />
                <span>
                  {currentSource.name} · v{s.revision} → v{s.revision + 1}
                </span>
              </div>
              <RevisionDiff
                before={currentSource.markdown}
                after={revisionPreview}
                t={t}
              />
            </div>
            <div className="document-browser" hidden={tab === "revision"}>
              <div className="panel-bar">
                <FileText size={16} />
                <label className="visually-hidden" htmlFor="source-version">
                  {t("Source version", "材料版本")}
                </label>
                <select
                  id="source-version"
                  value={source.id}
                  onChange={(event) => {
                    setSelectedSource(event.target.value);
                    setHighlight("");
                    setDocumentMode("document");
                  }}
                >
                  {s.documents.map((doc) => (
                    <option value={doc.id} key={doc.id}>
                      {doc.name} ·{" "}
                      {doc.is_primary
                        ? `v${doc.revision}`
                        : t("attachment", "附件")}
                    </option>
                  ))}
                </select>
              </div>
              {previousSource && (
                <div
                  className="document-mode-switch"
                  role="group"
                  aria-label={t("Document view", "文档视图")}
                >
                  <button
                    type="button"
                    aria-pressed={documentMode === "document"}
                    onClick={() => setDocumentMode("document")}
                  >
                    {t("Document", "文档")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={documentMode === "changes"}
                    onClick={() => {
                      setSelectedSource("");
                      setHighlight("");
                      setDocumentMode("changes");
                    }}
                  >
                    {t("Changes", "变更")} v{s.revision - 1} → v{s.revision}
                  </button>
                </div>
              )}
              {previousSource && (
                <div
                  className="submitted-changes"
                  hidden={documentMode !== "changes"}
                >
                  <RevisionDiff
                    before={previousSource.markdown}
                    after={currentSource.markdown}
                    t={t}
                  />
                  <button
                    type="button"
                    className="text-link source-return"
                    onClick={returnToIssue}
                  >
                    {t("Return to current question", "返回当前问题")}
                  </button>
                </div>
              )}
              <div className="reader-view" hidden={documentMode !== "document"}>
                <DocumentReader
                  source={source}
                  currentRevision={s.revision}
                  highlight={highlight}
                  issueNumber={issueIndex + 1}
                  onCurrent={() => {
                    setSelectedSource("");
                    setHighlight("");
                  }}
                  onReturn={highlight ? returnToIssue : undefined}
                  t={t}
                />
              </div>
            </div>
          </section>
          <section
            ref={discussionPane}
            className={`discussion-pane discussion-panel mobile-discussion ${mobileView === "discussion" ? "mobile-active" : "mobile-inactive"}`}
            aria-label={t("Question and response", "问题与回应")}
          >
            {tab === "revision" ? (
              <>
                <button
                  className="text-link revision-back"
                  type="button"
                  onClick={() => setTab("discussion")}
                >
                  <ArrowLeft size={16} />
                  {t("Questions & answers", "质询与回应")}
                </button>
                <RevisionEditor
                  key={s.revision}
                  s={s}
                  t={t}
                  disabled={disabled}
                  mutate={mutate}
                  onPreview={setRevisionPreview}
                  onDone={() => {
                    setTab("discussion");
                    setSelectedSource("");
                    setHighlight("");
                    setDocumentMode("changes");
                  }}
                  onCancel={() => setTab("discussion")}
                />
              </>
            ) : issue ? (
              <IssueView
                key={`${issue.id}-${s.revision}`}
                s={s}
                issue={issue}
                number={issueIndex + 1}
                t={t}
                disabled={disabled}
                mutate={mutate}
                focus={focusEvidence}
                onNext={
                  s.issues.length > 1
                    ? () =>
                        selectIssue(
                          s.issues[(issueIndex + 1) % s.issues.length].id,
                          true,
                        )
                    : undefined
                }
              />
            ) : (
              <div className="empty-work">
                <h2>
                  {running
                    ? t(
                        "Finding the questions that matter.",
                        "正在寻找值得讨论的问题。",
                      )
                    : recoverable
                      ? t("No questions generated yet.", "尚未生成问题。")
                      : t("No questions were raised.", "本次未提出问题。")}
                </h2>
                <p>
                  {running
                    ? t(
                        "Up to three grounded questions. Your documents are already saved.",
                        "最多三个有原文依据的问题，文档已经保存。",
                      )
                    : recoverable
                      ? t(
                          "Use Retry generation to continue. Your selected materials are still saved.",
                          "可点击重试生成继续，所选材料仍已保存。",
                        )
                      : t(
                          "A completed review with no questions is not approval or proof of correctness. You can still export this record.",
                          "没有生成问题不代表方案获批或正确，你仍可导出记录。",
                        )}
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
