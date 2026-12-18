import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MyWork } from "@/components/dashboard/my-work";
import type { MyWorkList } from "@/lib/pm/my-work";

const list: MyWorkList = {
  role: "developer",
  title: "내 할당",
  items: [{ path: "docs/TASK-001-a.md", id: "TASK-001", title: "a", status: "todo", href: "doc" }],
  more: 3,
  moreHref: "board-me",
};

describe("MyWork", () => {
  it("shows the more link as '{n}건 더 보기' pointing at the board", () => {
    const html = renderToStaticMarkup(<MyWork lists={[list]} repoPath="acme/work" />);
    expect(html).toContain(">3건 더 보기<");
    expect(html).toContain('href="/repos/acme/work/board?assignee=me"');
  });
});
