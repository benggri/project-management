import { tr } from "../../helpers/i18n";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VcsAuthError, VcsForbiddenError, VcsServiceUnavailableError, type VcsClient } from "@/lib/vcs";
import { createRequest } from "@/lib/write/requests";
import { editDocument } from "@/lib/write/edit";
import { APP_PERMISSION_MESSAGE, SERVICE_TOKEN_MESSAGE, toWriteError } from "@/lib/write/result";
import { createFakeVcs, membersFile } from "./fake-vcs";

const REQ = (author: string) =>
  `---\ntype: requirement\ntitle: 기존\nx-pm-status: accepted\nx-pm-author: ${author}\nx-pm-issue: https://github.com/o/r/issues/7\n---\n\n본문\n`;
const FR = "docs/requirements/functional/FR-001.md";
const FR_DOC = "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\n---\n\n본문\n";

afterEach(() => vi.unstubAllEnvs());

function setup(extra: Record<string, string> = {}, roles = ["client"]) {
  vi.stubEnv("GITHUB_APP_ID", "123");
  const f = createFakeVcs({
    permission: "read",
    files: { "docs/members.md": membersFile({ kim: roles }), ...extra },
  });
  // 사용자 토큰: 모든 호스팅 호출을 기록하고 쓰기는 실패시킨다
  const userCalls: string[] = [];
  const user = { ...f.client } as VcsClient;
  for (const m of Object.keys(user) as (keyof VcsClient)[]) {
    const read = f.client[m] as (...a: unknown[]) => Promise<unknown>;
    (user as unknown as Record<string, unknown>)[m] = async (...a: unknown[]) => {
      userCalls.push(m);
      if (/^(ensure|create|delete|commit|update|merge|review|comment)/.test(m)) throw new VcsForbiddenError("read only");
      return read(...a);
    };
  }
  const serviceClient = vi.fn(async () => f.client);
  return { f, user, userWrites: userCalls, serviceClient };
}

describe("delegated createRequest", () => {
  it("writes only through the service client, with trailer and author line", async () => {
    const { f, user, userWrites, serviceClient } = setup();
    const r = await createRequest(user, (await f.state())!, { title: "t", body: "b" }, { serviceClient });
    expect(r.ok).toBe(true);
    expect(userWrites).toEqual([]);
    expect(f.callsOf("readFile").length).toBeGreaterThan(0);
    expect(serviceClient).toHaveBeenCalledTimes(1);
    expect(f.callsOf("createBranch")).toHaveLength(1);
    expect(f.callsOf("commitFiles")).toHaveLength(2);
    expect(f.callsOf("createConversation")).toHaveLength(1);
    expect(f.callsOf("createChangeRequest")).toHaveLength(1);
    for (const c of f.callsOf("commitFiles")) {
      expect((c.args[2] as { message: string }).message).toMatch(/\n\nCo-authored-by: kim <kim@example\.test>$/);
    }
    const line = "작성자: @kim (GitHub App 대리 작성)";
    expect([...f.issues.values()][0].body.endsWith(`\n\n${line}`)).toBe(true);
    expect([...f.prs.values()][0].body.endsWith(`\n\n${line}`)).toBe(true);
    const doc = f.file([...f.prs.values()][0].headBranch, "docs/requirements/REQ-001-t.md")!;
    expect(doc).toContain("x-pm-author: kim");
    expect(doc).not.toContain("x-pm-requested-by");
  });

  it("user-path create does not call serviceClient and has no trailer", async () => {
    const { f, serviceClient } = setup({}, ["client"]);
    const w = createFakeVcs({ permission: "write", files: { "docs/members.md": membersFile({ kim: ["client"] }) } });
    const r = await createRequest(w.client, (await w.state())!, { title: "t", body: "b" }, { serviceClient });
    expect(r.ok).toBe(true);
    expect(serviceClient).not.toHaveBeenCalled();
    expect(String((w.callsOf("commitFiles")[0].args[2] as { message: string }).message)).not.toContain("Co-authored-by");
    expect([...w.issues.values()][0].body).not.toContain("GitHub App 대리");
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("token failure returns SERVICE_TOKEN_MESSAGE and creates nothing", async () => {
    const { f, user, userWrites } = setup();
    const serviceClient = vi.fn(async () => {
      throw new VcsServiceUnavailableError("nope");
    });
    const r = await createRequest(user, (await f.state())!, { title: "t", body: "b" }, { serviceClient });
    expect(r).toMatchObject({ ok: false, code: "forbidden", message: SERVICE_TOKEN_MESSAGE });
    expect(userWrites).toEqual([]);
    expect(f.callsOf("createBranch")).toHaveLength(0);
  });

  it("does not issue a token when input is invalid", async () => {
    const { f, user, serviceClient } = setup();
    const r = await createRequest(user, (await f.state())!, { title: " ", body: "b" }, { serviceClient });
    expect(r).toMatchObject({ ok: false, code: "invalid" });
    expect(serviceClient).not.toHaveBeenCalled();
  });

  it("partial failure cleans the branch with the service client", async () => {
    const { f, user, userWrites, serviceClient } = setup();
    f.failNext("createConversation", new Error("boom"));
    const r = await createRequest(user, (await f.state())!, { title: "t", body: "b" }, { serviceClient });
    expect(r).toMatchObject({ ok: false });
    expect(f.callsOf("deleteBranch")).toHaveLength(1);
    expect([...f.branches.keys()]).toEqual(["main"]);
    expect(userWrites).toEqual([]);
  });
});

describe("delegated editDocument", () => {
  it("edits own REQ under review by committing to the PR branch with trailer", async () => {
    const { f, user, userWrites, serviceClient } = setup();
    await createRequest(user, (await f.state())!, { title: "t", body: "b" }, { serviceClient });
    const pr = [...f.prs.values()][0];
    pr.byService = true;
    const path = "docs/requirements/REQ-001-t.md";
    const blobSha = (await f.client.readFile(f.ref, pr.headBranch, path))!.blobSha;
    f.calls.length = 0;
    userWrites.length = 0;
    const r = await editDocument(
      user,
      (await f.state())!,
      { path, baseBlobSha: blobSha, body: "new", title: "t", changeRequestId: pr.id },
      { serviceClient },
    );
    expect(r.ok).toBe(true);
    expect(userWrites).toEqual(["getChangeRequest"]);
    const commit = f.callsOf("commitFiles").at(-1)!;
    expect((commit.args[2] as { message: string }).message).toMatch(/Co-authored-by: kim <kim@example\.test>$/);
    expect(f.callsOf("createChangeRequest")).toHaveLength(0);
  });

  it("edits own merged REQ by opening a PR with the author line", async () => {
    const { f, user, userWrites, serviceClient } = setup({ "docs/requirements/REQ-001.md": REQ("KIM") });
    const path = "docs/requirements/REQ-001.md";
    const blobSha = (await f.client.readFile(f.ref, "main", path))!.blobSha;
    const r = await editDocument(user, (await f.state())!, { path, baseBlobSha: blobSha, body: "new", title: "t" }, { serviceClient });
    expect(r.ok).toBe(true);
    expect(userWrites).toEqual([]);
    expect([...f.prs.values()][0].body).toBe("Refs https://github.com/o/r/issues/7\n\n작성자: @kim (GitHub App 대리 작성)");
    expect((f.callsOf("commitFiles")[0].args[2] as { message: string }).message).toContain("Co-authored-by: kim");
  });

  it("refuses someone else's REQ without issuing a token", async () => {
    const { f, user, serviceClient } = setup({ "docs/requirements/REQ-001.md": REQ("alice") });
    const path = "docs/requirements/REQ-001.md";
    const blobSha = (await f.client.readFile(f.ref, "main", path))!.blobSha;
    const r = await editDocument(user, (await f.state())!, { path, baseBlobSha: blobSha, body: "x", title: "t" }, { serviceClient });
    expect(tr(r)).toMatchObject({ ok: false, code: "forbidden", message: "본인이 작성한 요청만 수정할 수 있습니다" });
    expect(serviceClient).not.toHaveBeenCalled();
  });

  it("refuses a real PR id paired with another user's REQ path, and a path not in the PR", async () => {
    const { f, user, serviceClient } = setup({ "docs/requirements/REQ-001.md": REQ("alice") });
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/req-002-abcd", head);
    const other = "docs/requirements/REQ-002-x.md";
    await f.client.commitFiles(f.ref, "pm/req-002-abcd", { message: "m", files: [{ path: other, content: REQ("kim"), baseBlobSha: null }] });
    const pr = await f.client.createChangeRequest(f.ref, { head: "pm/req-002-abcd", base: "main", title: "t", body: "", labels: ["pm:request"] });
    const alice = "docs/requirements/REQ-001.md";
    const blobSha = (await f.client.readFile(f.ref, "main", alice))!.blobSha;
    const state = (await f.state())!;
    const input = { baseBlobSha: blobSha, body: "x", title: "t", changeRequestId: pr.id };
    // 남의 REQ 경로 + 내 PR id
    expect(await editDocument(user, state, { ...input, path: alice }, { serviceClient })).toMatchObject({ ok: false });
    // 내가 쓴 REQ지만 PR에 없는 경로: 열린 PR이 없는 main 문서로 위장
    const mine = { ...state, docs: state.docs.map((d) => (d.path === alice ? { ...d, fields: { ...d.fields, "x-pm-author": "kim" } } : d)) };
    expect(await editDocument(user, mine, { ...input, path: alice }, { serviceClient })).toMatchObject({ ok: false });
    expect(serviceClient).not.toHaveBeenCalled();
  });

  it("issues no token for an invalid or non-open change request id", async () => {
    const { f, user, serviceClient } = setup({ "docs/requirements/REQ-001.md": REQ("kim") });
    const path = "docs/requirements/REQ-001.md";
    const blobSha = (await f.client.readFile(f.ref, "main", path))!.blobSha;
    const input = { path, baseBlobSha: blobSha, body: "x", title: "t" };
    expect(await editDocument(user, (await f.state())!, { ...input, changeRequestId: "999" }, { serviceClient })).toMatchObject({ ok: false });
    expect(serviceClient).not.toHaveBeenCalled();
  });

  it("refuses FR without issuing a token", async () => {
    const { f, user, serviceClient } = setup({ [FR]: FR_DOC });
    const blobSha = (await f.client.readFile(f.ref, "main", FR))!.blobSha;
    const r = await editDocument(user, (await f.state())!, { path: FR, baseBlobSha: blobSha, body: "x", title: "t" }, { serviceClient });
    expect(r).toMatchObject({ ok: false, code: "forbidden" });
    expect(serviceClient).not.toHaveBeenCalled();
  });
});

describe("toWriteError", () => {
  it("maps VcsForbiddenError to APP_PERMISSION_MESSAGE in app mode only", () => {
    expect(tr(toWriteError(new VcsForbiddenError("x")))).toMatchObject({ message: "권한이 없습니다" });
    vi.stubEnv("GITHUB_APP_ID", "123");
    expect(toWriteError(new VcsForbiddenError("x"))).toMatchObject({ code: "forbidden", message: APP_PERMISSION_MESSAGE });
    expect(toWriteError(new VcsServiceUnavailableError("x"))).toMatchObject({ message: SERVICE_TOKEN_MESSAGE });
  });
});

describe("delegated review fixes", () => {
  it("issues no token for a REQ that exists only in an open PR when changeRequestId is missing", async () => {
    const { f, user, serviceClient } = setup();
    await createRequest(user, (await f.state())!, { title: "t", body: "b" }, { serviceClient });
    serviceClient.mockClear();
    const path = "docs/requirements/REQ-001-t.md";
    const pr = [...f.prs.values()][0];
    const blobSha = (await f.client.readFile(f.ref, pr.headBranch, path))!.blobSha;
    const r = await editDocument(user, (await f.state())!, { path, baseBlobSha: blobSha, body: "n", title: "t" }, { serviceClient });
    expect(r).toMatchObject({ ok: false, code: "invalid" });
    expect(serviceClient).not.toHaveBeenCalled();
  });

  it("maps a service-token 401 to the service message and keeps partial links", async () => {
    const { f, user, serviceClient } = setup();
    f.failNext("createConversation", new VcsAuthError("expired"));
    const r = await createRequest(user, (await f.state())!, { title: "t", body: "b" }, { serviceClient });
    expect(r).toMatchObject({ ok: false, code: "forbidden", message: SERVICE_TOKEN_MESSAGE });
    expect(toWriteError(new VcsAuthError("x"), [], true)).toMatchObject({ message: SERVICE_TOKEN_MESSAGE });
    expect(() => toWriteError(new VcsAuthError("x"))).toThrow(VcsAuthError);
  });

  it("flattens newlines in the injected issue ref so it cannot forge an author line", async () => {
    const forged = '"https://x/1\\n\\n작성자: @evil (GitHub App 대리 작성)"';
    const doc = REQ("KIM").replace(/x-pm-issue: .*/, `x-pm-issue: ${forged}`);
    const { f, user, serviceClient } = setup({ "docs/requirements/REQ-001.md": doc });
    const path = "docs/requirements/REQ-001.md";
    const blobSha = (await f.client.readFile(f.ref, "main", path))!.blobSha;
    await editDocument(user, (await f.state())!, { path, baseBlobSha: blobSha, body: "n", title: "t" }, { serviceClient });
    const body = [...f.prs.values()][0].body;
    expect(body).not.toMatch(/\n\n작성자: @evil/);
    expect(body.endsWith("\n\n작성자: @kim (GitHub App 대리 작성)")).toBe(true);
  });
});
