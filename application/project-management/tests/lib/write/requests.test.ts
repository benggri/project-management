import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { VcsChangeRequestPartialError, VcsConflictError, VcsProtectedError } from "@/lib/vcs";
import { createRequest } from "@/lib/write/requests";
import { createFakeVcs, membersFile } from "./fake-vcs";

const REQ1 = "---\ntype: requirement\ntitle: 기존\nx-pm-status: accepted\nx-pm-author: alice\n---\n\n본문\n";
const setup = (roles: string[], extra: Record<string, string> = {}) =>
  createFakeVcs({
    files: { "docs/members.md": membersFile({ kim: roles }), "docs/requirements/REQ-001.md": REQ1, ...extra },
  });

describe("createRequest partial outcomes", () => {
  it("keeps the branch and links the PR when the PR exists but a later step (labels) fails", async () => {
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["client"] }) } });
    f.failNext("createChangeRequest", new VcsChangeRequestPartialError("labels failed", { id: "9", url: "https://x/pull/9" } as never));
    const r = await createRequest(f.client, (await f.state())!, { title: "t", body: "b" });
    expect(r).toMatchObject({ ok: false, code: "partial" });
    expect(r.links.map((l) => l.url)).toContain("https://x/pull/9");
    expect(f.branches.size).toBe(2);
    expect(f.callsOf("deleteBranch")).toHaveLength(0);
  });

  it("keeps the branch when the Issue already points at it and the PR step fails", async () => {
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["client"] }) } });
    f.failNext("createChangeRequest", new Error("boom"));
    const r = await createRequest(f.client, (await f.state())!, { title: "t", body: "b" });
    expect(r).toMatchObject({ ok: false, code: "partial" });
    expect(f.branches.size).toBe(2);
    expect(r.links.map((l) => l.label)).toEqual(expect.arrayContaining(["Issue"]));
  });

  it("returns a plain failure (no 'links below' promise) when Issue creation fails and the branch is deleted", async () => {
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["client"] }) } });
    f.failNext("createConversation", new Error("boom"));
    const r = await createRequest(f.client, (await f.state())!, { title: "t", body: "b" });
    expect(r).toMatchObject({ ok: false, links: [] });
    expect(r.message).not.toContain("아래 링크");
    expect([...f.branches.keys()]).toEqual(["main"]);
  });
});

describe("createRequest orphan cleanup", () => {
  it("deletes the branch when the first commit fails and no PR exists", async () => {
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["client"] }) } });
    f.failNext("commitFiles", new Error("boom"));
    await expect(createRequest(f.client, (await f.state())!, { title: "t", body: "b" })).rejects.toThrow("boom");
    expect([...f.branches.keys()]).toEqual(["main"]);
  });

  it("never lets a failing deleteBranch mask the original error", async () => {
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["client"] }) } });
    f.failNext("commitFiles", new VcsConflictError("c"));
    f.failNext("commitFiles", new VcsConflictError("c"));
    f.failNext("commitFiles", new VcsConflictError("c"));
    f.failNext("deleteBranch", new Error("nope"));
    const r = await createRequest(f.client, (await f.state())!, { title: "t", body: "b" });
    expect(r).toMatchObject({ ok: false, code: "conflict" });
  });
});

describe("createRequest", () => {
  it("creates branch, doc, issue and linked change request", async () => {
    const f = setup(["client"]);
    const result = await createRequest(f.client, (await f.state())!, { title: "Social login", body: "소셜 로그인 지원" });
    expect(result.ok).toBe(true);
    const pr = [...f.prs.values()][0];
    const issue = [...f.issues.values()][0];
    expect(result).toMatchObject({ ok: true, redirectTo: `/repos/o/r/reviews/${pr.id}` });
    expect(pr.headBranch).toMatch(/^pm\/req-002-[a-z0-9]{4}$/);
    expect(pr.title).toBe("[REQ-002] Social login");
    expect(pr.labels).toEqual(["pm:request"]);
    expect(pr.body).toContain(`Refs ${issue.url}`);
    expect(issue.title).toBe("[REQ-002] Social login");
    expect(issue.labels).toEqual(["pm:request"]);
    expect(issue.body).toContain("docs/requirements/REQ-002-social-login.md");
    expect(issue.body).toContain(pr.url);
    const doc = f.file(pr.headBranch, "docs/requirements/REQ-002-social-login.md")!;
    expect(doc).toMatch(/^---\ntype: requirement\ntitle: Social login\nx-pm-status: draft\nx-pm-author: kim\nx-pm-issue: /);
    expect(doc).toContain(issue.url);
    expect(doc).not.toContain("x-pm-requested-by");
    expect(f.callsOf("commitFiles")).toHaveLength(2);
  });

  it("retries on path conflict", async () => {
    const f = setup(["client"]);
    f.failNext("commitFiles", new VcsConflictError("exists"));
    const result = await createRequest(f.client, (await f.state())!, { title: "Retry", body: "b" });
    expect(result.ok).toBe(true);
    expect([...f.prs.values()][0].title).toBe("[REQ-003] Retry");
  });

  it("proxy requires requestedBy and manager/owner", async () => {
    const client = setup(["client"]);
    const denied = await createRequest(client.client, (await client.state())!, { title: "t", body: "b", requestedBy: "영업팀" });
    expect(tr(denied)).toMatchObject({ ok: false, code: "forbidden", message: "다음 역할 중 하나가 필요합니다: owner, manager" });

    const owner = setup(["owner"]);
    const state = (await owner.state())!;
    expect(await createRequest(owner.client, state, { title: "t", body: "b", requestedBy: " " })).toMatchObject({ ok: false, code: "invalid" });
    const ok = await createRequest(owner.client, state, { title: "t", body: "b", requestedBy: "영업팀 김OO" });
    expect(ok.ok).toBe(true);
    const pr = [...owner.prs.values()][0];
    expect(owner.file(pr.headBranch, "docs/requirements/REQ-002-t.md")).toContain("x-pm-requested-by: 영업팀 김OO");
    expect([...owner.issues.values()][0].body).toContain("요청자: 영업팀 김OO");
  });

  it("validates title length", async () => {
    const f = setup(["client"]);
    const r = await createRequest(f.client, (await f.state())!, { title: "x".repeat(101), body: "b" });
    expect(r).toMatchObject({ ok: false, code: "invalid" });
    expect(f.callsOf("createBranch")).toHaveLength(0);
  });

  it("partial failure keeps the branch the Issue points at and returns links", async () => {
    const f = setup(["client"]);
    f.failNext("createChangeRequest", new Error("boom"));
    const r = await createRequest(f.client, (await f.state())!, { title: "Partial", body: "b" });
    expect(r).toMatchObject({ ok: false, code: "partial" });
    const issue = [...f.issues.values()][0];
    expect(r.links.map((l) => l.url)).toContain(issue.url);
    expect(r.links.some((l) => l.url.includes("/tree/"))).toBe(true);
    expect(f.branches.size).toBe(2);
  });

  it("gives up after three conflicting attempts and leaves no branch", async () => {
    const f = setup(["client"]);
    for (let n = 0; n < 3; n++) f.failNext("commitFiles", new VcsConflictError("exists"));
    const r = await createRequest(f.client, (await f.state())!, { title: "Busy", body: "b" });
    expect(r).toMatchObject({ ok: false, code: "conflict" });
    expect(f.callsOf("commitFiles")).toHaveLength(3);
    expect([...f.branches.keys()]).toEqual(["main"]);
  });

  it("does not create a branch for a path that already exists on the default branch", async () => {
    const f = setup(["client"]);
    const stale = (await f.state())!;
    await f.client.commitFiles(f.ref, "main", {
      message: "m",
      files: [{ path: "docs/requirements/REQ-002-clash.md", content: REQ1, baseBlobSha: null }],
    });
    const r = await createRequest(f.client, stale, { title: "Clash", body: "b" });
    expect(r.ok).toBe(true);
    expect(f.callsOf("createBranch")).toHaveLength(1);
    expect([...f.prs.values()][0].title).toBe("[REQ-003] Clash");
  });

  it("drops the branch when a non-conflict failure happens after it was created", async () => {
    const f = setup(["client"]);
    f.failNext("commitFiles", new VcsProtectedError("protected"));
    const r = await createRequest(f.client, (await f.state())!, { title: "Blocked", body: "b" });
    expect(r).toMatchObject({ ok: false, code: "protected" });
    expect([...f.branches.keys()]).toEqual(["main"]);
  });

  it("reports partial failures in Korean without leaking the raw error", async () => {
    const f = setup(["client"]);
    f.failNext("createChangeRequest", new Error("GitHub request failed: 500 POST /repos/o/r/pulls"));
    const r = await createRequest(f.client, (await f.state())!, { title: "Partial", body: "b" });
    expect(r.message).not.toContain("GitHub request failed");
    expect(tr(r.message)).toContain("일부만 완료되었습니다");
  });
});
