import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { docIdFromPath, parseDocument, resolveLink } from "@/lib/pm/okf";

const doc = (path: string, content: string) => ({ path, content });

describe("parseDocument", () => {
  it("strips a leading UTF-8 BOM", () => {
    const d = parseDocument(doc("docs/x/BUG-002.md", "\uFEFF---\ntype: bug\n---\n# A\n"));
    expect(d).toMatchObject({ type: "bug", warnings: [] });
  });

  it("accepts delimiter lines with trailing whitespace", () => {
    const d = parseDocument(doc("docs/x/BUG-003.md", "--- \ntype: bug\n---\t\n# A\n"));
    expect(d).toMatchObject({ type: "bug", warnings: [] });
    expect(d?.body).toBe("# A\n");
  });

  it("parses front-matter and keeps unknown keys", () => {
    const d = parseDocument(
      doc(
        "docs/development/task/TASK-002-login.md",
        "---\ntype: task\ntitle: Login\nx-pm-status: in-progress\nx-other: 1\n---\n# Body\n",
      ),
    );
    expect(d).toMatchObject({ id: "TASK-002", type: "task", title: "Login", status: "in-progress", warnings: [] });
    expect(d?.fields["x-other"]).toBe(1);
    expect(d?.body).toBe("# Body\n");
  });

  it("handles CRLF and falls back to the first heading for title", () => {
    const d = parseDocument(doc("docs/x/BUG-001.md", "---\r\ntype: bug\r\n---\r\n# Crash\r\ntext"));
    expect(d).toMatchObject({ type: "bug", title: "Crash" });
  });

  it("returns null for untyped markdown", () => {
    expect(parseDocument(doc("docs/README.md", "# Hello"))).toBeNull();
    expect(parseDocument(doc("docs/a.md", "---\ntitle: x\n---\nbody"))).toBeNull();
  });

  it("malformed yaml yields warning", () => {
    const d = parseDocument(doc("docs/a.md", "---\ntype: [\n---\n"));
    expect(d?.type).toBe("unknown");
    expect(tr(d?.warnings[0])).toContain("front-matter 파싱 실패");
  });

  it("non-object or non-string type is malformed", () => {
    expect(parseDocument(doc("docs/a.md", "---\n- a\n---\n"))?.type).toBe("unknown");
    expect(parseDocument(doc("docs/a.md", "---\ntype: 3\n---\n"))?.type).toBe("unknown");
  });

  it("unknown status yields warning", () => {
    const d = parseDocument(doc("docs/TASK-001.md", "---\ntype: task\nx-pm-status: doing\n---\n"));
    expect(d?.warnings).toHaveLength(1);
  });
});

describe("docIdFromPath", () => {
  it("keeps the date in dated release ids", () =>
    expect(docIdFromPath("docs/release/RELEASE-2026-12-01.md")).toBe("RELEASE-2026-12-01"));
  it("handles epic.md", () =>
    expect(docIdFromPath("docs/development/epic/EPIC-001-auth/epic.md")).toBe("EPIC-001"));
  it("handles files and non-matches", () => {
    expect(docIdFromPath("docs/task/TASK-002-login.md")).toBe("TASK-002");
    expect(docIdFromPath("docs/README.md")).toBeNull();
  });
});

describe("resolveLink", () => {
  it("bundle-root, relative, external", () => {
    expect(resolveLink("docs/test/TEST-001.md", "/requirements/functional/FR-001.md")).toBe(
      "docs/requirements/functional/FR-001.md",
    );
    expect(resolveLink("docs/requirements/functional/FR-001.md", "../REQ-001.md")).toBe("docs/requirements/REQ-001.md");
    expect(resolveLink("docs/a.md", "https://github.com/o/r/issues/1")).toBeNull();
    expect(resolveLink("docs/a.md", "mailto:a@b.c")).toBeNull();
    expect(resolveLink("docs/a.md", "../../etc/passwd")).toBeNull();
  });
  it("strips fragment and query, normalizes ./", () => {
    expect(resolveLink("docs/a/b.md", "./c.md#x")).toBe("docs/a/c.md");
    expect(resolveLink("docs/a/b.md", "c.md?y=1")).toBe("docs/a/c.md");
  });
});
