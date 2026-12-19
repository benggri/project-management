import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { kind: "no-access" as "no-access" | "forbidden" };
vi.mock("@/lib/with-vcs", () => ({ withVcs: async () => ({ kind: state.kind }) }));
const install = vi.fn<() => string | null>();
vi.mock("@/i18n/server", async () => ({ getT: async () => (await import("@/tests/helpers/i18n")).ko }));
vi.mock("@/lib/vcs", () => ({ installUrl: () => install() }));
vi.mock("@/app/repos/[owner]/[repo]/actions", () => ({ initSkeletonAction: vi.fn() }));
vi.mock("@/components/dashboard/retry-button", () => ({ RetryButton: () => null }));

import { DashboardContent } from "@/components/dashboard/dashboard-content";

const render = async () =>
  renderToStaticMarkup(await DashboardContent({ params: Promise.resolve({ owner: "o", repo: "r" }) }));

beforeEach(() => install.mockReturnValue("https://github.com/apps/x/installations/new"));

describe("DashboardContent access copy", () => {
  it("adds the app hint and install link to no-access in app mode", async () => {
    state.kind = "no-access";
    const html = await render();
    expect(html).toContain("이 저장소에 접근할 권한이 없습니다.");
    expect(html).toContain("GitHub App이 이 저장소에 설치되지 않았을 수 있습니다.");
    expect(html).toContain("App 설치하기 ↗");
  });

  it("keeps the oauth no-access and forbidden copy", async () => {
    install.mockReturnValue(null);
    state.kind = "no-access";
    expect(await render()).not.toContain("App");
    state.kind = "forbidden";
    expect(await render()).toContain("조직의 OAuth App 접근 제한 또는 SSO 승인이 필요할 수 있습니다.");
  });

  it("uses the app forbidden copy in app mode", async () => {
    state.kind = "forbidden";
    expect(await render()).toContain(
      "조직의 SSO 승인이 필요하거나 GitHub App 권한이 부족할 수 있습니다. 조직 관리자에게 확인을 요청하거나 SSO 인증을 완료한 뒤 다시 시도하세요.",
    );
  });
});
