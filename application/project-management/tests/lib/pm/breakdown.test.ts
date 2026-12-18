import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import type { ParsedDoc } from "@/lib/pm/okf";
import { breakdownAction, planBreakdown, type BreakdownInput } from "@/lib/pm/breakdown";

const FR = "docs/requirements/functional/FR-001-login.md";
const NFR = "docs/requirements/non-functional/NFR-001-perf.md";
const base: BreakdownInput = { requirements: [FR, NFR], epic: null, story: null, items: [] };

const docsOf = (r: ReturnType<typeof planBreakdown>) => {
  if ("error" in r) throw new Error(r.error.key);
  return r.docs;
};

describe("planBreakdown", () => {
  it("planBreakdown creates epic story task ops paths and front-matter", () => {
    const docs = docsOf(
      planBreakdown(
        {
          ...base,
          epic: { title: "Auth" },
          story: { title: "Kakao" },
          items: [
            { type: "task", title: "Login button", layer: "frontend", assignee: "dave" },
            { type: "ops-task", title: "Register app", layer: null, assignee: null },
          ],
        },
        [],
      ),
    );
    expect(docs.map((d) => [d.id, d.type, d.path])).toEqual([
      ["EPIC-001", "epic", "docs/development/epic/EPIC-001-auth/epic.md"],
      ["STORY-001", "story", "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/story.md"],
      ["TASK-001", "task", "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-001-login-button.md"],
      ["OPS-001", "ops-task", "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/ops-task/OPS-001-register-app.md"],
    ]);
    const reqs = "x-pm-requirements:\n  - /requirements/functional/FR-001-login.md\n  - /requirements/non-functional/NFR-001-perf.md\n---\n";
    expect(docs[0].content).toBe(`---\ntype: epic\ntitle: Auth\n${reqs}\n# Auth\n`);
    expect(docs[1].content).not.toContain("x-pm-status");
    expect(docs[2].content).toBe(
      `---\ntype: task\ntitle: Login button\nx-pm-status: todo\nx-pm-layer: frontend\nx-pm-assignee: dave\n${reqs}\n# Login button\n`,
    );
    expect(docs[3].content).toBe(`---\ntype: ops-task\ntitle: Register app\nx-pm-status: todo\n${reqs}\n# Register app\n`);
  });

  it("planBreakdown numbers consecutively", () => {
    const used = ["docs/development/epic/EPIC-001-a/epic.md", "docs/x/TASK-004-a.md"];
    const docs = docsOf(
      planBreakdown(
        {
          ...base,
          epic: { existing: "docs/development/epic/EPIC-001-a/epic.md" },
          story: { title: "S" },
          items: [
            { type: "task", title: "a", layer: null, assignee: null },
            { type: "task", title: "b", layer: null, assignee: null },
          ],
        },
        used,
      ),
    );
    expect(docs.map((d) => d.id)).toEqual(["STORY-001", "TASK-005", "TASK-006"]);
    expect(docs[0].path).toBe("docs/development/epic/EPIC-001-a/story/STORY-001-s/story.md");
  });

  it("existing story ignores epic and nests under story folder", () => {
    const docs = docsOf(
      planBreakdown(
        {
          ...base,
          epic: { title: "ignored" },
          story: { existing: "docs/epics/EPIC-001/STORY-001/story.md" },
          items: [{ type: "ops-task", title: "x", layer: "infra", assignee: null }],
        },
        [],
      ),
    );
    expect(docs).toHaveLength(1);
    expect(docs[0].path).toBe("docs/epics/EPIC-001/STORY-001/ops-task/OPS-001-x.md");
    expect(docs[0].content).not.toContain("x-pm-layer");
  });

  it("error copy order", () => {
    const item = { type: "task" as const, title: "t", layer: null, assignee: null };
    const many = Array.from({ length: 21 }, () => item);
    expect(tr(planBreakdown({ ...base, epic: { title: "" }, story: { title: "" }, items: many }, []))).toEqual({
      error: "작업은 20개까지 만들 수 있습니다",
    });
    expect(tr(planBreakdown({ ...base, story: { title: "" } }, []))).toEqual({ error: "새 스토리는 에픽이 있어야 합니다" });
    expect(tr(planBreakdown({ ...base, epic: { title: "" }, items: [item] }, []))).toEqual({ error: "작업은 스토리가 있어야 합니다" });
    expect(tr(planBreakdown(base, []))).toEqual({ error: "만들 문서가 없습니다" });
    expect(tr(planBreakdown({ ...base, epic: { title: " " } }, []))).toEqual({ error: "에픽: 제목은 1~100자로 입력하세요" });
    expect(tr(planBreakdown({ ...base, epic: { title: "e" }, story: { title: "x".repeat(101) } }, []))).toEqual({
      error: "스토리: 제목은 1~100자로 입력하세요",
    });
    expect(
      tr(planBreakdown({ ...base, epic: { title: "e" }, story: { title: "s" }, items: [item, { ...item, title: "" }] }, [])),
    ).toEqual({ error: "작업 2: 제목은 1~100자로 입력하세요" });
  });

  it("korean title has id-only path", () => {
    const docs = docsOf(planBreakdown({ ...base, epic: { title: "인증" } }, []));
    expect(docs[0].path).toBe("docs/development/epic/EPIC-001/epic.md");
  });
});

describe("breakdownAction", () => {
  const fr: ParsedDoc = { path: FR, id: "FR-001", type: "functional-requirement", title: "t", status: "approved", fields: {}, body: "", warnings: [] };
  const ctx = { roles: ["manager" as const], permission: "write" as const, membersKnown: true };
  it("is hidden without members.md, write permission, an id or a requirement type", () => {
    expect(breakdownAction(ctx, fr)).toEqual({ allowed: true, via: "user" });
    expect(breakdownAction({ ...ctx, membersKnown: false }, fr)).toBeNull();
    expect(breakdownAction({ ...ctx, permission: "read" }, fr)).toBeNull();
    expect(breakdownAction(ctx, { ...fr, id: null })).toBeNull();
    expect(breakdownAction(ctx, { ...fr, type: "task" })).toBeNull();
  });
  it("is disabled with a reason for non-managers and unapproved documents", () => {
    expect(tr(breakdownAction({ ...ctx, roles: ["developer"] }, fr))).toEqual({ allowed: false, reason: "manager 역할이 필요합니다" });
    expect(tr(breakdownAction(ctx, { ...fr, status: "in-review" }))).toEqual({ allowed: false, reason: "승인된 요구사항에서만 분해할 수 있습니다" });
  });
});
