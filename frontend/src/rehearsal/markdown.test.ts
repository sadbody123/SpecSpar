import { describe, expect, it } from "vitest";
import { decodeMarkdown } from "./markdown";

describe("original Markdown bytes", () => {
  it("preserves BOM, CRLF, Unicode and indentation", () => {
    const original = "\ufeff# 设计\r\n\r\n```yaml\r\n  key: value\r\n```\r\n";
    expect(decodeMarkdown(new TextEncoder().encode(original).buffer)).toBe(
      original,
    );
  });
  it("rejects invalid UTF-8 rather than replacing it", () => {
    expect(() => decodeMarkdown(new Uint8Array([0xc3, 0x28]).buffer)).toThrow();
  });
});
