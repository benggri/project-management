import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const vcs = { listRepositories: vi.fn<(installations?: unknown) => Promise<unknown[]>>(async () => []), listInstallations: vi.fn<() => Promise<unknown[] | null>>() };
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: unknown) => unknown) => fn(vcs) }));
const install = vi.fn<() => string | null>();
vi.mock("@/i18n/server", async () => ({ getT: async () => (await import("@/tests/helpers/i18n")).ko }));
vi.mock("@/lib/vcs", () => ({ installUrl: () => install() }));

import { RepoList } from "@/components/dashboard/repo-list";

const render = async () => renderToStaticMarkup(await RepoList());

beforeEach(() => {
  install.mockReturnValue("https://github.com/apps/x/installations/new");
});

describe("RepoList install guidance", () => {
  it("shows the empty state with an install link when there are no installations", async () => {
    vcs.listInstallations.mockResolvedValue([]);
    const html = await render();
    expect(html).toContain("GitHub App이 설치된 저장소가 없습니다");
    expect(html).toContain("관리할 저장소에 App을 설치하면 여기에 나타납니다.");
    expect(html).toContain('href="https://github.com/apps/x/installations/new"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("App 설치하기 ↗");
  });

  it("shows the manage link above the list when installations exist", async () => {
    vcs.listInstallations.mockResolvedValue([{ id: "1" }]);
    expect(await render()).toContain("App 설치 관리 ↗");
  });

  it("loads installations once and passes them to the repository listing", async () => {
    const installations = [{ id: "1" }];
    vcs.listInstallations.mockClear();
    vcs.listRepositories.mockClear();
    vcs.listInstallations.mockResolvedValue(installations);
    await render();
    expect(vcs.listInstallations).toHaveBeenCalledTimes(1);
    expect(vcs.listRepositories).toHaveBeenCalledWith(installations);
  });

  it("renders no install UI in oauth mode", async () => {
    vcs.listInstallations.mockResolvedValue(null);
    install.mockReturnValue(null);
    const html = await render();
    expect(html).not.toContain("App 설치");
    expect(html).toContain("접근 가능한 저장소가 없습니다");
  });
});
