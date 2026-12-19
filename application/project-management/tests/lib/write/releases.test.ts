import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { createRelease, loadReleaseForm } from "@/lib/write/releases";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001-login.md";
const FR_DRAFT = "docs/requirements/functional/FR-002-logout.md";
const NFR = "docs/requirements/non-functional/NFR-001-speed.md";
const STORY_DIR = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao";
const T1 = `${STORY_DIR}/task/TASK-001-a.md`;
const OPS = `${STORY_DIR}/task/OPS-001-b.md`;
const requirement = (type: string, status: string) => `---\ntype: ${type}\ntitle: R\nx-pm-status: ${status}\n---\n\nR\n`;

const setup = (viewer = "bob", extra: Record<string, string> = {}) =>
  createFakeVcs({
    viewer,
    files: {
      "docs/members.md": membersFile({ alice: ["owner"], bob: ["manager"], dave: ["developer"] }),
      [FR]: requirement("functional-requirement", "approved"),
      [FR_DRAFT]: requirement("functional-requirement", "draft"),
      [NFR]: requirement("non-functional-requirement", "approved"),
      [`${STORY_DIR}/story.md`]: "---\ntype: story\ntitle: S\n---\n\n# S\n",
      [T1]: "---\ntype: task\ntitle: 로그인 버튼\nx-pm-status: todo\nx-pm-requirements:\n  - /requirements/functional/FR-001-login.md\n---\n\n# T\n",
      [OPS]: "---\ntype: ops-task\ntitle: 앱 등록\nx-pm-status: todo\n---\n\n# O\n",
      "docs/release/RELEASE-2026-12-01.md": "---\ntype: release\ntitle: old\nx-pm-status: planned\n---\n\n# old\n",
      ...extra,
    },
  });

const input = { date: "2026-12-20", title: "1.1.0", tag: "v1.1.0", repo: "", requirements: [FR], tasks: [T1], body: "내용" };
const commits = (f: ReturnType<typeof setup>) => f.calls.filter((c) => c.method === "commitFiles");

describe("loadReleaseForm", () => {
  it("lists approved requirements and tasks with their requirement paths", async () => {
    const f = setup();
    const data = await loadReleaseForm(f.client, (await f.state())!);
    expect(data.requirements.map((r) => r.path)).toEqual([FR, NFR]);
    expect(data.tasks).toEqual([{ path: T1, id: "TASK-001", title: "로그인 버튼", requirements: [FR] }]);
    expect(data.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.decision).toEqual({ allowed: true, via: "user" });
  });
});

describe("createRelease", () => {
  it("createRelease writes planned release", async () => {
    const f = setup();
    const r = await createRelease(f.client, (await f.state())!, { ...input, repo: "acme/app", requirements: [FR, NFR] });
    expect(tr(r)).toEqual({
      ok: true,
      message: "RELEASE-2026-12-20을(를) 만들었습니다",
      links: [{ label: "RELEASE-2026-12-20", url: "/repos/o/r/docs/release/RELEASE-2026-12-20.md" }],
    });
    expect(f.file("main", "docs/release/RELEASE-2026-12-20.md")).toBe(
      "---\ntype: release\ntitle: 1.1.0\nx-pm-status: planned\nx-pm-tag: v1.1.0\nx-pm-repo: acme/app\nx-pm-requirements:\n  - /requirements/functional/FR-001-login.md\n  - /requirements/non-functional/NFR-001-speed.md\nx-pm-tasks:\n  - /development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-001-a.md\n---\n\n# 1.1.0\n\n내용\n",
    );
    expect((commits(f)[0].args[2] as { message: string }).message).toBe("pm: RELEASE-2026-12-20 작성");
  });

  it("omits x-pm-repo and empty tasks", async () => {
    const f = setup();
    await createRelease(f.client, (await f.state())!, { ...input, tasks: [], body: "" });
    const text = f.file("main", "docs/release/RELEASE-2026-12-20.md")!;
    expect(text).not.toContain("x-pm-repo");
    expect(text).not.toContain("x-pm-tasks");
  });

  it("rejects same date", async () => {
    const f = setup();
    expect(tr(await createRelease(f.client, (await f.state())!, { ...input, date: "2026-12-01" }))).toMatchObject({
      ok: false,
      message: "같은 날짜의 릴리스가 이미 있습니다",
    });
    expect(commits(f)).toHaveLength(0);
  });

  it("treats a commit conflict as the same-date refusal without retry", async () => {
    const f = setup();
    const state = (await f.state())!;
    f.client.commitFiles = async () => {
      const { VcsConflictError } = await import("@/lib/vcs");
      throw new VcsConflictError("exists");
    };
    expect(tr(await createRelease(f.client, state, input))).toMatchObject({
      ok: false,
      code: "conflict",
      message: "같은 날짜의 릴리스가 이미 있습니다",
    });
  });

  it("rejects invalid tag/date/repo", async () => {
    const f = setup();
    const state = (await f.state())!;
    expect(tr(await createRelease(f.client, state, { ...input, date: "2026-02-30" }))).toMatchObject({
      message: "날짜는 YYYY-MM-DD 형식으로 입력하세요",
    });
    expect(tr(await createRelease(f.client, state, { ...input, tag: "v 1" }))).toMatchObject({
      message: "태그 이름이 올바르지 않습니다",
    });
    expect(tr(await createRelease(f.client, state, { ...input, repo: "acme" }))).toMatchObject({
      message: "저장소는 owner/name 형식으로 입력하세요",
    });
    expect(commits(f)).toHaveLength(0);
  });

  it("rejects unapproved requirement, empty selection and non-task", async () => {
    const f = setup();
    const state = (await f.state())!;
    const empty = { ok: false, message: "포함 요구사항을 1개 이상 고르세요" };
    expect(tr(await createRelease(f.client, state, { ...input, requirements: [] }))).toMatchObject(empty);
    expect(tr(await createRelease(f.client, state, { ...input, requirements: [FR_DRAFT] }))).toMatchObject(empty);
    expect(tr(await createRelease(f.client, state, { ...input, requirements: [T1] }))).toMatchObject(empty);
    expect(await createRelease(f.client, state, { ...input, tasks: [OPS] })).toMatchObject({ ok: false, code: "invalid" });
    expect(tr(await createRelease(f.client, state, { ...input, title: " " }))).toMatchObject({
      message: "제목은 1~100자로 입력하세요",
    });
    expect(commits(f)).toHaveLength(0);
  });

  it("refuses developer", async () => {
    const f = setup("dave");
    expect(await createRelease(f.client, (await f.state())!, input)).toMatchObject({ ok: false, code: "forbidden" });
    expect(commits(f)).toHaveLength(0);
  });
});

describe("retired docs in release form", () => {
  const retire = (type: string) => `---\ntype: ${type}\ntitle: R\nx-pm-status: approved\nstatus: deprecated\n---\n\nR\n`;
  it("loadReleaseForm omits retired requirement and task; createRelease rejects them", async () => {
    const f = setup("bob", { [FR]: retire("functional-requirement"), [T1]: retire("task") });
    const state = (await f.state())!;
    const data = await loadReleaseForm(f.client, state);
    expect(data.requirements.map((r) => r.path)).toEqual([NFR]);
    expect(data.tasks).toEqual([]);
    expect(tr(await createRelease(f.client, state, { ...input, tasks: [] }))).toMatchObject({ ok: false, code: "invalid", message: "포함 요구사항을 1개 이상 고르세요" });
    expect(tr(await createRelease(f.client, state, { ...input, requirements: [NFR], tasks: [T1] }))).toMatchObject({ ok: false, code: "invalid", message: "포함 작업은 작업만 고를 수 있습니다" });
    expect(commits(f)).toHaveLength(0);
  });
});

describe("superseded requirement in release form", () => {
  it("task linking a superseded FR lists the latest FR", async () => {
    const FR3 = "docs/requirements/functional/FR-003-new.md";
    const f = setup("bob", {
      [FR]: "---\ntype: functional-requirement\ntitle: R\nx-pm-status: approved\nstatus: deprecated\nsuperseded_by: /requirements/functional/FR-003-new.md\n---\n\nR\n",
      [FR3]: requirement("functional-requirement", "approved"),
    });
    const data = await loadReleaseForm(f.client, (await f.state())!);
    expect(data.tasks.find((t) => t.path === T1)!.requirements).toEqual([FR3]);
  });
});
