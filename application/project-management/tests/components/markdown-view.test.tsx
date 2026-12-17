import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownView } from "@/components/editor/markdown-view";

describe("MarkdownView", () => {
  it("strips raw html and javascript links", () => {
    const html = renderToStaticMarkup(
      <MarkdownView source={'<script>alert(1)</script>\n\n<img src="x" onerror="alert(2)">\n\n[x](javascript:alert(1))'} />,
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("javascript:");
  });

  it("renders gfm table", () => {
    const html = renderToStaticMarkup(<MarkdownView source={"| a | b |\n|---|---|\n| 1 | 2 |"} />);
    expect(html).toContain("<table");
    expect(html).toContain("<td");
  });
});
