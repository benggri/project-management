import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { parseDocument } from "@/lib/pm/okf";
import { buildGraph, buildTraceRows } from "@/lib/pm/graph";
import { MY_WORK_LIMIT, buildMyWork } from "@/lib/pm/my-work";
import type { ReviewRow } from "@/lib/pm/review";

const REQ = "/requirements/REQ-001-a.md";
const FR = "/requirements/functional/FR-001-a.md";
const base: Record<string, string> = {
  "docs/requirements/REQ-001-a.md": "---\ntype: requirement\ntitle: 가\nx-pm-status: accepted\nx-pm-author: Carol\n---\n",
  "docs/requirements/REQ-002-b.md": "---\ntype: requirement\nx-pm-author: other\n---\n",
  "docs/requirements/functional/FR-001-a.md": `---\ntype: functional-requirement\nx-pm-status: approved\nx-pm-requirement: ${REQ}\n---\n`,
  "docs/dev/TASK-002-b.md": `---\ntype: task\nx-pm-status: in-progress\nx-pm-assignee: DAVE\nx-pm-requirements: [${FR}]\n---\n`,
  "docs/dev/TASK-001-a.md": `---\ntype: task\nx-pm-status: todo\nx-pm-assignee: dave\nx-pm-requirements: [${FR}]\n---\n`,
  "docs/dev/TASK-003-c.md": "---\ntype: task\nx-pm-status: testing\nx-pm-assignee: erin\n---\n",
  "docs/dev/TASK-004-d.md": "---\ntype: task\nx-pm-status: done\nx-pm-assignee: dave\n---\n",
  "docs/dev/BUG-001-x.md": "---\ntype: bug\nx-pm-status: closed\nx-pm-assignee: dave\n---\n",
  "docs/dev/BUG-002-y.md": "---\ntype: bug\nx-pm-status: open\nx-pm-assignee: dave\n---\n",
  "docs/dev/OPS-001-z.md": "---\ntype: ops-task\nx-pm-status: todo\nx-pm-assignee: erin\n---\n",
  "docs/test/TEST-001-a.md": `---\ntype: test\nx-pm-status: ready\nx-pm-requirements: [${FR}]\n---\n`,
  "docs/test/TEST-002-b.md": `---\ntype: test\nx-pm-status: passed\nx-pm-requirements: [${FR}]\n---\n`,
  "docs/test/TEST-003-c.md": "---\ntype: test\nx-pm-status: draft\n---\n",
};
const build = (files = base) => {
  const graph = buildGraph(Object.entries(files).map(([path, content]) => parseDocument({ path, content })!));
  return { graph, rows: buildTraceRows(graph, {}, "acme/work") };
};
const review = (id: string, kind: string, author: string, createdAt: string): ReviewRow => ({
  changeRequestId: id,
  docId: `${kind}-009`,
  title: "t",
  kind,
  badge: "in-review",
  labels: ["pm:request"],
  author,
  createdAt,
  updatedAt: createdAt,
});
const run = (viewer: string, roles: Parameters<typeof buildMyWork>[0]["roles"], reviews: ReviewRow[] = [], files = base) =>
  buildMyWork({ viewer, roles, reviews, ...build(files) });

describe("buildMyWork", () => {
  it("orders lists by role", () => {
    const lists = run("dave", ["qa", "developer"]);
    expect(tr(lists.map((l) => [l.role, l.title]))).toEqual([
      ["developer", "내 할당"],
      ["qa", "테스트 대기"],
    ]);
  });

  it("hides section for manager only", () => {
    expect(run("bob", ["manager"])).toEqual([]);
  });

  it("developer list excludes done and closed and other assignees", () => {
    const [list] = run("dave", ["developer"]);
    expect(list.moreHref).toBe("board-me");
    expect(list.items.map((i) => i.id)).toEqual(["TASK-001", "BUG-002", "TASK-002"]);
  });

  it("qa list includes ready tests", () => {
    const [list] = run("frank", ["qa"]);
    expect(list.moreHref).toBe("expand");
    expect(list.items.map((i) => i.id)).toEqual(["TASK-003", "TEST-001"]);
  });

  it("owner list uses review rows oldest first", () => {
    const [list] = run("alice", ["owner"], [review("2", "FR", "x", "2026-01-02"), review("1", "REQ", "y", "2026-01-01")]);
    expect(tr(list)).toMatchObject({ title: "승인 대기", moreHref: "reviews" });
    expect(list.items.map((i) => [i.reviewId, i.href])).toEqual([["1", "review"], ["2", "review"]]);
  });

  it("client list summarizes req progress", () => {
    const [list] = run("carol", ["client"], [review("7", "REQ", "carol", "2026-01-01"), review("8", "REQ", "x", "2026-01-01")]);
    expect(tr(list.title)).toBe("내 REQ 진행");
    expect(tr(list.items[0])).toMatchObject({
      id: "REQ-001",
      meta: "수락 · 요구사항 1 · 작업 0/2 · 테스트 1/2",
    });
    expect(list.items).toHaveLength(2);
    expect(list.items[1]).toMatchObject({ href: "review", reviewId: "7" });
  });

  it("caps at 10 with more count", () => {
    const files = { ...base };
    for (let i = 10; i < 25; i++) files[`docs/dev/TASK-0${i}-x.md`] = "---\ntype: task\nx-pm-status: todo\nx-pm-assignee: dave\n---\n";
    const [list] = run("dave", ["developer"], [], files);
    expect(list.items).toHaveLength(MY_WORK_LIMIT);
    expect(list.more).toBe(8);
  });

  it("counts a task linked to two FRs of one REQ once", () => {
    const files = {
      ...base,
      "docs/requirements/functional/FR-002-b.md": `---\ntype: functional-requirement\nx-pm-requirement: ${REQ}\n---\n`,
      "docs/dev/TASK-001-a.md": `---\ntype: task\nx-pm-status: done\nx-pm-assignee: dave\nx-pm-requirements: [${FR}, /requirements/functional/FR-002-b.md]\n---\n`,
    };
    const [list] = run("carol", ["client"], [], files);
    expect(tr(list.items[0].meta)).toBe("수락 · 요구사항 2 · 작업 1/2 · 테스트 1/2");
  });

  it("labels rejected REQ and appends release marker", () => {
    const files = {
      ...base,
      "docs/requirements/REQ-001-a.md": "---\ntype: requirement\nx-pm-status: rejected\nx-pm-author: carol\n---\n",
      "docs/release/RELEASE-1.md": `---\ntype: release\nx-pm-status: planned\nx-pm-requirements: [${FR}]\n---\n`,
    };
    const [list] = run("carol", ["client"], [], files);
    expect(tr(list.items[0].meta)).toMatch(/^반려 · .* · 배포 있음$/);
  });
});

describe("buildMyWork with retired docs", () => {
  it("skips retired docs in lists and progress", () => {
    const files = {
      ...base,
      "docs/dev/TASK-001-a.md": `---\ntype: task\nx-pm-status: todo\nx-pm-assignee: dave\nstatus: deprecated\nx-pm-requirements: [${FR}]\n---\n`,
      "docs/dev/BUG-002-y.md": "---\ntype: bug\nx-pm-status: open\nx-pm-assignee: dave\nstatus: deprecated\n---\n",
      "docs/test/TEST-001-a.md": `---\ntype: test\nx-pm-status: ready\nstatus: deprecated\nx-pm-requirements: [${FR}]\n---\n`,
    };
    const [dev] = run("dave", ["developer"], [], files);
    expect(dev.items.map((i) => i.id)).toEqual(["TASK-002"]);
    const [qa] = run("bob", ["qa"], [], files);
    expect(qa.items.map((i) => i.id)).toEqual(["TASK-003"]);
    const [client] = run("carol", ["client"], [], files);
    expect(tr(client.items[0].meta)).toBe("수락 · 요구사항 1 · 작업 0/1 · 테스트 1/1");
  });
});

describe("buildMyWork retired assigned task", () => {
  it("omits a retired task assigned to the viewer", () => {
    const files = {
      "docs/dev/TASK-009-a.md": "---\ntype: task\nx-pm-status: in-progress\nx-pm-assignee: dave\nstatus: deprecated\n---\n",
    };
    const [dev] = run("dave", ["developer"], [], files);
    expect(dev.items).toEqual([]);
  });
});
