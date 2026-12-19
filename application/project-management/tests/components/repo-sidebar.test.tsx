// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/repos/o/r" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { RepoSidebar } from "@/components/shell/repo-sidebar";
import { msg } from "@/i18n/types";
import { mount, qa } from "@/tests/helpers/dom";

const allowed = { allowed: true, via: "user" } as const;
const denied = { allowed: false, reason: msg("pm.permission.noRole") } as const;
const sidebarNav = () => qa("aside nav")[0];

describe("RepoSidebar", () => {
  it("marks the current page, lists the review count and offers the write entries", async () => {
    nav.pathname = "/repos/o/r/reviews/42";
    await mount(<RepoSidebar owner="o" repo="r" reviewCount={3} canCreate={allowed} canRelease={allowed} />);
    const links = [...sidebarNav().querySelectorAll("a")];
    const reviews = links.find((a) => a.getAttribute("href") === "/repos/o/r/reviews")!;
    expect(reviews.textContent).toContain("3");
    expect(links.map((a) => a.getAttribute("href"))).toContain("/repos/o/r/requests/new");
    expect(links.map((a) => a.getAttribute("href"))).toContain("/repos/o/r/releases/new");
    nav.pathname = "/repos/o/r/board";
  });

  it("shows why creating requests and releases is unavailable, without a review count", async () => {
    nav.pathname = "/repos/o/r/board";
    await mount(<RepoSidebar owner="o" repo="r" reviewCount={null} canCreate={denied} canRelease={denied} />, "ko");
    const hrefs = [...sidebarNav().querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).not.toContain("/repos/o/r/requests/new");
    expect(hrefs).not.toContain("/repos/o/r/releases/new");
    expect(sidebarNav().querySelectorAll("[aria-disabled=true]")).toHaveLength(2);
    expect(sidebarNav().querySelector("a[aria-current=page]")!.getAttribute("href")).toBe("/repos/o/r/board");
    expect(sidebarNav().querySelector(".font-mono")).toBeNull();
  });
});
