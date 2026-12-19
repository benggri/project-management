import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import type { MemberEdit } from "@/lib/pm/members-write";
import { VcsAuthError, VcsForbiddenError, VcsProtectedError } from "@/lib/vcs";
import { editMembers, loadMembersEditor } from "@/lib/write/members";
import { CONFLICT_MESSAGE, INVALID_REQUEST_MESSAGE, MEMBERS_EDIT_REFUSED } from "@/lib/write/result";
import { createFakeVcs, membersFile } from "./fake-vcs";

const MEMBERS = membersFile({ kim: ["owner"], bob: ["developer"] });
const setup = (roles = ["owner"], extra: { permission?: "read" | "write" | "admin" } = {}) =>
  createFakeVcs({
    files: {
      "docs/members.md": membersFile({ kim: roles, bob: ["developer"] }),
    },
    ...extra,
  });
const blob = async (f: ReturnType<typeof setup>, b = "main") =>
  (await f.client.readFile(f.ref, b, "docs/members.md"))!.blobSha;
const edit: MemberEdit = { op: "update", login: "bob", roles: ["qa"], layers: [] };

describe("editMembers", () => {
  it("opens a pm:members PR on a new branch and leaves main untouched", async () => {
    const f = setup();
    const r = await editMembers(f.client, (await f.state())!, {
      baseBlobSha: await blob(f),
      edits: [{ ...edit, roles: ["qa"] }],
    });
    expect(r.ok).toBe(true);
    expect(f.prs.size).toBe(1);
    const pr = [...f.prs.values()][0];
    expect(pr.labels).toEqual(["pm:members"]);
    expect(pr.title).toBe("역할 변경");
    expect(pr.body).toContain("- bob:");
    expect(pr.headBranch).toMatch(/^pm\/members-/);
    expect(f.file("main", "docs/members.md")).toBe(MEMBERS);
    expect(f.file(pr.headBranch, "docs/members.md")).toContain("qa");
  });

  it("commits to the open pm:members PR branch instead of opening another", async () => {
    const f = setup();
    const state = (await f.state())!;
    await editMembers(f.client, state, {
      baseBlobSha: await blob(f),
      edits: [edit],
    });
    const pr = [...f.prs.values()][0];
    pr.author = "bob";
    const s2 = (await f.state())!;
    const r = await editMembers(f.client, s2, {
      baseBlobSha: await blob(f, pr.headBranch),
      edits: [{ op: "update", login: "bob", roles: ["manager"], layers: [] }],
    });
    expect(tr(r)).toMatchObject({
      ok: true,
      message: `열린 PR #${pr.id}에 커밋했습니다`,
    });
    expect(f.prs.size).toBe(1);
    expect(f.file(pr.headBranch, "docs/members.md")).toContain("manager");
  });

  it("returns conflict when branch blob moved", async () => {
    const f = setup();
    await editMembers(f.client, (await f.state())!, {
      baseBlobSha: await blob(f),
      edits: [edit],
    });
    const pr = [...f.prs.values()][0];
    const stale = await blob(f);
    const r = await editMembers(f.client, (await f.state())!, {
      baseBlobSha: stale,
      edits: [{ ...edit, roles: ["manager"] }],
    });
    expect(r).toMatchObject({
      ok: false,
      code: "conflict",
      message: CONFLICT_MESSAGE,
    });
    expect(f.file(pr.headBranch, "docs/members.md")).not.toContain("manager");
  });

  it("rejects removing the last owner", async () => {
    const f = setup();
    const r = await editMembers(f.client, (await f.state())!, {
      baseBlobSha: await blob(f),
      edits: [{ op: "remove", login: "kim" }],
    });
    expect(tr(r)).toMatchObject({
      ok: false,
      code: "invalid",
      message: "owner가 한 명 이상 있어야 합니다",
    });
    expect(f.prs.size).toBe(0);
  });

  it("discards the new branch and returns no PR link when the commit fails", async () => {
    const f = setup();
    f.failNext("commitFiles", new VcsProtectedError("protected"));
    const r = await editMembers(f.client, (await f.state())!, { baseBlobSha: await blob(f), edits: [edit] });
    expect(r.ok).toBe(false);
    expect(r.links).toEqual([]);
    expect([...f.branches.keys()]).toEqual(["main"]);
    expect(f.prs.size).toBe(0);
  });

  it("propagates VcsAuthError", async () => {
    const f = setup();
    f.failNext("commitFiles", new VcsAuthError("expired"));
    await expect(
      editMembers(f.client, (await f.state())!, { baseBlobSha: await blob(f), edits: [edit] }),
    ).rejects.toBeInstanceOf(VcsAuthError);
    expect([...f.branches.keys()]).toEqual(["main"]);
  });

  it("forbids a client", async () => {
    const f = setup(["client"]);
    const r = await editMembers(f.client, (await f.state())!, {
      baseBlobSha: await blob(f),
      edits: [edit],
    });
    expect(r).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("maps unparsable front-matter to an invalid result", async () => {
    const flow = "---\ntype: members\nx-pm-members: [{login: kim, roles: [owner]}]\n---\n";
    const f = createFakeVcs({ files: { "docs/members.md": flow } });
    f.client.listMembers = async () => [{ login: "bob", avatarUrl: "", permission: "write" }];
    const state = (await f.state())!;
    const r = await editMembers(
      f.client,
      { ...state, roles: ["owner"] },
      {
        baseBlobSha: await blob(f),
        edits: [{ op: "add", login: "bob", roles: ["qa"], layers: [] }],
      },
    );
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: tr(MEMBERS_EDIT_REFUSED("flow 형식 x-pm-members는 편집할 수 없습니다")) });
  });

  describe("server-side validation", () => {
    const collaborators = async (f: ReturnType<typeof setup>) => {
      f.client.listMembers = async () => [
        { login: "kim", avatarUrl: "", permission: "admin" },
        { login: "bob", avatarUrl: "", permission: "write" },
        { login: "zed", avatarUrl: "", permission: "write" },
      ];
    };
    const run = async (f: ReturnType<typeof setup>, edits: MemberEdit[]) =>
      editMembers(f.client, (await f.state())!, { baseBlobSha: await blob(f), edits });

    it("accepts adding a collaborator who is not on the roster", async () => {
      const f = setup();
      await collaborators(f);
      const r = await run(f, [{ op: "add", login: "zed", roles: ["qa"], layers: [] }]);
      expect(r.ok).toBe(true);
    });

    it("rejects adding a login that is not a collaborator", async () => {
      const f = setup();
      await collaborators(f);
      const r = await run(f, [{ op: "add", login: "mallory", roles: ["qa"], layers: [] }]);
      expect(r).toMatchObject({ ok: false, code: "invalid", message: INVALID_REQUEST_MESSAGE });
      expect(f.prs.size).toBe(0);
    });

    it("allows removing and re-adding the same login in one request", async () => {
      const f = setup();
      await collaborators(f);
      const r = await run(f, [
        { op: "remove", login: "bob" },
        { op: "add", login: "bob", roles: ["qa"], layers: [] },
      ]);
      expect(r.ok).toBe(true);
    });

    it("rejects adding a login already on the roster", async () => {
      const f = setup();
      await collaborators(f);
      const r = await run(f, [{ op: "add", login: "BOB", roles: ["qa"], layers: [] }]);
      expect(r).toMatchObject({ ok: false, code: "invalid", message: INVALID_REQUEST_MESSAGE });
    });

    it("rejects adds when collaborators cannot be listed", async () => {
      const f = setup();
      f.client.listMembers = async () => {
        throw new VcsForbiddenError("no");
      };
      const r = await run(f, [{ op: "add", login: "zed", roles: ["qa"], layers: [] }]);
      expect(r).toMatchObject({ ok: false, code: "invalid", message: INVALID_REQUEST_MESSAGE });
    });

    it("rejects layer values outside the known set", async () => {
      const f = setup();
      const r = await run(f, [{ op: "update", login: "bob", roles: ["developer"], layers: ["evil"] }]);
      expect(r).toMatchObject({ ok: false, code: "invalid", message: INVALID_REQUEST_MESSAGE });
      expect(f.prs.size).toBe(0);
    });

    it("allows layers that already exist in the file", async () => {
      const f = createFakeVcs({
        files: {
          "docs/members.md":
            "---\ntype: members\nx-pm-members:\n  - login: kim\n    roles: [owner]\n  - login: bob\n    roles: [developer]\n    layers: [mobile]\n---\n",
        },
      });
      const r = await run(f, [{ op: "update", login: "kim", roles: ["owner", "developer"], layers: ["mobile", "db"] }]);
      expect(r.ok).toBe(true);
    });
  });
});

describe("loadMembersEditor", () => {
  it("returns continuing PR and addable collaborators", async () => {
    const f = setup();
    f.client.listMembers = async () => [
      { login: "kim", avatarUrl: "", permission: "admin" },
      { login: "bob", avatarUrl: "", permission: "write" },
      { login: "zed", avatarUrl: "", permission: "write" },
      { login: "amy", avatarUrl: "", permission: "read" },
    ];
    await editMembers(f.client, (await f.state())!, {
      baseBlobSha: await blob(f),
      edits: [edit],
    });
    const pr = [...f.prs.values()][0];
    pr.author = "bob";
    const data = (await loadMembersEditor(f.client, (await f.state())!))!;
    expect(data.continuing).toEqual({ id: pr.id, url: pr.url, author: "bob" });
    expect(data.addable).toEqual(["amy", "zed"]);
    expect(data.rows.find((r) => r.login === "bob")).toMatchObject({
      roles: ["qa"],
      state: "active",
      permission: "write",
    });
    expect(data.layerChoices).toEqual(["frontend", "bff", "backend", "db", "infra"]);
    expect(data.baseBlobSha).toBe(await blob(f, pr.headBranch));
  });

  it("returns null without a members file", async () => {
    const f = createFakeVcs();
    expect(await loadMembersEditor(f.client, (await f.state())!)).toBeNull();
  });
});
