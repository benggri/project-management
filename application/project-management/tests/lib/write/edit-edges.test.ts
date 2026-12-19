import { describe, expect, it } from "vitest";
import { VcsAuthError, VcsForbiddenError } from "@/lib/vcs";
import { editDocument } from "@/lib/write/edit";
import { splitRequirement } from "@/lib/write/split";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001.md";
const FR_DOC = "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\n---\n\n본문\n";
const setup = () => createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["manager"] }), [FR]: FR_DOC } });
const base = async (f: ReturnType<typeof setup>) => (await f.client.readFile(f.ref, "main", FR))!.blobSha;

describe("editDocument edges", () => {
  it("rejects blank titles, unknown files and a vanished file", async () => {
    const f = setup();
    const s = (await f.state())!;
    const b = await base(f);
    expect(await editDocument(f.client, s, { path: FR, baseBlobSha: b, body: "x", title: " " })).toMatchObject({ code: "invalid" });
    const real = f.client.readFile;
    f.client.readFile = async (r, br, p) => (p === FR ? null : real(r, br, p));
    expect(await editDocument(f.client, s, { path: FR, baseBlobSha: b, body: "x", title: "t" })).toMatchObject({ code: "invalid" });
  });

  it("rejects a missing default branch head and writes no issue reference when absent", async () => {
    const f = setup();
    f.client.getBranchHead = async () => null;
    expect(await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: await base(f), body: "x", title: "t" })).toMatchObject({ code: "invalid" });
    const g = setup();
    await editDocument(g.client, (await g.state())!, { path: FR, baseBlobSha: await base(g), body: "x", title: "t" });
    expect([...g.prs.values()][0].body).toBe("");
  });

  it("rejects change requests that are closed, missing or lack the document", async () => {
    const f = setup();
    await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: await base(f), body: "x", title: "t" });
    const pr = [...f.prs.values()][0];
    const s = (await f.state())!;
    const input = { path: FR, baseBlobSha: "b", body: "x", title: "t" };
    expect(await editDocument(f.client, s, { ...input, changeRequestId: "999" })).toMatchObject({ code: "invalid" });
    const realGet = f.client.getChangeRequest;
    f.client.getChangeRequest = async (r, id) => ({ ...(await realGet(r, id))!, changedPaths: ["docs/other.md"] });
    expect(await editDocument(f.client, s, { ...input, changeRequestId: pr.id })).toMatchObject({ code: "invalid" });
    f.client.getChangeRequest = async () => {
      throw new VcsAuthError("expired");
    };
    await expect(editDocument(f.client, s, { ...input, changeRequestId: pr.id })).rejects.toBeInstanceOf(VcsAuthError);
  });
});

describe("splitRequirement edges", () => {
  const REQ = "docs/requirements/REQ-001-login.md";
  const reqDoc = "---\ntype: requirement\ntitle: 로그인\nx-pm-status: accepted\nx-pm-author: alice\n---\n\n요구\n";
  const mk = () => createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["manager"] }), [REQ]: reqDoc } });
  const item = { kind: "FR" as const, title: "카카오", body: "a" };

  it("rejects an invalid item up front, and a missing default branch head", async () => {
    const f = mk();
    const s = (await f.state())!;
    const bad = await splitRequirement(f.client, s, { reqPath: REQ, items: [{ kind: "FR", title: "", body: "a" }] });
    expect(bad.error).toMatchObject({ code: "invalid" });
    f.client.getBranchHead = async () => null;
    expect((await splitRequirement(f.client, s, { reqPath: REQ, items: [item] })).error).toMatchObject({ code: "invalid" });
    f.client.getBranchHead = async () => {
      throw new VcsForbiddenError("no");
    };
    expect((await splitRequirement(f.client, s, { reqPath: REQ, items: [item] })).error).toMatchObject({ code: "forbidden" });
  });

  it("reports a failed item with its title when the failure is unmapped", async () => {
    const f = mk();
    f.client.commitFiles = async () => {
      throw new Error("weird");
    };
    const out = await splitRequirement(f.client, (await f.state())!, { reqPath: REQ, items: [item] });
    expect(out.results[0].result).toMatchObject({ ok: false, code: "partial" });
  });
});
