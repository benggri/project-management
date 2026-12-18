import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { buildGraph } from "@/lib/pm/graph";
import { buildDocDetail, docHref, pathFromSegments } from "@/lib/pm/detail";
import { parseDocument } from "@/lib/pm/okf";

const EPIC = "docs/development/epic/EPIC-001-auth";
const STORY = `${EPIC}/story/STORY-001-kakao`;
const FR = "docs/requirements/functional/FR-001-a.md";
const T1 = `${STORY}/task/TASK-001-fe.md`;

const files: Record<string, string> = {
  [FR]: "---\ntype: functional-requirement\nx-pm-status: approved\nx-pm-issue: https://github.com/a/b/issues/1\n---\n# FR\n",
  [`${EPIC}/epic.md`]: "---\ntype: epic\nx-pm-requirements: [/requirements/functional/FR-001-a.md]\n---\n",
  [`${STORY}/story.md`]: "---\ntype: story\n---\n",
  [T1]: "---\ntype: task\nx-pm-status: done\nx-pm-requirements: [/requirements/functional/FR-001-a.md, /nope.md, https://example.com/x]\nx-pm-tests: [/test/TEST-001-a.md]\n---\n",
  [`${STORY}/task/TASK-002-be.md`]: "---\ntype: task\nx-pm-status: todo\nx-pm-requirements: [/requirements/functional/FR-001-a.md]\n---\n",
  [`${STORY}/OPS-001-x.md`]: "---\ntype: ops-task\nx-pm-status: open\n---\n",
  [`${STORY}/BUG-001-x.md`]: "---\ntype: bug\nx-pm-status: open\n---\n",
  "docs/test/TEST-001-a.md": "---\ntype: test\nx-pm-requirements: [/requirements/functional/FR-001-a.md]\n---\n",
};
const g = buildGraph(Object.entries(files).map(([path, content]) => parseDocument({ path, content })!));

describe("docHref / pathFromSegments", () => {
  it("docHref encodes segments and strips docs/", () => {
    expect(docHref("o", "r", "docs/a b/c#d.md")).toBe("/repos/o/r/docs/a%20b/c%23d.md");
  });
  it("pathFromSegments rejects ..", () => {
    expect(pathFromSegments(["a", "..", "b.md"])).toBe("");
    expect(pathFromSegments(["a%20b", "c.md"])).toBe("docs/a b/c.md");
  });
});

describe("buildDocDetail", () => {
  it("buildDocDetail lists ancestors epic then story", () => {
    expect(buildDocDetail(g, T1)!.ancestors.map((a) => a.id)).toEqual(["EPIC-001", "STORY-001"]);
  });
  it("incoming collects tasks pointing at FR by field", () => {
    const d = buildDocDetail(g, FR)!;
    const reqs = d.incoming.find((i) => i.field === "x-pm-requirements")!;
    expect(reqs.sources.map((s) => s.id)).toEqual(["EPIC-001", "TASK-001", "TASK-002", "TEST-001"]);
  });
  it("outgoing marks broken links and skips external URLs", () => {
    const out = buildDocDetail(g, T1)!.outgoing.find((o) => o.field === "x-pm-requirements")!;
    expect(out.links.map((l) => [l.raw, l.target?.id ?? null])).toEqual([
      ["/requirements/functional/FR-001-a.md", "FR-001"],
      ["/nope.md", null],
    ]);
  });
  it("computedStatus for story from tasks", () => {
    expect(buildDocDetail(g, `${STORY}/story.md`)!.computedStatus).toBe("in-progress");
    expect(buildDocDetail(g, T1)!.computedStatus).toBeNull();
  });
  it("children of story are tasks ops bugs", () => {
    expect(buildDocDetail(g, `${STORY}/story.md`)!.children.map((c) => c.id)).toEqual([
      "BUG-001",
      "OPS-001",
      "TASK-001",
      "TASK-002",
    ]);
  });
  it("collects external urls", () => {
    expect(buildDocDetail(g, FR)!.external).toEqual([{ label: "x-pm-issue", url: "https://github.com/a/b/issues/1" }]);
  });
  it("warnings only for this path", () => {
    expect(tr(buildDocDetail(g, T1)!.warnings)).toEqual(["끊어진 링크: /nope.md"]);
    expect(buildDocDetail(g, FR)!.warnings).toEqual([]);
  });
  it("returns null for unknown path", () => {
    expect(buildDocDetail(g, "docs/none.md")).toBeNull();
  });
});

describe("buildDocDetail lifecycle", () => {
  const fr = (n: number, extra = "") => `---\ntype: functional-requirement\nx-pm-status: approved\n${extra}---\n# FR\n`;
  const lg = buildGraph(
    Object.entries({
      "docs/requirements/functional/FR-001-a.md": fr(1, "status: deprecated\nsuperseded_by: /requirements/functional/FR-002-b.md\n"),
      "docs/requirements/functional/FR-002-b.md": fr(2, "status: deprecated\nsuperseded_by: /requirements/functional/FR-003-c.md\n"),
      "docs/requirements/functional/FR-003-c.md": fr(3),
      "docs/requirements/functional/FR-004-d.md": fr(4, "status: deprecated\n"),
    }).map(([path, content]) => parseDocument({ path, content })!),
  );
  it("buildDocDetail lifecycle: supersededBy, latest via chain, replaces list", () => {
    const old = buildDocDetail(lg, "docs/requirements/functional/FR-001-a.md")!.lifecycle;
    expect(old.retired).toBe(true);
    expect(old.supersededBy?.id).toBe("FR-002");
    expect(old.latest?.id).toBe("FR-003");
    const cur = buildDocDetail(lg, "docs/requirements/functional/FR-003-c.md")!.lifecycle;
    expect(cur).toMatchObject({ retired: false, supersededBy: null, latest: null });
    expect(cur.replaces.map((r) => r.id)).toEqual(["FR-002"]);
    const bare = buildDocDetail(lg, "docs/requirements/functional/FR-004-d.md")!.lifecycle;
    expect(bare).toMatchObject({ retired: true, supersededBy: null, latest: null, replaces: [] });
  });
});
