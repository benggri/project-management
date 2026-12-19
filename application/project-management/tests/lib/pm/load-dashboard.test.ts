import { tr } from "../../helpers/i18n";
import { describe, expect, it, vi } from "vitest";
import { loadDashboard } from "@/lib/pm/load-dashboard";
import { VcsAuthError, VcsForbiddenError, type DocsSnapshot, type Permission, type RepoSummary, type VcsClient } from "@/lib/vcs/types";

const ref = { owner: "o", name: "r" };
const repo = (permission: Permission): RepoSummary => ({
  ...ref, fullName: "o/r", private: false, defaultBranch: "main", permission,
});

const FR = "/requirements/functional/FR-001.md";
const docs = [
  { path: "docs/requirements/functional/FR-001.md", content: "---\ntype: functional-requirement\nx-pm-status: approved\n---\n# 로그인\n" },
  { path: "docs/release/RELEASE-2026-12-01.md", content: `---\ntype: release\nx-pm-tag: v1.0.0\nx-pm-requirements: [${FR}]\n---\n` },
  { path: "docs/release/RELEASE-2026-12-02.md", content: `---\ntype: release\nx-pm-tag: v1.0.0\nx-pm-requirements: [${FR}]\n---\n` },
  { path: "docs/members.md", content: "---\ntype: members\nx-pm-members:\n  - login: ghost\n    roles: [qa]\n---\n" },
];

function fake(
  permission: Permission | null,
  snapshotDocs = docs,
  changeRequests: DocsSnapshot["changeRequests"] = [],
): VcsClient {
  return {
    getViewer: vi.fn(async () => ({ login: "Kim", name: null, avatarUrl: "", commitEmail: "kim@example.test" })),
    listCreatableOwners: vi.fn(),
    createRepository: vi.fn(),
    listRepositories: vi.fn(),
    listInstallations: vi.fn(),
    getRepository: vi.fn(async () => (permission ? repo(permission) : null)),
    listMembers: vi.fn(async () => [{ login: "kim", avatarUrl: "a", permission: "write" as const }]),
    readDocs: vi.fn(async () => ({ commitSha: "x", docs: snapshotDocs, truncated: false, changeRequests })),
    tagExists: vi.fn(async () => true),
    listCommitDates: vi.fn(async () => ({ dates: [], truncated: false })),
    getBranchHead: vi.fn(),
    readFile: vi.fn(),
    createBranch: vi.fn(),
    deleteBranch: vi.fn(),
    commitFiles: vi.fn(),
    ensureLabels: vi.fn(),
    createChangeRequest: vi.fn(),
    getChangeRequest: vi.fn(),
    updateChangeRequest: vi.fn(),
    listReviews: vi.fn(),
    reviewChangeRequest: vi.fn(),
    mergeChangeRequest: vi.fn(),
    createConversation: vi.fn(),
    updateConversation: vi.fn(),
    commentConversation: vi.fn(),
    listConversationComments: vi.fn(),
    getBranchProtection: vi.fn(),
  };
}

describe("loadDashboard", () => {
  it("no-access when repository is null", async () => {
    const vcs = fake(null);
    expect(await loadDashboard(vcs, ref)).toEqual({ kind: "no-access" });
    expect(vcs.readDocs).not.toHaveBeenCalled();
  });

  it("empty when docs missing", async () => {
    expect((await loadDashboard(fake("read", []), ref)).kind).toBe("empty");
  });

  it("empty carries skeleton, ops and commitSha", async () => {
    const op = {
      id: "7", url: "https://x/pr/7", title: "init", body: "", state: "open" as const, baseBranch: "main",
      headBranch: "pm/init-abcd", headSha: "h7", author: "a", labels: ["pm:init"],
      changedPaths: [], addedPaths: [], fromFork: false, byService: false, mergeable: true, createdAt: "", updatedAt: "",
    };
    const r = await loadDashboard(fake("write", [], [{ changeRequest: op, docs: [], filesTruncated: false }]), ref);
    if (r.kind !== "empty") throw new Error("expected empty");
    expect(r.commitSha).toBe("x");
    expect(r.skeleton.offer).toBe(true);
    expect(r.ops.init.map((c) => c.id)).toEqual(["7"]);
  });

  it("ok carries ops.direct", async () => {
    const op = {
      id: "8", url: "https://x/pr/8", title: "direct", body: "", state: "open" as const, baseBranch: "main",
      headBranch: "pm/d", headSha: "h8", author: "a", labels: ["pm:direct"],
      changedPaths: [], addedPaths: [], fromFork: false, byService: false, mergeable: true, createdAt: "", updatedAt: "",
    };
    const r = await loadDashboard(fake("read", docs, [{ changeRequest: op, docs: [], filesTruncated: false }]), ref);
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.ops.direct.map((c) => c.id)).toEqual(["8"]);
    expect(r.skeleton.offer).toBe(true);
  });

  it("membersEdit follows viewer roles and permission", async () => {
    const owner = docs.map((d) =>
      d.path === "docs/members.md" ? { ...d, content: "---\ntype: members\nx-pm-members:\n  - login: kim\n    roles: [owner]\n---\n" } : d,
    );
    const ok = await loadDashboard(fake("write", owner), ref);
    expect(ok.kind === "ok" && ok.membersEdit).toEqual({ allowed: true, via: "user" });
    const noRole = await loadDashboard(fake("write"), ref);
    expect(noRole.kind === "ok" && noRole.membersEdit.allowed).toBe(false);
    const read = await loadDashboard(fake("read", owner), ref);
    expect(tr(read.kind === "ok" && read.membersEdit)).toEqual({ allowed: false, reason: "저장소 쓰기 권한이 없습니다" });
    expect(ok.kind === "ok" && ok.permissions).toEqual({ roles: ["owner"], permission: "write", membersKnown: true });
    expect(read.kind === "ok" && read.permissions).toEqual({ roles: [], permission: "read", membersKnown: true });
  });

  it("read-only client with a role in members.md gets 내 REQ 진행", async () => {
    const req = {
      path: "docs/requirements/REQ-001.md",
      content: "---\ntype: requirement\ntitle: 요청\nx-pm-author: kim\n---\n# 요청\n",
    };
    const withRole = [
      ...docs.filter((d) => d.path !== "docs/members.md"),
      req,
      { path: "docs/members.md", content: "---\ntype: members\nx-pm-members:\n  - login: kim\n    roles: [client]\n---\n" },
    ];
    const r = await loadDashboard(fake("read", withRole), ref);
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(tr(r.myWork.map((l) => l.title))).toEqual(["내 REQ 진행"]);
    expect(r.permissions.roles).toEqual([]);
    const none = await loadDashboard(fake("read", [...withRole.filter((d) => d.path !== "docs/members.md")]), ref);
    expect(none.kind === "ok" && none.myWork).toEqual([]);
  });

  it("members null for read permission", async () => {
    const vcs = fake("read");
    const r = await loadDashboard(vcs, ref);
    expect(r.kind === "ok" && r.members).toBeNull();
    expect(vcs.listMembers).not.toHaveBeenCalled();
    expect(vcs.readDocs).toHaveBeenCalledWith(ref, "main");
  });

  it("reports commitSha and fetchedAt", async () => {
    const r = await loadDashboard(fake("read"), ref);
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.commitSha).toBe("x");
    expect(Number.isNaN(Date.parse(r.fetchedAt))).toBe(false);
    expect(new Date(r.fetchedAt).toISOString()).toBe(r.fetchedAt);
  });

  it("counts stale approvals as pending and merges open change requests", async () => {
    const stale = {
      path: "docs/requirements/functional/FR-002.md",
      content: '---\ntype: functional-requirement\nx-pm-status: approved\nx-pm-review:\n  body-hash: "sha256:0"\n---\n# 오래됨\n',
    };
    const inReview = {
      path: "docs/requirements/functional/FR-003.md",
      content: "---\ntype: functional-requirement\nx-pm-status: in-review\n---\n# 새 문서\n",
    };
    const changeRequest = {
      id: "5", url: "https://x/pr/5", title: "t", body: "", state: "open" as const, baseBranch: "main",
      headBranch: "pm/fr-003-abcd", headSha: "h5", author: "a", labels: ["pm:requirement"],
      changedPaths: [inReview.path], addedPaths: [inReview.path], fromFork: false, byService: false, mergeable: true, createdAt: "", updatedAt: "",
    };
    const r = await loadDashboard(
      fake("read", [...docs, stale], [{ changeRequest, docs: [inReview], filesTruncated: false }]),
      ref,
    );
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.summary).toMatchObject({ fr: 3, approved: 2, staleApproved: 1 });
    const row = r.rows.find((x) => x.requirement.path === inReview.path);
    expect(row?.requirement.review).toMatchObject({ changeRequestId: "5", isNew: true });
  });

  it("includes chart aggregates and work items", async () => {
    const r = await loadDashboard(fake("read"), ref);
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.charts.requirementStatus.find((c) => c.key === "approved")?.count).toBe(1);
    expect(r.charts.tasksByLayer).toEqual([]);
    expect(r.work).toEqual([]);
  });

  it("members reconciled for write permission", async () => {
    const r = await loadDashboard(fake("write"), ref);
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.members?.map((m) => [m.login, m.state])).toEqual([["ghost", "no-access"], ["kim", "role-required"]]);
    expect(r.summary.fr).toBe(1);
  });

  it("ignores a members file that exists only in an open change request", async () => {
    const membersPr = {
      path: "docs/members.md",
      content: "---\ntype: members\nx-pm-members:\n  - login: kim\n    roles: [owner]\n---\n",
    };
    const changeRequest = {
      id: "9", url: "https://x/pr/9", title: "t", body: "", state: "open" as const, baseBranch: "main",
      headBranch: "pm/x", headSha: "h9", author: "kim", labels: ["pm:request"],
      changedPaths: [membersPr.path], addedPaths: [membersPr.path], fromFork: false, byService: false,
      mergeable: true, createdAt: "", updatedAt: "",
    };
    const mainDocs = docs.filter((d) => d.path !== "docs/members.md");
    const r = await loadDashboard(fake("write", mainDocs, [{ changeRequest, docs: [membersPr], filesTruncated: false }]), ref);
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.members?.map((m) => [m.login, m.state])).toEqual([["kim", "role-required"]]);
  });

  it("falls back to null members when listing is forbidden", async () => {
    const vcs = fake("write");
    vi.mocked(vcs.listMembers).mockRejectedValue(new VcsForbiddenError());
    const r = await loadDashboard(vcs, ref);
    expect(r.kind === "ok" && r.members).toBeNull();
  });

  it("calls tagExists once per distinct tag", async () => {
    const vcs = fake("read");
    const r = await loadDashboard(vcs, ref);
    expect(vcs.tagExists).toHaveBeenCalledTimes(1);
    expect(r.kind === "ok" && r.rows[0].releases.map((x) => x.tagExists)).toEqual([true, true]);
  });

  it("degrades to tagExists null when a tag lookup fails for non-auth reasons", async () => {
    const vcs = fake("read");
    vi.mocked(vcs.tagExists).mockRejectedValue(new Error("rate limited"));
    const r = await loadDashboard(vcs, ref);
    expect(r.kind === "ok" && r.rows[0].releases.map((x) => x.tagExists)).toEqual([null, null]);
  });

  describe("tags in other repositories", () => {
    const rel = (n: number, repoName: string) => ({
      path: `docs/release/RELEASE-2026-12-0${n}.md`,
      content: `---\ntype: release\nx-pm-tag: v${n}\nx-pm-repo: ${repoName}\nx-pm-requirements: [${FR}]\n---\n`,
    });
    const tagsOf = (r: Awaited<ReturnType<typeof loadDashboard>>) => (r.kind === "ok" ? r.rows[0].releases.map((x) => x.tagExists) : null);

    it("looks each other repository up once (case-insensitively) and treats an inaccessible one as unknown", async () => {
      const vcs = fake("read", [docs[0], rel(1, "o/other"), rel(2, "O/Other"), rel(3, "o/hidden")]);
      vi.mocked(vcs.getRepository).mockImplementation(async (x) =>
        x.name === "hidden" ? null : x.name === "r" ? repo("read") : { ...repo("read"), name: x.name, fullName: `${x.owner}/${x.name}` },
      );
      const r = await loadDashboard(vcs, ref);
      expect(tagsOf(r)?.sort()).toEqual([null, true, true].sort());
      expect(vcs.tagExists).toHaveBeenCalledTimes(2);
      expect(vi.mocked(vcs.getRepository).mock.calls.filter(([x]) => x.name === "other")).toHaveLength(1);
    });

    it("treats a failing repository lookup as unknown and propagates auth errors", async () => {
      const vcs = fake("read", [docs[0], rel(1, "o/other")]);
      vi.mocked(vcs.getRepository).mockImplementation(async (x) => {
        if (x.name === "other") throw new Error("boom");
        return repo("read");
      });
      expect(tagsOf(await loadDashboard(vcs, ref))).toEqual([null]);
      const auth = fake("read", [docs[0], rel(1, "o/other")]);
      vi.mocked(auth.getRepository).mockImplementation(async (x) => {
        if (x.name === "other") throw new VcsAuthError("401");
        return repo("read");
      });
      await expect(loadDashboard(auth, ref)).rejects.toBeInstanceOf(VcsAuthError);
    });
  });

  it("skips unparsable files and rethrows unexpected read errors", async () => {
    const ok = await loadDashboard(fake("read", [...docs, { path: "docs/notes/plain.txt", content: "x" }]), ref);
    expect(ok.kind).toBe("ok");
    const vcs = fake("read");
    vi.mocked(vcs.readDocs).mockRejectedValue(new Error("boom"));
    await expect(loadDashboard(vcs, ref)).rejects.toThrow("boom");
  });

  it("propagates VcsAuthError from tagExists and listMembers", async () => {
    const a = fake("read");
    vi.mocked(a.tagExists).mockRejectedValue(new VcsAuthError("401"));
    await expect(loadDashboard(a, ref)).rejects.toBeInstanceOf(VcsAuthError);
    const b = fake("write");
    vi.mocked(b.listMembers).mockRejectedValue(new VcsAuthError("401"));
    await expect(loadDashboard(b, ref)).rejects.toBeInstanceOf(VcsAuthError);
  });

  it("includes members file warnings in result warnings", async () => {
    const bad = docs.map((d) =>
      d.path === "docs/members.md"
        ? { ...d, content: "---\ntype: members\nx-pm-members:\n  - roles: [qa]\n---\n" }
        : d,
    );
    const r = await loadDashboard(fake("read", bad), ref);
    expect(r.kind === "ok" && r.warnings.some((w) => w.path === "docs/members.md")).toBe(true);
  });

  it("maps VcsForbiddenError from getRepository and readDocs to forbidden", async () => {
    const a = fake("read");
    vi.mocked(a.getRepository).mockRejectedValue(new VcsForbiddenError());
    expect(await loadDashboard(a, ref)).toEqual({ kind: "forbidden" });
    const b = fake("read");
    vi.mocked(b.readDocs).mockRejectedValue(new VcsForbiddenError());
    expect(await loadDashboard(b, ref)).toEqual({ kind: "forbidden" });
  });

  describe("release x-pm-repo", () => {
    const codeDocs = [
      docs[0],
      { path: "docs/release/RELEASE-2026-12-01.md", content: `---\ntype: release\nx-pm-tag: v1\nx-pm-repo: acme/code\nx-pm-requirements: [${FR}]\n---\n` },
      { path: "docs/release/RELEASE-2026-12-02.md", content: `---\ntype: release\nx-pm-tag: v1\nx-pm-repo: acme/code\nx-pm-requirements: [${FR}]\n---\n` },
    ];

    it("checks the tag on the code repo once", async () => {
      const vcs = fake("read", codeDocs);
      vi.mocked(vcs.getRepository).mockImplementation(async (r) =>
        r.owner === "acme" ? { ...repo("read"), owner: "acme", name: "code", fullName: "acme/code" } : repo("read"),
      );
      const r = await loadDashboard(vcs, ref);
      expect(vcs.tagExists).toHaveBeenCalledTimes(1);
      expect(vcs.tagExists).toHaveBeenCalledWith({ owner: "acme", name: "code" }, "v1");
      expect(r.kind === "ok" && r.rows[0].releases.map((x) => x.tagExists)).toEqual([true, true]);
    });

    it("yields null when the code repo is inaccessible", async () => {
      const vcs = fake("read", codeDocs);
      vi.mocked(vcs.getRepository).mockImplementation(async (r) => (r.owner === "acme" ? null : repo("read")));
      const r = await loadDashboard(vcs, ref);
      expect(vcs.tagExists).not.toHaveBeenCalled();
      expect(r.kind === "ok" && r.rows[0].releases.map((x) => x.tagExists)).toEqual([null, null]);
    });
  });
});
