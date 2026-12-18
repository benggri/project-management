import { ko, tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { buildGraph, buildTraceRows, summarize, unsplitReqs } from "@/lib/pm/graph";

const STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao-login";
const FR = "/requirements/functional/FR-001-social-login.md";
const NFR = "/requirements/non-functional/NFR-001-response-time.md";

const files: Record<string, string> = {
  "docs/requirements/REQ-001-social-login.md": "---\ntype: requirement\ntitle: 소셜 로그인\n---\n",
  "docs/requirements/functional/FR-001-social-login.md":
    "---\ntype: functional-requirement\nx-pm-status: approved\nx-pm-requirement: /requirements/REQ-001-social-login.md\n---\n# 소셜 로그인\n",
  "docs/requirements/non-functional/NFR-001-response-time.md":
    "---\ntype: non-functional-requirement\nx-pm-status: draft\n---\n# 응답시간\n",
  "docs/development/epic/EPIC-001-auth/epic.md": "---\ntype: epic\n---\n# 인증\n",
  [`${STORY}/story.md`]: "---\ntype: story\n---\n# 카카오\n",
  [`${STORY}/task/TASK-001-fe.md`]: `---\ntype: task\nx-pm-status: done\nx-pm-requirements: [${FR}]\n---\n`,
  [`${STORY}/task/TASK-002-be.md`]: `---\ntype: task\nx-pm-status: in-progress\nx-pm-requirements: [${FR}, ${NFR}]\n---\n`,
  "docs/test/TEST-001-ok.md": `---\ntype: test\nx-pm-status: passed\nx-pm-requirements: [${FR}]\n---\n`,
  "docs/test/TEST-002-ng.md": `---\ntype: test\nx-pm-status: failed\nx-pm-requirements: [${FR}]\n---\n`,
  "docs/release/RELEASE-2026-12-01.md": `---\ntype: release\nx-pm-status: planned\nx-pm-tag: v1.2.0\nx-pm-requirements: [${FR}]\n---\n`,
};

const parse = (f: Record<string, string>): ParsedDoc[] =>
  Object.entries(f).map(([path, content]) => parseDocument({ path, content })!);

describe("doc graph", () => {
  const g = buildGraph(parse(files));

  it("parentOf resolves story and epic from folders", () => {
    expect(g.parentOf(`${STORY}/task/TASK-001-fe.md`)?.id).toBe("STORY-001");
    expect(g.parentOf(`${STORY}/story.md`)?.id).toBe("EPIC-001");
    expect(g.parentOf("docs/development/epic/EPIC-001-auth/epic.md")).toBeNull();
    expect(g.parentOf("docs/test/TEST-001-ok.md")).toBeNull();
  });

  it("builds trace row for FR-001", () => {
    const row = buildTraceRows(g, { "o/r#v1.2.0": true }, "o/r").find((r) => r.requirement.id === "FR-001")!;
    expect(row.req?.id).toBe("REQ-001");
    expect(row.approved).toBe(true);
    expect(row.tasks).toEqual({ total: 2, done: 1 });
    expect(row.tests).toEqual({ total: 2, passed: 1, failed: 1 });
    expect(row.releases).toEqual([{ id: "RELEASE-2026-12-01", tag: "v1.2.0", tagExists: true }]);
  });

  it("reports broken link as warning without throwing", () => {
    const broken = buildGraph(
      parse({
        ...files,
        [`${STORY}/task/TASK-003-x.md`]:
          "---\ntype: task\nx-pm-requirements: [/requirements/functional/FR-999.md, https://example.com/x]\n---\n",
      }),
    );
    expect(tr(broken.warnings)).toEqual([
      { path: `${STORY}/task/TASK-003-x.md`, message: "끊어진 링크: /requirements/functional/FR-999.md" },
    ]);
  });

  it("includes document warnings tagged with path", () => {
    const w = buildGraph(parse({ "docs/requirements/functional/FR-002.md": "---\ntype: functional-requirement\nx-pm-status: nope\n---\n" }));
    expect(w.warnings).toHaveLength(1);
    expect(w.warnings[0].path).toBe("docs/requirements/functional/FR-002.md");
  });

  it("summarize counts", () => {
    expect(summarize(g)).toEqual({
      req: 1, reqDraft: 0, reqRejected: 0, staleApproved: 0, fr: 1, nfr: 1, approved: 1, tasks: 2, testsPassed: 1, testsTotal: 2, released: 0,
    });
  });

  it("summarize excludes rejected REQ and counts draft", () => {
    const s = summarize(
      buildGraph(
        parse({
          "docs/requirements/REQ-001.md": "---\ntype: requirement\nx-pm-status: draft\n---\n",
          "docs/requirements/REQ-002.md": "---\ntype: requirement\nx-pm-status: rejected\n---\n",
          "docs/requirements/REQ-003.md": "---\ntype: requirement\nx-pm-status: accepted\n---\n",
        }),
      ),
    );
    expect(s).toMatchObject({ req: 2, reqDraft: 1, reqRejected: 1 });
  });

  it("unsplitReqs lists accepted REQs that have no FR/NFR child", () => {
    const g = buildGraph(
      parse({
        "docs/requirements/REQ-001-a.md": "---\ntype: requirement\ntitle: A\nx-pm-status: accepted\n---\n",
        "docs/requirements/REQ-002-b.md": "---\ntype: requirement\ntitle: B\nx-pm-status: accepted\n---\n",
        "docs/requirements/REQ-003-c.md": "---\ntype: requirement\ntitle: C\nx-pm-status: draft\n---\n",
        "docs/requirements/functional/FR-001-x.md":
          "---\ntype: functional-requirement\nx-pm-status: in-review\nx-pm-requirement: /requirements/REQ-002-b.md\n---\n",
      }),
    );
    expect(unsplitReqs(g)).toEqual([{ id: "REQ-001", title: "A", path: "docs/requirements/REQ-001-a.md" }]);
  });

  it("warns on duplicate document ids naming both paths (first wins)", () => {
    const g = buildGraph(
      parse({
        "docs/a/TASK-001-a.md": "---\ntype: task\n---\n",
        "docs/b/TASK-001-b.md": "---\ntype: task\n---\n",
      }),
    );
    expect(g.byId.get("TASK-001")?.path).toBe("docs/a/TASK-001-a.md");
    const w = g.warnings.find((x) => ko.msg(x.message).includes("TASK-001"));
    expect(ko.msg(w!.message)).toContain("docs/a/TASK-001-a.md");
    expect(ko.msg(w!.message)).toContain("docs/b/TASK-001-b.md");
  });

  it("keys release tags by x-pm-repo and warns on malformed x-pm-repo", () => {
    const rel = (repo: string) =>
      `---\ntype: release\nx-pm-tag: v1\nx-pm-repo: ${repo}\nx-pm-requirements: [${FR}]\n---\n`;
    const base = {
      "docs/requirements/functional/FR-001-social-login.md": files["docs/requirements/functional/FR-001-social-login.md"],
    };
    const g = buildGraph(
      parse({ ...base, "docs/release/RELEASE-2026-12-01.md": rel("acme/code"), "docs/release/RELEASE-2026-12-02.md": rel("bad repo") }),
    );
    const row = buildTraceRows(g, { "acme/code#v1": true, "o/r#v1": false }, "o/r")[0];
    expect(row.releases.map((r) => r.tagExists)).toEqual([true, false]);
    expect(g.warnings.some((w) => ko.msg(w.message).includes("x-pm-repo"))).toBe(true);
  });

  it("bug x-pm-tests broken link warns", () => {
    const g = buildGraph(parse({ "docs/bug/BUG-001-x.md": "---\ntype: bug\nx-pm-tests: [/test/TEST-404.md]\n---\n" }));
    expect(tr(g.warnings)).toEqual([{ path: "docs/bug/BUG-001-x.md", message: "끊어진 링크: /test/TEST-404.md" }]);
  });

  it("release x-pm-tasks broken link warns", () => {
    const g = buildGraph(parse({ "docs/release/RELEASE-2026-12-01.md": "---\ntype: release\nx-pm-tasks: [/development/TASK-404.md]\n---\n" }));
    expect(tr(g.warnings)).toEqual([{ path: "docs/release/RELEASE-2026-12-01.md", message: "끊어진 링크: /development/TASK-404.md" }]);
  });
});

describe("retired docs in aggregates", () => {
  const FR7 = "/requirements/functional/FR-007-new.md";
  const OLD = "---\ntype: functional-requirement\nx-pm-status: approved\nstatus: deprecated\nsuperseded_by: " + FR7 + "\n---\n";
  const lifecycle: Record<string, string> = {
    "docs/requirements/functional/FR-001-social-login.md": OLD,
    "docs/requirements/functional/FR-007-new.md": "---\ntype: functional-requirement\nx-pm-status: approved\n---\n",
    "docs/dev/TASK-001-a.md": `---\ntype: task\nx-pm-status: done\nx-pm-requirements: [${FR}, ${FR7}]\n---\n`,
    "docs/dev/TASK-002-b.md": `---\ntype: task\nx-pm-status: todo\nstatus: deprecated\nx-pm-requirements: [${FR7}]\n---\n`,
    "docs/test/TEST-001-a.md": `---\ntype: test\nx-pm-status: failed\nstatus: deprecated\nx-pm-requirements: [${FR7}]\n---\n`,
    "docs/test/TEST-002-b.md": `---\ntype: test\nx-pm-status: passed\nx-pm-requirements: [${FR}]\n---\n`,
  };
  const rows = () => buildTraceRows(buildGraph(parse(lifecycle)), {}, "o/r");
  const rowOf = (id: string) => rows().find((r) => r.requirement.id === id)!;

  it("trace counts a task linking old and new once", () => {
    expect(rowOf("FR-007").tasks).toEqual({ total: 1, done: 1 });
  });

  it("trace moves counts to latest and marks old row retired", () => {
    const old = rowOf("FR-001");
    expect(old).toMatchObject({ retired: true, tasks: { total: 0, done: 0 }, tests: { total: 0, passed: 0, failed: 0 } });
    expect(old.latest?.id).toBe("FR-007");
    expect(rowOf("FR-007")).toMatchObject({ retired: false, tests: { total: 1, passed: 1, failed: 0 } });
  });

  it("retired task and test are not counted", () => {
    const r = rowOf("FR-007");
    expect(r.tasks.total).toBe(1);
    expect(r.tests.failed).toBe(0);
  });

  it("summarize skips retired docs", () => {
    const s = summarize(buildGraph(parse(lifecycle)));
    expect(s).toMatchObject({ fr: 1, approved: 1, tasks: 1, testsTotal: 1, testsPassed: 1 });
  });

  it("unsplitReqs skips retired REQ and treats FR linking superseded REQ as split of latest", () => {
    const REQ_NEW = "/requirements/REQ-002-new.md";
    const g = buildGraph(
      parse({
        "docs/requirements/REQ-001-old.md": `---\ntype: requirement\nx-pm-status: accepted\nstatus: deprecated\nsuperseded_by: ${REQ_NEW}\n---\n`,
        "docs/requirements/REQ-002-new.md": "---\ntype: requirement\ntitle: 새\nx-pm-status: accepted\n---\n",
        "docs/requirements/REQ-003-gone.md": "---\ntype: requirement\nx-pm-status: accepted\nstatus: deprecated\n---\n",
        "docs/requirements/functional/FR-001-a.md":
          "---\ntype: functional-requirement\nx-pm-requirement: /requirements/REQ-001-old.md\n---\n",
      }),
    );
    expect(unsplitReqs(g)).toEqual([]);
    const g2 = buildGraph(
      parse({
        "docs/requirements/REQ-001-old.md": `---\ntype: requirement\nx-pm-status: accepted\nstatus: deprecated\nsuperseded_by: ${REQ_NEW}\n---\n`,
        "docs/requirements/REQ-002-new.md": "---\ntype: requirement\ntitle: 새\nx-pm-status: accepted\n---\n",
      }),
    );
    expect(unsplitReqs(g2).map((r) => r.id)).toEqual(["REQ-002"]);
  });
});

describe("plain retired docs (no superseded_by)", () => {
  it("retired FR row has zero counts and a task linking it counts nowhere", () => {
    const g = buildGraph(
      parse({
        "docs/requirements/functional/FR-001-a.md": "---\ntype: functional-requirement\nx-pm-status: approved\nstatus: deprecated\n---\n",
        "docs/dev/TASK-001-a.md": `---\ntype: task\nx-pm-status: done\nx-pm-requirements: [${FR}]\n---\n`,
        "docs/dev/TASK-002-b.md": `---\ntype: task\nx-pm-status: done\nstatus: deprecated\nx-pm-requirements: [${FR}]\n---\n`,
      }),
    );
    const rows = buildTraceRows(g, {}, "o/r");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ retired: true, tasks: { total: 0, done: 0 } });
    expect(rows[0].latest).toBeNull();
  });

  it("marks a retired row superseded when superseded_by resolves, even without a latest doc", () => {
    const g = buildGraph(
      parse({
        "docs/requirements/functional/FR-001-a.md": `---\ntype: functional-requirement\nstatus: deprecated\nsuperseded_by: /requirements/functional/FR-002-b.md\n---\n`,
        "docs/requirements/functional/FR-002-b.md": "---\ntype: functional-requirement\nstatus: deprecated\n---\n",
      }),
    );
    const rows = buildTraceRows(g, {}, "o/r");
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => [r.latest, r.superseded])).toEqual([[null, true], [null, false]]);
  });
});
