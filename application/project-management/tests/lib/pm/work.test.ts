import { describe, expect, it } from "vitest";
import { parseDocument } from "@/lib/pm/okf";
import { buildGraph } from "@/lib/pm/graph";
import {
  EMPTY_WORK_FILTER,
  buildWorkItems,
  compareWorkStatus,
  compareWorkType,
  filterWork,
} from "@/lib/pm/work";

const EPIC = "docs/development/epic/EPIC-001-auth";
const STORY = `${EPIC}/story/STORY-001-kakao`;
const FR = "/requirements/functional/FR-001-a.md";

const files: Record<string, string> = {
  "docs/requirements/functional/FR-001-a.md": "---\ntype: functional-requirement\n---\n",
  [`${EPIC}/epic.md`]: "---\ntype: epic\ntitle: 인증\n---\n",
  [`${STORY}/story.md`]: "---\ntype: story\n---\n# 카카오\n",
  [`${STORY}/task/TASK-001-fe.md`]:
    `---\ntype: task\nx-pm-status: done\nx-pm-assignee: kim\nx-pm-layer: frontend\nx-pm-requirements: [${FR}, /missing.md]\n---\n`,
  [`${STORY}/task/TASK-002-be.md`]: "---\ntype: task\nx-pm-status: in-progress\nx-pm-assignee: 3\nx-pm-layer: [a]\n---\n",
  [`${EPIC}/OPS-001-deploy.md`]: "---\ntype: ops-task\nx-pm-status: open\n---\n",
  "docs/BUG-001-x.md": "---\ntype: bug\nx-pm-status: closed\n---\n",
  "docs/test/TEST-001-a.md": "---\ntype: test\n---\n",
};
const items = buildWorkItems(
  buildGraph(Object.entries(files).map(([path, content]) => parseDocument({ path, content })!)),
);
const by = (id: string) => items.find((i) => i.id === id)!;

describe("buildWorkItems", () => {
  it("includes only the five work types", () => {
    expect(items.map((i) => i.type).sort()).toEqual(["bug", "epic", "ops-task", "story", "task", "task"]);
  });

  it("derives epic/story from the parent chain", () => {
    expect(by("EPIC-001")).toMatchObject({ epic: null, story: null });
    expect(by("STORY-001")).toMatchObject({ epic: "EPIC-001", story: null });
    expect(by("TASK-001")).toMatchObject({ epic: "EPIC-001", story: "STORY-001" });
    expect(by("OPS-001")).toMatchObject({ epic: "EPIC-001", story: null });
    expect(by("BUG-001")).toMatchObject({ epic: null, story: null });
  });

  it("computes epic/story status from child tasks", () => {
    expect(by("STORY-001").status).toBe("in-progress");
    expect(by("EPIC-001").status).toBe("in-progress");
  });

  it("applies done/todo/null status rules", () => {
    const mk = (statuses: string[]) =>
      buildWorkItems(
        buildGraph([
          parseDocument({ path: "docs/e/EPIC-009-x/epic.md", content: "---\ntype: epic\n---\n" })!,
          ...statuses.map(
            (s, i) =>
              parseDocument({ path: `docs/e/EPIC-009-x/TASK-9${i}-x.md`, content: `---\ntype: task\nx-pm-status: ${s}\n---\n` })!,
          ),
        ]),
      ).find((i) => i.type === "epic")!.status;
    expect(mk([])).toBeNull();
    expect(mk(["done", "done"])).toBe("done");
    expect(mk(["todo", "todo"])).toBe("todo");
    expect(mk(["todo", "done"])).toBe("in-progress");
  });

  it("rolls up status only for epic.md and story.md", () => {
    const g = buildGraph([
      parseDocument({ path: "docs/e/EPIC-008-x/EPIC-008.md", content: "---\ntype: epic\n---\n" })!,
      parseDocument({ path: "docs/e/EPIC-008-x/TASK-80-x.md", content: "---\ntype: task\nx-pm-status: done\n---\n" })!,
    ]);
    expect(buildWorkItems(g).find((i) => i.type === "epic")!.status).toBeNull();
  });

  it("counts existing requirement links and string-only fields", () => {
    expect(by("TASK-001")).toMatchObject({ requirementCount: 1, assignee: "kim", layer: "frontend", status: "done" });
    expect(by("TASK-002")).toMatchObject({ requirementCount: 0, assignee: null, layer: null });
  });
});

describe("filterWork", () => {
  const f = (p: Partial<typeof EMPTY_WORK_FILTER>) => filterWork(items, { ...EMPTY_WORK_FILTER, ...p }).map((i) => i.id);
  it("returns everything for the empty filter", () => {
    expect(f({})).toHaveLength(items.length);
  });
  it("searches id, title and assignee case-insensitively", () => {
    expect(f({ query: "KIM" })).toEqual(["TASK-001"]);
    expect(f({ query: "task-002" })).toEqual(["TASK-002"]);
    expect(f({ query: "카카오" })).toEqual(["STORY-001"]);
  });
  it("filters by type and status, with none matching null status", () => {
    expect(f({ type: "task" })).toEqual(["TASK-001", "TASK-002"]);
    expect(f({ status: "open" })).toEqual(["OPS-001"]);
    expect(f({ status: "none" })).toEqual([]);
    expect(filterWork([{ ...by("OPS-001"), status: null }], { ...EMPTY_WORK_FILTER, status: "none" })).toHaveLength(1);
  });
});

describe("work comparators", () => {
  it("orders status by workflow, unknown and null last", () => {
    expect(compareWorkStatus("todo", "done")).toBeLessThan(0);
    expect(compareWorkStatus("closed", "weird")).toBeLessThan(0);
    expect(compareWorkStatus(null, "closed")).toBeGreaterThan(0);
    expect(compareWorkStatus(null, "weird")).toBe(0);
  });
  it("orders types epic, story, task, ops-task, bug", () => {
    const sorted = ["bug", "task", "epic", "ops-task", "story"] as const;
    expect([...sorted].sort(compareWorkType)).toEqual(["epic", "story", "task", "ops-task", "bug"]);
  });
});

describe("retired work items", () => {
  const FR7 = "/requirements/functional/FR-007-new.md";
  const lf: Record<string, string> = {
    [`${STORY}/story.md`]: "---\ntype: story\n---\n# 카카오\n",
    "docs/requirements/functional/FR-001-a.md": `---\ntype: functional-requirement\nstatus: deprecated\nsuperseded_by: ${FR7}\n---\n`,
    "docs/requirements/functional/FR-007-new.md": "---\ntype: functional-requirement\n---\n",
    [`${STORY}/task/TASK-004-d.md`]: `---\ntype: task\nstatus: deprecated\nsuperseded_by: ${STORY.slice(4)}/task/TASK-003-c.md\n---\n`,
    [`${STORY}/task/TASK-001-a.md`]: `---\ntype: task\nx-pm-status: done\nx-pm-requirements: [${FR}, ${FR7}]\n---\n`,
    [`${STORY}/task/TASK-002-b.md`]: "---\ntype: task\nx-pm-status: todo\nstatus: deprecated\nsuperseded_by: /x/TASK-001-a.md\n---\n",
    [`${STORY}/task/TASK-003-c.md`]: "---\ntype: task\nx-pm-status: todo\nstatus: deprecated\n---\n",
  };
  const g = buildGraph(Object.entries(lf).map(([path, content]) => parseDocument({ path, content })!));
  const all = buildWorkItems(g);

  it("marks retired items and counts links via the latest doc", () => {
    expect(all.find((i) => i.id === "TASK-001")).toMatchObject({ retired: null, requirementCount: 1 });
    expect(all.find((i) => i.id === "TASK-002")!.retired).toBe("retired");
    expect(all.find((i) => i.id === "TASK-003")!.retired).toBe("retired");
  });

  it("labels 대체됨 whenever superseded_by resolves, even if the target is retired too", () => {
    expect(all.find((i) => i.id === "TASK-004")!.retired).toBe("superseded");
  });

  it("rolledUpStatus ignores retired task", () => {
    expect(all.find((i) => i.id === "STORY-001")!.status).toBe("done");
  });

  it("filterWork hides retired unless includeRetired", () => {
    expect(filterWork(all, EMPTY_WORK_FILTER).map((i) => i.id)).not.toContain("TASK-003");
    expect(filterWork(all, { ...EMPTY_WORK_FILTER, includeRetired: true }).map((i) => i.id)).toContain("TASK-003");
  });
});
