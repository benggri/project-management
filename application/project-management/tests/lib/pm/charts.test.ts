import { describe, expect, it } from "vitest";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { buildChartData } from "@/lib/pm/charts";

const doc = (path: string, fm: string): ParsedDoc => parseDocument({ path, content: `---\n${fm}\n---\n` })!;
const get = (c: { key: string; count: number }[]) => Object.fromEntries(c.map((x) => [x.key, x.count]));

describe("buildChartData", () => {
  it("counts FR+NFR statuses in order, including zeros and none", () => {
    const d = buildChartData([
      doc("docs/requirements/REQ-001-a.md", "type: requirement\nx-pm-status: draft"),
      doc("docs/requirements/functional/FR-001-a.md", "type: functional-requirement\nx-pm-status: approved"),
      doc("docs/requirements/functional/FR-002-a.md", "type: functional-requirement\nx-pm-status: bogus"),
      doc("docs/requirements/non-functional/NFR-001-a.md", "type: non-functional-requirement"),
    ]);
    expect(d.requirementStatus.map((c) => c.key)).toEqual([
      "draft", "in-review", "approved", "changes-requested", "none",
    ]);
    expect(get(d.requirementStatus)).toEqual({
      draft: 0, "in-review": 0, approved: 1, "changes-requested": 0, none: 2,
    });
  });

  it("counts task and test statuses", () => {
    const d = buildChartData([
      doc("docs/t/TASK-001-a.md", "type: task\nx-pm-status: done"),
      doc("docs/t/TASK-002-a.md", "type: task"),
      doc("docs/test/TEST-001-a.md", "type: test\nx-pm-status: failed"),
    ]);
    expect(d.taskStatus.map((c) => c.key)).toEqual(["todo", "in-progress", "review", "testing", "done", "none"]);
    expect(get(d.taskStatus)).toMatchObject({ done: 1, none: 1, todo: 0 });
    expect(d.testStatus.map((c) => c.key)).toEqual(["passed", "failed", "ready", "draft", "none"]);
    expect(get(d.testStatus)).toMatchObject({ failed: 1, passed: 0, none: 0 });
  });

  it("groups tasks by layer with unassigned, omitting empty layers", () => {
    const d = buildChartData([
      doc("docs/t/TASK-001-a.md", "type: task\nx-pm-status: done\nx-pm-layer: backend"),
      doc("docs/t/TASK-002-a.md", "type: task\nx-pm-layer: frontend"),
      doc("docs/t/TASK-003-a.md", "type: task\nx-pm-status: todo\nx-pm-layer: mobile"),
      doc("docs/t/TASK-004-a.md", "type: task\nx-pm-status: todo"),
    ]);
    expect(d.tasksByLayer.map((l) => l.layer)).toEqual(["frontend", "backend", "unassigned"]);
    expect(d.tasksByLayer[0].counts).toEqual({ todo: 0, "in-progress": 0, review: 0, testing: 0, done: 0, none: 1 });
    expect(d.tasksByLayer[2].counts.todo).toBe(2);
  });
});

describe("buildChartData with retired docs", () => {
  it("buildChartData skips retired docs", () => {
    const d = buildChartData([
      doc("docs/requirements/functional/FR-001-a.md", "type: functional-requirement\nx-pm-status: approved\nstatus: deprecated"),
      doc("docs/t/TASK-001-a.md", "type: task\nx-pm-status: done\nstatus: deprecated"),
      doc("docs/t/TASK-002-a.md", "type: task\nx-pm-status: done"),
      doc("docs/test/TEST-001-a.md", "type: test\nx-pm-status: failed\nstatus: deprecated"),
    ]);
    expect(get(d.requirementStatus).approved).toBe(0);
    expect(get(d.taskStatus).done).toBe(1);
    expect(get(d.testStatus).failed).toBe(0);
    expect(d.tasksByLayer).toHaveLength(1);
  });
});
