import { tr } from "../../helpers/i18n";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { VcsConflictError } from "@/lib/vcs";
import type { BoardChange } from "@/lib/pm/board";
import { loadBoard, saveBoard } from "@/lib/write/board";
import { createFakeVcs, membersFile } from "./fake-vcs";

const STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao";
const T1 = `${STORY}/task/TASK-001-a.md`;
const T2 = `${STORY}/task/TASK-002-b.md`;
const task = (status: string, extra = "") =>
  `---\ntype: task\ntitle: T\nx-pm-status: ${status}\nx-custom: keep\n${extra}---\n\n본문 보존\n`;
const T1_BODY = task("in-progress", "x-pm-assignee: dave\n");

const setup = (opts: { viewer?: string; protect?: boolean; extra?: Record<string, string> } = {}) => {
  const f = createFakeVcs({
    viewer: opts.viewer ?? "kim",
    files: {
      "docs/members.md": membersFile({ kim: ["manager"], dave: ["developer"], erin: ["developer"], bob: ["qa"] }),
      [`${STORY}/story.md`]: "---\ntype: story\ntitle: S\n---\n\n# S\n",
      "docs/development/epic/EPIC-001-auth/epic.md": "---\ntype: epic\ntitle: E\n---\n\n# E\n",
      [T1]: T1_BODY,
      [T2]: task("todo"),
      ...opts.extra,
    },
    protectCommits: opts.protect,
  });
  f.client.listMembers = async () =>
    ["kim", "dave", "erin", "bob"].map((login) => ({ login, avatarUrl: "", permission: "write" as const }));
  return f;
};
const LABELS: Record<string, string> = { todo: "할 일", "in-progress": "진행 중", review: "리뷰", testing: "테스트 중" };
const label = (s: string | null) => (s === null ? "상태 없음" : (LABELS[s] ?? s));
const sha = (s: string) => createHash("sha1").update(s).digest("hex");
const move = (path: string, from: string | null, to: string): BoardChange => ({ path, status: { from, to } });

describe("saveBoard on an outdated pm:direct branch", () => {
  it("refuses a card whose file is missing on the write branch instead of creating it", async () => {
    const f = setup();
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.createBranch(s0.ref, "pm/old", head);
    await f.client.commitFiles(s0.ref, "pm/old", { message: "m", files: [{ path: "docs/x.md", content: "x", baseBlobSha: null }] });
    await f.client.createChangeRequest(s0.ref, { head: "pm/old", base: "main", title: "t", body: "", labels: ["pm:direct"] });
    const T3 = `${STORY}/task/TASK-003-c.md`;
    await f.client.commitFiles(s0.ref, "main", { message: "m", files: [{ path: T3, content: task("todo"), baseBlobSha: null }] });
    const state = (await f.state())!;
    const before = f.callsOf("commitFiles").length;
    const r = await saveBoard(f.client, state, [move(T3, "todo", "in-progress")], label);
    expect(tr(r.result)).toMatchObject({ ok: false, code: "invalid", message: expect.stringContaining("pm:direct") });
    expect(tr(r.rejected[0].message)).toMatch(/^TASK-003: /);
    expect(f.callsOf("commitFiles")).toHaveLength(before);
  });
});

describe("saveBoard", () => {
  it("loadBoard builds cards and candidates", async () => {
    const f = setup();
    const b = await loadBoard(f.client, (await f.state())!);
    expect(b.cards.map((c) => c.id)).toEqual(["TASK-001", "TASK-002"]);
    expect(b.canEdit.allowed && b.canAssign.allowed).toBe(true);
    expect(b.candidates.task[""]).toEqual(["dave", "erin"]);
    expect(b.stories).toEqual([{ path: `${STORY}/story.md`, label: "EPIC-001 ▸ STORY-001" }]);
  });

  it("saveBoard commits all changes in one commit", async () => {
    const f = setup();
    const r = await saveBoard(f.client, (await f.state())!, [
      move(T1, "in-progress", "review"),
      { path: T2, assignee: { from: null, to: "erin" } },
    ], label);
    expect(r.result.ok).toBe(true);
    expect(f.file("main", T1)).toBe(T1_BODY.replace("x-pm-status: in-progress", "x-pm-status: review"));
    expect(f.file("main", T2)).toBe(task("todo", "x-pm-assignee: erin\n"));
    const commits = f.calls.filter((c) => c.method === "commitFiles");
    expect(commits).toHaveLength(1);
    expect(tr((commits[0].args[2] as { message: string }).message)).toBe(
      "pm: 상태·담당자 변경 2건\n\n- TASK-001: in-progress → review\n- TASK-002: 담당 없음 → erin",
    );
  });

  it("saveBoard writes the commit message in the writer's language", async () => {
    const f = setup();
    const state = { ...(await f.state())!, locale: "en" as const };
    await saveBoard(f.client, state, [move(T1, "in-progress", "review")], label);
    const message = (f.calls.find((c) => c.method === "commitFiles")!.args[2] as { message: string }).message;
    expect(message).toBe("pm: Change status/assignee for 1 item\n\n- TASK-001: in-progress → review");
  });

  it("saveBoard returns stale and commits nothing", async () => {
    const f = setup();
    const state = (await f.state())!;
    await f.client.commitFiles(state.ref, "main", { message: "x", files: [{ path: T2, content: task("review"), baseBlobSha: sha(task("todo")) }] });
    const r = await saveBoard(f.client, state, [move(T1, "in-progress", "review"), move(T2, "todo", "in-progress"), move(`${STORY}/task/TASK-009-z.md`, "todo", "review")], label);
    expect(r.result).toMatchObject({ ok: false, code: "conflict" });
    expect(tr(r.stale.map((s) => s.message))).toEqual([
      "다른 사람이 먼저 바꿨습니다: TASK-002 할 일 → 리뷰",
      "TASK-009을(를) 찾을 수 없어 대기에서 뺐습니다",
    ]);
    expect(f.file("main", T1)).toBe(T1_BODY);
  });

  it("saveBoard detects change newer than the screen state", async () => {
    const f = setup();
    const state = (await f.state())!;
    f.client.readFile = async () => ({ content: task("review"), blobSha: "x" });
    const r = await saveBoard(f.client, state, [move(T2, "todo", "in-progress")], label);
    expect(r.result).toMatchObject({ ok: false, code: "conflict" });
    expect(r.stale).toHaveLength(1);
    expect(f.calls.some((c) => c.method === "commitFiles")).toBe(false);
  });

  it("saveBoard rejects forbidden transition", async () => {
    const f = setup({ viewer: "dave" });
    const r = await saveBoard(f.client, (await f.state())!, [move(T1, "in-progress", "done")], label);
    expect(r.result).toMatchObject({ ok: false, code: "forbidden" });
    expect(r.rejected).toHaveLength(1);
    expect(f.file("main", T1)).toBe(T1_BODY);
  });

  it("rejects assignee outside candidates", async () => {
    const f = setup();
    const r = await saveBoard(f.client, (await f.state())!, [{ path: T2, assignee: { from: null, to: "bob" } }], label);
    expect(tr(r.result)).toMatchObject({ ok: false, code: "invalid", message: "TASK-002: 담당자를 후보에서 고르세요" });
    expect(tr(r.rejected)).toEqual([{ path: T2, message: "TASK-002: 담당자를 후보에서 고르세요" }]);
    expect(f.calls.some((c) => c.method === "commitFiles")).toBe(false);
  });

  it("rejects invalid requests", async () => {
    const f = setup();
    const s = (await f.state())!;
    expect(tr((await saveBoard(f.client, s, [], label)).result)).toMatchObject({ ok: false, code: "invalid", message: "잘못된 요청입니다" });
    expect((await saveBoard(f.client, s, [move(T2, "todo", "review"), move(T2, "todo", "review")], label)).result).toMatchObject({ code: "invalid" });
    expect((await saveBoard(f.client, s, [{ path: T2 }], label)).result).toMatchObject({ code: "invalid" });
    const many = Array.from({ length: 51 }, (_, i) => move(`p${i}.md`, "todo", "review"));
    expect(tr((await saveBoard(f.client, s, many, label)).result)).toMatchObject({ code: "invalid", message: "한 번에 50건까지 저장할 수 있습니다" });
  });

  it("saveBoard rejects locked cards", async () => {
    const f = setup();
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/other", head);
    await f.client.commitFiles(f.ref, "pm/other", { message: "m", files: [{ path: T2, content: task("review"), baseBlobSha: sha(task("todo")) }] });
    await f.client.createChangeRequest(f.ref, { head: "pm/other", base: "main", title: "t", body: "", labels: ["pm:request"] });
    const r = await saveBoard(f.client, (await f.state())!, [move(T2, "todo", "in-progress")], label);
    expect(r.result).toMatchObject({ ok: false, code: "forbidden" });
    expect(tr(r.rejected[0].message)).toContain("수정 중인 문서");
  });

  it("unassign removes x-pm-assignee key", async () => {
    const f = setup();
    const r = await saveBoard(f.client, (await f.state())!, [{ path: T1, assignee: { from: "dave", to: null } }], label);
    expect(r.result.ok).toBe(true);
    expect(f.file("main", T1)).toBe(task("in-progress"));
  });

  it("conflict from commit returns code conflict", async () => {
    const f = setup();
    f.failNext("commitFiles", new VcsConflictError("race"));
    const r = await saveBoard(f.client, (await f.state())!, [move(T1, "in-progress", "review")], label);
    expect(r.result).toMatchObject({ ok: false, code: "conflict" });
    expect(r.stale).toEqual([]);
  });

  it("protected default creates direct PR then second save continues on it", async () => {
    const f = setup({ protect: true });
    const r1 = await saveBoard(f.client, (await f.state())!, [move(T1, "in-progress", "review")], label);
    expect(tr(r1.result)).toMatchObject({ ok: true, message: "브랜치 보호로 PR 경유 중" });
    const pr = [...f.prs.values()][0];
    const state2 = (await f.state())!;
    const b = await loadBoard(f.client, state2);
    expect(b.cards.find((c) => c.id === "TASK-001")).toMatchObject({ rawStatus: "review", review: { id: pr.id, url: pr.url } });
    const r2 = await saveBoard(f.client, state2, [move(T1, "review", "testing"), move(T2, "todo", "in-progress")], label);
    expect(r2.result.ok).toBe(true);
    expect(f.prs.size).toBe(1);
    expect(f.file(pr.headBranch, T1)).toContain("x-pm-status: testing");
    expect(f.file(pr.headBranch, T2)).toContain("x-pm-status: in-progress");
    expect(f.file("main", T1)).toBe(T1_BODY);
  });

  it("labels stale messages", async () => {
    const f = setup();
    const state = (await f.state())!;
    f.client.readFile = async () => ({ content: task("testing", "x-pm-assignee: erin\n"), blobSha: "x" });
    const r = await saveBoard(f.client, state, [move(T2, "todo", "review")], label);
    expect(tr(r.stale[0].message)).toBe("다른 사람이 먼저 바꿨습니다: TASK-002 할 일 → 테스트 중");
  });

  it("rejects malformed shapes", async () => {
    const f = setup();
    const s = (await f.state())!;
    const bad = [
      { path: T2, status: "review" },
      { path: T2, status: { from: 1, to: "review" } },
      { path: T2, status: { from: "todo", to: "" } },
      { path: T2, status: { from: "todo" } },
      { path: T2, status: null },
      { path: T2, assignee: { from: undefined, to: null } },
      { path: T2, assignee: { from: null, to: 3 } },
      { path: T2, assignee: "erin" },
      { path: 5, status: { from: "todo", to: "review" } },
    ];
    for (const c of bad) {
      expect(tr((await saveBoard(f.client, s, [c as unknown as BoardChange], label)).result)).toMatchObject({
        ok: false,
        code: "invalid",
        message: "잘못된 요청입니다",
      });
    }
  });

  it("same-value changes are invalid for status and assignee", async () => {
    const f = setup();
    const s = (await f.state())!;
    const a = await saveBoard(f.client, s, [move(T2, "todo", "todo")], label);
    expect(a.result).toMatchObject({ ok: false, code: "invalid" });
    expect(tr(a.rejected[0].message)).toContain("같은 상태입니다");
    const b = await saveBoard(f.client, s, [{ path: T1, assignee: { from: "dave", to: "dave" } }], label);
    expect(b.result).toMatchObject({ ok: false, code: "invalid" });
  });

  it("empty x-pm-assignee counts as unassigned", async () => {
    const f = setup({ extra: { [T2]: task("todo", 'x-pm-assignee: ""\n') } });
    const state = (await f.state())!;
    expect((await loadBoard(f.client, state)).cards.find((c) => c.id === "TASK-002")!.assignee).toBeNull();
    const r = await saveBoard(f.client, state, [{ path: T2, assignee: { from: null, to: "erin" } }], label);
    expect(r.result.ok).toBe(true);
    expect(f.file("main", T2)).toMatch(/x-pm-assignee: "?erin"?/);
  });

  it("hides cards deleted in the target PR", async () => {
    const f = setup({ protect: true });
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/del", head);
    await f.client.commitFiles(f.ref, "pm/del", { message: "m", files: [{ path: T2, content: null, baseBlobSha: sha(task("todo")) }] });
    await f.client.createChangeRequest(f.ref, { head: "pm/del", base: "main", title: "t", body: "", labels: ["pm:direct"] });
    const b = await loadBoard(f.client, (await f.state())!);
    expect(b.cards.map((c) => c.id)).toEqual(["TASK-001"]);
  });
});
