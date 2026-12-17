import { describe, expect, it } from "vitest";
import { editDocument } from "@/lib/write/edit";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001.md";
const FR_DOC =
  "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\nx-pm-issue: https://github.com/o/r/issues/7\n---\n\n옛 본문\n";
const setup = (roles = ["manager"]) =>
  createFakeVcs({ files: { "docs/members.md": membersFile({ kim: roles }), [FR]: FR_DOC } });
const blob = async (f: ReturnType<typeof setup>, branch = "main") =>
  (await f.client.readFile(f.ref, branch, FR))!.blobSha;

describe("editDocument", () => {
  it("returns conflict", async () => {
    const f = setup();
    const r = await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: "stale", body: "x", title: "t" });
    expect(r).toMatchObject({
      ok: false,
      code: "conflict",
      message: "다른 사람이 먼저 수정했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.",
    });
  });

  it("on merged FR opens new change request and sets in-review", async () => {
    const f = setup();
    const r = await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: await blob(f), body: "새 본문", title: "새 제목" });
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
    const r = await editDocument(f.client, state, { path: FR, baseBlobSha: await blob(f, pr.headBranch), body: "둘째 수정", title: "T2", changeRequestId: pr.id });
    expect(r.ok).toBe(true);
    expect(f.prs.size).toBe(1);
    expect(f.file(pr.headBranch, FR)).toContain("둘째 수정");
  });

  it("forbids non-manager on FR", async () => {
    const f = setup(["client"]);
    const r = await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: await blob(f), body: "x", title: "t" });
    expect(r).toMatchObject({ ok: false, code: "forbidden", message: "manager 역할이 필요합니다" });
  });
});
