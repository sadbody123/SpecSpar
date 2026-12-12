import type { Issue, Session } from "../api/client";
import { stateLabel, type Translate } from "./i18n";

export type Mutate = (action: () => Promise<Session>) => Promise<boolean>;
export const utf8Bytes = (value: string) =>
  new TextEncoder().encode(value).length;

export function needsReconfirmation(issue: Issue, revision: number) {
  return (
    ["resolved", "accepted_risk"].includes(issue.status) &&
    (issue.history[issue.history.length - 1]?.revision ?? 0) < revision
  );
}

export function canAnswer(issue: Issue, session: Session) {
  const turns = session.turns.filter((turn) => turn.issue_id === issue.id);
  const answers = turns.filter((turn) => turn.role === "author").length;
  const questions = 1 + turns.filter((turn) => turn.role === "reviewer").length;
  return (
    answers < questions && ["open", "needs_evidence"].includes(issue.status)
  );
}

export function issueTask(issue: Issue, session: Session, t: Translate) {
  if (needsReconfirmation(issue, session.revision))
    return t("Confirm again", "需重新确认");
  const latest = issue.history[issue.history.length - 1];
  if (issue.assessment && (!latest || latest.revision < session.revision))
    return t("Your decision needed", "待你确认");
  if (canAnswer(issue, session)) return t("Awaiting response", "待回应");
  if (issue.status === "open") return t("Response saved", "回应已保存");
  return stateLabel(issue.status, t);
}

export function generationLabel(session: Session, t: Translate) {
  switch (session.generation.kind) {
    case "followup":
      return t("Generating a follow-up", "正在根据回应追问");
    case "recheck":
      return t(
        `Rechecking revision v${session.revision}`,
        `正在复核第 ${session.revision} 版`,
      );
    default:
      return t("Finding questions in your RFC", "正在生成有据问题");
  }
}
