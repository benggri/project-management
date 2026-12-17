import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

describe("import rules", { timeout: 30_000 }, () => {
  it("blocks direct shadcn import outside facade", async () => {
    const [r] = await eslint.lintText(
      `import { Button } from "@/components/ui/button";\nexport const X = Button;\n`,
      { filePath: "src/app/x.tsx" },
    );
    expect(r.messages.some((m) => m.ruleId === "no-restricted-imports")).toBe(true);
  });

  it("allows shadcn import inside facade", async () => {
    const [r] = await eslint.lintText(
      `export { Button } from "@/components/ui/button";\n`,
      { filePath: "src/components/shared/ui/index.ts" },
    );
    expect(r.messages.filter((m) => m.ruleId === "no-restricted-imports")).toHaveLength(0);
  });

  it("blocks lib/vcs/github import outside lib/vcs", async () => {
    const [r] = await eslint.lintText(
      `import { x } from "@/lib/vcs/github/client";\nexport const y = x;\n`,
      { filePath: "src/lib/pm/graph.ts" },
    );
    expect(r.messages.some((m) => m.ruleId === "no-restricted-imports")).toBe(true);
  });

  it("allows lib/vcs/github import inside lib/vcs", async () => {
    const [r] = await eslint.lintText(
      `import { x } from "@/lib/vcs/github/client";\nexport const y = x;\n`,
      { filePath: "src/lib/vcs/index.ts" },
    );
    expect(r.messages.filter((m) => m.ruleId === "no-restricted-imports")).toHaveLength(0);
  });

  it("blocks lib/vcs/github import from lib/write", async () => {
    const [r] = await eslint.lintText(
      `import { x } from "@/lib/vcs/github/client";\nexport const y = x;\n`,
      { filePath: "src/lib/write/requests.ts" },
    );
    expect(r.messages.some((m) => m.ruleId === "no-restricted-imports")).toBe(true);
  });
});
