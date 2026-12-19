// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/repos/o/r" }));
vi.mock("@/lib/session", () => ({ getSession: async () => ({ login: "me" }) }));
vi.mock("@/components/dashboard/header-breadcrumb", () => ({ HeaderBreadcrumb: () => null }));
vi.mock("@/i18n/server", async () => ({
  getT: async () => (await import("@/i18n/translate")).createTranslator("ko"),
}));
vi.mock("@/components/shell/locale-switcher", () => ({ LocaleSwitcher: () => null }));
vi.mock("@/components/theme/theme-toggle", () => ({ ThemeToggle: () => null }));

import { AppHeader } from "@/components/dashboard/app-header";
import { RepoSidebar } from "@/components/shell/repo-sidebar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const allowed = { allowed: true, via: "user" } as const;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("mobile chrome", () => {
  it("mobile chrome is one 48px row", async () => {
    const header = await AppHeader();
    const container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <>
          {header}
          <RepoSidebar owner="o" repo="r" reviewCount={0} canCreate={allowed} canRelease={allowed} />
        </>,
      );
    });
    const slot = container.querySelector("#header-menu-slot");
    expect(slot?.closest("header")).not.toBeNull();
    const button = [...(slot?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === "메뉴");
    expect(button).toBeDefined();
    // 별도 모바일 줄 없이 데스크톱 사이드바만 남는다.
    const sidebarRoot = container.querySelector("aside")!;
    expect(container.querySelectorAll(".md\\:hidden")).toHaveLength(1);
    expect(slot?.classList.contains("md:hidden")).toBe(true);
    expect(sidebarRoot.contains(button!)).toBe(false);
    expect(header.props.className).toContain("h-12");
  });
});
