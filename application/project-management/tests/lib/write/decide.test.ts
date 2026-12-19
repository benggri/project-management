import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { parseDocument } from "@/lib/pm/okf";
import { restoreContent, retireContent } from "@/lib/pm/lifecycle";
import { bodyHash } from "@/lib/pm/okf-write";
import { VcsConflictError, VcsMergeConflictError, VcsProtectedError } from "@/lib/vcs";
import { decide } from "@/lib/write/decide";
import { MULTI_DOC_MESSAGE } from "@/lib/write/result";
import { createRequest } from "@/lib/write/requests";
import { createFakeVcs, membersFile, type FakeOptions, type FakeVcs } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001.md";
const FR_BODY = "# 로그인\n\n본문\n";
const FR_DOC =
  "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: in-review\n" +
  `verified:\n  - by: human:old\n    at: 2026-01-01T00:00:00+09:00\n---\n\n${FR_BODY}`;
const MERGE_PROTECTED = "승인했지만 브랜치 보호 때문에 병합하지 못했습니다. GitHub에서 병합하세요.";

const setup = (roles = ["owner"], opts: FakeOptions = {}, files: Record<string, string> = {}) =>
  createFakeVcs({ ...opts, files: { "docs/members.md": membersFile({ kim: roles }), ...files } });

async function openPr(f: FakeVcs, path: string, content: string, labels = ["pm:requirement"]) {
  const head = (await f.client.getBranchHead(f.ref, "main"))!;
  const branch = `pm/test-${f.prs.size}`;
  await f.client.createBranch(f.ref, branch, head);
  const existing = await f.client.readFile(f.ref, branch, path);
  await f.client.commitFiles(
    f.ref,
    branch,
    { message: "m", files: [{ path, content, baseBlobSha: existing?.blobSha ?? null }] },
  );
  return f.client.createChangeRequest(f.ref, { head: branch, base: "main", title: "[FR-001] 로그인", body: "", labels });
}

async function openReq(f: FakeVcs) {
  const r = await createRequest(f.client, (await f.state())!, { title: "Social login", body: "본문" });
  expect(r.ok).toBe(true);
  return (await f.client.getChangeRequest(f.ref, [...f.prs.keys()].at(-1)!))!;
}

const run = async (
  f: FakeVcs,
  cr: { id: string; headSha: string },
  verdict: Parameters<typeof decide>[2]["verdict"],
  comment?: string,
) =>
  decide(f.client, (await f.state())!, { changeRequestId: cr.id, expectedHeadSha: cr.headSha, verdict, comment });

const mainDoc = (f: FakeVcs, path: string) => parseDocument({ path, content: f.file("main", path)! })!;

describe("decide", () => {
  it("accept merges and comments", async () => {
    const f = setup();
    const cr = await openReq(f);
    const r = await run(f, cr, "accept", "좋아요");
    expect(r.ok).toBe(true);
    expect(f.prs.get(cr.id)!.state).toBe("merged");
    const doc = mainDoc(f, cr.changedPaths[0]);
    expect(doc.status).toBe("accepted");
    expect(doc.fields["x-pm-review"]).toMatchObject({ result: "accepted", by: "kim", comment: "좋아요" });
    expect(String((doc.fields["x-pm-review"] as { at: string }).at)).toMatch(/\+09:00$/);
    expect([...f.issues.values()][0].comments.join()).toContain("수락됨");
    expect([...f.issues.values()][0].state).toBe("open");
  });

  it("accept comments on the Issue in the writer's language", async () => {
    const f = setup();
    const cr = await openReq(f);
    const state = { ...(await f.state())!, locale: "en" as const };
    await decide(f.client, state, {
      changeRequestId: cr.id,
      expectedHeadSha: cr.headSha,
      verdict: "accept",
      comment: "good",
    });
    expect([...f.issues.values()][0].comments).toEqual(["Accepted\n\ngood"]);
  });

  it("accept commits the decision message in the writer's language", async () => {
    const f = setup();
    const cr = await openReq(f);
    const state = { ...(await f.state())!, locale: "en" as const };
    await decide(f.client, state, {
      changeRequestId: cr.id,
      expectedHeadSha: cr.headSha,
      verdict: "accept",
      comment: "good",
    });
    const messages = f.callsOf("commitFiles").map((c) => JSON.stringify(c.args));
    expect(messages.some((m) => /docs: \S+ Accept/.test(m))).toBe(true);
  });

  it("reject merges rejected and closes conversation not-planned", async () => {
    const f = setup();
    const cr = await openReq(f);
    expect(await run(f, cr, "reject")).toMatchObject({ ok: false, code: "invalid" });
    const r = await run(f, cr, "reject", "범위 밖");
    expect(r.ok).toBe(true);
    expect(mainDoc(f, cr.changedPaths[0]).status).toBe("rejected");
    const issue = [...f.issues.values()][0];
    expect(issue).toMatchObject({ state: "closed", closeReason: "not-planned" });
    expect(issue.comments.join()).toContain("범위 밖");
  });

  it("approve writes verified, review, body-hash, change-request url", async () => {
    const f = setup();
    const cr = await openPr(f, FR, FR_DOC);
    const r = await run(f, cr, "approve", "OK");
    expect(r.ok).toBe(true);
    const doc = mainDoc(f, FR);
    expect(doc.status).toBe("approved");
    expect(doc.fields["x-pm-change-request"]).toBe(cr.url);
    expect(doc.fields["x-pm-review"]).toMatchObject(
      { result: "approved", by: "kim", comment: "OK", "body-hash": bodyHash(doc.body) },
    );
    const verified = doc.fields["verified"] as { by: string }[];
    expect(verified.map((v) => v.by)).toEqual(["human:old", "human:kim"]);
  });

  it("request-changes keeps change request open", async () => {
    const f = setup();
    const cr = await openPr(f, FR, FR_DOC);
    const r = await run(f, cr, "request-changes", "보완 필요");
    expect(r.ok).toBe(true);
    const pr = f.prs.get(cr.id)!;
    expect(pr.state).toBe("open");
    expect(pr.reviews).toEqual([expect.objectContaining({ verdict: "comment", body: "보완 필요" })]);
    const doc = parseDocument({ path: FR, content: f.file(pr.headBranch, FR)! })!;
    expect(doc.status).toBe("changes-requested");
    expect(doc.fields["x-pm-review"]).toMatchObject({ result: "changes-requested" });
    expect(f.file("main", FR)).toBeUndefined();
  });

  it("rejects moved head", async () => {
    const f = setup();
    const cr = await openPr(f, FR, FR_DOC);
    const r = await decide(
      f.client,
      (await f.state())!,
      { changeRequestId: cr.id, expectedHeadSha: "old", verdict: "approve" },
    );
    expect(tr(r)).toMatchObject({ ok: false, code: "conflict", message: "다른 사람이 먼저 수정했습니다. 최신 내용을 불러온 뒤 다시 저장하세요." });
    expect(f.prs.get(cr.id)!.state).toBe("open");
  });

  it("rejects multi-document change requests", async () => {
    const f = setup();
    const cr = await openPr(f, FR, FR_DOC);
    const branch = f.prs.get(cr.id)!.headBranch;
    await f.client.commitFiles(
      f.ref,
      branch,
      { message: "m", files: [{ path: "docs/other.md", content: "---\ntype: task\n---\n", baseBlobSha: null }] },
    );
    const fresh = (await f.client.getChangeRequest(f.ref, cr.id))!;
    expect(tr(await run(f, fresh, "approve"))).toMatchObject(
      { ok: false, code: "invalid", message: "문서 1개짜리 PR만 앱에서 승인할 수 있습니다" },
    );
  });

  it("renumbers on collision before merge", async () => {
    const f = setup();
    const cr = await openReq(f); // REQ-001
    await f.client.commitFiles(f.ref, "main", {
      message: "m",
      files: [
        {
          path: "docs/requirements/REQ-001-other.md",
          content: "---\ntype: requirement\ntitle: o\nx-pm-status: draft\n---\n",
          baseBlobSha: null,
        },
      ],
    });
    const r = await run(f, cr, "accept");
    expect(r).toMatchObject({ ok: true });
    expect(tr(r.message)).toContain("번호가 REQ-001에서 REQ-002로 바뀌었습니다");
    expect(f.file("main", "docs/requirements/REQ-002-social-login.md")).toContain("x-pm-status: accepted");
    expect(f.file("main", "docs/requirements/REQ-001-social-login.md")).toBeUndefined();
    expect([...f.issues.values()][0].title).toBe("[REQ-002] Social login");
    expect(f.prs.get(cr.id)!.title).toBe("[REQ-002] Social login");
  });

  it("leaves approved when merge protected (author is viewer)", async () => {
    const f = setup(["owner"], { requireApproval: true });
    const cr = await openPr(f, FR, FR_DOC);
    const r = await run(f, cr, "approve");
    expect(tr(r)).toMatchObject({ ok: false, code: "protected", message: MERGE_PROTECTED, links: [{ url: cr.url }] });
    expect(f.callsOf("reviewChangeRequest")).toHaveLength(0);
    const pr = f.prs.get(cr.id)!;
    expect(pr.state).toBe("open");
    expect(parseDocument({ path: FR, content: f.file(pr.headBranch, FR)! })!.status).toBe("approved");
  });

  it("approves review then retries when author differs", async () => {
    const f = setup(["owner"], { requireApproval: true });
    const cr = await openPr(f, FR, FR_DOC);
    f.prs.get(cr.id)!.author = "someone";
    const r = await run(f, cr, "approve");
    expect(r.ok).toBe(true);
    expect(f.callsOf("reviewChangeRequest")).toHaveLength(1);
    expect(f.prs.get(cr.id)!.state).toBe("merged");
  });

  it("edit-PR reject closes without commit", async () => {
    const f = setup(["owner"], {}, { [FR]: FR_DOC });
    const cr = await openPr(f, FR, FR_DOC.replace("본문", "수정"));
    const before = f.callsOf("commitFiles").length;
    expect(await run(f, cr, "request-changes")).toMatchObject({ ok: false, code: "invalid" });
    const r = await run(f, cr, "request-changes", "되돌리세요");
    expect(r.ok).toBe(true);
    expect(f.callsOf("commitFiles")).toHaveLength(before);
    expect(f.prs.get(cr.id)!.state).toBe("closed");
    expect(f.prs.get(cr.id)!.reviews[0].body).toBe("되돌리세요");
    expect(f.file("main", FR)).toBe(FR_DOC);
  });

  it("edit-PR approve keeps doc and merges with review", async () => {
    const f = setup(["owner"], {}, { [FR]: FR_DOC });
    const cr = await openPr(f, FR, FR_DOC.replace("본문", "수정"));
    expect((await run(f, cr, "approve")).ok).toBe(true);
    const doc = mainDoc(f, FR);
    expect(doc.body).toContain("수정");
    expect(doc.fields["x-pm-review"]).toMatchObject({ result: "approved" });
    expect(doc.fields["verified"] as unknown[]).toHaveLength(2);
  });

  it("forbids client", async () => {
    const f = setup(["client"]);
    const cr = await openReq(f);
    const r = await run(f, cr, "accept");
    expect(tr(r)).toMatchObject({ ok: false, code: "forbidden", message: "owner 역할이 필요합니다" });
    expect(f.prs.get(cr.id)!.state).toBe("open");
  });

  it("rejects verdict that does not match document type", async () => {
    const f = setup();
    const cr = await openReq(f);
    expect(await run(f, cr, "approve")).toMatchObject({ ok: false, code: "invalid" });
  });

  it("renumbers a same-path REQ created concurrently instead of treating it as an edit PR", async () => {
    const f = setup();
    const stale = (await f.state())!;
    const input = { title: "로그인", body: "본문" };
    await createRequest(f.client, stale, input);
    await createRequest(f.client, stale, input);
    const [first, second] = [...f.prs.values()];
    expect(first.title).toBe(second.title);
    const crOf = async (id: string) => (await f.client.getChangeRequest(f.ref, id))!;
    expect((await run(f, await crOf(first.id), "accept")).ok).toBe(true);
    const r = await run(f, await crOf(second.id), "reject", "중복");
    expect(r).toMatchObject({ ok: true });
    expect(tr(r.message)).toContain("번호가 REQ-001에서 REQ-002로 바뀌었습니다");
    expect(f.prs.get(second.id)!.state).toBe("merged");
    expect(mainDoc(f, "docs/requirements/REQ-001.md").status).toBe("accepted");
    expect(mainDoc(f, "docs/requirements/REQ-002.md").status).toBe("rejected");
    expect([...f.issues.values()][1].body).toContain("문서: docs/requirements/REQ-002.md");
  });

  it.each([
    ["fork", (f: FakeVcs, id: string) => void (f.prs.get(id)!.fromFork = true)],
    ["non-default base", (f: FakeVcs, id: string) => void (f.prs.get(id)!.baseBranch = "dev")],
    ["unrelated label", (f: FakeVcs, id: string) => void (f.prs.get(id)!.labels = ["bug"])],
  ])("refuses to decide a %s change request", async (_n, mutate) => {
    const f = setup();
    const cr = await openReq(f);
    mutate(f, cr.id);
    expect(await run(f, (await f.client.getChangeRequest(f.ref, cr.id))!, "accept")).toMatchObject(
      { ok: false, code: "invalid" },
    );
    expect(f.callsOf("mergeChangeRequest")).toHaveLength(0);
  });

  it("reject on a protected branch gets a reject-specific message and still updates the Issue", async () => {
    const f = setup(["owner"], { requireApproval: true });
    const cr = await openReq(f);
    const r = await run(f, cr, "reject", "범위 밖");
    expect(r).toMatchObject({ ok: false, code: "protected", links: [{ url: cr.url }] });
    expect(tr(r.message)).toContain("반려했지만");
    expect(r.message).not.toContain("승인했지만");
    const issue = [...f.issues.values()][0];
    expect(issue.state).toBe("closed");
    expect(issue.closeReason).toBe("not-planned");
    expect(issue.comments.at(-1)).toContain("반려됨");
  });

  it("keeps the renumber note when the merge is protected", async () => {
    const f = setup(["owner"], { requireApproval: true });
    const cr = await openReq(f);
    await f.client.commitFiles(f.ref, "main", {
      message: "m",
      files: [
        {
          path: "docs/requirements/REQ-001-other.md",
          content: "---\ntype: requirement\ntitle: o\nx-pm-status: draft\n---\n",
          baseBlobSha: null,
        },
      ],
    });
    const r = await run(f, cr, "accept");
    expect(r).toMatchObject({ ok: false, code: "protected" });
    expect(tr(r.message)).toContain("번호가 REQ-001에서 REQ-002로 바뀌었습니다");
  });

  it("accept on a protected branch still comments on the Issue", async () => {
    const f = setup(["owner"], { requireApproval: true });
    const cr = await openReq(f);
    const r = await run(f, cr, "accept");
    expect(tr(r)).toMatchObject({ ok: false, code: "protected", message: MERGE_PROTECTED });
    expect([...f.issues.values()][0].comments.at(-1)).toContain("수락됨");
  });

  it("does not post a request-changes review when the status commit conflicts", async () => {
    const f = setup(["owner"]);
    const cr = await openPr(f, FR, FR_DOC);
    f.prs.get(cr.id)!.author = "someone";
    f.failNext("commitFiles", new VcsConflictError("head moved"));
    const r = await run(f, cr, "request-changes", "고치세요");
    expect(r).toMatchObject({ ok: false, code: "conflict" });
    expect(f.callsOf("reviewChangeRequest")).toHaveLength(0);
  });

  it("returns merge-conflict when the merge reports conflicts", async () => {
    const f = setup();
    const cr = await openReq(f);
    f.failNext("mergeChangeRequest", new VcsMergeConflictError("conflict"));
    expect(tr(await run(f, cr, "accept"))).toMatchObject({
      ok: false,
      code: "merge-conflict",
      message: "기본 브랜치와 충돌합니다. GitHub에서 해결하세요.",
    });
  });

  it("returns protected when the merge is still blocked after the app review", async () => {
    const f = setup(["owner"]);
    const cr = await openPr(f, FR, FR_DOC);
    f.prs.get(cr.id)!.author = "someone";
    f.failNext("mergeChangeRequest", new VcsProtectedError("blocked"));
    f.failNext("mergeChangeRequest", new VcsProtectedError("blocked"));
    const r = await run(f, cr, "approve");
    expect(tr(r)).toMatchObject({ ok: false, code: "protected", message: MERGE_PROTECTED });
    expect(f.callsOf("reviewChangeRequest")).toHaveLength(1);
  });
});

describe("decide lifecycle change requests", () => {
  const FR2 = "docs/requirements/functional/FR-002-new.md";
  const LINK2 = "/requirements/functional/FR-002-new.md";
  const REQ1 = "docs/requirements/REQ-001.md";
  const REQ2 = "docs/requirements/REQ-002.md";
  const REQ_DOC = "---\ntype: requirement\ntitle: 옛 요청\nx-pm-status: accepted\n---\n\n본문\n";
  const NEW_FR = "---\ntype: functional-requirement\ntitle: 새 로그인\nx-pm-status: in-review\n---\n\n새 본문\n";
  const NEW_REQ = "---\ntype: requirement\ntitle: 새 요청\nx-pm-status: draft\n---\n\n새 본문\n";

  async function openMulti(
    f: FakeVcs,
    files: { path: string; content: string }[],
    labels: string[],
    title = "lifecycle",
  ) {
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    const branch = `pm/lc-${f.prs.size}`;
    await f.client.createBranch(f.ref, branch, head);
    const withBase = await Promise.all(
      files.map(
        async (x) => ({ ...x, baseBlobSha: (await f.client.readFile(f.ref, branch, x.path))?.blobSha ?? null }),
      ),
    );
    await f.client.commitFiles(f.ref, branch, { message: "m", files: withBase });
    return f.client.createChangeRequest(f.ref, { head: branch, base: "main", title, body: "", labels });
  }
  const supersedeNewFr = (f: FakeVcs) =>
    openMulti(
      f,
      [{ path: FR2, content: NEW_FR }, { path: FR, content: retireContent(FR_DOC, LINK2) }],
      ["pm:requirement"],
    );
  const mainFiles = { [FR]: FR_DOC, [REQ1]: REQ_DOC };

  it("approve supersede-new FR merges with review on new doc only", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await supersedeNewFr(f);
    const r = await run(f, cr, "approve", "OK");
    expect(r).toMatchObject({ ok: true });
    expect(f.prs.get(cr.id)!.state).toBe("merged");
    expect(mainDoc(f, FR2).fields["x-pm-review"]).toMatchObject({ result: "approved", by: "kim" });
    const old = mainDoc(f, FR);
    expect(old.fields.status).toBe("deprecated");
    expect(old.fields["x-pm-review"]).toBeUndefined();
  });

  it("REQ reject on supersede-new closes without merge", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await openMulti(
      f,
      [{ path: REQ2, content: NEW_REQ }, { path: REQ1, content: retireContent(REQ_DOC, "/requirements/REQ-002.md") }],
      ["pm:request"],
    );
    const before = f.callsOf("commitFiles").length;
    expect(await run(f, cr, "reject")).toMatchObject({ ok: false, code: "invalid" });
    expect(await run(f, cr, "reject", "범위 밖")).toMatchObject({ ok: true });
    expect(f.prs.get(cr.id)!.state).toBe("closed");
    expect(f.callsOf("commitFiles")).toHaveLength(before);
    expect(f.file("main", REQ2)).toBeUndefined();
  });

  it("request-changes keeps PR open", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await supersedeNewFr(f);
    expect(await run(f, cr, "request-changes", "보완")).toMatchObject({ ok: true });
    expect(f.prs.get(cr.id)!.state).toBe("open");
  });

  it("close closes lifecycle PR and requires comment", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await supersedeNewFr(f);
    expect(tr(await run(f, cr, "close"))).toMatchObject({ ok: false, code: "invalid", message: "의견을 입력하세요" });
    const r = await run(f, cr, "close", "필요 없음");
    expect(tr(r)).toMatchObject({ ok: true, message: "FR-002 변경 요청을 닫았습니다" });
    expect(f.prs.get(cr.id)!.state).toBe("closed");
    expect(f.prs.get(cr.id)!.reviews[0].body).toBe("필요 없음");
  });

  it("close on non-lifecycle PR is refused", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await openPr(f, FR, FR_DOC.replace("본문", "수정"));
    expect(tr(await run(f, cr, "close", "x"))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "문서 유형에 맞지 않는 결정입니다",
    });
    expect(f.prs.get(cr.id)!.state).toBe("open");
  });

  it("renumber also rewrites old superseded_by", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await supersedeNewFr(f);
    await f.client.commitFiles(f.ref, "main", {
      message: "m",
      files: [{ path: "docs/requirements/functional/FR-002-other.md", content: NEW_FR, baseBlobSha: null }],
    });
    const fresh = (await f.client.getChangeRequest(f.ref, cr.id))!;
    expect(await run(f, fresh, "approve")).toMatchObject({ ok: true });
    expect(f.prs.get(cr.id)!.state).toBe("merged");
    expect(mainDoc(f, FR).fields.superseded_by).toBe("/requirements/functional/FR-003.md");
    expect(f.file("main", FR2)).toBeUndefined();
  });

  it("one-doc retire accept merges without commit", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await openMulti(f, [{ path: REQ1, content: retireContent(REQ_DOC, null) }], ["pm:request"]);
    const before = f.callsOf("commitFiles").length;
    expect(await run(f, cr, "accept")).toMatchObject({ ok: true });
    expect(f.callsOf("commitFiles")).toHaveLength(before);
    expect(f.prs.get(cr.id)!.state).toBe("merged");
    expect(mainDoc(f, REQ1).fields.status).toBe("deprecated");
  });

  it("one-doc retire request-changes closes with review", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await openMulti(f, [{ path: FR, content: retireContent(FR_DOC, null) }], ["pm:requirement"]);
    expect(await run(f, cr, "request-changes", "안 됨")).toMatchObject({ ok: true });
    expect(f.prs.get(cr.id)!.state).toBe("closed");
  });

  it("revalidation failure (old already retired on main) does not merge", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await openMulti(f, [{ path: REQ1, content: retireContent(REQ_DOC, null) }], ["pm:request"]);
    const cur = await f.client.readFile(f.ref, "main", REQ1);
    await f.client.commitFiles(f.ref, "main", {
      message: "m",
      files: [{ path: REQ1, content: retireContent(REQ_DOC, "/requirements/REQ-009.md"), baseBlobSha: cur!.blobSha }],
    });
    const before = f.callsOf("commitFiles").length;
    const fresh = (await f.client.getChangeRequest(f.ref, cr.id))!;
    expect(tr(await run(f, fresh, "accept"))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "대체 대상이 바뀌었습니다: 옛 문서가 이미 폐기됐습니다. 이 변경 요청을 닫고 다시 만드세요",
    });
    expect(f.callsOf("commitFiles")).toHaveLength(before);
    expect(f.prs.get(cr.id)!.state).toBe("open");
  });

  it("rejects a target that another open PR already supersedes", async () => {
    const FR3 = "docs/requirements/functional/FR-003.md";
    const f = setup(["owner"], {}, { ...mainFiles, [FR3]: FR_DOC.replace("로그인", "다른") });
    await openMulti(
      f,
      [{ path: FR3, content: retireContent(FR_DOC.replace("로그인", "다른"), "/requirements/functional/FR-009.md") }],
      ["pm:requirement"],
    );
    const cr = await openMulti(
      f,
      [{ path: FR, content: retireContent(FR_DOC, "/requirements/functional/FR-003.md") }],
      ["pm:requirement"],
    );
    const before = f.callsOf("commitFiles").length;
    expect(tr(await run(f, cr, "approve"))).toMatchObject({
      ok: false,
      message: "대체 대상이 바뀌었습니다: 대체 문서가 폐기됐습니다. 이 변경 요청을 닫고 다시 만드세요",
    });
    expect(f.callsOf("commitFiles")).toHaveLength(before);
  });

  it("rejects a supersede that would close a cycle with another open PR's pending supersede", async () => {
    const FR3 = "docs/requirements/functional/FR-003.md";
    const FR3_DOC = FR_DOC.replace("로그인", "다른");
    const f = setup(["owner"], {}, { ...mainFiles, [FR3]: FR3_DOC });
    await openMulti(
      f,
      [{ path: FR3, content: retireContent(FR3_DOC, "/requirements/functional/FR-001.md") }],
      ["pm:requirement"],
    );
    const cr = await openMulti(
      f,
      [{ path: FR, content: retireContent(FR_DOC, "/requirements/functional/FR-003.md") }],
      ["pm:requirement"],
    );
    const before = f.callsOf("commitFiles").length;
    expect(tr(await run(f, cr, "approve"))).toMatchObject({
      ok: false,
      message: "대체 대상이 바뀌었습니다: 대체 순환이 생깁니다. 이 변경 요청을 닫고 다시 만드세요",
    });
    expect(f.callsOf("commitFiles")).toHaveLength(before);
    expect(f.prs.get(cr.id)!.state).toBe("open");
  });

  it("refuses a plain-edit merge when the old doc changed on main and the PR is no longer a lifecycle PR", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const cr = await openMulti(f, [{ path: FR, content: retireContent(FR_DOC, null) }], ["pm:requirement"]);
    const cur = await f.client.readFile(f.ref, "main", FR);
    await f.client.commitFiles(f.ref, "main", {
      message: "outside edit",
      files: [{ path: FR, content: FR_DOC.replace("본문", "밖에서 고침"), baseBlobSha: cur!.blobSha }],
    });
    const before = f.callsOf("commitFiles").length;
    const fresh = (await f.client.getChangeRequest(f.ref, cr.id))!;
    expect(await run(f, fresh, "approve")).toMatchObject({ ok: false, code: "invalid", message: MULTI_DOC_MESSAGE });
    expect(f.callsOf("commitFiles")).toHaveLength(before);
    expect(f.prs.get(cr.id)!.state).toBe("open");
  });

  it("restore race returns TARGET_CHANGED", async () => {
    const f = setup(["owner"], {}, mainFiles);
    const retiredDoc = retireContent(FR_DOC, null);
    const cur = await f.client.readFile(f.ref, "main", FR);
    await f.client.commitFiles(f.ref, "main", {
      message: "retire",
      files: [{ path: FR, content: retiredDoc, baseBlobSha: cur!.blobSha }],
    });
    const restored = [{ path: FR, content: restoreContent(retiredDoc) }];
    const cr = await openMulti(f, restored, ["pm:requirement"], "[FR-001] 되살리기");
    const now = await f.client.readFile(f.ref, "main", FR);
    await f.client.commitFiles(f.ref, "main", {
      message: "restore elsewhere",
      files: [{ path: FR, content: restoreContent(retiredDoc), baseBlobSha: now!.blobSha }],
    });
    const before = f.callsOf("commitFiles").length;
    const fresh = (await f.client.getChangeRequest(f.ref, cr.id))!;
    expect(tr(await run(f, fresh, "approve"))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "대체 대상이 바뀌었습니다: 옛 문서가 폐기 상태가 아닙니다. 이 변경 요청을 닫고 다시 만드세요",
    });
    expect(f.callsOf("commitFiles")).toHaveLength(before);
    expect(f.prs.get(cr.id)!.state).toBe("open");
  });
});
