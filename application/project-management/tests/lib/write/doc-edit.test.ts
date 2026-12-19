import type { Msg } from "@/i18n/types";
import { tr } from "../../helpers/i18n";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { VcsAuthError, VcsConflictError } from "@/lib/vcs";
import { changeDocStatus, editWorkDocument, loadDocEdit, editRefusal, tryLoadDocEdit, updateAssignment } from "@/lib/write/doc-edit";
import { createFakeVcs, membersFile } from "./fake-vcs";

const STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao";
const T1 = `${STORY}/task/TASK-001-a.md`;
const TEST = "docs/test/TEST-001-login.md";
const REL = "docs/release/RELEASE-2026-12-20.md";
const EPIC = "docs/development/epic/EPIC-001-auth/epic.md";
const task = (status: string, extra = "") =>
  `---\ntype: task\ntitle: T\nx-pm-status: ${status}\nx-custom: keep\n${extra}---\n\n본문 보존\n`;
const T1_BODY = task("in-progress", "x-pm-layer: frontend\nx-pm-assignee: dave\n");
const testDoc = (status: string) => `---\ntype: test\ntitle: 로그인\nx-pm-status: ${status}\n---\n\n# 로그인\n`;
const release = (status: string, extra = "") =>
  `---\ntype: release\ntitle: 배포\nx-pm-status: ${status}\nx-pm-tag: v1.0.0\n${extra}---\n\n# 배포\n`;

const setup = (opts: { viewer?: string; extra?: Record<string, string> } = {}) => {
  const f = createFakeVcs({
    viewer: opts.viewer ?? "kim",
    files: {
      "docs/members.md": membersFile({
        kim: ["manager", "owner"],
        dave: ["developer"],
        erin: ["developer"],
        fay: ["developer"],
        bob: ["qa"],
      }),
      [`${STORY}/story.md`]: "---\ntype: story\ntitle: S\n---\n\n# S\n",
      [EPIC]: "---\ntype: epic\ntitle: E\n---\n\n# E\n",
      [T1]: T1_BODY,
      [TEST]: testDoc("draft"),
      [REL]: release("planned"),
      ...opts.extra,
    },
  });
  f.client.listMembers = async () =>
    ["kim", "dave", "erin", "fay", "bob"].map((login) => ({ login, avatarUrl: "", permission: "write" as const }));
  return f;
};
const label = (s: string | null) => s ?? "상태 없음";
const sha = (s: string) => createHash("sha1").update(s).digest("hex");
const message = (r: { message: Msg }) => tr(r.message);
const CHANGED = "다른 사람이 먼저 바꿨습니다. 새로 고친 뒤 다시 시도하세요";
const OPS = `${STORY}/ops-task/OPS-001-app.md`;
const lockWith = async (f: ReturnType<typeof setup>, path: string, content: string, base: string) => {
  const s0 = (await f.state())!;
  const head = (await f.client.getBranchHead(s0.ref, "main"))!;
  await f.client.ensureLabels(s0.ref, ["pm:request"]);
  await f.client.createBranch(s0.ref, "pm/other", head);
  await f.client.commitFiles(s0.ref, "pm/other", { message: "x", files: [{ path, content, baseBlobSha: sha(base) }] });
  await f.client.createChangeRequest(s0.ref, { head: "pm/other", base: "main", title: "t", body: "", labels: ["pm:request"] });
};

describe("changeDocStatus", () => {
  it("delegates task to saveBoard", async () => {
    const f = setup();
    const r = await changeDocStatus(f.client, (await f.state())!, { path: T1, from: "in-progress", to: "review" }, label);
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-001 상태를 바꿨습니다" });
    expect(f.file("main", T1)).toBe(T1_BODY.replace("x-pm-status: in-progress", "x-pm-status: review"));
    const commit = f.callsOf("commitFiles")[0].args[2] as { message: string };
    expect(commit.message.split("\n")[0]).toBe("pm: 상태·담당자 변경 1건");
  });

  it("changeDocStatus reads the doc once", async () => {
    const ops = "---\ntype: ops-task\ntitle: O\nx-pm-status: todo\nx-pm-layer: infra\n---\n\n# O\n";
    const BUG = `${STORY}/bug/BUG-001-x.md`;
    const bug = "---\ntype: bug\ntitle: B\nx-pm-status: open\n---\n\n# B\n";
    const cases = [
      { path: T1, from: "in-progress", to: "review" },
      { path: OPS, from: "todo", to: "in-progress" },
      { path: BUG, from: "open", to: "in-progress" },
    ];
    for (const c of cases) {
      const f = setup({ extra: { [OPS]: ops, [BUG]: bug } });
      const r = await changeDocStatus(f.client, (await f.state())!, c, label);
      expect(r).toMatchObject({ ok: true });
      expect(f.callsOf("readFile").filter((x) => x.args[2] === c.path)).toHaveLength(1);
    }
  });

  it("returns conflict when task status changed", async () => {
    const f = setup();
    const state = (await f.state())!;
    await f.client.commitFiles(state.ref, "main", {
      message: "x",
      files: [{ path: T1, content: task("review"), baseBlobSha: sha(T1_BODY) }],
    });
    const r = await changeDocStatus(f.client, state, { path: T1, from: "in-progress", to: "testing" }, label);
    expect(tr(r)).toMatchObject({ ok: false, code: "conflict", message: CHANGED });
    expect(f.callsOf("commitFiles")).toHaveLength(1);
  });

  it("refuses locked task", async () => {
    const f = setup();
    await lockWith(f, T1, task("review"), T1_BODY);
    const before = f.callsOf("commitFiles").length;
    const r = await changeDocStatus(f.client, (await f.state())!, { path: T1, from: "in-progress", to: "review" }, label);
    expect(r).toMatchObject({ ok: false, code: "forbidden" });
    expect(message(r)).toMatch(/수정 중인 문서입니다/);
    expect(f.callsOf("commitFiles")).toHaveLength(before);
  });

  it("maps a repository conflict to the changed-first message", async () => {
    const f = setup();
    f.failNext("commitFiles", new VcsConflictError("x"));
    const r = await changeDocStatus(f.client, (await f.state())!, { path: TEST, from: "draft", to: "ready" }, label);
    expect(tr(r)).toMatchObject({ ok: false, code: "conflict", message: CHANGED });
  });

  it("test draft→ready commits", async () => {
    const f = setup();
    const r = await changeDocStatus(f.client, (await f.state())!, { path: TEST, from: "draft", to: "ready" }, label);
    expect(r).toMatchObject({ ok: true });
    expect(f.file("main", TEST)).toBe(testDoc("ready"));
    expect((f.callsOf("commitFiles")[0].args[2] as { message: string }).message).toBe("pm: TEST-001 상태 draft → ready");
  });

  it("refuses test passed by hand", async () => {
    const f = setup();
    const r = await changeDocStatus(f.client, (await f.state())!, { path: TEST, from: "draft", to: "passed" }, label);
    expect(tr(r)).toMatchObject({ ok: false, message: "이 상태에서는 바꿀 수 없습니다" });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("refuses developer changing test status as forbidden", async () => {
    const f = setup({ viewer: "dave" });
    const r = await changeDocStatus(f.client, (await f.state())!, { path: TEST, from: "draft", to: "ready" }, label);
    expect(tr(r)).toMatchObject({ ok: false, code: "forbidden", message: "다음 역할 중 하나가 필요합니다: qa, manager" });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("refuses developer changing release status as forbidden", async () => {
    const f = setup({ viewer: "dave" });
    const r = await changeDocStatus(f.client, (await f.state())!, { path: REL, from: "planned", to: "planned" }, label);
    expect(tr(r)).toMatchObject({ ok: false, code: "forbidden", message: "다음 역할 중 하나가 필요합니다: owner, manager" });
  });

  it("refuses released without tag", async () => {
    const f = setup();
    const r = await changeDocStatus(f.client, (await f.state())!, { path: REL, from: "planned", to: "released" }, label);
    expect(tr(r)).toMatchObject({ ok: false, message: "태그 v1.0.0가 o/r에 없습니다. 태그를 만든 뒤 다시 시도하세요" });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("refuses released when the x-pm-tag field is missing", async () => {
    const f = setup({ extra: { [REL]: "---\ntype: release\ntitle: 배포\nx-pm-status: planned\n---\n\n# 배포\n" } });
    f.client.tagExists = async () => true;
    const r = await changeDocStatus(f.client, (await f.state())!, { path: REL, from: "planned", to: "released" }, label);
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "태그(x-pm-tag)가 없습니다" });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("treats tag lookup errors as missing", async () => {
    const f = setup();
    f.client.tagExists = async () => {
      throw new Error("rate limit");
    };
    const r = await changeDocStatus(f.client, (await f.state())!, { path: REL, from: "planned", to: "released" }, label);
    expect(r).toMatchObject({ ok: false, code: "invalid" });
  });

  it("commits released when the tag exists", async () => {
    const f = setup();
    f.client.tagExists = async () => true;
    const r = await changeDocStatus(f.client, (await f.state())!, { path: REL, from: "planned", to: "released" }, label);
    expect(r).toMatchObject({ ok: true });
    expect(f.file("main", REL)).toBe(release("released"));
    expect((f.callsOf("commitFiles")[0].args[2] as { message: string }).message).toBe("pm: RELEASE-2026-12-20 released");
  });

  it("checks tag in x-pm-repo", async () => {
    const f = setup({ extra: { [REL]: release("planned", "x-pm-repo: acme/ship\n") } });
    const seen: unknown[][] = [];
    f.client.tagExists = async (...args) => {
      seen.push(args);
      return true;
    };
    const r = await changeDocStatus(f.client, (await f.state())!, { path: REL, from: "planned", to: "released" }, label);
    expect(r).toMatchObject({ ok: true });
    expect(seen).toEqual([[{ owner: "acme", name: "ship" }, "v1.0.0"]]);
  });

  it("released→planned allowed", async () => {
    const f = setup({ extra: { [REL]: release("released") } });
    const r = await changeDocStatus(f.client, (await f.state())!, { path: REL, from: "released", to: "planned" }, label);
    expect(r).toMatchObject({ ok: true });
    expect(f.file("main", REL)).toBe(release("planned"));
    expect(f.callsOf("tagExists")).toHaveLength(0);
    expect((f.callsOf("commitFiles")[0].args[2] as { message: string }).message).toBe("pm: RELEASE-2026-12-20 planned");
  });

  it("returns conflict when status changed", async () => {
    const f = setup();
    const r = await changeDocStatus(f.client, (await f.state())!, { path: TEST, from: "ready", to: "draft" }, label);
    expect(tr(r)).toMatchObject({ ok: false, code: "conflict", message: CHANGED });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("refuses other types", async () => {
    const f = setup();
    const r = await changeDocStatus(f.client, (await f.state())!, { path: EPIC, from: null, to: "done" }, label);
    expect(r).toMatchObject({ ok: false, code: "invalid" });
  });

  it("refuses locked test", async () => {
    const f = setup();
    const state0 = (await f.state())!;
    const head = (await f.client.getBranchHead(state0.ref, "main"))!;
    await f.client.ensureLabels(state0.ref, ["pm:request"]);
    await f.client.createBranch(state0.ref, "pm/other", head);
    await f.client.commitFiles(state0.ref, "pm/other", {
      message: "x",
      files: [{ path: TEST, content: testDoc("ready"), baseBlobSha: sha(testDoc("draft")) }],
    });
    await f.client.createChangeRequest(state0.ref, { head: "pm/other", base: "main", title: "t", body: "", labels: ["pm:request"] });
    const r = await changeDocStatus(f.client, (await f.state())!, { path: TEST, from: "draft", to: "ready" }, label);
    expect(r).toMatchObject({ ok: false });
    expect(message(r)).toMatch(/수정 중인 문서입니다/);
  });
});

describe("updateAssignment", () => {
  const input = (assignee: [string | null, string | null], layer: [string | null, string | null]) => ({
    path: T1,
    assignee: { from: assignee[0], to: assignee[1] },
    layer: { from: layer[0], to: layer[1] },
  });

  it("changes layer and assignee", async () => {
    const f = setup();
    const r = await updateAssignment(f.client, (await f.state())!, input(["dave", "erin"], ["frontend", "backend"]));
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-001 담당·레이어를 바꿨습니다" });
    expect(f.file("main", T1)).toBe(T1_BODY.replace("frontend", "backend").replace("dave", "erin"));
    expect((f.callsOf("commitFiles")[0].args[2] as { message: string }).message).toBe("pm: TASK-001 담당·레이어 변경");
  });

  it("returns conflict when assignee changed", async () => {
    const f = setup();
    const r = await updateAssignment(f.client, (await f.state())!, input(["erin", "fay"], ["frontend", "frontend"]));
    expect(tr(r)).toMatchObject({ ok: false, code: "conflict", message: CHANGED });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("rejects assignee outside candidates for new layer", async () => {
    const f = setup({
      extra: {
        "docs/members.md": `---\ntype: members\nx-pm-members:\n  - login: kim\n    roles: [manager]\n  - login: dave\n    roles: [developer]\n    layers: [frontend]\n  - login: erin\n    roles: [developer]\n    layers: [backend]\n---\n`,
      },
    });
    const r = await updateAssignment(f.client, (await f.state())!, input(["dave", "dave"], ["frontend", "backend"]));
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "담당자를 후보에서 고르세요" });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("keeps an unchanged legacy layer", async () => {
    const f = setup({ extra: { [T1]: task("in-progress", "x-pm-layer: mobile\nx-pm-assignee: dave\n") } });
    const r = await updateAssignment(f.client, (await f.state())!, { path: T1, assignee: { from: "dave", to: "erin" }, layer: { from: "mobile", to: "mobile" } });
    expect(r).toMatchObject({ ok: true });
    expect(f.file("main", T1)).toContain("x-pm-layer: mobile");
    expect(f.file("main", T1)).toContain("x-pm-assignee: erin");
  });

  it("ignores layer input for ops-task", async () => {
    const ops = "---\ntype: ops-task\ntitle: O\nx-pm-status: todo\nx-pm-layer: infra\n---\n\nops\n";
    const f = setup({ extra: { [OPS]: ops } });
    const state = (await f.state())!;
    const r = await updateAssignment(f.client, state, { path: OPS, assignee: { from: null, to: "dave" }, layer: { from: "infra", to: null } });
    expect(r).toMatchObject({ ok: true });
    expect(f.file("main", OPS)).toBe(ops.replace("x-pm-layer: infra\n", "x-pm-layer: infra\nx-pm-assignee: dave\n"));
  });

  it("rejects unknown layer and no-op", async () => {
    const f = setup();
    const state = (await f.state())!;
    expect(await updateAssignment(f.client, state, input(["dave", "dave"], ["frontend", "mobile"]))).toMatchObject({ ok: false, code: "invalid" });
    expect(tr(await updateAssignment(f.client, state, input(["dave", "dave"], ["frontend", "frontend"])))).toMatchObject({
      ok: false,
      message: "바뀐 내용이 없습니다",
    });
  });

  it("deletes keys when cleared", async () => {
    const f = setup();
    const r = await updateAssignment(f.client, (await f.state())!, input(["dave", null], ["frontend", null]));
    expect(r).toMatchObject({ ok: true });
    expect(f.file("main", T1)).toBe(task("in-progress"));
  });

  it("refuses developer", async () => {
    const f = setup({ viewer: "dave" });
    const r = await updateAssignment(f.client, (await f.state())!, { path: T1, assignee: { from: "dave", to: "erin" }, layer: { from: "frontend", to: "frontend" } });
    expect(tr(r)).toMatchObject({ ok: false, code: "forbidden", message: "manager 역할이 필요합니다" });
  });

  it("refuses types without assignment", async () => {
    const f = setup();
    const r = await updateAssignment(f.client, (await f.state())!, { path: TEST, assignee: { from: null, to: "dave" }, layer: { from: null, to: null } });
    expect(r).toMatchObject({ ok: false, code: "invalid" });
  });
});

describe("editWorkDocument", () => {
  const blob = () => sha(T1_BODY);

  it("replaces title and body and keeps unknown keys", async () => {
    const f = setup();
    const r = await editWorkDocument(f.client, (await f.state())!, { path: T1, baseBlobSha: blob(), title: " 새 제목 ", body: "\n새 본문\n" });
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-001 문서를 저장했습니다" });
    expect(f.file("main", T1)).toBe(T1_BODY.replace("title: T", "title: 새 제목").replace("\n본문 보존\n", "\n새 본문\n"));
    expect((f.callsOf("commitFiles")[0].args[2] as { message: string }).message).toBe("pm: TASK-001 수정");
  });

  it("conflicts on blob change", async () => {
    const f = setup();
    const r = await editWorkDocument(f.client, (await f.state())!, { path: T1, baseBlobSha: "stale", title: "T", body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, code: "conflict", message: CHANGED });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("validates title", async () => {
    const f = setup();
    const r = await editWorkDocument(f.client, (await f.state())!, { path: T1, baseBlobSha: blob(), title: "  ", body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "제목은 1~100자로 입력하세요" });
  });

  it("refuses developer", async () => {
    const f = setup({ viewer: "dave" });
    const r = await editWorkDocument(f.client, (await f.state())!, { path: T1, baseBlobSha: blob(), title: "T", body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, code: "forbidden", message: "manager 역할이 필요합니다" });
  });

  it("refuses requirement documents", async () => {
    const f = setup({ extra: { "docs/requirements/FR-001-a.md": "---\ntype: functional-requirement\ntitle: F\n---\n\n# F\n" } });
    const r = await editWorkDocument(f.client, (await f.state())!, { path: "docs/requirements/FR-001-a.md", baseBlobSha: "x", title: "T", body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, code: "forbidden", message: "이 문서는 여기서 수정할 수 없습니다" });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("refuses locked", async () => {
    const f = setup();
    const state0 = (await f.state())!;
    const head = (await f.client.getBranchHead(state0.ref, "main"))!;
    await f.client.ensureLabels(state0.ref, ["pm:request"]);
    await f.client.createBranch(state0.ref, "pm/other", head);
    await f.client.commitFiles(state0.ref, "pm/other", {
      message: "x",
      files: [{ path: T1, content: task("review"), baseBlobSha: blob() }],
    });
    await f.client.createChangeRequest(state0.ref, { head: "pm/other", base: "main", title: "t", body: "", labels: ["pm:request"] });
    const r = await editWorkDocument(f.client, (await f.state())!, { path: T1, baseBlobSha: blob(), title: "T", body: "x" });
    expect(message(r)).toMatch(/수정 중인 문서입니다/);
  });
});

describe("document missing on the pm:direct branch", () => {
  const NEW_TASK = `${STORY}/task/TASK-002-b.md`;
  const NEW_TEST = "docs/test/TEST-002-new.md";
  const NEW_REL = "docs/release/RELEASE-2026-12-31.md";
  // pm:direct 브랜치를 딴 뒤 기본 브랜치에 새로 생긴 문서는 그 브랜치에 없다.
  const staleDirectBranch = async () => {
    const f = setup();
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.createBranch(s0.ref, "pm/old", head);
    await f.client.commitFiles(s0.ref, "pm/old", { message: "m", files: [{ path: "docs/x.md", content: "x", baseBlobSha: null }] });
    await f.client.createChangeRequest(s0.ref, { head: "pm/old", base: "main", title: "t", body: "", labels: ["pm:direct"] });
    await f.client.commitFiles(s0.ref, "main", {
      message: "m",
      files: [
        { path: NEW_TASK, content: task("todo"), baseBlobSha: null },
        { path: NEW_TEST, content: testDoc("draft"), baseBlobSha: null },
        { path: NEW_REL, content: release("planned"), baseBlobSha: null },
      ],
    });
    return f;
  };

  it("refuses every save with an accurate reason instead of a conflict", async () => {
    const f = await staleDirectBranch();
    const state = (await f.state())!;
    const e = await loadDocEdit(f.client, state, NEW_TASK);
    expect(e?.edit.baseBlobSha).toBeNull();
    const r = await editWorkDocument(f.client, state, { path: NEW_TASK, baseBlobSha: sha(task("todo")), title: "T", body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: expect.stringContaining("pm:direct") });
    const a = await updateAssignment(f.client, state, {
      path: NEW_TASK,
      assignee: { from: null, to: "erin" },
      layer: { from: null, to: null },
    });
    expect(tr(a)).toMatchObject({ ok: false, code: "invalid", message: expect.stringContaining("pm:direct") });
    expect(f.callsOf("commitFiles").filter((c) => c.args[1] === "pm/old")).toHaveLength(1);
  });

  it("refuses test/release status changes with the same reason", async () => {
    const f = await staleDirectBranch();
    const state = (await f.state())!;
    f.client.tagExists = async () => true;
    const t = await changeDocStatus(f.client, state, { path: NEW_TEST, from: "draft", to: "ready" }, label);
    expect(tr(t)).toMatchObject({ ok: false, code: "invalid", message: expect.stringContaining("pm:direct") });
    const r = await changeDocStatus(f.client, state, { path: NEW_REL, from: "planned", to: "released" }, label);
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: expect.stringContaining("pm:direct") });
    expect(f.callsOf("commitFiles").filter((c) => c.args[1] === "pm/old")).toHaveLength(1);
  });

  it("keeps the role refusal for a viewer without the role", async () => {
    const f = await staleDirectBranch();
    const state = (await f.state())!;
    state.viewer = { ...state.viewer, login: "dave" };
    state.roles = ["developer"];
    const t = await loadDocEdit(f.client, state, NEW_TASK);
    expect(t?.assignment?.decision).toMatchObject({ allowed: false, reason: expect.not.stringContaining("pm:direct") });
  });

  it("disables the status and assignment forms up front", async () => {
    const f = await staleDirectBranch();
    const state = (await f.state())!;
    const t = await loadDocEdit(f.client, state, NEW_TASK);
    expect(t?.status?.options.every((o) => !o.decision.allowed)).toBe(true);
    expect(tr(t?.assignment?.decision)).toMatchObject({ allowed: false, reason: expect.stringContaining("pm:direct") });
    const x = await loadDocEdit(f.client, state, NEW_TEST);
    expect(x?.status?.options.every((o) => !o.decision.allowed)).toBe(true);
  });
});

describe("editRefusal", () => {
  it("gives the refusal line without any VCS call", async () => {
    const f = setup({ viewer: "dave" });
    const state = (await f.state())!;
    const before = f.calls.length;
    expect(tr(editRefusal(state, "task"))).toBe("manager 역할이 필요합니다");
    expect(editRefusal(state, "functional-requirement")).toBeNull();
    expect(f.calls).toHaveLength(before);
    expect(editRefusal((await setup().state())!, "task")).toBeNull();
  });
});

describe("loadDocEdit", () => {
  it("builds task data for a manager", async () => {
    const f = setup();
    const d = (await loadDocEdit(f.client, (await f.state())!, T1))!;
    expect(d).toMatchObject({ id: "TASK-001", type: "task", lock: null });
    expect(d.status!.current).toBe("in-progress");
    expect(d.status!.options.find((o) => o.value === "review")!.decision.allowed).toBe(true);
    expect(tr(d.status!.options.find((o) => o.value === "in-progress")!.decision)).toMatchObject({ allowed: false, reason: "같은 상태입니다" });
    expect(d.assignment).toMatchObject({ assignee: "dave", layer: "frontend", layers: true });
    expect(d.assignment!.candidates[""]).toEqual(["dave", "erin", "fay"]);
    expect(d.edit).toMatchObject({ title: "T", body: "\n본문 보존\n", baseBlobSha: sha(T1_BODY) });
  });

  it("gives developers status only and a refusal for the rest", async () => {
    const f = setup({ viewer: "dave" });
    const d = (await loadDocEdit(f.client, (await f.state())!, T1))!;
    expect(d.status!.options.find((o) => o.value === "review")!.decision.allowed).toBe(true);
    expect(tr(d.assignment!.decision)).toMatchObject({ allowed: false, reason: "manager 역할이 필요합니다" });
    expect(tr(d.edit.decision)).toMatchObject({ allowed: false, reason: "manager 역할이 필요합니다" });
  });

  it("has no status or assignment for epics", async () => {
    const f = setup();
    const d = (await loadDocEdit(f.client, (await f.state())!, EPIC))!;
    expect(d.status).toBeNull();
    expect(d.assignment).toBeNull();
  });

  it("disables released when the tag is missing", async () => {
    const f = setup();
    const d = (await loadDocEdit(f.client, (await f.state())!, REL))!;
    expect(tr(d.status!.options.find((o) => o.value === "released")!.decision)).toMatchObject({
      allowed: false,
      reason: "태그 v1.0.0가 o/r에 없습니다. 태그를 만든 뒤 다시 시도하세요",
    });
  });

  it("tryLoadDocEdit hides the section on read errors but rethrows auth errors", async () => {
    const f = setup();
    const state = (await f.state())!;
    f.failNext("readFile", new Error("boom"));
    expect(await tryLoadDocEdit(f.client, state, T1)).toBeNull();
    f.failNext("readFile", new VcsAuthError("expired"));
    await expect(tryLoadDocEdit(f.client, state, T1)).rejects.toBeInstanceOf(VcsAuthError);
    expect(await tryLoadDocEdit(f.client, state, T1)).not.toBeNull();
  });

  it("returns null for other types and missing paths", async () => {
    const f = setup({ extra: { "docs/requirements/FR-001-a.md": "---\ntype: functional-requirement\ntitle: F\n---\n\n# F\n" } });
    const state = (await f.state())!;
    expect(await loadDocEdit(f.client, state, "docs/requirements/FR-001-a.md")).toBeNull();
    expect(await loadDocEdit(f.client, state, "docs/none.md")).toBeNull();
  });
});

describe("retired documents", () => {
  const RETIRED = "이미 대체·폐기된 문서입니다";
  const retire = (body: string) => body.replace("\n---\n\n", "\nstatus: deprecated\n---\n\n");
  const T1_RETIRED = retire(T1_BODY);
  const TEST_RETIRED = retire(testDoc("draft"));

  it("changeDocStatus, updateAssignment and editWorkDocument refuse and commit nothing", async () => {
    const f = setup({ extra: { [T1]: T1_RETIRED, [TEST]: TEST_RETIRED } });
    const s = (await f.state())!;
    const seeded = f.callsOf("commitFiles").length;
    const results = [
      await changeDocStatus(f.client, s, { path: T1, from: "in-progress", to: "review" }, label),
      await changeDocStatus(f.client, s, { path: TEST, from: "draft", to: "ready" }, label),
      await updateAssignment(f.client, s, {
        path: T1,
        assignee: { from: "dave", to: "erin" },
        layer: { from: "frontend", to: "frontend" },
      }),
      await editWorkDocument(f.client, s, { path: T1, baseBlobSha: sha(T1_RETIRED), title: "x", body: "y" }),
    ];
    for (const r of results) expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: RETIRED });
    expect(f.callsOf("commitFiles")).toHaveLength(seeded);
  });
});
