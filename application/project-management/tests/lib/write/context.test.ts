import { afterEach, describe, expect, it, vi } from "vitest";
import { permissionContext, type RepoState } from "@/lib/write/context";
import { createFakeVcs, membersFile } from "./fake-vcs";

describe("loadRepoState members", () => {
  it("ignores a members file that only exists in an open change request", async () => {
    const f = createFakeVcs({ files: { "docs/readme.md": "---\ntype: note\n---\n" } });
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/evil", head);
    await f.client.commitFiles(f.ref, "pm/evil", {
      message: "m",
      files: [{ path: "docs/members.md", content: membersFile({ kim: ["owner"] }), baseBlobSha: null }],
    });
    await f.client.createChangeRequest(f.ref, { head: "pm/evil", base: "main", title: "t", body: "", labels: ["pm:request"] });
    const state = (await f.state())!;
    expect(state.membersKnown).toBe(false);
    expect(state.roles).not.toContain("owner");
  });
});

describe("permissionContext", () => {
  afterEach(() => vi.unstubAllEnvs());
  const state = { roles: ["client"], repo: { permission: "read" }, membersKnown: true, viewer: { login: "Kim" } } as unknown as RepoState;
  it("sets isDocAuthor case-insensitively and serviceWriter from mode", () => {
    vi.stubEnv("GITHUB_APP_ID", "");
    expect(permissionContext(state, undefined, "kim")).toMatchObject({ isDocAuthor: true, serviceWriter: false, isAuthor: false });
    expect(permissionContext(state, "KIM", "lee")).toMatchObject({ isDocAuthor: false, isAuthor: true });
    vi.stubEnv("GITHUB_APP_ID", "123");
    expect(permissionContext(state, undefined, "KIM")).toMatchObject({ isDocAuthor: true, serviceWriter: true });
  });
});
