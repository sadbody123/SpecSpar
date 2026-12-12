import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { api, type Evidence, type Issue, type Session } from "../api/client";
import { stateLabel, type Translate } from "./i18n";
import { sendMutation } from "./mutation";
import { useDraft } from "./useDraft";
import {
  canAnswer,
  issueTask,
  needsReconfirmation,
  utf8Bytes,
  type Mutate,
} from "./workspaceState";

export type FocusEvidence = (ref: Evidence, trigger: HTMLButtonElement) => void;

function References({
  refs,
  session,
  focus,
  t,
}: {
  refs: Evidence[];
  session: Session;
  focus: FocusEvidence;
  t: Translate;
}) {
  const references = refs.map((ref, i) => {
    const doc = session.documents.find((d) => d.id === ref.document_id);
    const block = doc?.blocks.find((b) => b.id === ref.block_id);
    return (
      <button
        type="button"
        className="reference"
        key={`${ref.document_id}-${ref.block_id}-${i}`}
        onClick={(event) => focus(ref, event.currentTarget)}
      >
        <span>
          {doc?.name} · v{doc?.revision} · {t("line", "行")} {block?.line}
        </span>
        <q>
          {ref.quote.length > 280 ? `${ref.quote.slice(0, 280)}…` : ref.quote}
        </q>
        <small>{t("Open source passage", "查看原文")} ↖</small>
      </button>
    );
  });
  return (
    <div className="references">
      {references[0]}
      {references.length > 1 && (
        <details>
          <summary>
            {t("More evidence", "更多依据")} ({references.length - 1})
          </summary>
          {references.slice(1)}
        </details>
      )}
    </div>
  );
}

function DraftStatus({ saved, t }: { saved: boolean; t: Translate }) {
  return (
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
  );
}

export function IssueView({
  s,
  issue,
  number,
  t,
  disabled,
  mutate,
  focus,
  onNext,
}: {
  s: Session;
  issue: Issue;
  number: number;
  t: Translate;
  disabled: boolean;
  mutate: Mutate;
  focus: FocusEvidence;
  onNext?: () => void;
}) {
  const key = `studio-${s.id}-${issue.id}`;
  const [answer, setAnswer, answerSaved] = useDraft(`${key}-answer`);
  const [note, setNote, noteSaved] = useDraft(`${key}-note-v${s.revision}`);
  const [status, setStatus] = useDraft(`${key}-state-v${s.revision}`);
  const submitted = useRef(false);
  const turns = s.turns.filter((turn) => turn.issue_id === issue.id);
  const recent = turns.slice(-2);
  const older = turns.slice(0, -2);
  const previousDecision = needsReconfirmation(issue, s.revision);
  const lastDecision = issue.history[issue.history.length - 1];
  const answerBytes = utf8Bytes(answer),
    noteBytes = utf8Bytes(note);
  const awaitingDecision =
    previousDecision ||
    Boolean(
      issue.assessment && (!lastDecision || lastDecision.revision < s.revision),
    );
  const [decisionOpen, setDecisionOpen] = useState(
    awaitingDecision || (!canAnswer(issue, s) && !lastDecision),
  );
  const suggestion =
    issue.suggested_status === "resolved"
      ? t("Addressed in the document", "文档已回应")
      : issue.suggested_status === "accepted_risk"
        ? t("Consider accepting the risk", "建议考虑接受风险")
        : issue.suggested_status === "needs_evidence"
          ? t("Needs evidence", "仍需证据")
          : t("Keep open", "继续讨论");
  useEffect(() => {
    if (awaitingDecision) setDecisionOpen(true);
  }, [awaitingDecision]);
  async function reply(event: React.FormEvent) {
    event.preventDefault();
    if (submitted.current || disabled || !answer.trim() || answerBytes > 8000)
      return;
    submitted.current = true;
    try {
      if (
        await mutate(() =>
          sendMutation(
            `${key}-reply-request`,
            {
              expected_version: s.version,
              issue_id: issue.id,
              text: answer,
            },
            (input) => api.reply(s.id, input),
          ),
        )
      )
        setAnswer("");
    } finally {
      submitted.current = false;
    }
  }
  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (
      submitted.current ||
      disabled ||
      !status ||
      !note.trim() ||
      noteBytes > 4000
    )
      return;
    submitted.current = true;
    try {
      if (
        await mutate(() =>
          sendMutation(
            `${key}-confirm-request`,
            {
              expected_version: s.version,
              status,
              note,
            },
            (input) => api.confirm(s.id, issue.id, input),
          ),
        )
      ) {
        setNote("");
        setStatus("");
      }
    } finally {
      submitted.current = false;
    }
  }
  function renderTurn(turn: Session["turns"][number]) {
    return (
      <article className={`turn ${turn.role}`} key={turn.id}>
        <div className="turn-heading">
          <strong>
            {turn.role === "author"
              ? t("Your response", "你的回应")
              : t("Follow-up", "进一步追问")}
          </strong>
          <span>
            v{turn.revision}
            {turn.role === "author" &&
              ` · ${t("Saved to this service", "已保存到当前服务")}`}
          </span>
        </div>
        <p>{turn.text}</p>
      </article>
    );
  }
  return (
    <div className="issue-view">
      <div className="issue-labels">
        <span className="issue-number">
          {t("Question", "问题")} {String(number).padStart(2, "0")} /{" "}
          {String(s.issues.length).padStart(2, "0")}
        </span>
        <span className="state">{issueTask(issue, s, t)}</span>
      </div>
      <h2 className="issue-title" id={`issue-title-${issue.id}`} tabIndex={-1}>
        {issue.question}
      </h2>
      {awaitingDecision && (
        <button
          type="button"
          className="text-link decision-jump"
          onClick={() => {
            setDecisionOpen(true);
            requestAnimationFrame(() => {
              const field = document.getElementById(
                `decision-state-${issue.id}`,
              );
              field?.focus({ preventScroll: true });
              field?.scrollIntoView({ block: "nearest", behavior: "instant" });
            });
          }}
        >
          {t(
            "Review the suggestion and record your decision",
            "查看建议并记录你的决定",
          )}{" "}
          ↓
        </button>
      )}
      <div className="issue-provenance">
        <span>{stateLabel(issue.basis, t)}</span>
        <span>
          {t("Raised in", "问题产生于")} v{issue.created_revision}
        </span>
      </div>
      <p className="rationale">{issue.rationale}</p>
      <References refs={issue.evidence} session={s} focus={focus} t={t} />
      <details className="evidence-help">
        <summary>
          {t("What does this evidence establish?", "如何判断这些依据？")}
        </summary>
        <p>
          {t(
            "The quote exists in this document version. You still judge whether it supports the conclusion.",
            "引用存在于该文档版本，是否支持结论仍需你判断。",
          )}
        </p>
      </details>
      {previousDecision && (
        <p className="notice" role="status">
          {t(
            "Your previous decision belongs to an earlier RFC. Confirm it against this revision.",
            "之前的确认对应旧版 RFC，请结合当前修订重新确认。",
          )}
        </p>
      )}
      {issue.assessment && (
        <section
          className="assessment"
          aria-label={t("Model suggestion", "模型建议")}
        >
          <p className="eyebrow">
            {t("Revision recheck · suggestion only", "版本复核 · 仅为建议")}
          </p>
          <h3>
            {t("Model suggestion", "模型建议")}：{suggestion}
          </h3>
          <p>{issue.assessment}</p>
          <References
            refs={issue.assessment_evidence}
            session={s}
            focus={focus}
            t={t}
          />
        </section>
      )}
      <div className="turns">
        {awaitingDecision ? (
          <details className="recheck-responses">
            <summary>
              {t("Responses before recheck", "复核前的回应")} ({recent.length})
            </summary>
            {recent.map(renderTurn)}
          </details>
        ) : (
          recent.map(renderTurn)
        )}
        {older.length > 0 && (
          <details className="earlier-turns">
            <summary>
              {t("Earlier responses", "更早的回应")} ({older.length})
            </summary>
            {older.map(renderTurn)}
          </details>
        )}
      </div>
      {canAnswer(issue, s) && (
        <form className="answer-form" onSubmit={reply}>
          <label>
            {t("Your response", "你的回答")}
            <textarea
              aria-label={t("Your response", "你的回答")}
              disabled={disabled}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              rows={4}
              required
              aria-invalid={answerBytes > 8000}
              aria-describedby={`answer-budget-${issue.id}`}
              placeholder={t(
                "Explain your choice, add evidence, or say what you still need to verify.",
                "解释取舍、补充依据，或说明仍需验证什么。",
              )}
            />
          </label>
          <div className="draft-row">
            <DraftStatus saved={answerSaved} t={t} />
            <small
              id={`answer-budget-${issue.id}`}
              className={answerBytes > 8000 ? "field-error" : "field-budget"}
            >
              {answerBytes.toLocaleString()} / 8,000{" "}
              {t("UTF-8 bytes", "UTF-8 字节")}
            </small>
          </div>
          {answerBytes > 8000 && (
            <p className="field-error" role="alert">
              {t(
                "Shorten the response to 8,000 UTF-8 bytes before saving.",
                "请将回答缩短至 8,000 UTF-8 字节以内再保存。",
              )}
            </p>
          )}
          <button
            className="button primary answer-submit"
            disabled={disabled || !answer.trim() || answerBytes > 8000}
          >
            {t("Save answer", "保存回答")}
            <ArrowRight size={16} />
          </button>
          <p className="fine-print">
            {t(
              "Submitting saves your response to this service.",
              "提交后，回应保存到当前服务。",
            )}
          </p>
        </form>
      )}
      <details
        className={`decision ${awaitingDecision ? "awaiting-decision" : ""}`}
        open={decisionOpen}
        onToggle={(event) => setDecisionOpen(event.currentTarget.open)}
        aria-label={t("Your decision", "你的决定")}
      >
        <summary>
          {awaitingDecision
            ? t("Your decision needed", "等待你确认")
            : t("Record your decision", "记录你的决定")}
        </summary>
        <p>
          {t(
            "Confirm that the document addresses the question. Verification work still remains visible.",
            "确认文档已回应此问题；验证待办仍需保留。",
          )}
        </p>
        <form onSubmit={confirm}>
          <label>
            {t("Author-confirmed state", "作者确认的状态")}
            <select
              id={`decision-state-${issue.id}`}
              disabled={disabled}
              value={status}
              required
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">
                {t("Choose your decision", "请选择你的决定")}
              </option>
              {["resolved", "needs_evidence", "accepted_risk", "open"].map(
                (value) => (
                  <option value={value} key={value}>
                    {stateLabel(value, t)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label>
            {t("Decision note", "决定依据")}
            <textarea
              aria-label={t("Decision note", "决定依据")}
              disabled={disabled}
              value={note}
              rows={2}
              required
              onChange={(event) => setNote(event.target.value)}
              aria-invalid={noteBytes > 4000}
              aria-describedby={`decision-budget-${issue.id}`}
              placeholder={
                status === "accepted_risk"
                  ? t(
                      "Explain the accepted risk and what still needs checking.",
                      "说明接受风险的理由，以及仍需检查什么。",
                    )
                  : undefined
              }
            />
          </label>
          <div className="draft-row">
            <DraftStatus saved={noteSaved} t={t} />
            <small
              id={`decision-budget-${issue.id}`}
              className={noteBytes > 4000 ? "field-error" : "field-budget"}
            >
              {noteBytes.toLocaleString()} / 4,000{" "}
              {t("UTF-8 bytes", "UTF-8 字节")}
            </small>
          </div>
          <button
            className="button secondary"
            disabled={disabled || !status || !note.trim() || noteBytes > 4000}
          >
            {t("Confirm decision", "确认决定")}
          </button>
        </form>
      </details>
      {issue.history.length > 0 && (
        <details className="decision-history" open={issue.history.length === 1}>
          <summary>
            {t("Decision history", "决定历史")} ({issue.history.length})
          </summary>
          {issue.history.map((change, i) => (
            <p key={`${change.at}-${i}`}>
              v{change.revision} · {stateLabel(change.status, t)} —{" "}
              {change.note}
            </p>
          ))}
        </details>
      )}
      {onNext && (
        <button type="button" className="text-link next-issue" onClick={onNext}>
          {t("Next question", "下一个问题")}
          <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
}
