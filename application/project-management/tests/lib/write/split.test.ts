import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { VcsAuthError, VcsChangeRequestPartialError, VcsConflictError } from "@/lib/vcs";
import { splitRequirement } from "@/lib/write/split";
import { createFakeVcs, membersFile } from "./fake-vcs";

const REQ_PATH = "docs/requirements/REQ-001-login.md";
const req = (status: string, retired = false) =>
  `---\ntype: requirement\ntitle: 로그인\nx-pm-status: ${status}${retired ? "\nstatus: deprecated" : ""}\nx-pm-author: alice\nx-pm-issue: https://github.com/o/r/issues/9\n---\n\n로그인 요구\n`;
const FR1 = "---\ntype: functional-requirement\ntitle: 기존\nx-pm-status: approved\n---\n\n본문\n";
const NFR1 = "---\ntype: non-functional-requirement\ntitle: 기존\nx-pm-status: approved\n---\n\n본문\n";

const setup = (status = "accepted", roles = ["manager"], retired = false) =>
  createFakeVcs({
    files: {
      "docs/members.md": membersFile({ kim: roles }),
      [REQ_PATH]: req(status, retired),
      "docs/requirements/functional/FR-001-a.md": FR1,
      "docs/requirements/non-functional/NFR-001-a.md": NFR1,
    },
  });

const items = [
  { kind: "FR" as const, title: "카카오 로그인", body: "a" },
  { kind: "FR" as const, title: "구글 로그인", body: "b" },
  { kind: "NFR" as const, title: "응답 시간", body: "c" },
];

describe("splitRequirement", () => {
  it("creates one change request per item with sequential ids", async () => {
    const f = setup();
    const { results } = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items });
    expect(results.map((r) => r.result.ok)).toEqual([true, true, true]);
    const prs = [...f.prs.values()];
    expect(prs.map((p) => p.title)).toEqual(["[FR-002] 카카오 로그인", "[FR-003] 구글 로그인", "[NFR-002] 응답 시간"]);
    expect(prs.every((p) => p.labels.length === 1 && p.labels[0] === "pm:requirement")).toBe(true);
    expect(prs[0].body).toContain("원본 요구사항: REQ-001");
    expect(prs[0].body).toContain("https://github.com/o/r/issues/9");
    const created = f.file(prs[2].headBranch, "docs/requirements/non-functional/NFR-002.md");
    expect(created).toMatch(
      /^---\ntype: non-functional-requirement\ntitle: 응답 시간\nx-pm-status: in-review\nx-pm-author: kim\nx-pm-requirement: \/requirements\/REQ-001-login\.md\nx-pm-issue: https:\/\/github.com\/o\/r\/issues\/9\n---\n/,
    );
  });

  it("continues after one item fails", async () => {
    const f = setup();
    f.failNext("createChangeRequest", new Error("boom"));
    const { results } = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items });
    expect(results.map((r) => r.result.ok)).toEqual([false, true, true]);
    expect(results[0].result).toMatchObject({ ok: false, code: "partial" });
    expect([...f.prs.values()].map((p) => p.title)).toEqual(["[FR-003] 구글 로그인", "[NFR-002] 응답 시간"]);
  });

  it("retries on path conflict", async () => {
    const f = setup();
    f.failNext("commitFiles", new VcsConflictError("exists"));
    const { results } = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items: [items[0]] });
    expect(results[0].result.ok).toBe(true);
    expect([...f.prs.values()][0].title).toBe("[FR-003] 카카오 로그인");
  });

  it("does not create a branch for a path that already exists on the default branch", async () => {
    const f = setup();
    const stale = (await f.state())!;
    await f.client.commitFiles(f.ref, "main", {
      message: "m",
      files: [{ path: "docs/requirements/functional/FR-002-kakao.md", content: FR1, baseBlobSha: null }],
    });
    const { results } = await splitRequirement(f.client, stale, { reqPath: REQ_PATH, items: [{ kind: "FR", title: "kakao", body: "a" }] });
    expect(results[0].result.ok).toBe(true);
    expect(f.callsOf("createBranch")).toHaveLength(1);
  });

  it("deletes the branch of an item whose commit failed", async () => {
    const f = setup();
    f.failNext("commitFiles", new Error("boom"));
    const { results } = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items: [items[0]] });
    expect(results[0].result.ok).toBe(false);
    expect([...f.branches.keys()]).toEqual(["main"]);
  });

  it("keeps the branch when only the PR creation fails", async () => {
    const f = setup();
    f.failNext("createChangeRequest", new Error("boom"));
    const { results } = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items: [items[0]] });
    expect(results[0].result).toMatchObject({ ok: false, code: "partial" });
    expect(f.branches.size).toBe(2);
  });

  it("treats the PR as existing when a post-create step fails", async () => {
    const f = setup();
    f.failNext("createChangeRequest", new VcsChangeRequestPartialError("labels failed", { id: "9", url: "https://x/pull/9" } as never));
    const { results } = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items: [items[0]] });
    expect(results[0].result).toMatchObject({ ok: false, code: "partial" });
    expect(results[0].result.links.map((l) => l.url)).toContain("https://x/pull/9");
    expect(f.callsOf("deleteBranch")).toHaveLength(0);
  });

  it.each(["commitFiles", "createChangeRequest"] as const)("surfaces expired credentials from %s instead of reporting a partial failure", async (step) => {
    const f = setup();
    f.failNext(step, new VcsAuthError("expired"));
    await expect(splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items: [items[0]] })).rejects.toBeInstanceOf(VcsAuthError);
  });

  it("rejects non-accepted REQ", async () => {
    const f = setup("draft");
    const out = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items });
    expect(out.results).toEqual([]);
    expect(tr(out.error)).toMatchObject({ ok: false, code: "invalid", message: "수락된 요구사항만 분리할 수 있습니다" });
    expect(f.callsOf("createBranch")).toHaveLength(0);
  });

  it("requires manager and 1-20 items", async () => {
    const denied = setup("accepted", ["developer"]);
    expect(tr((await splitRequirement(denied.client, (await denied.state())!, { reqPath: REQ_PATH, items })).error)).toMatchObject({
      code: "forbidden",
      message: "manager 역할이 필요합니다",
    });
    const f = setup();
    const state = (await f.state())!;
    expect((await splitRequirement(f.client, state, { reqPath: REQ_PATH, items: [] })).error).toMatchObject({ code: "invalid" });
    const many = Array.from({ length: 21 }, (_, i) => ({ kind: "FR" as const, title: `t${i}`, body: "" }));
    expect((await splitRequirement(f.client, state, { reqPath: REQ_PATH, items: many })).error).toMatchObject({ code: "invalid" });
  });

  it("omits x-pm-issue when REQ has none", async () => {
    const f = createFakeVcs({
      files: {
        "docs/members.md": membersFile({ kim: ["manager"] }),
        [REQ_PATH]: req("accepted").replace(/x-pm-issue: .*\n/, ""),
      },
    });
    const { results } = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items: [items[0]] });
    expect(results[0].result.ok).toBe(true);
    const pr = [...f.prs.values()][0];
    const doc = f.file(pr.headBranch, "docs/requirements/functional/FR-001.md")!;
    expect(doc).not.toContain("x-pm-issue");
    expect(doc).not.toMatch(/undefined|null/);
    expect(pr.body).toBe("원본 요구사항: REQ-001");
  });

  it("does not modify REQ", async () => {
    const f = setup();
    await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items });
    expect(f.file("main", REQ_PATH)).toBe(req("accepted"));
    for (const pr of f.prs.values()) expect(f.file(pr.headBranch, REQ_PATH)).toBe(req("accepted"));
  });
});

describe("retired requirement", () => {
  it("rejects splitting a retired REQ", async () => {
    const f = setup("accepted", ["manager"], true);
    const out = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ_PATH, items });
    expect(tr(out.error)).toMatchObject({ ok: false, code: "invalid", message: "원본 요구사항을 찾을 수 없습니다" });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });
});
