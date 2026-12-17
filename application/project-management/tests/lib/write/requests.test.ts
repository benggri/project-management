import { describe, expect, it } from "vitest";
import { VcsConflictError } from "@/lib/vcs";
import { createRequest } from "@/lib/write/requests";
import { createFakeVcs, membersFile } from "./fake-vcs";

const REQ1 = "---\ntype: requirement\ntitle: 기존\nx-pm-status: accepted\nx-pm-author: alice\n---\n\n본문\n";
const setup = (roles: string[], extra: Record<string, string> = {}) =>
  createFakeVcs({
    files: { "docs/members.md": membersFile({ kim: roles }), "docs/requirements/REQ-001.md": REQ1, ...extra },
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
    expect(denied).toMatchObject({ ok: false, code: "forbidden", message: "다음 역할 중 하나가 필요합니다: owner, manager" });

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

  it("partial failure returns created links", async () => {
    const f = setup(["client"]);
    f.failNext("createChangeRequest", new Error("boom"));
    const r = await createRequest(f.client, (await f.state())!, { title: "Partial", body: "b" });
    expect(r).toMatchObject({ ok: false, code: "partial" });
    const issue = [...f.issues.values()][0];
    expect(r.links.map((l) => l.url)).toContain(issue.url);
    expect(r.links.some((l) => l.url.includes("/tree/pm/req-002-"))).toBe(true);
  });
});
