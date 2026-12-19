import { describe, expect, it } from "vitest";
import { VcsAuthError, VcsConflictError, VcsForbiddenError } from "@/lib/vcs";
import { loadRepoState, discardBranch, issueIdOf, validateTitleBody } from "@/lib/write/context";
import { loadCandidatePool } from "@/lib/write/assignment";
import { commitOrPropose } from "@/lib/write/direct";
import { createFakeVcs, membersFile } from "./fake-vcs";

const files = { "docs/members.md": membersFile({ kim: ["owner"] }) };
const change = { path: "docs/a.md", content: "---\ntype: task\n---\n", baseBlobSha: null };

describe("commitOrPropose refusals", () => {
  it("refuses without write access and with an empty change", async () => {
    const f = createFakeVcs({ files, permission: "read" });
    expect(await commitOrPropose(f.client, (await f.state())!, { message: "m", files: [change], title: "t" })).toMatchObject({ code: "forbidden" });
    const g = createFakeVcs({ files });
    const s = (await g.state())!;
    expect(await commitOrPropose(g.client, s, { message: " ", files: [change], title: "t" })).toMatchObject({ code: "invalid" });
    expect(await commitOrPropose(g.client, s, { message: "m", files: [change], title: "" })).toMatchObject({ code: "invalid" });
    expect(await commitOrPropose(g.client, s, { message: "m", files: [], title: "t" })).toMatchObject({ code: "invalid" });
  });

  it("maps errors while continuing a PR or committing directly, and when the head or PR fails", async () => {
    const f = createFakeVcs({ files });
    f.client.commitFiles = async () => {
      throw new VcsConflictError("x");
    };
    expect(await commitOrPropose(f.client, (await f.state())!, { message: "m", files: [change], title: "t" })).toMatchObject({ code: "conflict" });

    const g = createFakeVcs({ files, protectCommits: true });
    g.client.getBranchHead = async () => null;
    expect(await commitOrPropose(g.client, (await g.state())!, { message: "m", files: [change], title: "t" })).toMatchObject({ code: "invalid" });

    const h = createFakeVcs({ files, protectCommits: true });
    h.client.createChangeRequest = async () => {
      throw new VcsForbiddenError("no");
    };
    expect(await commitOrPropose(h.client, (await h.state())!, { message: "m", files: [change], title: "t" })).toMatchObject({ code: "forbidden" });
  });

  it("maps errors while continuing an open direct PR", async () => {
    const f = createFakeVcs({ files, protectCommits: true });
    await commitOrPropose(f.client, (await f.state())!, { message: "m", files: [change], title: "t" });
    f.client.commitFiles = async () => {
      throw new VcsConflictError("moved");
    };
    expect(await commitOrPropose(f.client, (await f.state())!, { message: "m", files: [{ ...change, path: "docs/b.md" }], title: "t" })).toMatchObject({ code: "conflict" });
  });
});

describe("repo state helpers", () => {
  it("loadRepoState is null for a missing repo or forbidden docs, and rethrows other failures", async () => {
    const f = createFakeVcs({ files });
    f.client.readDocs = async () => {
      throw new VcsForbiddenError("no");
    };
    expect(await loadRepoState(f.client, "o", "r", "ko")).toBeNull();
    f.client.readDocs = async () => {
      throw new VcsAuthError("expired");
    };
    await expect(loadRepoState(f.client, "o", "r", "ko")).rejects.toBeInstanceOf(VcsAuthError);
  });

  it("discardBranch only removes app-made pm/ branches and tolerates failures", async () => {
    const f = createFakeVcs({ files });
    await discardBranch(f.client, f.ref, "feature/x", "main");
    await discardBranch(f.client, f.ref, "pm/main", "pm/main");
    expect(f.callsOf("deleteBranch")).toHaveLength(0);
    f.client.deleteBranch = async () => {
      throw new Error("gone");
    };
    await expect(discardBranch(f.client, f.ref, "pm/x", "main")).resolves.toBeUndefined();
  });

  it("issueIdOf reads the trailing number of an issue URL only", () => {
    expect(issueIdOf({ "x-pm-issue": "https://github.com/o/r/issues/12" })).toBe("12");
    expect(issueIdOf({ "x-pm-issue": "https://github.com/o/r/issues/x" })).toBeNull();
    expect(issueIdOf({ "x-pm-issue": 5 })).toBeNull();
  });

  it("validateTitleBody rejects empty, long titles and huge bodies", () => {
    expect(validateTitleBody("", "b")).not.toBeNull();
    expect(validateTitleBody("t".repeat(500), "b")).not.toBeNull();
    expect(validateTitleBody("t", "x".repeat(2_000_000))).not.toBeNull();
    expect(validateTitleBody("t", "b")).toBeNull();
  });
});

describe("loadCandidatePool", () => {
  it("has no entries without a members file and tolerates forbidden collaborator listing", async () => {
    const f = createFakeVcs({ files: { "docs/a.md": "x" } });
    f.client.listMembers = async () => {
      throw new VcsForbiddenError("no");
    };
    expect(await loadCandidatePool(f.client, (await f.state())!)).toEqual({ entries: [], collaborators: null });
    const g = createFakeVcs({ files });
    g.client.readFile = async () => null;
    expect((await loadCandidatePool(g.client, (await g.state())!)).entries).toEqual([]);
    g.client.listMembers = async () => {
      throw new Error("boom");
    };
    await expect(loadCandidatePool(g.client, (await g.state())!)).rejects.toThrow("boom");
  });
});
