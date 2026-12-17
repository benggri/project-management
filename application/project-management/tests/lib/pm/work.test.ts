import { describe, expect, it } from "vitest";
import { parseDocument } from "@/lib/pm/okf";
import { buildGraph } from "@/lib/pm/graph";
import { buildWorkItems } from "@/lib/pm/work";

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

  it("counts existing requirement links and string-only fields", () => {
    expect(by("TASK-001")).toMatchObject({ requirementCount: 1, assignee: "kim", layer: "frontend", status: "done" });
    expect(by("TASK-002")).toMatchObject({ requirementCount: 0, assignee: null, layer: null });
  });
});
