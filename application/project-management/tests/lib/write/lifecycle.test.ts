import { tr } from "../../helpers/i18n";
import { createHash } from "node:crypto";
import { VcsChangeRequestPartialError } from "@/lib/vcs";
import { describe, expect, it } from "vitest";
import { CHANGED_FIRST_MESSAGE } from "@/lib/write/doc-edit";
import { changeLifecycle, loadLifecycleForm } from "@/lib/write/lifecycle";
import { LIFECYCLE_MESSAGES } from "@/lib/pm/lifecycle";
import { LOCKED_MESSAGE, NOT_ON_DIRECT_BRANCH_MESSAGE } from "@/lib/write/result";
import { createFakeVcs, membersFile } from "./fake-vcs";

const STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao";
const T1 = `${STORY}/task/TASK-001-old.md`;
const T2 = `${STORY}/task/TASK-002-other.md`;
const T3 = `${STORY}/task/TASK-003-gone.md`;
const BUG = `${STORY}/bug/BUG-001-x.md`;
const EPIC = "docs/development/epic/EPIC-001-auth/epic.md";
const FR = "docs/requirements/functional/FR-001-login.md";
const REF_TASK = `${STORY}/task/TASK-004-ref.md`;
const LINK_T1 = "/development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-001-old.md";
const LINK_T2 = "/development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-002-other.md";
const sha = (s: string) => createHash("sha1").update(s).digest("hex");
const task = (extra = "") =>
  `---\ntype: task\ntitle: Old\nx-pm-status: review\nx-pm-assignee: dave\nx-custom: keep\n${extra}---\n\n# Old\n\n본문\n`;
const T1_BODY = task();
const bug = `---\ntype: bug\ntitle: B\nx-pm-status: open\n---\n\n# B\n`;
const T3_BODY = task("status: deprecated\n").replace("title: Old", "title: Gone");

const setup = (opts: { viewer?: string; protect?: boolean } = {}) =>
  createFakeVcs({
    viewer: opts.viewer ?? "kim",
    protectCommits: opts.protect,
    files: {
      "docs/members.md": membersFile({ kim: ["manager", "owner"], bob: ["developer"] }),
      [`${STORY}/story.md`]: "---\ntype: story\ntitle: S\n---\n\n# S\n",
      [EPIC]: "---\ntype: epic\ntitle: E\n---\n\n# E\n",
      [T1]: T1_BODY,
      [T2]: task().replace("title: Old", "title: Other"),
      [T3]: T3_BODY,
      [BUG]: bug,
      [FR]: "---\ntype: functional-requirement\ntitle: L\n---\n\n# L\n",
      [REF_TASK]: task("x-pm-tests: []\n").replace("x-custom: keep", `x-pm-requirements: ["${LINK_T1}"]`),
    },
  });
const input = (path: string, extra: Record<string, unknown> = {}) =>
  ({ path, baseBlobSha: sha(T1_BODY), method: "new", title: "New", body: "새 본문", ...extra }) as Parameters<
    typeof changeLifecycle
  >[2];
const commits = (f: ReturnType<typeof setup>) => f.callsOf("commitFiles");
const commitOf = (f: ReturnType<typeof setup>, i = 0) =>
  commits(f)[i].args[2] as { message: string; files: { path: string; content: string; baseBlobSha: string | null }[] };

describe("changeLifecycle", () => {
  it("new replacement commits both files in one commit", async () => {
    const f = setup();
    const r = await changeLifecycle(f.client, (await f.state())!, input(T1));
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-001을(를) TASK-005(으)로 대체했습니다" });
    if (r.ok) expect(r.links.map((l) => l.label)).toEqual(["TASK-005", "TASK-001"]);
    expect(commits(f)).toHaveLength(1);
    const c = commitOf(f);
    expect(c.files).toHaveLength(2);
    expect(c.message.split("\n")[0]).toBe("pm: TASK-001 → TASK-005 대체");
    const created = f.file("main", `${STORY}/task/TASK-005-new.md`)!;
    expect(created).toContain("x-pm-status: todo");
    expect(created).toContain("x-custom: keep");
    const old = f.file("main", T1)!;
    expect(old).toContain("status: deprecated");
    expect(old).toContain("superseded_by: /development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-005-new.md");
  });

  it("new replacement retries numbering when path exists", async () => {
    const f = setup();
    const state = (await f.state())!;
    // 스냅샷에는 없지만 실제로는 이미 있는 TASK-005 경로
    await f.client.commitFiles(state.ref, "main", {
      message: "x",
      files: [{ path: `${STORY}/task/TASK-005-new.md`, content: "x", baseBlobSha: null }],
    });
    const r = await changeLifecycle(f.client, state, input(T1));
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-001을(를) TASK-006(으)로 대체했습니다" });
    // 시드 커밋 1 + 실패한 시도 1 + 성공 1. 실패한 시도는 아무것도 남기지 않는다.
    expect(commits(f)).toHaveLength(3);
    expect(commitOf(f, 2).files.map((x) => x.path)).toEqual([`${STORY}/task/TASK-006-new.md`, T1]);
    expect(f.file("main", `${STORY}/task/TASK-005-new.md`)).toBe("x");
    expect(f.file("main", T1)).toContain("TASK-006-new.md");
  });

  it("existing target writes only old doc", async () => {
    const f = setup();
    const r = await changeLifecycle(f.client, (await f.state())!, input(T1, { method: "existing", target: T2 }));
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-001을(를) TASK-002(으)로 대체했습니다" });
    expect(commitOf(f).files.map((x) => x.path)).toEqual([T1]);
    expect(f.file("main", T1)).toContain(`superseded_by: ${LINK_T2}`);
  });

  it("retire writes reason in commit body", async () => {
    const f = setup();
    const r = await changeLifecycle(f.client, (await f.state())!, input(T1, { method: "retire", reason: "불필요" }));
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-001을(를) 폐기했습니다" });
    expect(commitOf(f).message).toBe("pm: TASK-001 폐기\n\n불필요");
    expect(f.file("main", T1)).toContain("status: deprecated");
    expect(f.file("main", T1)).not.toContain("superseded_by");
  });

  it("restore removes keys", async () => {
    const f = setup();
    const r = await changeLifecycle(f.client, (await f.state())!, {
      path: T3,
      baseBlobSha: sha(T3_BODY),
      method: "restore",
    });
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-003을(를) 되살렸습니다" });
    expect(commitOf(f).message).toBe("pm: TASK-003 되살리기");
    expect(f.file("main", T3)).toBe(T3_BODY.replace("status: deprecated\n", ""));
  });

  it("protected branch goes through pm:direct PR", async () => {
    const f = setup({ protect: true });
    const r = await changeLifecycle(f.client, (await f.state())!, input(T1, { method: "retire" }));
    expect(tr(r)).toMatchObject({ ok: true, message: "TASK-001을(를) 폐기했습니다 · 브랜치 보호로 PR 경유 중" });
    if (r.ok) expect(r.links.map((l) => l.label)).toEqual(["PR"]);
  });

  it("stale baseBlobSha → CHANGED_FIRST_MESSAGE and nothing committed", async () => {
    const f = setup();
    const r = await changeLifecycle(f.client, (await f.state())!, input(T1, { baseBlobSha: sha("old") }));
    expect(r).toMatchObject({ ok: false, code: "conflict", message: CHANGED_FIRST_MESSAGE });
    expect(commits(f)).toHaveLength(0);
  });

  it("locked by other pm: PR → LOCKED_MESSAGE", async () => {
    const f = setup();
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.ensureLabels(s0.ref, ["pm:request"]);
    await f.client.createBranch(s0.ref, "pm/other", head);
    await f.client.commitFiles(s0.ref, "pm/other", {
      message: "x",
      files: [{ path: T1, content: task("x-a: 1\n"), baseBlobSha: sha(T1_BODY) }],
    });
    const pr = await f.client.createChangeRequest(s0.ref, {
      head: "pm/other",
      base: "main",
      title: "t",
      body: "",
      labels: ["pm:request"],
    });
    const r = await changeLifecycle(f.client, (await f.state())!, input(T1, { method: "retire" }));
    expect(r).toMatchObject({ ok: false, message: LOCKED_MESSAGE(pr.id) });
    expect(commits(f)).toHaveLength(1);
  });

  it("server refuses epic, read permission, bad target without committing", async () => {
    const f = setup();
    const state = (await f.state())!;
    const epic = await changeLifecycle(f.client, state, { ...input(EPIC), method: "retire" });
    expect(epic).toMatchObject({ ok: false, code: "invalid" });
    for (const target of [BUG, T3, T1, "docs/nope.md", EPIC]) {
      const r = await changeLifecycle(f.client, state, input(T1, { method: "existing", target }));
      expect(tr(r)).toMatchObject({ ok: false, message: tr(LIFECYCLE_MESSAGES.badTarget) });
    }
    const dev = setup({ viewer: "bob" });
    const denied = await changeLifecycle(dev.client, (await dev.state())!, input(T1, { method: "retire" }));
    expect(denied).toMatchObject({ ok: false, code: "forbidden" });
    const ro = createFakeVcs({
      viewer: "kim",
      permission: "read",
      files: { "docs/members.md": membersFile({ kim: ["manager"] }), [T1]: T1_BODY },
    });
    const rd = await changeLifecycle(ro.client, (await ro.state())!, input(T1, { method: "retire" }));
    expect(rd).toMatchObject({ ok: false, code: "forbidden" });
    for (const x of [f, dev, ro]) expect(commits(x)).toHaveLength(0);
  });

  describe("reviewed types", () => {
    const REQ = "docs/requirements/request/REQ-001-login.md";
    const FR_BODY = "---\ntype: functional-requirement\ntitle: L\nx-pm-status: approved\n---\n\n# L\n";
    const REQ_BODY =
      "---\ntype: requirement\ntitle: R\nx-pm-author: alice\nx-pm-requested-by: client-co\n" +
      "x-pm-issue: owner/repo#7\n---\n\n# R\n";
    const reviewed = (opts: { viewer?: string; permission?: "read" | "write" } = {}) =>
      createFakeVcs({
        viewer: opts.viewer ?? "kim",
        permission: opts.permission,
        files: {
          "docs/members.md": membersFile({ kim: ["manager", "owner"] }),
          [FR]: FR_BODY,
          [REQ]: REQ_BODY,
        },
      });
    const prOf = (f: ReturnType<typeof reviewed>) => [...f.prs.values()][0] as unknown as {
      title: string;
      body: string;
      labels: string[];
    };

    it("FR new replacement opens pm:requirement PR with both files and in-review status", async () => {
      const f = reviewed();
      const r = await changeLifecycle(f.client, (await f.state())!, {
        path: FR,
        baseBlobSha: sha(FR_BODY),
        method: "new",
        title: "새 제목",
        body: "본문",
      });
      expect(tr(r)).toMatchObject({ ok: true, message: "FR-001 대체 요청을 만들었습니다" });
      const pr = prOf(f);
      expect(pr.title).toBe("[FR-002] 새 제목 (FR-001 대체)");
      expect(pr.body.split("\n")[0]).toBe("Supersedes FR-001");
      expect(pr.labels).toEqual(["pm:requirement"]);
      expect(commits(f).map((c) => c.args[1])).not.toContain("main");
      const files = commitOf(f).files;
      expect(files).toHaveLength(2);
      const branch = commits(f)[0].args[1] as string;
      expect(f.file(branch, files[0].path)).toContain("x-pm-status: in-review");
      expect(f.file(branch, FR)).toContain("status: deprecated");
      expect(f.file("main", FR)).toBe(FR_BODY);
    });

    it("REQ new replacement keeps requested-by, sets author to viewer, no issue, body has Refs", async () => {
      const f = reviewed();
      await changeLifecycle(f.client, (await f.state())!, {
        path: REQ,
        baseBlobSha: sha(REQ_BODY),
        method: "new",
        title: "새 요청",
        body: "본문",
      });
      const branch = commits(f)[0].args[1] as string;
      const created = f.file(branch, commitOf(f).files[0].path)!;
      expect(created).toContain("x-pm-author: kim");
      expect(created).toContain("x-pm-requested-by: client-co");
      expect(created).not.toContain("x-pm-issue");
      expect(prOf(f).body).toBe("Supersedes REQ-001\n\nRefs owner/repo#7");
      expect(prOf(f).labels).toEqual(["pm:request"]);
      expect(f.callsOf("createConversation")).toHaveLength(0);
    });

    it("REQ retire opens pm:request PR titled [REQ-001] 폐기", async () => {
      const f = reviewed();
      const r = await changeLifecycle(f.client, (await f.state())!, {
        path: REQ,
        baseBlobSha: sha(REQ_BODY),
        method: "retire",
        reason: "중복",
      });
      expect(tr(r)).toMatchObject({ ok: true, message: "REQ-001 폐기 요청을 만들었습니다" });
      expect(prOf(f)).toMatchObject({ title: "[REQ-001] 폐기", labels: ["pm:request"], body: "Refs owner/repo#7" });
      expect(commitOf(f).message).toBe("pm: REQ-001 폐기\n\n중복");
    });

    it("uses main's blob even when an open pm:direct PR changed the doc on its branch", async () => {
      const f = reviewed();
      const s0 = (await f.state())!;
      const head = (await f.client.getBranchHead(s0.ref, "main"))!;
      await f.client.ensureLabels(s0.ref, ["pm:direct"]);
      await f.client.createBranch(s0.ref, "pm/direct-x", head);
      await f.client.commitFiles(s0.ref, "pm/direct-x", {
        message: "x",
        files: [{ path: FR, content: FR_BODY.replace("title: L", "title: Direct"), baseBlobSha: sha(FR_BODY) }],
      });
      await f.client.createChangeRequest(s0.ref, {
        head: "pm/direct-x",
        base: "main",
        title: "direct",
        body: "",
        labels: ["pm:direct"],
      });
      const before = commits(f).length;
      const r = await changeLifecycle(f.client, (await f.state())!, {
        path: FR,
        baseBlobSha: sha(FR_BODY),
        method: "retire",
      });
      expect(tr(r)).toMatchObject({ ok: true, message: "FR-001 폐기 요청을 만들었습니다" });
      expect(commits(f)).toHaveLength(before + 1);
      expect(commits(f)[before].args[1]).not.toBe("pm/direct-x");
      expect(commitOf(f, before).files[0].baseBlobSha).toBe(sha(FR_BODY));
    });

    it("partial PR failure returns partial with the PR link and keeps the branch", async () => {
      const f = reviewed();
      const cr = {
        id: "9",
        url: "https://github.com/o/r/pull/9",
      } as unknown as ConstructorParameters<typeof VcsChangeRequestPartialError>[1];
      f.failNext("createChangeRequest", new VcsChangeRequestPartialError("partial", cr));
      const r = await changeLifecycle(f.client, (await f.state())!, {
        path: FR,
        baseBlobSha: sha(FR_BODY),
        method: "retire",
      });
      expect(r).toMatchObject({ ok: false, code: "partial", links: [{ label: "PR", url: cr.url }] });
      expect(f.callsOf("deleteBranch")).toHaveLength(0);
    });

    it("new replacement retries with the next ID when the path collides", async () => {
      const f = reviewed();
      const state = (await f.state())!;
      await f.client.commitFiles(state.ref, "main", {
        message: "x",
        files: [{ path: "docs/requirements/functional/FR-002-new.md", content: "x", baseBlobSha: null }],
      });
      const r = await changeLifecycle(f.client, state, {
        path: FR,
        baseBlobSha: sha(FR_BODY),
        method: "new",
        title: "New",
        body: "b",
      });
      expect(r).toMatchObject({ ok: true });
      expect(f.callsOf("deleteBranch")).toHaveLength(1);
      expect(f.callsOf("createBranch")).toHaveLength(2);
      expect(f.branches.size).toBe(2);
      expect(prOf(f).title).toBe("[FR-003] New (FR-001 대체)");
    });

    it("PR body is only Supersedes when the old doc has no issue", async () => {
      const f = reviewed();
      await changeLifecycle(f.client, (await f.state())!, {
        path: FR,
        baseBlobSha: sha(FR_BODY),
        method: "new",
        title: "N",
        body: "b",
      });
      expect(prOf(f).body).toBe("Supersedes FR-001");
    });

    it("branch is discarded when PR creation fails before PR exists", async () => {
      const f = reviewed();
      f.failNext("createChangeRequest", new Error("boom"));
      await expect(
        changeLifecycle(f.client, (await f.state())!, { path: REQ, baseBlobSha: sha(REQ_BODY), method: "retire" }),
      ).rejects.toThrow("boom");
      expect(f.callsOf("deleteBranch")).toHaveLength(1);
      expect([...f.branches.keys()]).toEqual(["main"]);
    });

    it("client with read permission in app mode is refused and no service client is requested", async () => {
      const f = reviewed({ permission: "read" });
      const r = await changeLifecycle(f.client, (await f.state())!, {
        path: FR,
        baseBlobSha: sha(FR_BODY),
        method: "retire",
      });
      expect(r).toMatchObject({ ok: false, code: "forbidden" });
      expect(f.callsOf("createBranch")).toHaveLength(0);
      expect(commits(f)).toHaveLength(0);
    });
  });

  it("already retired version on pm:direct branch refuses second retire", async () => {
    const f = setup();
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.ensureLabels(s0.ref, ["pm:direct"]);
    await f.client.createBranch(s0.ref, "pm/direct-x", head);
    const retired = task("status: deprecated\n");
    await f.client.commitFiles(s0.ref, "pm/direct-x", {
      message: "x",
      files: [{ path: T1, content: retired, baseBlobSha: sha(T1_BODY) }],
    });
    await f.client.createChangeRequest(s0.ref, {
      head: "pm/direct-x",
      base: "main",
      title: "t",
      body: "",
      labels: ["pm:direct"],
    });
    const r = await changeLifecycle(
      f.client,
      (await f.state())!,
      input(T1, { method: "retire", baseBlobSha: sha(retired) }),
    );
    expect(tr(r)).toMatchObject({ ok: false, message: tr(LIFECYCLE_MESSAGES.alreadyRetired) });
    expect(commits(f)).toHaveLength(1);
  });
});

describe("changeLifecycle input and branch state", () => {
  it("bogus method commits nothing", async () => {
    const f = setup();
    const r = await changeLifecycle(f.client, (await f.state())!, input(T1, { method: "bogus" }));
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "잘못된 요청입니다" });
    expect(commits(f)).toHaveLength(0);
  });

  it("refuses a target already retired on the pm:direct branch", async () => {
    const f = setup();
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.ensureLabels(s0.ref, ["pm:direct"]);
    await f.client.createBranch(s0.ref, "pm/direct-t", head);
    const body = task().replace("title: Old", "title: Other");
    await f.client.commitFiles(s0.ref, "pm/direct-t", {
      message: "x",
      files: [{ path: T2, content: task("status: deprecated\n"), baseBlobSha: sha(body) }],
    });
    await f.client.createChangeRequest(s0.ref, {
      head: "pm/direct-t",
      base: "main",
      title: "t",
      body: "",
      labels: ["pm:direct"],
    });
    const r = await changeLifecycle(f.client, (await f.state())!, input(T1, { method: "existing", target: T2 }));
    expect(tr(r)).toMatchObject({ ok: false, message: tr(LIFECYCLE_MESSAGES.badTarget) });
    expect(commits(f)).toHaveLength(1);
  });

  it("refuses a doc missing on the pm:direct branch", async () => {
    const f = setup();
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.ensureLabels(s0.ref, ["pm:direct"]);
    await f.client.createBranch(s0.ref, "pm/old", head);
    await f.client.commitFiles(s0.ref, "pm/old", {
      message: "m",
      files: [{ path: "docs/x.md", content: "x", baseBlobSha: null }],
    });
    await f.client.createChangeRequest(s0.ref, {
      head: "pm/old",
      base: "main",
      title: "t",
      body: "",
      labels: ["pm:direct"],
    });
    const later = `${STORY}/task/TASK-009-later.md`;
    await f.client.commitFiles(s0.ref, "main", {
      message: "m",
      files: [{ path: later, content: T1_BODY, baseBlobSha: null }],
    });
    const r = await changeLifecycle(f.client, (await f.state())!, input(later, { method: "retire" }));
    expect(r).toMatchObject({ ok: false, code: "invalid", message: NOT_ON_DIRECT_BRANCH_MESSAGE });
    expect(commits(f)).toHaveLength(2);
  });
});

describe("loadLifecycleForm", () => {
  it("lists referencing current docs and candidates", async () => {
    const f = setup();
    const data = await loadLifecycleForm(f.client, (await f.state())!, T1);
    expect(data).toMatchObject({ id: "TASK-001", reviewed: false, retired: false, baseBlobSha: sha(T1_BODY) });
    expect(data?.decision.allowed).toBe(true);
    expect(data?.referencing.map((r) => r.id)).toEqual(["TASK-004"]);
    expect(data?.candidates.map((c) => c.id)).toEqual(["TASK-002", "TASK-004"]);
    const fr = await loadLifecycleForm(f.client, (await f.state())!, FR);
    expect(fr).toMatchObject({ reviewed: true });
    expect(await loadLifecycleForm(f.client, (await f.state())!, EPIC)).toBeNull();
  });

  const openOn = async (f: ReturnType<typeof setup>, path: string, content: string, base: string, label: string) => {
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.ensureLabels(s0.ref, [label]);
    const branch = `pm/open-${f.prs.size}`;
    await f.client.createBranch(s0.ref, branch, head);
    await f.client.commitFiles(s0.ref, branch, { message: "x", files: [{ path, content, baseBlobSha: sha(base) }] });
    await f.client.createChangeRequest(s0.ref, { head: branch, base: "main", title: "t", body: "", labels: [label] });
  };

  it("takes retired from the pm:direct branch version so the form never offers a refused method", async () => {
    const f = setup();
    await openOn(f, T1, task("status: deprecated\n"), T1_BODY, "pm:direct");
    const data = await loadLifecycleForm(f.client, (await f.state())!, T1);
    expect(data).toMatchObject({ retired: true, baseBlobSha: sha(task("status: deprecated\n")) });
  });

  it("leaves out candidates another open PR is retiring and refuses them on the server", async () => {
    const f = setup();
    const T2_BODY = task().replace("title: Old", "title: Other");
    await openOn(f, T2, task("status: deprecated\n").replace("title: Old", "title: Other"), T2_BODY, "pm:requirement");
    const state = (await f.state())!;
    const data = await loadLifecycleForm(f.client, state, T1);
    expect(data?.candidates.map((c) => c.id)).toEqual(["TASK-004"]);
    const seeded = commits(f).length;
    const r = await changeLifecycle(f.client, state, input(T1, { method: "existing", target: T2 }));
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: tr(LIFECYCLE_MESSAGES.badTarget) });
    expect(commits(f)).toHaveLength(seeded);
  });
});
