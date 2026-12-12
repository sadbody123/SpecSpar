import { useEffect, useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  FileText,
  Plus,
  Database,
  MessagesSquare,
  Workflow,
  ShieldCheck,
  Languages,
  GitBranch,
} from "lucide-react";
import mark from "../mark.svg";
import { repository, showcase } from "./site";
import { api, type Config, type Sample, type Summary } from "../api/client";
import sampleData from "../../../backend-go/internal/examples/samples.json";
import translatedSamples from "./samples.zh-CN.json";
import { stateLabel, translator, type Language, type Translate } from "./i18n";
import { Workspace } from "./Workspace";
import { CreateForm } from "./CreateForm";
import { Replay } from "./Replay";
import { ErrorNotice } from "./errors";

export const samples: Sample[] = sampleData;

export default function ReviewStudio() {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return localStorage.getItem("studio-language") === "zh" ? "zh" : "en";
    } catch {
      return "en";
    }
  });
  const t = translator(language);
  const examples: Sample[] = language === "zh" ? translatedSamples : samples;
  const { pathname } = useLocation();
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [pathname]);
  const params = useParams();
  const sessionID = showcase ? undefined : params.sessionID;
  const sampleID = params.sampleID;
  const config = useQuery({
    queryKey: ["config"],
    queryFn: api.config,
    enabled: !showcase,
    retry: false,
  });
  const history = useQuery({
    queryKey: ["sessions"],
    queryFn: api.list,
    retry: false,
    enabled: !showcase && pathname === "/",
  });
  useEffect(() => {
    try {
      localStorage.setItem("studio-language", language);
    } catch {
      /* Current language remains usable. */
    }
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  }, [language]);
  return (
    <div
      className={`studio ${sessionID ? "studio-workspace" : "studio-pages"}`}
    >
      <a
        className="skip"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        {t("Skip to content", "跳转到内容")}
      </a>
      <header className="topbar">
        <Link className="brand" to="/" aria-label="SpecSpar">
          <img src={mark} alt="" width={31} height={31} />
          <span>SpecSpar</span>
        </Link>
        <span className="top-breadcrumb">
          {t("Design review rehearsal", "技术方案演练")}
          {!showcase &&
            pathname === "/new" &&
            ` / ${t("New rehearsal", "新建演练")}`}
          {sampleID && ` / ${t("Recorded example", "案例回放")}`}
        </span>
        <div className="top-actions">
          {showcase && !sampleID ? (
            <a className="repo-link" href={repository}>
              <GitBranch size={16} aria-hidden="true" />
              GitHub
            </a>
          ) : (
            !sessionID &&
            pathname !== "/" && (
              <Link className="text-link all-rehearsals" to="/">
                {showcase
                  ? t("Examples", "案例")
                  : t("All rehearsals", "所有演练")}
              </Link>
            )
          )}
          <button
            type="button"
            className="language"
            onClick={() => setLanguage(language === "en" ? "zh" : "en")}
          >
            <Languages size={16} aria-hidden="true" />
            {language === "en" ? "简体中文" : "English"}
          </button>
        </div>
      </header>
      <main
        id="main"
        className={`main ${sessionID ? "workspace-main" : "page-main"}`}
        tabIndex={-1}
      >
        {sessionID ? (
          <Workspace key={sessionID} id={sessionID} t={t} />
        ) : sampleID ? (
          <Replay
            sample={examples.find((s) => s.id === sampleID) || examples[0]}
            t={t}
          />
        ) : !showcase && pathname === "/new" ? (
          <CreateForm config={config} language={language} t={t} />
        ) : (
          <Home config={config} history={history} examples={examples} t={t} />
        )}
      </main>
    </div>
  );
}

function Home({
  config,
  history,
  examples,
  t,
}: {
  examples: Sample[];
  config: UseQueryResult<Config, Error>;
  history: UseQueryResult<Summary[], Error>;
  t: Translate;
}) {
  return (
    <div className="home-page">
      <section className="page-heading home-heading">
        <div className="home-intro">
          <p className="eyebrow">
            {t("Open-source design review rehearsal", "开源技术方案演练")}
          </p>
          <h1>
            {t("Rehearse your RFC", "带上你的 RFC，")}{" "}
            <em>{t("before the review.", "提前演练设计评审。")}</em>
          </h1>
          <p className="lead">
            {t(
              "Trace questions to the original text, explain your tradeoffs, and see what your revision still needs to address.",
              "从提问定位到原文，解释技术取舍，再对照修订稿找出还缺少的证据。",
            )}
          </p>
          <div className="button-row">
            {!showcase && (
              <Link className="button primary" to="/new">
                <Plus size={17} />
                {t("Bring your RFC", "导入你的 RFC")}
              </Link>
            )}
            <Link
              className={showcase ? "button primary" : "text-link"}
              to="/demo/event-delivery"
            >
              {t("Explore a recorded example", "查看案例回放")}
              <ArrowRight size={16} />
            </Link>
            {showcase && (
              <a
                className="button secondary"
                href={repository + "#run-locally"}
              >
                {t("Run locally", "在本地运行")} <ArrowUpRight size={16} />
              </a>
            )}
          </div>
        </div>
        <aside
          className="excerpt"
          aria-label={t("Example passage and question", "示例原文与问题")}
        >
          <div className="excerpt-file">
            <FileText size={15} />
            event-delivery.md <span>v1</span>
          </div>
          <p>
            {t(
              "After committing the order row, the API ",
              "订单写入数据库后，API ",
            )}
            <mark>
              {t(
                "publishes the event to the broker.",
                "将事件发送到消息队列。",
              )}
            </mark>
          </p>
          <div className="excerpt-question">
            <svg
              aria-hidden="true"
              viewBox="0 0 54 45"
              width="54"
              height="45"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 2C-1 23 10 37 46 33M36 26l11 7-9 9" />
            </svg>
            <div>
              <span>
                <MessagesSquare size={15} aria-hidden="true" />{" "}
                {t("Review question", "评审问题")}
              </span>
              {t(
                "What if the process stops between those two steps?",
                "如果进程在这两步之间崩溃，谁来补发事件？",
              )}
            </div>
          </div>
        </aside>
      </section>
      {!showcase && (
        <section className="recent-section" aria-labelledby="recent-heading">
          <div className="section-heading">
            <h2 id="recent-heading">{t("Your rehearsals", "你的演练")}</h2>
            <span className="muted">
              {t("Stored on this service", "保存在当前服务")}
            </span>
          </div>
          {history.error && (
            <ErrorNotice
              error={history.error}
              onRetry={() => void history.refetch()}
              t={t}
            />
          )}
          {history.isPending ? (
            <p role="status">{t("Loading rehearsals…", "正在加载演练……")}</p>
          ) : history.data?.length ? (
            <div className="session-list">
              {history.data.map((s) => (
                <Link
                  className="session-row"
                  key={s.id}
                  to={`/sessions/${s.id}`}
                >
                  <FileText size={19} aria-hidden="true" />
                  <span className="session-row-title">
                    {s.title}
                    <small>
                      {t("Current document", "当前文档")} v{s.revision}
                    </small>
                  </span>
                  <span className="session-row-state">
                    {s.status === "completed"
                      ? t("Results available", "结果可查看")
                      : stateLabel(s.status, t)}
                  </span>
                  <time dateTime={s.updated_at}>
                    {new Date(s.updated_at).toLocaleDateString(
                      document.documentElement.lang,
                    )}
                  </time>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ))}
            </div>
          ) : !history.error ? (
            <div className="empty-state">
              <FileText size={20} aria-hidden="true" />
              <p>
                {t(
                  "Your saved rehearsals will appear here.",
                  "已保存的演练会出现在这里。",
                )}
              </p>
              <Link className="text-link" to="/new">
                {t("New rehearsal", "新建演练")}
                <ArrowRight size={15} />
              </Link>
            </div>
          ) : null}
        </section>
      )}
      <section className="examples-section" aria-labelledby="examples-heading">
        <div className="section-heading">
          <h2 id="examples-heading">{t("Review examples", "评审案例")}</h2>
          <span className="badge">
            {t("Recorded examples · no API key", "案例回放 · 无需密钥")}
          </span>
        </div>
        <div className="example-grid">
          {examples.map((s, i) => (
            <Link className="example-card" key={s.id} to={`/demo/${s.id}`}>
              <span className="case-icon" aria-hidden="true">
                {i === 0 ? (
                  <Workflow size={20} />
                ) : i === 1 ? (
                  <Database size={20} />
                ) : (
                  <ShieldCheck size={20} />
                )}
              </span>
              <h3>{s.title}</h3>
              <p>{s.description}</p>
              <span className="text-link">
                {t("Walk through the review", "查看演练过程")}
                <ArrowUpRight size={16} />
              </span>
            </Link>
          ))}
        </div>
      </section>
      {showcase ? (
        <footer className="showcase-footer">
          <p>
            {t(
              "This demo uses three hand-written examples. For your own RFCs, run SpecSpar on your machine with a model endpoint you choose.",
              "此处仅回放三个手写案例。要演练自己的 RFC，请在本机运行 SpecSpar 并配置模型端点。",
            )}
          </p>
          <a href={repository} className="text-link">
            {t("Source code on GitHub", "在 GitHub 查看源码")}{" "}
            <ArrowUpRight size={15} />
          </a>
        </footer>
      ) : config.isPending ? (
        <p role="status" className="setup-note">
          {t("Loading model configuration…", "正在加载模型配置……")}
        </p>
      ) : config.error ? (
        <ErrorNotice
          error={config.error}
          onRetry={() => void config.refetch()}
          t={t}
        />
      ) : !config.data?.configured ? (
        <aside className="setup-note">
          <strong>{t("Use your own materials", "使用自己的材料")}</strong>
          <p>
            {t(
              "Configure a model on the Go service before starting a live rehearsal. Recorded examples work without one.",
              "在 Go 服务端配置模型后即可开始真实演练，案例回放无需连接模型。",
            )}
          </p>
          <Link className="text-link" to="/new">
            {t("Prepare materials and view setup", "准备材料并查看配置说明")}
            <ArrowRight size={15} />
          </Link>
        </aside>
      ) : null}
    </div>
  );
}
