import { msg } from "@/i18n/types";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n/server", async () => ({ getT: async () => (await import("@/tests/helpers/i18n")).ko }));
import { WarningsPanel } from "@/components/dashboard/warnings-panel";

describe("WarningsPanel", () => {
  it("links only known doc paths", async () => {
    const html = renderToStaticMarkup(
      await WarningsPanel({
        warnings: [
          { path: "docs/a.md", message: msg("pm.passthrough", { text: "known" }) },
          { path: "docs/deleted.md", message: msg("pm.passthrough", { text: "gone" }) },
        ],
        truncated: false,
        repoPath: "o/r",
        knownPaths: new Set(["docs/a.md"]),
      }),
    );
    expect(html).toContain('href="/repos/o/r/docs/a.md"');
    expect(html).toContain("docs/deleted.md");
    expect(html).not.toContain("/docs/deleted.md");
    expect(html).toContain("경고 2건");
  });
});
