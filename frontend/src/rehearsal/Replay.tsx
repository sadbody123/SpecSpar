import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, FileText } from "lucide-react";
import type { Sample } from "../api/client";
import type { Translate } from "./i18n";
import { MarkdownContent } from "./MarkdownContent";
import { RevisionDiff } from "./RevisionDiff";
import { repository, showcase } from "./site";

export function Replay({ sample, t }: { sample: Sample; t: Translate }) {
  const [step, setStep] = useState(0);
  const [showDiff, setShowDiff] = useState(false);
  useEffect(() => {
    setStep(0);
    setShowDiff(false);
  }, [sample.id]);
  const labels = [
    t("Original design", "原始设计"),
    t("First question", "首次质询"),
    t("Author response", "作者回应"),
    t("Follow-up", "进一步追问"),
    t("Revision & recheck", "修订与复核"),
  ];
  return (
    <div className="replay">
      <div className="section-heading">
        <div>
          <p className="eyebrow">
            {t("RECORDED EXAMPLE — NOT LIVE AI", "案例回放 — 非实时 AI")}
          </p>
          <h1>{sample.title}</h1>
        </div>
        {showcase ? (
          <a className="button secondary" href={repository + "#run-locally"}>
            {t("Run locally", "在本地运行")} <ArrowUpRight size={16} />
          </a>
        ) : (
          <Link className="button secondary" to="/new">
            {t("Try your RFC", "使用自己的 RFC")}
            <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
      <p className="lead">
        {t(
          "Follow a hand-written example from the original proposal to a revision. No model runs here.",
          "跟着人工编写的案例，从原始方案走到修订复核。回放不调用模型。",
        )}
      </p>
      <nav className="replay-steps" aria-label={t("Replay steps", "回放步骤")}>
        {labels.map((label, i) => (
          <button
            key={i}
            type="button"
            className={step === i ? "selected" : ""}
            aria-current={step === i ? "step" : undefined}
            onClick={() => setStep(i)}
          >
            <span>{i + 1}</span>
            {label}
          </button>
        ))}
      </nav>
      <div className="review-grid">
        <section className="source-panel">
          <div className="panel-bar">
            <FileText size={16} />
            {sample.id}.md <span>v{step === 4 ? 2 : 1}</span>
            {step === 4 && (
              <button
                type="button"
                className="text-link"
                aria-pressed={showDiff}
                onClick={() => setShowDiff(!showDiff)}
              >
                {showDiff
                  ? t("Read revision", "阅读修订")
                  : t("View changes", "查看变更")}
              </button>
            )}
          </div>
          {step === 4 && showDiff ? (
            <RevisionDiff before={sample.before} after={sample.after} t={t} />
          ) : (
            <MarkdownContent
              markdown={step === 4 ? sample.after : sample.before}
            />
          )}
        </section>
        <section className="discussion-panel">
          <p className="eyebrow">{labels[step]}</p>
          <h2>
            {step === 0
              ? t("A claim worth examining.", "值得核对的主张。")
              : step === 1
                ? sample.question
                : step === 2
                  ? t("Make the tradeoff explicit.", "明确你的取舍。")
                  : step === 3
                    ? sample.follow_up
                    : t(
                        "What did the revision address?",
                        "修订解决了哪些问题？",
                      )}
          </h2>
          <p className="replay-explanation">
            {step === 0
              ? sample.constraints
              : step === 1
                ? t(
                    "The question points to a specific decision in the document.",
                    "这个问题针对文档中的具体决策。",
                  )
                : step === 2
                  ? sample.answer
                  : step === 3
                    ? t(
                        "The follow-up examines the tradeoff introduced by the author's answer.",
                        "追问针对作者回应中引入的新取舍。",
                      )
                    : sample.assessment}
          </p>
          {step === 4 && (
            <div className="decision-note">
              {t(
                "The author still makes the final decision. Verification work remains visible.",
                "最终决定仍由作者作出，待验证事项明确保留。",
              )}
            </div>
          )}
          <div className="replay-controls">
            <button
              type="button"
              className="button secondary"
              disabled={step === 0}
              onClick={() => setStep((s) => s - 1)}
            >
              {t("Back", "上一步")}
            </button>
            {step === 4 ? (
              <Link className="button primary" to="/">
                {t("Browse examples", "浏览其他案例")} <ArrowRight size={16} />
              </Link>
            ) : (
              <button
                type="button"
                className="button primary"
                onClick={() => setStep((s) => s + 1)}
              >
                {t("Next step", "下一步")}
                <ArrowRight size={16} />
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
