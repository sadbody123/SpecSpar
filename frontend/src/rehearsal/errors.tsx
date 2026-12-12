import { APIError } from "../api/client";
import type { Translate } from "./i18n";

export function errorMessage(error: unknown, t: Translate): string {
  if (typeof error === "string") return error;
  if (error instanceof APIError) {
    if (error.status === 412)
      return t(
        "This rehearsal belongs to a different or unknown model destination. No materials were sent. Restore the original endpoint and model, or export your notes and start a new rehearsal.",
        "原模型端点或型号已变更，或这次演练未记录发送目标。材料未发送。请恢复原配置，或导出记录后新建演练。",
      );
    if ([401, 403].includes(error.status))
      return t(
        "Access was denied. Check this service's access protection, then reload.",
        "访问被拒绝。请检查当前服务的访问保护，然后重新加载。",
      );
    if (error.status === 404)
      return t(
        "This rehearsal could not be found. Return to the rehearsal list.",
        "未找到这次演练，请返回演练列表。",
      );
    if (error.status === 410)
      return t(
        "This rehearsal has been deleted. Return to the rehearsal list.",
        "这次演练已被删除，请返回演练列表。",
      );
    if (error.status === 409)
      return t(
        "The saved version changed. Reload it before trying again; keep your draft.",
        "保存的版本已变化。请保留草稿，重新加载后再试。",
      );
    if (error.status === 429)
      return t(
        "The service is busy. Your saved work remains available; retry later.",
        "服务暂时限流。已保存的内容仍然保留，请稍后重试。",
      );
    if (error.status === 400)
      return t(
        "The service could not accept this request. Check the input and details below.",
        "服务未接受这次请求。请检查输入及下方详情。",
      );
    return t(
      "The service could not complete this request. Retry after checking the connection.",
      "服务未完成这次请求。请检查连接后重试。",
    );
  }
  if (error instanceof TypeError)
    return t(
      "Cannot reach the service. Check your connection and that the Go service is running, then retry.",
      "无法连接到服务。请检查网络以及 Go 服务是否正在运行，然后重试。",
    );
  return t(
    "This action could not be completed. Your saved work has not been removed.",
    "这次操作未完成，已保存的内容没有被移除。",
  );
}

export function ErrorNotice({
  error,
  onRetry,
  t,
}: {
  error: unknown;
  onRetry?: () => void;
  t: Translate;
}) {
  const message = errorMessage(error, t);
  const diagnostic = error instanceof Error ? error.message : "";
  return (
    <div className="error-notice error" role="alert">
      <p>{message}</p>
      {diagnostic && diagnostic !== message && (
        <details>
          <summary>{t("Technical details", "技术详情")}</summary>
          <pre>{diagnostic}</pre>
        </details>
      )}
      {onRetry && (
        <button type="button" className="button secondary" onClick={onRetry}>
          {t("Retry", "重试")}
        </button>
      )}
    </div>
  );
}
