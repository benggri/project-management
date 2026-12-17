import { describe, expect, it } from "vitest";
import { bodyHash, createDocument, kstIso, replaceBody, setFields } from "@/lib/pm/okf-write";
import { parseDocument } from "@/lib/pm/okf";

describe("okf-write", () => {
  it("setFields preserves unknown keys, comments and order", () => {
    const c = "---\ntype: requirement\n# memo\nx-other: 1\ntitle: A\n---\n본문\r\n";
    const out = setFields(c, { "x-pm-status": "accepted" });
    expect(out).toBe("---\ntype: requirement\n# memo\nx-other: 1\ntitle: A\nx-pm-status: accepted\n---\n본문\r\n");
  });

  it("setFields with undefined deletes key", () => {
    const out = setFields("---\ntype: a\ntitle: A\n---\nb\n", { title: undefined });
    expect(out).toBe("---\ntype: a\n---\nb\n");
  });

  it("replaceBody keeps front-matter bytes", () => {
    const out = replaceBody("---\ntype: a # c\n---\nold\n", "new\n");
    expect(out).toBe("---\ntype: a # c\n---\nnew\n");
  });

  it("createDocument orders keys and round-trips through parseDocument", () => {
    const doc = createDocument(
      [["type", "requirement"], ["title", "제목: 값"], ["x-pm-status", "draft"]],
      "본문",
    );
    expect(doc.startsWith("---\ntype: requirement\n")).toBe(true);
    expect(doc.endsWith("---\n\n본문\n")).toBe(true);
    const p = parseDocument({ path: "docs/requirements/REQ-001.md", content: doc, sha: "x" } as never);
    expect(p).toMatchObject({ type: "requirement", title: "제목: 값", status: "draft" });
  });

  it("bodyHash ignores CRLF and surrounding whitespace", () => {
    expect(bodyHash("a\r\nb\n")).toBe(bodyHash("\na\nb"));
    expect(bodyHash("a")).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("kstIso formats with +09:00", () => {
    expect(kstIso(new Date("2026-12-17T01:00:00Z"))).toBe("2026-12-17T10:00:00+09:00");
  });
});
