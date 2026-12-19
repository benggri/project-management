import { tr } from "../../helpers/i18n";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseDocument } from "@/lib/pm/okf";
import { VcsChangeRequestPartialError } from "@/lib/vcs";
import { createRequest } from "@/lib/write/requests";
import { editDocument } from "@/lib/write/edit";
import { LOCKED_MESSAGE } from "@/lib/write/result";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001.md";
const FR_DOC =
  "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\n" +
  "x-pm-issue: https://github.com/o/r/issues/7\n---\n\n옛 본문\n";
const setup = (roles = ["manager"]) =>
  createFakeVcs({ files: { "docs/members.md": membersFile({ kim: roles }), [FR]: FR_DOC } });
const blob = async (f: ReturnType<typeof setup>, branch = "main") =>
  (await f.client.readFile(f.ref, branch, FR))!.blobSha;

describe("editDocument orphan cleanup", () => {
  it("keeps the branch when the PR exists but a later step fails", async () => {
    const f = setup();
    f.failNext(
      "createChangeRequest",
      new VcsChangeRequestPartialError("labels failed", { id: "9", url: "https://x/pull/9" } as never),
    );
    const r = await editDocument(
      f.client,
      (await f.state())!,
      { path: FR, baseBlobSha: await blob(f), body: "x", title: "t" },
    );
    expect(r).toMatchObject({ ok: false, code: "partial" });
    expect(r.links.map((l) => l.url)).toContain("https://x/pull/9");
    expect(f.callsOf("deleteBranch")).toHaveLength(0);
  });

  it("deletes the new branch when the commit fails, never the default branch", async () => {
    const f = setup();
    f.failNext("commitFiles", new Error("boom"));
    await expect(
      editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: await blob(f), body: "x", title: "t" }),
    ).rejects.toThrow("boom");
    expect([...f.branches.keys()]).toEqual(["main"]);
    expect(f.callsOf("deleteBranch").every((c) => c.args[1] !== "main")).toBe(true);
  });
});

describe("editDocument", () => {
  it("returns conflict", async () => {
    const f = setup();
    const r = await editDocument(
      f.client,
      (await f.state())!,
      { path: FR, baseBlobSha: "stale", body: "x", title: "t" },
    );
    expect(tr(r)).toMatchObject({
      ok: false,
      code: "conflict",
      message: "다른 사람이 먼저 수정했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.",
    });
  });

  it("does not create a branch when the base blob is stale", async () => {
    const f = setup();
    await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: "stale", body: "x", title: "t" });
    expect(f.callsOf("createBranch")).toHaveLength(0);
  });

  it("returns invalid instead of throwing for a doc without front-matter", async () => {
    const f = createFakeVcs(
      { files: { "docs/members.md": membersFile({ kim: ["manager"] }), [FR]: "front-matter 없음\n" } },
    );
    const blobSha = (await f.client.readFile(f.ref, "main", FR))!.blobSha;
    const r = await editDocument(
      f.client,
      (await f.state())!,
      { path: FR, baseBlobSha: blobSha, body: "x", title: "t" },
    );
    expect(r).toMatchObject({ ok: false, code: "invalid" });
  });

  it("on merged FR opens new change request and sets in-review", async () => {
    const f = setup();
    const r = await editDocument(
      f.client,
      (await f.state())!,
      { path: FR, baseBlobSha: await blob(f), body: "새 본문", title: "새 제목" },
    );
    expect(r.ok).toBe(true);
    const pr = [...f.prs.values()][0];
    expect(pr.title).toBe("[FR-001] 새 제목 수정");
    expect(pr.labels).toEqual(["pm:requirement"]);
    expect(pr.body).toContain("https://github.com/o/r/issues/7");
    expect(pr.headBranch).toMatch(/^pm\/fr-001-[a-z0-9]{4}$/);
    const doc = f.file(pr.headBranch, FR)!;
    expect(doc).toContain("title: 새 제목");
    expect(doc).toContain("x-pm-status: in-review");
    expect(doc).toContain("새 본문");
    expect(doc).not.toContain("옛 본문");
    expect(f.file("main", FR)).toBe(FR_DOC);
  });

  it("commits to the existing change request branch", async () => {
    const f = setup();
    const state0 = (await f.state())!;
    await editDocument(f.client, state0, { path: FR, baseBlobSha: await blob(f), body: "첫 수정", title: "T" });
    const pr = [...f.prs.values()][0];
    const state = (await f.state())!;
    const r = await editDocument(
      f.client,
      state,
      { path: FR, baseBlobSha: await blob(f, pr.headBranch), body: "둘째 수정", title: "T2", changeRequestId: pr.id },
    );
    expect(r.ok).toBe(true);
    expect(f.prs.size).toBe(1);
    expect(f.file(pr.headBranch, FR)).toContain("둘째 수정");
  });

  it("forbids non-manager on FR", async () => {
    const f = setup(["client"]);
    const r = await editDocument(
      f.client,
      (await f.state())!,
      { path: FR, baseBlobSha: await blob(f), body: "x", title: "t" },
    );
    expect(tr(r)).toMatchObject({ ok: false, code: "forbidden", message: "manager 역할이 필요합니다" });
  });

  it("refuses to edit through a change request that is not for the same single doc", async () => {
    const f = setup();
    await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: await blob(f), body: "수정", title: "T" });
    const pr = [...f.prs.values()][0];
    const other = "docs/requirements/functional/FR-002.md";
    const r = await editDocument(
      f.client,
      (await f.state())!,
      { path: other, baseBlobSha: "x", body: "b", title: "t", changeRequestId: pr.id },
    );
    expect(r).toMatchObject({ ok: false, code: "invalid" });
  });

  it.each([
    ["fork", (pr: { fromFork?: boolean }) => (pr.fromFork = true)],
    ["unrelated label", (pr: { labels: string[] }) => (pr.labels = ["bug"])],
  ])("refuses to edit a %s change request", async (_n, mutate) => {
    const f = setup();
    await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: await blob(f), body: "수정", title: "T" });
    const pr = [...f.prs.values()][0];
    mutate(pr as never);
    const r = await editDocument(
      f.client,
      (await f.state())!,
      { path: FR, baseBlobSha: await blob(f, pr.headBranch), body: "x", title: "T", changeRequestId: pr.id },
    );
    expect(r).toMatchObject({ ok: false, code: "invalid" });
    expect(f.file(pr.headBranch, FR)).not.toContain("x\n");
  });

  describe("REQ author exception", () => {
    const REQ = "docs/requirements/REQ-001.md";
    const REQ_DOC = "---\ntype: requirement\ntitle: r\nx-pm-status: accepted\nx-pm-author: kim\n---\n\n본문\n";
    it("does not let the author edit a merged REQ", async () => {
      const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["developer"] }), [REQ]: REQ_DOC } });
      const blobSha = (await f.client.readFile(f.ref, "main", REQ))!.blobSha;
      const r = await editDocument(
        f.client,
        (await f.state())!,
        { path: REQ, baseBlobSha: blobSha, body: "x", title: "r" },
      );
      expect(r).toMatchObject({ ok: false, code: "forbidden" });
    });
    it("lets the author edit their own REQ while it is under review", async () => {
      const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["developer"] }) } });
      await createRequest(f.client, (await f.state())!, { title: "r", body: "본문" });
      const pr = [...f.prs.values()][0];
      const path = "docs/requirements/REQ-001-r.md";
      expect(parseDocument({ path, content: f.file(pr.headBranch, path)! })!.id).toBe("REQ-001");
      const blobSha = (await f.client.readFile(f.ref, pr.headBranch, path))!.blobSha;
      const r = await editDocument(
        f.client,
        (await f.state())!,
        { path, baseBlobSha: blobSha, body: "수정", title: "r", changeRequestId: pr.id },
      );
      expect(r.ok).toBe(true);
    });
  });
});

describe("editDocument delegated author", () => {
  afterEach(() => vi.unstubAllEnvs());
  const REQ = "docs/requests/REQ-001.md";
  const reqDoc = (author: string) => `---\ntype: request\ntitle: 요청\nx-pm-author: ${author}\n---\n\n본문\n`;

  it("judges ownership by the document actually edited (PR branch vs default branch)", async () => {
    vi.stubEnv("GITHUB_APP_ID", "123");
    const f = createFakeVcs(
      { permission: "read", files: { "docs/members.md": membersFile({ kim: ["client"] }), [REQ]: reqDoc("lee") } },
    );
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/req-001-abcd", head);
    await f.client.commitFiles(f.ref, "pm/req-001-abcd", {
      message: "m",
      files: [
        { path: REQ, content: reqDoc("kim"), baseBlobSha: (await f.client.readFile(f.ref, "main", REQ))!.blobSha },
      ],
    });
    const pr = await f.client.createChangeRequest(
      f.ref,
      { head: "pm/req-001-abcd", base: "main", title: "t", body: "", labels: ["pm:request"] },
    );
    const state = (await f.state())!;
    const own = await editDocument(
      f.client,
      state,
      {
        path: REQ,
        baseBlobSha: await f.client.readFile(f.ref, pr.headBranch, REQ).then((x) => x!.blobSha),
        body: "b",
        title: "t",
        changeRequestId: pr.id,
      },
      { serviceClient: async () => f.client },
    );
    expect(own.ok).toBe(true);
    const other = await editDocument(f.client, state, { path: REQ, baseBlobSha: "x", body: "b", title: "t" });
    expect(tr(other)).toMatchObject({ ok: false, code: "forbidden", message: "본인이 작성한 요청만 수정할 수 있습니다" });
  });
});

describe("editDocument lifecycle protection", () => {
  const RETIRED_DOC = FR_DOC.replace("x-pm-status: approved", "x-pm-status: approved\nstatus: deprecated");

  it("refuses a retired document without creating a branch", async () => {
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["manager"] }), [FR]: RETIRED_DOC } });
    const r = await editDocument(
      f.client,
      (await f.state())!,
      { path: FR, baseBlobSha: await blob(f), body: "x", title: "t" },
    );
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "이미 대체·폐기된 문서입니다" });
    expect(f.callsOf("createBranch")).toHaveLength(0);
  });

  it("refuses to edit the old document of an open lifecycle PR, directly or through that PR", async () => {
    const f = setup();
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.ensureLabels(s0.ref, ["pm:requirement"]);
    await f.client.createBranch(s0.ref, "pm/fr-001-x", head);
    await f.client.commitFiles(s0.ref, "pm/fr-001-x", {
      message: "pm: FR-001 폐기",
      files: [{ path: FR, content: RETIRED_DOC, baseBlobSha: await blob(f) }],
    });
    const pr = await f.client.createChangeRequest(s0.ref, {
      head: "pm/fr-001-x",
      base: "main",
      title: "[FR-001] 폐기",
      body: "",
      labels: ["pm:requirement"],
    });
    const state = (await f.state())!;
    const direct = await editDocument(f.client, state, { path: FR, baseBlobSha: await blob(f), body: "x", title: "t" });
    const viaPr = await editDocument(f.client, state, {
      path: FR,
      baseBlobSha: await blob(f, "pm/fr-001-x"),
      body: "x",
      title: "t",
      changeRequestId: pr.id,
    });
    for (const r of [direct, viaPr]) expect(r).toMatchObject(
      { ok: false, code: "invalid", message: LOCKED_MESSAGE(pr.id) },
    );
    expect(f.callsOf("createBranch")).toHaveLength(1);
  });
});
