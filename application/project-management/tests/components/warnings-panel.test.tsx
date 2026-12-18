import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WarningsPanel } from "@/components/dashboard/warnings-panel";

describe("WarningsPanel", () => {
  it("links only known doc paths", () => {
    const html = renderToStaticMarkup(
      <WarningsPanel
        warnings={[
          { path: "docs/a.md", message: "known" },
          { path: "docs/deleted.md", message: "gone" },
        ]}
        truncated={false}
        repoPath="o/r"
        knownPaths={new Set(["docs/a.md"])}
      />,
    );
    expect(html).toContain('href="/repos/o/r/docs/a.md"');
    expect(html).toContain("docs/deleted.md");
    expect(html).not.toContain("/docs/deleted.md");
  });
});
