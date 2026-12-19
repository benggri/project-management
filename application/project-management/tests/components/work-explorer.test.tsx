// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { WorkExplorer } from "@/components/dashboard/work-explorer";
import type { WorkItemView } from "@/lib/pm/work";
import { byLabel, click, mount, open, q, qa, type as typeInto } from "@/tests/helpers/dom";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const item = (over: Partial<WorkItemView>): WorkItemView => ({
  key: "T-1",
  id: "T-1",
  title: "Build login",
  path: "docs/development/T-1.md",
  type: "task",
  status: "todo",
  assignee: "kim",
  layer: "frontend",
  epic: "E-1",
  story: "S-1",
  requirementCount: 2,
  retired: null,
  ...over,
});

const items: WorkItemView[] = [
  item({}),
  item({ key: "B-2", id: "B-2", title: "Crash", type: "bug", status: "weird", assignee: null, layer: null, epic: null, story: null, requirementCount: 0 }),
  item({ key: "E-1", id: "E-1", title: "Big", type: "epic", status: null, layer: "unassigned", retired: "retired" }),
  item({ key: "n", id: null, title: "Untitled doc", path: "docs/development/n.md", type: "story", status: "done", layer: "custom-layer" }),
];

const count = () => q("output").textContent;
const headerButton = (name: string) => qa("th button").find((b) => b.textContent === name)!;
const firstColumn = () => qa("tbody tr").map((r) => r.querySelector("td")?.textContent ?? "");
const pick = (label: string) =>
  click([...document.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent === label)!);

describe("WorkExplorer", () => {
  it("renders every column with fallbacks for missing values", async () => {
    await mount(<WorkExplorer items={items} repoPath="o/r" />);
    expect(count()).toBe("3 of 4");
    expect(q("a[href='/repos/o/r/docs/development/T-1.md']")).toBeTruthy();
    const text = qa("tbody tr").map((r) => r.textContent).join("|");
    expect(text).toContain("@kim");
    expect(text).toContain("weird");
    expect(text).toContain("Untitled doc");
    expect(text).toContain("custom-layer");
    expect(text).toContain("Task");
  });

  it("filters by text, type, status and retired, and resets", async () => {
    await mount(<WorkExplorer items={items} repoPath="o/r" />, "ko");
    await typeInto(byLabel("작업 검색"), "crash");
    expect(count()).toBe("4건 중 1건");
    await typeInto(byLabel("작업 검색"), "nothing");
    expect(q("h3").textContent).toBe("조건에 맞는 작업이 없습니다");
    await click(qa("button").find((b) => b.textContent === "필터 초기화")!);
    expect(count()).toBe("4건 중 3건");
  });

  it("filters by retired, type and status", async () => {
    await mount(<WorkExplorer items={items} repoPath="o/r" />, "ko");
    await click(byLabel("대체·폐기 포함"));
    expect(count()).toBe("4건 중 4건");
  });

  it("filters by type", async () => {
    await mount(<WorkExplorer items={items} repoPath="o/r" />, "ko");
    await open(byLabel("작업 유형"));
    await pick("버그");
    expect(count()).toBe("4건 중 1건");
    await click(qa("button").find((b) => b.textContent === "필터 초기화")!);
    expect(count()).toBe("4건 중 3건");
  });

  it("filters by status", async () => {
    await mount(<WorkExplorer items={items} repoPath="o/r" />, "ko");
    await open(byLabel("작업 상태"));
    await pick("완료");
    expect(count()).toBe("4건 중 1건");
  });

  it("sorts by work, type and status", async () => {
    await mount(<WorkExplorer items={items} repoPath="o/r" />);
    expect(q("th[aria-sort=ascending]").textContent).toContain("Work");
    const before = firstColumn();
    await click(headerButton("Work"));
    expect(firstColumn()).toEqual([...before].reverse());
    await click(headerButton("Type"));
    expect(q("th[aria-sort=ascending]").textContent).toContain("Type");
    await click(headerButton("Status"));
    expect(q("th[aria-sort=ascending]").textContent).toContain("Status");
    expect(firstColumn()[0]).toContain("T-1");
  });

  it("explains an empty repository", async () => {
    await mount(<WorkExplorer items={[]} repoPath="o/r" />);
    expect(q("h3").textContent).toBe("No work documents");
    expect(q("output")).toBeNull();
  });
});

describe("WorkExplorer column sorting", () => {
  it("sorts ascending then descending on every sortable header", async () => {
    await mount(<WorkExplorer items={items} repoPath="o/r" />);
    const names = qa("th button").map((b) => b.textContent).filter(Boolean);
    expect(names).toHaveLength(3);
    for (const name of names) {
      const button = () => qa("th button").find((b) => b.textContent === name)!;
      await click(button());
      const sorted = button().closest("th")!;
      if (sorted.getAttribute("aria-sort") !== "ascending") await click(button());
      expect(button().closest("th")!.getAttribute("aria-sort")).toBe("ascending");
      await click(button());
      expect(button().closest("th")!.getAttribute("aria-sort")).toBe("descending");
    }
  });
});
