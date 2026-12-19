import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DocDetailView } from "@/components/detail/doc-detail";
import { buildDocDetail } from "@/lib/pm/detail";
import { buildGraph } from "@/lib/pm/graph";
import { parseDocument } from "@/lib/pm/okf";

const fr = (extra: string) => `---\ntype: functional-requirement\nx-pm-status: approved\n${extra}---\n# FR\n`;
const files = {
  "docs/requirements/functional/FR-001-a.md": fr("status: deprecated\nsuperseded_by: /requirements/functional/FR-002-b.md\n"),
  "docs/requirements/functional/FR-002-b.md": fr(""),
};

describe("DocDetailView lifecycle", () => {
  it("lists the 대체한 문서 group on the replacement", () => {
    const g = buildGraph(Object.entries(files).map(([path, content]) => parseDocument({ path, content })!));
    const detail = buildDocDetail(g, "docs/requirements/functional/FR-002-b.md")!;
    const html = renderToStaticMarkup(<DocDetailView detail={detail} repoPath="o/r" />);
    expect(html).toContain("대체한 문서");
    expect(html).toContain('href="/repos/o/r/docs/requirements/functional/FR-001-a.md"');
    expect(html).not.toContain("연결된 문서가 없습니다");
  });
});

describe("DocDetailView titles", () => {
  const render = (path: string, content: string) => {
    const g = buildGraph([parseDocument({ path, content })!]);
    return renderToStaticMarkup(<DocDetailView detail={buildDocDetail(g, path)!} repoPath="o/r" />);
  };
  const body = (heading: string) => `---\ntype: functional-requirement\nx-pm-status: approved\n---\n${heading}`;

  it("shows only the id when the title repeats it, and both when they differ", () => {
    const same = render("docs/requirements/functional/FR-003-c.md", body("# FR-003\n"));
    expect(same).toContain('<span class="font-mono tabular-nums">FR-003</span>');
    expect(same).not.toContain("FR-003 FR-003");
    const differs = render("docs/requirements/functional/FR-004-d.md", body("# 결제\n"));
    expect(differs).toContain('<span class="font-mono tabular-nums">FR-004</span> 결제');
  });

  it("falls back to the title, then the path, for a document without an id", () => {
    expect(render("docs/requirements/functional/plain.md", body("# 이름\n"))).toContain("이름");
    expect(render("docs/requirements/functional/untitled.md", body(""))).toContain("docs/requirements/functional/untitled.md");
  });
});
