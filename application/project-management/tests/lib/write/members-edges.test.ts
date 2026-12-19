import { describe, expect, it } from "vitest";
import type { MemberEdit } from "@/lib/pm/members-write";
import { VcsAuthError, VcsChangeRequestPartialError, VcsForbiddenError } from "@/lib/vcs";
import { editMembers, loadMembersEditor } from "@/lib/write/members";
import { createFakeVcs, membersFile, type FakeVcs } from "./fake-vcs";

const setup = (members: Record<string, string[]> = { kim: ["owner"], bob: ["developer"] }) =>
  createFakeVcs({ files: { "docs/members.md": membersFile(members) } });
const blob = async (f: FakeVcs) => (await f.client.readFile(f.ref, "main", "docs/members.md"))!.blobSha;
const run = async (f: FakeVcs, edits: MemberEdit[], baseBlobSha?: string) =>
  editMembers(f.client, (await f.state())!, { baseBlobSha: baseBlobSha ?? (await blob(f)), edits });
const upd = (login: string, roles: string[], layers: string[] = []): MemberEdit => ({ op: "update", login, roles: roles as never, layers });

describe("editMembers edges", () => {
  it("conflicts when the members file is gone or has a different blob", async () => {
    const f = setup();
    expect(await run(f, [upd("bob", ["qa"])], "stale")).toMatchObject({ ok: false, code: "conflict" });
  });

  it("refuses adds of non-collaborators, duplicates and unknown layers", async () => {
    const f = setup();
    expect(await run(f, [{ op: "add", login: "ghost", roles: ["qa"], layers: [] }])).toMatchObject({ code: "invalid" });
    const g = setup();
    g.client.listMembers = async () => [{ login: "zed", avatarUrl: "", permission: "write" as const }];
    expect(await run(g, [{ op: "add", login: "zed", roles: ["qa"], layers: [] }, { op: "add", login: "zed", roles: ["qa"], layers: [] }])).toMatchObject({ code: "invalid" });
    expect(await run(g, [upd("bob", ["qa"], ["made-up-layer"])])).toMatchObject({ code: "invalid" });
  });

  it("allows adding a collaborator after removing one, and treats forbidden collaborator listing as none", async () => {
    const f = setup();
    f.client.listMembers = async () => [{ login: "zed", avatarUrl: "", permission: "write" as const }];
    expect(await run(f, [{ op: "remove", login: "bob" }, { op: "add", login: "zed", roles: ["qa"], layers: [] }])).toMatchObject({ ok: true });
    const g = setup();
    g.client.listMembers = async () => {
      throw new VcsForbiddenError("no");
    };
    expect(await run(g, [{ op: "add", login: "zed", roles: ["qa"], layers: [] }])).toMatchObject({ code: "invalid" });
  });

  it("refuses an unparsable front matter and a result that fails validation", async () => {
    const f = setup();
    const real = f.client.readFile.bind(f.client);
    f.client.readFile = async (ref, b, p) => {
      const file = await real(ref, b, p);
      return file ? { ...file, content: file.content.replace("x-pm-members:", "x-pm-members: [") } : file;
    };
    expect(await run(f, [upd("bob", ["qa"])])).toMatchObject({ code: "invalid" });
    const g = setup();
    expect(await run(g, [upd("bob", ["qa"]), { op: "remove", login: "kim" }])).toMatchObject({ code: "invalid" });
  });

  it("refuses when the default branch has no head", async () => {
    const f = setup();
    f.client.getBranchHead = async () => null;
    expect(await run(f, [upd("bob", ["qa"])])).toMatchObject({ code: "invalid" });
  });

  it("reports a partial failure with the PR link, and rethrows auth errors after discarding the branch", async () => {
    const f = setup();
    f.client.createChangeRequest = async () => {
      throw new VcsChangeRequestPartialError("partial", { id: "1", url: "https://x/pr/1" } as never);
    };
    const r = await run(f, [upd("bob", ["qa"])]);
    expect(r).toMatchObject({ ok: false, code: "partial" });
    expect(r.links.map((l) => l.url)).toContain("https://x/pr/1");
    const g = setup();
    g.client.createChangeRequest = async () => {
      throw new VcsAuthError("expired");
    };
    await expect(run(g, [upd("bob", ["qa"])])).rejects.toBeInstanceOf(VcsAuthError);
    const h = setup();
    h.client.createChangeRequest = async () => {
      throw new Error("boom");
    };
    expect(await run(h, [upd("bob", ["qa"])])).toMatchObject({ code: "partial" });
  });
});

describe("loadMembersEditor edges", () => {
  it("handles missing members file, forbidden collaborator listing and extra layers", async () => {
    const f = createFakeVcs({ files: { "docs/readme.md": "x" } });
    expect(await loadMembersEditor(f.client, (await f.state())!)).toBeNull();
    const g = setup({ kim: ["owner"] });
    const real = g.client.readFile.bind(g.client);
    g.client.readFile = async (ref, b, p) => {
      const file = await real(ref, b, p);
      return file ? { ...file, content: file.content.replace("roles: [owner]", "roles: [owner]\n    layers: [mobile-x]") } : file;
    };
    g.client.listMembers = async () => {
      throw new VcsForbiddenError("no");
    };
    const data = await loadMembersEditor(g.client, (await g.state())!);
    expect(data!.addable).toEqual([]);
    expect(data!.rows[0]).toMatchObject({ state: null, permission: null });
    expect(data!.layerChoices).toContain("mobile-x");
    g.client.listMembers = async () => {
      throw new Error("boom");
    };
    await expect(loadMembersEditor(g.client, (await g.state())!)).rejects.toThrow("boom");
  });
});
