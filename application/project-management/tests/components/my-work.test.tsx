// @vitest-environment jsdom
import { msg } from "@/i18n/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MyWork } from "@/components/dashboard/my-work";
import type { MyWorkList } from "@/lib/pm/my-work";

const list: MyWorkList = {
  role: "developer",
  title: msg("pm.board.unassigned"),
  items: [{ path: "docs/TASK-001-a.md", id: "TASK-001", title: "a", status: "todo", href: "doc" }],
  more: 3,
  moreHref: "board-me",
  rest: [],
};

describe("MyWork", () => {
  it("shows the more link as '{n}건 더 보기' pointing at the board", () => {
    const html = renderToStaticMarkup(<MyWork lists={[list]} repoPath="acme/work" />);
    expect(html).toContain("담당자 없음");
    expect(html).toContain(">3건 더 보기<");
    expect(html).toContain('href="/repos/acme/work/board?assignee=me"');
  });

  it("expands the remaining items in place for the qa list", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const item = (id: string) => ({ path: `docs/${id}.md`, id, title: id, status: "testing", href: "doc" as const });
    const qa: MyWorkList = {
      role: "qa",
      title: msg("pm.board.currentAssignee"),
      items: [item("TASK-001")],
      more: 2,
      moreHref: "expand",
      rest: [item("BUG-001"), item("TEST-001")],
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<MyWork lists={[qa]} repoPath="acme/work" />));
    expect(host.textContent).toContain("현재 담당자입니다");
    expect(host.querySelector("a[href*='board']")).toBeNull();
    expect(host.textContent).not.toContain("BUG-001");
    const button = [...host.querySelectorAll("button")].find((b) => b.textContent === "2건 더 보기")!;
    await act(async () => button.click());
    expect(host.textContent).toContain("BUG-001");
    expect(host.textContent).toContain("TEST-001");
    expect(host.textContent).not.toContain("더 보기");
    await act(async () => root.unmount());
  });
});
