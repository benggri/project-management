import { tr } from "../../helpers/i18n";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { VcsConflictError } from "@/lib/vcs";
import type { BreakdownInput } from "@/lib/pm/breakdown";
import { createBreakdown, loadBreakdown } from "@/lib/write/breakdown";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001-login.md";
const fr = (status: string, retired = false) =>
  `---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: ${status}${retired ? "\nstatus: deprecated" : ""}\n---\n\n본문\n`;
const members = (kim = "manager") =>
  membersFile({ kim: [kim], dave: ["developer"], erin: ["developer"], bob: ["qa"], sam: ["stakeholder"] });
const EPIC = "docs/development/epic/EPIC-001-auth/epic.md";
const STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/story.md";
const epicDoc = "---\ntype: epic\ntitle: Auth\n---\n\n# Auth\n";
const storyDoc = "---\ntype: story\ntitle: Kakao\n---\n\n# Kakao\n";

const setup = (opts: { status?: string; role?: string; protect?: boolean; retired?: boolean } = {}) => {
  const f = createFakeVcs({
    files: {
      "docs/members.md": members(opts.role),
      [FR]: fr(opts.status ?? "approved", opts.retired),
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
    const r = await createBreakdown(f.client, (await f.state())!, input(), FR);
    const base = "docs/development/epic/EPIC-001-auth/story/STORY-002-google";
    expect(tr(r)).toEqual({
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
    const r = await createBreakdown(f.client, (await f.state())!, input(), FR);
    expect(r.ok).toBe(true);
    expect(f.file("main", "docs/development/epic/EPIC-001-auth/story/STORY-003-google/story.md")).toBeDefined();
  });

  it("gives up after three conflicts", async () => {
    const f = setup();
    f.client.commitFiles = async () => {
      throw new VcsConflictError("exists");
    };
    const r = await createBreakdown(f.client, (await f.state())!, input(), FR);
    expect(r).toMatchObject({ ok: false, code: "conflict" });
  });

  it("breakdown rejects assignee outside candidates", async () => {
    const f = setup();
    const state = (await f.state())!;
    const bad = [
      input({ items: [{ type: "task", title: "a", layer: "frontend", assignee: "bob" }] }),
      input({ items: [{ type: "ops-task", title: "a", layer: null, assignee: "sam" }] }),
    ];
    for (const b of bad) {
      expect(tr(await createBreakdown(f.client, state, b, FR))).toMatchObject({ ok: false, code: "invalid", message: "잘못된 요청입니다" });
    }
    expect(f.calls.some((c) => c.method === "commitFiles")).toBe(false);
  });

  it("rejects an unknown layer with the layer copy", async () => {
    const f = setup();
    const b = input({ items: [{ type: "task", title: "a", layer: "mobile", assignee: null }] });
    expect(tr(await createBreakdown(f.client, (await f.state())!, b, FR))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "레이어를 확인하세요",
    });
    expect(f.calls.some((c) => c.method === "commitFiles")).toBe(false);
  });

  it("rejects a request that drops the start requirement", async () => {
    const f = setup();
    const state = (await f.state())!;
    const other = "docs/requirements/functional/FR-002-other.md";
    state.docs = [...state.docs, { ...state.docs.find((d) => d.path === FR)!, path: other, id: "FR-002" }];
    expect(tr(await createBreakdown(f.client, state, input({ requirements: [other] }), FR))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "잘못된 요청입니다",
    });
    expect(f.calls.some((c) => c.method === "commitFiles")).toBe(false);
  });

  it("rejects an empty requirement list with the required message", async () => {
    const f = setup();
    expect(tr(await createBreakdown(f.client, (await f.state())!, input({ requirements: [] }), FR))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "승인된 요구사항에서만 분해할 수 있습니다",
    });
    expect(f.calls.some((c) => c.method === "commitFiles")).toBe(false);
  });

  it("rejects unapproved or in-review start", async () => {
    const draft = setup({ status: "in-review" });
    expect(tr(await createBreakdown(draft.client, (await draft.state())!, input(), FR))).toMatchObject({
      ok: false,
      message: "승인된 요구사항에서만 분해할 수 있습니다",
    });
    const f = setup();
    const state = (await f.state())!;
    state.docs = state.docs.map((d) => (d.path === FR ? { ...d, review: { changeRequestId: "7", url: "https://github.com/o/r/pull/7", isNew: false, headSha: "x" } } : d));
    expect(tr(await createBreakdown(f.client, state, input(), FR))).toMatchObject({
      ok: false,
      message: "승인된 요구사항에서만 분해할 수 있습니다",
    });
  });

  it("rejects non-manager", async () => {
    const f = setup({ role: "developer" });
    expect(await createBreakdown(f.client, (await f.state())!, input(), FR)).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("rejects existing story that is not a story", async () => {
    const f = setup();
    const r = await createBreakdown(f.client, (await f.state())!, input({ story: { existing: EPIC } }), FR);
    expect(tr(r)).toMatchObject({ ok: false, message: "잘못된 요청입니다" });
  });

  it("goes through direct PR when protected", async () => {
    const f = setup({ protect: true });
    const r = await createBreakdown(f.client, (await f.state())!, input(), FR);
    const pr = [...f.prs.values()][0];
    expect(tr(r)).toMatchObject({ ok: true, message: "문서 3건을 만들었습니다 · 브랜치 보호로 PR 경유 중" });
    expect(r.ok && r.links.at(-1)).toEqual({ label: "PR", url: pr.url });
    expect(pr.title).toBe("pm: EPIC-001 ▸ STORY-002 작업 2건 추가");
    expect(pr.labels).toEqual(["pm:direct"]);
  });
});

async function openPr(f: ReturnType<typeof setup>, path: string, content: string, label = "pm:request") {
  const head = (await f.client.getBranchHead(f.ref, "main"))!;
  const branch = `pm/seed-${path.length}`;
  await f.client.createBranch(f.ref, branch, head);
  const cur = f.file("main", path);
  const baseBlobSha = cur === undefined ? null : createHash("sha1").update(cur).digest("hex");
  await f.client.commitFiles(f.ref, branch, { message: "m", files: [{ path, content, baseBlobSha }] });
  return f.client.createChangeRequest(f.ref, { head: branch, base: "main", title: "t", body: "", labels: [label] });
}

describe("createBreakdown with other pm PRs", () => {
  it("rejects existing story or epic locked by another pm PR", async () => {
    const f = setup();
    const pr = await openPr(f, STORY, storyDoc + "x\n");
    const state = (await f.state())!;
    const locked = { ok: false, message: `다른 변경 요청(PR #${pr.id})에서 수정 중인 문서입니다` };
    expect(tr(await createBreakdown(f.client, state, input({ story: { existing: STORY } }), FR))).toMatchObject(locked);
    expect(f.calls.some((c) => c.method === "commitFiles" && c.args[1] === "main")).toBe(false);
    const f2 = setup();
    const pr2 = await openPr(f2, EPIC, epicDoc + "x\n");
    expect(tr(await createBreakdown(f2.client, (await f2.state())!, input(), FR))).toMatchObject({
      ok: false,
      message: `다른 변경 요청(PR #${pr2.id})에서 수정 중인 문서입니다`,
    });
  });

  it("numbers after ids added by open pm PRs", async () => {
    const f = setup();
    const added = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-009-x.md";
    await openPr(f, added, "---\ntype: task\ntitle: x\nx-pm-status: todo\n---\n");
    const state = (await f.state())!;
    expect(state.allDocPaths).toContain(added);
    const r = await createBreakdown(f.client, state, input({ epic: null, story: { existing: STORY } }), FR);
    expect(r.ok && r.links.map((l) => l.label)).toEqual(["TASK-010", "OPS-001"]);
  });

  it("summarizes existing epic and story ids in custom folders", async () => {
    const f = createFakeVcs({
      files: {
        "docs/members.md": members(),
        [FR]: fr("approved"),
        "docs/epics/EPIC-001/epic.md": epicDoc,
        "docs/epics/EPIC-001/STORY-001/story.md": storyDoc,
      },
      protectCommits: true,
    });
    const r = await createBreakdown(
      f.client,
      (await f.state())!,
      input({ epic: null, story: { existing: "docs/epics/EPIC-001/STORY-001/story.md" }, items: [{ type: "task", title: "t", layer: null, assignee: null }] }),
      FR,
    );
    expect(r.ok).toBe(true);
    expect([...f.prs.values()][0].title).toBe("pm: EPIC-001 ▸ STORY-001 작업 1건 추가");
  });
});

describe("loadBreakdown", () => {
  it("lists choices and candidates", async () => {
    const f = setup();
    const data = (await loadBreakdown(f.client, (await f.state())!, "FR-001"))!;
    expect(data.decision).toEqual({ allowed: true, via: "user" });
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
    expect(tr((await loadBreakdown(f.client, state, "FR-001"))!.decision)).toEqual({
      allowed: false,
      reason: "승인된 요구사항에서만 분해할 수 있습니다",
    });
    expect(await loadBreakdown(f.client, state, "FR-999")).toBeNull();
  });
});

describe("retired requirement", () => {
  it("loadBreakdown returns null for a retired start; createBreakdown rejects it", async () => {
    const f = setup({ retired: true });
    const state = (await f.state())!;
    expect(await loadBreakdown(f.client, state, "FR-001")).toBeNull();
    const r = await createBreakdown(f.client, state, input(), FR);
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "승인된 요구사항에서만 분해할 수 있습니다" });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });
});
