import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { createBug, loadBugForm } from "@/lib/write/bugs";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "/requirements/functional/FR-001-login.md";
const FR2 = "/requirements/functional/FR-002-logout.md";
const EPIC = "docs/development/epic/EPIC-001-auth/epic.md";
const STORY_1_DIR = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao";
const STORY_2_DIR = "docs/development/epic/EPIC-001-auth/story/STORY-002-logout";
const STORY_1 = `${STORY_1_DIR}/story.md`;
const STORY_2 = `${STORY_2_DIR}/story.md`;
const TEST_1 = "docs/test/TEST-001-login.md";
const TABLE = "## 실행 이력\n\n| 일시 | 실행자 | 결과 | 메모 |\n|---|---|---|---|\n";
const testDoc = (reqs: string[], body = `# 로그인\n\n${TABLE}`) =>
  `---\ntype: test\ntitle: 로그인\nx-pm-status: failed\nx-pm-requirements:\n${reqs.map((r) => `  - ${r}`).join("\n")}\n---\n\n${body}`;
const taskDoc = (req: string) => `---\ntype: task\ntitle: T\nx-pm-status: todo\nx-pm-requirements:\n  - ${req}\n---\n\n# T\n`;

const setup = (opts: { viewer?: string; testReqs?: string[]; testBody?: string; extra?: Record<string, string> } = {}) => {
  const f = createFakeVcs({
    viewer: opts.viewer ?? "bob",
    files: {
      "docs/members.md": membersFile({ bob: ["qa"], dave: ["developer"], erin: ["developer"], kim: ["manager"] }),
      "docs/requirements/functional/FR-001-login.md": "---\ntype: functional-requirement\ntitle: 로그인\n---\n\n본문\n",
      "docs/requirements/functional/FR-002-logout.md": "---\ntype: functional-requirement\ntitle: 로그아웃\n---\n\n본문\n",
      [EPIC]: "---\ntype: epic\ntitle: 인증\n---\n\n# 인증\n",
      [STORY_1]: "---\ntype: story\ntitle: 카카오 로그인\n---\n\n# 카카오\n",
      [STORY_2]: "---\ntype: story\ntitle: 로그아웃\n---\n\n# 로그아웃\n",
      [`${STORY_1_DIR}/task/TASK-001-a.md`]: taskDoc(FR),
      [`${STORY_2_DIR}/task/TASK-002-b.md`]: taskDoc(FR2),
      [`${STORY_1_DIR}/bug/BUG-001-old.md`]: "---\ntype: bug\ntitle: old\nx-pm-status: open\n---\n\n# old\n",
      [TEST_1]: testDoc(opts.testReqs ?? [FR, FR2], opts.testBody),
      ...opts.extra,
    },
  });
  f.client.listMembers = async () =>
    ["bob", "dave", "erin", "kim"].map((login) => ({ login, avatarUrl: "", permission: "write" as const }));
  return f;
};

describe("loadBugForm", () => {
  it("default story from test requirements", async () => {
    const f = setup({ testReqs: [FR2, FR] });
    const data = await loadBugForm(f.client, (await f.state())!, TEST_1);
    expect(data.test).toEqual({ path: TEST_1, id: "TEST-001" });
    expect(data.defaultStory).toBe(STORY_1);
    expect(data.stories).toEqual([
      { path: STORY_1, label: "EPIC-001 인증 ▸ STORY-001 카카오 로그인" },
      { path: STORY_2, label: "EPIC-001 인증 ▸ STORY-002 로그아웃" },
    ]);
    expect(data.candidates[""]).toEqual(["dave", "erin"]);
    expect(data.decision).toEqual({ allowed: true, via: "user" });
  });

  it("no default when no overlap", async () => {
    const f = setup({ testReqs: ["/requirements/functional/FR-009-x.md"] });
    expect((await loadBugForm(f.client, (await f.state())!, TEST_1)).defaultStory).toBeNull();
  });

  it("default body includes last memo", async () => {
    const memo = setup({ testBody: `# 로그인\n\n${TABLE}| 2026-12-18 10:30 | bob | 실패 | 토큰 만료 |\n` });
    expect((await loadBugForm(memo.client, (await memo.state())!, TEST_1)).defaultBody).toBe(
      "관련 TEST: TEST-001\n\n마지막 실행 메모: 토큰 만료",
    );
    const none = setup();
    expect((await loadBugForm(none.client, (await none.state())!, TEST_1)).defaultBody).toBe("관련 TEST: TEST-001");
  });

  it("ignores a path that is not a test", async () => {
    const f = setup();
    const data = await loadBugForm(f.client, (await f.state())!, STORY_1);
    expect(data).toMatchObject({ test: null, defaultStory: null, defaultBody: "" });
  });
});

describe("createBug", () => {
  const input = { title: "Token refresh fails", story: STORY_1, layer: "backend", assignee: "dave", body: "재현 절차", test: TEST_1 };

  it("createBug writes open bug under story", async () => {
    const f = setup();
    const r = await createBug(f.client, (await f.state())!, input);
    const path = `${STORY_1_DIR}/bug/BUG-002-token-refresh-fails.md`;
    expect(tr(r)).toEqual({
      ok: true,
      message: "BUG-002을(를) 만들었습니다",
      links: [{ label: "BUG-002", url: `/repos/o/r/${path}` }],
    });
    expect(f.file("main", path)).toBe(
      "---\ntype: bug\ntitle: Token refresh fails\nx-pm-status: open\nx-pm-layer: backend\nx-pm-assignee: dave\nx-pm-tests:\n  - /test/TEST-001-login.md\n---\n\n# Token refresh fails\n\n재현 절차\n",
    );
    const commits = f.calls.filter((c) => c.method === "commitFiles");
    expect(commits).toHaveLength(1);
    expect((commits[0].args[2] as { message: string }).message).toBe("pm: BUG-002 등록");
  });

  it("uses a bare id path when the title has no ASCII letters", async () => {
    const f = setup();
    await createBug(f.client, (await f.state())!, { ...input, title: "토큰 갱신 실패" });
    expect(f.file("main", `${STORY_1_DIR}/bug/BUG-002.md`)).toContain("title: 토큰 갱신 실패");
  });

  it("omits empty optional keys and works without a test", async () => {
    const f = setup();
    await createBug(f.client, (await f.state())!, { ...input, layer: null, assignee: null, body: "", test: null });
    expect(f.file("main", `${STORY_1_DIR}/bug/BUG-002-token-refresh-fails.md`)).toBe(
      "---\ntype: bug\ntitle: Token refresh fails\nx-pm-status: open\n---\n\n# Token refresh fails\n",
    );
  });

  it("rejects non-story", async () => {
    const f = setup();
    const state = (await f.state())!;
    expect(tr(await createBug(f.client, state, { ...input, story: EPIC }))).toMatchObject({ ok: false, message: "스토리를 선택하세요" });
    expect(await createBug(f.client, state, { ...input, story: "docs/none.md" })).toMatchObject({ ok: false });
    expect(await createBug(f.client, state, { ...input, test: STORY_1 })).toMatchObject({ ok: false, code: "invalid" });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });

  it("refuses a story that is not on the target branch", async () => {
    const f = setup();
    const state = (await f.state())!;
    const ghost = "docs/development/epic/EPIC-001-auth/story/STORY-009-ghost/story.md";
    state.docs = [...state.docs, { ...state.docs.find((d) => d.path === STORY_1)!, path: ghost, id: "STORY-009" }];
    expect(tr(await createBug(f.client, state, { ...input, story: ghost }))).toMatchObject({
      ok: false,
      code: "invalid",
      message: expect.stringContaining("버그를 만들 수 없습니다"),
    });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });

  it("rejects assignee outside candidates", async () => {
    const f = setup();
    const state = (await f.state())!;
    expect(tr(await createBug(f.client, state, { ...input, assignee: "bob" }))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "담당자를 후보에서 고르세요",
    });
    expect(tr(await createBug(f.client, state, { ...input, layer: "nope" }))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "레이어를 확인하세요",
    });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });

  it("rejects bad title and developer", async () => {
    const f = setup();
    expect(tr(await createBug(f.client, (await f.state())!, { ...input, title: " " }))).toMatchObject({
      ok: false,
      message: "제목은 1~100자로 입력하세요",
    });
    const d = setup({ viewer: "dave" });
    expect(await createBug(d.client, (await d.state())!, input)).toMatchObject({ ok: false, code: "forbidden" });
  });
});

describe("retired docs in bug form", () => {
  const retiredTest = `---\ntype: test\ntitle: 로그인\nstatus: deprecated\n---\n\n# t\n`;
  it("loadBugForm ignores retired test and tasks; createBug rejects retired test", async () => {
    const f = setup({
      extra: {
        [TEST_1]: retiredTest,
        [`${STORY_1_DIR}/task/TASK-001-a.md`]: `---\ntype: task\ntitle: T\nstatus: deprecated\nx-pm-requirements:\n  - ${FR}\n---\n`,
      },
    });
    const state = (await f.state())!;
    expect((await loadBugForm(f.client, state, TEST_1)).test).toBeNull();
    const live = setup({
      testReqs: [FR],
      extra: { [`${STORY_1_DIR}/task/TASK-001-a.md`]: `---\ntype: task\ntitle: T\nstatus: deprecated\nx-pm-requirements:\n  - ${FR}\n---\n` },
    });
    expect((await loadBugForm(live.client, (await live.state())!, TEST_1)).defaultStory).toBeNull();
    const r = await createBug(f.client, state, { title: "Token refresh fails", story: STORY_1, layer: "backend", assignee: "dave", body: "x", test: TEST_1 });
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "잘못된 요청입니다" });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });
});

describe("superseded requirement in bug form", () => {
  it("preselects the story of a task linking the superseded FR", async () => {
    const f = setup({
      testReqs: ["/requirements/functional/FR-003-new.md"],
      extra: {
        "docs/requirements/functional/FR-001-login.md": `---\ntype: functional-requirement\ntitle: 로그인\nstatus: deprecated\nsuperseded_by: /requirements/functional/FR-003-new.md\n---\n`,
        "docs/requirements/functional/FR-003-new.md": "---\ntype: functional-requirement\ntitle: 새\n---\n",
      },
    });
    const data = await loadBugForm(f.client, (await f.state())!, TEST_1);
    expect(data.defaultStory).toBe(STORY_1);
  });
});
