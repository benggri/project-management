import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/repos/o/r" }));
vi.mock("@/lib/session", () => ({ getSession: async () => ({ login: "me" }) }));
vi.mock("@/components/dashboard/header-breadcrumb", () => ({ HeaderBreadcrumb: () => null }));
vi.mock("@/components/theme/theme-toggle", () => ({ ThemeToggle: () => null }));

import { AppHeader } from "@/components/dashboard/app-header";
import { RepoSidebar } from "@/components/shell/repo-sidebar";

const allowed = { allowed: true, via: "user" } as const;

describe("mobile chrome", () => {
  it("mobile chrome is one 48px row", async () => {
    const header = renderToStaticMarkup(await AppHeader());
    expect(header).toContain('id="header-menu-slot"');
    const sidebar = renderToStaticMarkup(
      <RepoSidebar owner="o" repo="r" reviewCount={0} canCreate={allowed} canRelease={allowed} />,
    );
    // 별도 모바일 줄(h-12 md:hidden 래퍼)이 없고 데스크톱 사이드바만 남는다.
    expect(sidebar).not.toMatch(/h-12[^"]*md:hidden/);
    expect(sidebar).toContain("<aside");
  });
});
