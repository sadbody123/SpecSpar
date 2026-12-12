import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { APIError } from "../api/client";
import { ErrorNotice } from "./errors";
import type { Translate } from "./i18n";

const fallbackFilename = "review-preparation.md";

export function exportFilename(disposition: string | null): string {
  if (!disposition) return fallbackFilename;
  const encoded = /(?:^|;)\s*filename\*=\s*UTF-8''([^;]+)/i.exec(disposition);
  const plain = /(?:^|;)\s*filename=\s*(?:"([^"]*)"|([^;]*))/i.exec(
    disposition,
  );
  let name = plain?.[1] ?? plain?.[2] ?? "";
  if (encoded) {
    try {
      name = decodeURIComponent(encoded[1].trim());
    } catch {
      return fallbackFilename;
    }
  }
  name = name.trim();
  if (
    !name ||
    name.length > 180 ||
    !/\.md$/i.test(name) ||
    /[\u0000-\u001f\u007f\\/<>:"|?*]/.test(name) ||
    name.startsWith(".") ||
    /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name)
  )
    return fallbackFilename;
  return name;
}

export function ExportButton({
  id,
  t,
  disabled = false,
}: {
  id: string;
  t: Translate;
  disabled?: boolean;
}) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [started, setStarted] = useState(false);

  async function download() {
    if (inFlight.current || disabled) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setStarted(false);
    try {
      const response = await fetch(
        "/api/sessions/" + encodeURIComponent(id) + "/export",
        {
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "text/markdown" },
        },
      );
      if (!response.ok) {
        let diagnostic = "Export request failed (HTTP " + response.status + ")";
        try {
          const body = (await response.json()) as { error?: unknown };
          if (typeof body.error === "string") diagnostic = body.error;
        } catch {
          /* The status still explains a non-JSON error response. */
        }
        throw new APIError(diagnostic, response.status);
      }
      if (
        !/^text\/markdown(?:;|$)/i.test(
          response.headers.get("Content-Type") || "",
        )
      ) {
        throw new Error(
          t(
            "The service returned an unexpected export format. No file was downloaded; retry after checking the service.",
            "服务返回了意外的导出格式，未下载文件。请检查服务后重试。",
          ),
        );
      }
      const blob = await response.blob();
      const objectURL = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectURL;
      anchor.download = exportFilename(
        response.headers.get("Content-Disposition"),
      );
      document.body.append(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(objectURL), 0);
      }
      setStarted(true);
    } catch (reason) {
      setError(
        reason instanceof APIError || reason instanceof TypeError
          ? reason
          : reason instanceof Error
            ? reason.message
            : t(
                "Export could not be completed. Retry after checking the service.",
                "导出未完成，请检查服务后重试。",
              ),
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="export-control">
      <button
        type="button"
        className="button secondary"
        disabled={disabled || busy}
        aria-busy={busy}
        onClick={() => void download()}
      >
        <Download size={16} aria-hidden="true" />
        {busy
          ? t("Exporting…", "正在导出……")
          : t("Export record", "导出准备稿")}
      </button>
      {!!error && (
        <ErrorNotice
          error={error}
          onRetry={disabled ? undefined : () => void download()}
          t={t}
        />
      )}
      {started && (
        <span className="export-status" role="status">
          {t("Download started", "已开始下载")}
        </span>
      )}
    </div>
  );
}
