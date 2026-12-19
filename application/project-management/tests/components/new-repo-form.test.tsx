import { msg } from "@/i18n/types";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NewRepoForm } from "@/components/write/new-repo-form";

const action = async () => ({ ok: true as const, message: msg("pm.passthrough", { text: "" }), links: [] });
const user = [{ login: "kim", kind: "user" as const, admin: true }];
const url = "https://github.com/apps/x/installations/new";

describe("NewRepoForm install hint", () => {
  it("shows the hint under the form when candidates were hidden", () => {
    const html = renderToStaticMarkup(<NewRepoForm owners={user} action={action} installUrl={url} />);
    expect(html).toContain("<form");
    expect(html).toContain("다른 계정·조직에 만들려면 먼저 그곳에 App을 설치하세요.");
    expect(html).toContain(`href="${url}"`);
    expect(html).toContain("App 설치하기 ↗");
  });

  it("renders only the hint when no owner is creatable", () => {
    const html = renderToStaticMarkup(<NewRepoForm owners={[]} action={action} installUrl={url} />);
    expect(html).not.toContain("<form");
    expect(html).toContain("App 설치하기 ↗");
  });

  it("shows no hint without installUrl", () => {
    const html = renderToStaticMarkup(<NewRepoForm owners={user} action={action} />);
    expect(html).not.toContain("App 설치");
  });
});
