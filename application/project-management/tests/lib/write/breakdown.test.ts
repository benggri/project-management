import { describe, expect, it } from "vitest";
import { VcsConflictError } from "@/lib/vcs";
import type { BreakdownInput } from "@/lib/pm/breakdown";
import { createBreakdown, loadBreakdown } from "@/lib/write/breakdown";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001-login.md";
const fr = (status: string) => `---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: ${status}\n---\n\n본문\n`;
const members = (kim = "manager") =>
  membersFile({ kim: [kim], dave: ["developer"], erin: ["developer"], bob: ["qa"], sam: ["stakeholder"] });
const EPIC = "docs/development/epic/EPIC-001-auth/epic.md";
const STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/story.md";
const epicDoc = "---\ntype: epic\ntitle: Auth\n---\n\n# Auth\n";
const storyDoc = "---\ntype: story\ntitle: Kakao\n---\n\n# Kakao\n";

const setup = (opts: { status?: string; role?: string; protect?: boolean } = {}) => {
  const f = createFakeVcs({
    files: {
      "docs/members.md": members(opts.role),
      [FR]: fr(opts.status ?? "approved"),
      [EPIC]: epicDoc,
      [STORY]: storyDoc,
    },
    protectCommits: opts.protect,
  });
  f.client.listMembers = async () =>
    ["kim", "dave", "erin", "bob", "sam"].map((login) => ({ login, avatarUrl: "", permission: "write" as const }));
  return f;
};

const input = (over: Partial<BreakdownInput> = {}): BreakdownInput => ({
  requirements: [FR],
  epic: { existing: EPIC },
  story: { title: "Google" },
  items: [
    { type: "task", title: "Login button", layer: "frontend", assignee: "dave" },
    { type: "ops-task", title: "Register app", layer: null, assignee: "bob" },
  ],
  ...over,
});

describe("createBreakdown", () => {
  it("createBreakdown commits all docs in one commit", async () => {
    const f = setup();
    const r = await createBreakdown(f.client, (await f.state())!, input());
    const base = "docs/development/epic/EPIC-001-auth/story/STORY-002-google";
    expect(r).toEqual({
      ok: true,
      message: "문서 3건을 만들었습니다",
      links: [
        { label: "STORY-002", url: `/repos/o/r/docs/development/epic/EPIC-001-auth/story/STORY-002-google/story.md` },
        { label: "TASK-001", url: `/repos/o/r/docs/development/epic/EPIC-001-auth/story/STORY-002-google/task/TASK-001-login-button.md` },
        { label: "OPS-001", url: `/repos/o/r/docs/development/epic/EPIC-001-auth/story/STORY-002-google/ops-task/OPS-001-register-app.md` },
      ],
    });
    expect(f.file("main", `${base}/story.md`)).toContain("type: story");
    expect(f.file("main", `${base}/task/TASK-001-login-button.md`)).toContain("x-pm-assignee: dave");
    expect(f.file("main", EPIC)).toBe(epicDoc);
    const commits = f.calls.filter((c) => c.method === "commitFiles");
    expect(commits).toHaveLength(1);
    const arg = commits[0].args[2] as { message: string };
    expect(arg.message).toBe("pm: EPIC-001 ▸ STORY-002 작업 2건 추가\n\n- STORY-002 Google\n- TASK-001 Login button\n- OPS-001 Register app");
  });

  it("createBreakdown retries on path conflict", async () => {
    const f = setup();
    const real = f.client.commitFiles;
    let first = true;
    f.client.commitFiles = async (...a) => {
      if (first) {
        first = false;
        throw new VcsConflictError("exists");
      }
      return real(...a);
    };
    const r = await createBreakdown(f.client, (await f.state())!, input());
    expect(r.ok).toBe(true);
    expect(f.file("main", "docs/development/epic/EPIC-001-auth/story/STORY-003-google/story.md")).toBeDefined();
  });

  it("gives up after three conflicts", async () => {
    const f = setup();
    f.client.commitFiles = async () => {
      throw new VcsConflictError("exists");
    };
    const r = await createBreakdown(f.client, (await f.state())!, input());
    expect(r).toMatchObject({ ok: false, code: "conflict" });
  });

  it("breakdown rejects assignee outside candidates", async () => {
    const f = setup();
    const state = (await f.state())!;
    const bad = [
      input({ items: [{ type: "task", title: "a", layer: "frontend", assignee: "bob" }] }),
      input({ items: [{ type: "ops-task", title: "a", layer: null, assignee: "sam" }] }),
      input({ items: [{ type: "task", title: "a", layer: "mobile", assignee: null }] }),
    ];
    for (const b of bad) {
      expect(await createBreakdown(f.client, state, b)).toMatchObject({ ok: false, code: "invalid", message: "잘못된 요청입니다" });
    }
    expect(f.calls.some((c) => c.method === "commitFiles")).toBe(false);
  });

  it("rejects unapproved or in-review start", async () => {
    const draft = setup({ status: "in-review" });
    expect(await createBreakdown(draft.client, (await draft.state())!, input())).toMatchObject({
      ok: false,
      message: "승인된 요구사항에서만 분해할 수 있습니다",
    });
    const f = setup();
    const state = (await f.state())!;
    state.docs = state.docs.map((d) => (d.path === FR ? { ...d, review: { changeRequestId: "7", url: "https://github.com/o/r/pull/7", isNew: false, headSha: "x" } } : d));
    expect(await createBreakdown(f.client, state, input())).toMatchObject({
      ok: false,
      message: "승인된 요구사항에서만 분해할 수 있습니다",
    });
  });

  it("rejects non-manager", async () => {
    const f = setup({ role: "developer" });
    expect(await createBreakdown(f.client, (await f.state())!, input())).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("rejects existing story that is not a story", async () => {
    const f = setup();
    const r = await createBreakdown(f.client, (await f.state())!, input({ story: { existing: EPIC } }));
    expect(r).toMatchObject({ ok: false, message: "잘못된 요청입니다" });
  });

  it("goes through direct PR when protected", async () => {
    const f = setup({ protect: true });
    const r = await createBreakdown(f.client, (await f.state())!, input());
    const pr = [...f.prs.values()][0];
    expect(r).toMatchObject({ ok: true, message: "문서 3건을 만들었습니다 · 브랜치 보호로 PR 경유 중" });
    expect(r.ok && r.links.at(-1)).toEqual({ label: "PR", url: pr.url });
    expect(pr.title).toBe("pm: EPIC-001 ▸ STORY-002 작업 2건 추가");
    expect(pr.labels).toEqual(["pm:direct"]);
  });
});

describe("loadBreakdown", () => {
  it("lists choices and candidates", async () => {
    const f = setup();
    const data = (await loadBreakdown(f.client, (await f.state())!, "FR-001"))!;
    expect(data.decision).toEqual({ allowed: true });
    expect(data.start).toEqual({ id: "FR-001", title: "로그인", path: FR });
    expect(data.requirementChoices.map((c) => c.id)).toEqual(["FR-001"]);
    expect(data.epics.map((e) => e.id)).toEqual(["EPIC-001"]);
    expect(data.stories).toEqual([{ path: STORY, id: "STORY-001", title: "Kakao", epicPath: EPIC }]);
    expect(data.candidates.task[""]).toEqual(["dave", "erin"]);
    expect(data.candidates.ops).toEqual(["bob", "dave", "erin", "kim"]);
  });

  it("disables unapproved start and unknown id", async () => {
    const f = setup({ status: "draft" });
    const state = (await f.state())!;
    expect((await loadBreakdown(f.client, state, "FR-001"))!.decision).toEqual({
      allowed: false,
      reason: "승인된 요구사항에서만 분해할 수 있습니다",
    });
    expect(await loadBreakdown(f.client, state, "FR-999")).toBeNull();
  });
});
