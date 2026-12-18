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
