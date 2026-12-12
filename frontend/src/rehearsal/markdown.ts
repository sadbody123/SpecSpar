// Preserve the UTF-8 BOM and line endings. Blob.text() silently replaces invalid
// bytes and removes the BOM, invalidating source checksums before import.
export function decodeMarkdown(bytes: ArrayBuffer): string {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    bytes,
  );
}
export async function readMarkdown(file: File): Promise<string> {
  try {
    return decodeMarkdown(await file.arrayBuffer());
  } catch {
    throw new Error(
      "Use a valid UTF-8 Markdown file / 请使用有效的 UTF-8 Markdown 文件。",
    );
  }
}
