export type Language = "en" | "zh";
export type Translate = (en: string, zh: string) => string;
export const translator =
  (language: Language): Translate =>
  (en, zh) =>
    language === "zh" ? zh : en;
export function stateLabel(state: string, t: Translate) {
  const labels: Record<string, string> = {
    open: t("Open", "待讨论"),
    resolved: t("Resolved by author", "作者确认已处理"),
    needs_evidence: t("Needs evidence", "仍需证据"),
    accepted_risk: t("Risk accepted by author", "作者接受风险"),
    reliability: t("Reliability", "可靠性"),
    security: t("Security", "安全"),
    cost: t("Cost", "成本"),
    maintainability: t("Maintainability", "可维护性"),
    material_fact: t("Material fact", "材料事实"),
    engineering_inference: t("Engineering inference", "工程推断"),
    unverified_assumption: t("Unverified assumption", "待验证假设"),
    running: t("Reviewing", "正在分析"),
    failed: t("Needs attention", "需要处理"),
    completed: t("Ready", "已就绪"),
    cancelled: t("Cancelled", "已取消"),
  };
  return labels[state] || state;
}
