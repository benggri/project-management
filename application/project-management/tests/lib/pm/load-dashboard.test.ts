import { describe, expect, it, vi } from "vitest";
import { loadDashboard } from "@/lib/pm/load-dashboard";
import { VcsAuthError, VcsForbiddenError, type Permission, type RepoSummary, type VcsClient } from "@/lib/vcs/types";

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

function fake(permission: Permission | null, snapshotDocs = docs): VcsClient {
  return {
    getViewer: vi.fn(),
    listRepositories: vi.fn(),
    getRepository: vi.fn(async () => (permission ? repo(permission) : null)),
    listMembers: vi.fn(async () => [{ login: "kim", avatarUrl: "a", permission: "write" as const }]),
    readDocs: vi.fn(async () => ({ commitSha: "x", docs: snapshotDocs, truncated: false })),
    tagExists: vi.fn(async () => true),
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

  it("members null for read permission", async () => {
    const vcs = fake("read");
    const r = await loadDashboard(vcs, ref);
    expect(r.kind === "ok" && r.members).toBeNull();
    expect(vcs.listMembers).not.toHaveBeenCalled();
    expect(vcs.readDocs).toHaveBeenCalledWith(ref, "main");
  });

  it("members reconciled for write permission", async () => {
    const r = await loadDashboard(fake("write"), ref);
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.members?.map((m) => [m.login, m.state])).toEqual([["ghost", "no-access"], ["kim", "role-required"]]);
    expect(r.summary.fr).toBe(1);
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
});
