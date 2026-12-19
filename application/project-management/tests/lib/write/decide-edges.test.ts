import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { VcsAuthError, VcsForbiddenError } from "@/lib/vcs";
import { decide } from "@/lib/write/decide";
import { createRequest } from "@/lib/write/requests";
import { createFakeVcs, membersFile, type FakeVcs } from "./fake-vcs";

const setup = (roles = ["owner"], opts = {}) => createFakeVcs({ ...opts, files: { "docs/members.md": membersFile({ kim: roles }) } });

async function openPr(f: FakeVcs, files: Record<string, string>, labels = ["pm:requirement"], title = "[FR-001] t") {
  const head = (await f.client.getBranchHead(f.ref, "main"))!;
  const branch = `pm/edge-${f.prs.size}`;
  await f.client.createBranch(f.ref, branch, head);
  const withBase = await Promise.all(
    Object.entries(files).map(async ([path, content]) => ({ path, content, baseBlobSha: (await f.client.readFile(f.ref, branch, path))?.blobSha ?? null })),
  );
  await f.client.commitFiles(f.ref, branch, { message: "m", files: withBase });
  return f.client.createChangeRequest(f.ref, { head: branch, base: "main", title, body: "", labels });
}

const run = async (f: FakeVcs, cr: { id: string; headSha: string }, verdict: Parameters<typeof decide>[2]["verdict"], comment?: string) =>
  decide(f.client, (await f.state())!, { changeRequestId: cr.id, expectedHeadSha: cr.headSha, verdict, comment });

const FR_DOC = "---\ntype: functional-requirement\ntitle: t\nx-pm-status: in-review\n---\n\n본문\n";

async function openReq(f: FakeVcs) {
  await createRequest(f.client, (await f.state())!, { title: "Social", body: "본문" });
  return (await f.client.getChangeRequest(f.ref, [...f.prs.keys()].at(-1)!))!;
}

describe("decide edge cases", () => {
  it("refuses a missing or closed change request", async () => {
    const f = setup();
    expect(await run(f, { id: "999", headSha: "x" }, "accept")).toMatchObject({ ok: false, code: "invalid" });
    const cr = await openReq(f);
    f.prs.get(cr.id)!.state = "closed";
    expect(await run(f, cr, "accept")).toMatchObject({ ok: false, code: "invalid" });
  });

  it("refuses a PR that changes no document, and one that changes a non-requirement document", async () => {
    const f = setup();
    const none = await openPr(f, { "README.md": "x" });
    expect(await run(f, none, "approve")).toMatchObject({ ok: false, code: "invalid" });
    const other = await openPr(f, { "docs/notes/n.md": "---\ntype: task\ntitle: n\n---\n" });
    expect(await run(f, other, "approve")).toMatchObject({ ok: false, code: "invalid" });
  });

  it("refuses when the document cannot be parsed or read at head", async () => {
    const f = setup();
    const cr = await openPr(f, { "docs/requirements/functional/FR-001.md": FR_DOC });
    const pr = f.prs.get(cr.id)!;
    const real = f.client.readFile.bind(f.client);
    f.client.readFile = async (ref, branch, path) => (branch === pr.headBranch ? null : real(ref, branch, path));
    expect(await run(f, cr, "approve")).toMatchObject({ ok: false, code: "invalid" });
  });

  it("rethrows an auth failure while reporting to the Issue, but only notes other failures", async () => {
    const f = setup();
    const cr = await openReq(f);
    f.client.commentConversation = async () => {
      throw new VcsAuthError("expired");
    };
    await expect(run(f, cr, "accept")).rejects.toBeInstanceOf(VcsAuthError);

    const g = setup();
    const cr2 = await openReq(g);
    g.client.commentConversation = async () => {
      throw new VcsForbiddenError("nope");
    };
    const r = await run(g, cr2, "accept");
    expect(r.ok).toBe(true);
    expect(tr(r).message).toBe("REQ-001 문서를 수락하고 병합했습니다. (Issue 갱신은 실패했습니다)");
  });

  it("posts a plain acceptance comment when no comment was given", async () => {
    const f = setup();
    const cr = await openReq(f);
    await run(f, cr, "accept");
    expect([...f.issues.values()][0].comments).toEqual(["수락됨"]);
  });

  it("uses a comment review when the author closes their own request", async () => {
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["owner"] }), "docs/requirements/functional/FR-001.md": FR_DOC } });
    const cr = await openPr(f, { "docs/requirements/functional/FR-001.md": FR_DOC.replace("본문", "수정") }, ["pm:requirement"]);
    await run(f, cr, "request-changes", "x");
    expect(f.prs.get(cr.id)!.reviews[0].verdict).toBe("comment");
  });

  it("renumbers a non-REQ document", async () => {
    const f = setup();
    const cr = await openPr(f, { "docs/requirements/functional/FR-001.md": FR_DOC });
    await f.client.commitFiles(f.ref, "main", {
      message: "m",
      files: [{ path: "docs/requirements/functional/FR-001-x.md", content: FR_DOC, baseBlobSha: null }],
    });
    const r = await run(f, cr, "approve");
    expect(r.ok).toBe(true);
    expect(f.file("main", "docs/requirements/functional/FR-002-t.md")).toContain("approved");
  });

  it("renumbers a REQ whose Issue records who requested it", async () => {
    const f = setup();
    const cr = await openReq(f);
    const pr = f.prs.get(cr.id)!;
    const path = cr.changedPaths[0];
    const file = (await f.client.readFile(f.ref, pr.headBranch, path))!;
    await f.client.commitFiles(f.ref, pr.headBranch, {
      message: "m",
      files: [{ path, content: file.content.replace("---\n", "---\nx-pm-requested-by: Lee\n"), baseBlobSha: file.blobSha }],
    });
    await f.client.commitFiles(f.ref, "main", {
      message: "m",
      files: [{ path: "docs/requirements/REQ-001-other.md", content: "---\ntype: requirement\ntitle: o\nx-pm-status: draft\n---\n", baseBlobSha: null }],
    });
    const fresh = (await f.client.getChangeRequest(f.ref, cr.id))!;
    expect((await run(f, fresh, "accept")).ok).toBe(true);
    expect([...f.issues.values()][0].body).toContain("Lee");
  });
});
