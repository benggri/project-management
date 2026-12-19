import { describe, expect, it, vi } from "vitest";
import { VcsAuthError, VcsChangeRequestPartialError, VcsForbiddenError } from "@/lib/vcs";
import { SKELETON_PATHS } from "@/lib/pm/skeleton";
import { initSkeleton } from "@/lib/write/skeleton";
import { createRequest } from "@/lib/write/requests";
import { createFakeVcs, membersFile } from "./fake-vcs";

describe("initSkeleton edges", () => {
  it("refuses when every skeleton file already exists on the branch", async () => {
    const f = createFakeVcs();
    const s0 = (await f.state())!;
    const s = { ...s0, skeleton: { ...s0.skeleton, missingIndex: false, missingMembers: false }, allDocPaths: [...s0.allDocPaths, ...SKELETON_PATHS] };
    f.client.readFile = async (_r, _b, path) => ({ content: "x", blobSha: `sha-${path}` });
    expect(await initSkeleton(f.client, s)).toMatchObject({ ok: false, code: "invalid" });
    expect(f.prs.size).toBe(0);
  });

  it("reports a partial result linking the PR, or just the branch for other failures", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = createFakeVcs();
    f.failNext("createChangeRequest", new VcsChangeRequestPartialError("labels", { id: "9", url: "https://x/pull/9" } as never));
    const r = await initSkeleton(f.client, (await f.state())!);
    expect(r).toMatchObject({ ok: false, code: "partial" });
    expect(r.links.map((l) => l.url)).toContain("https://x/pull/9");
    const g = createFakeVcs();
    g.failNext("commitFiles", new VcsForbiddenError("no"));
    expect(await initSkeleton(g.client, (await g.state())!)).toMatchObject({ ok: false, code: "forbidden", links: [] });
    expect(g.callsOf("deleteBranch")).toHaveLength(1);
    log.mockRestore();
  });
});

describe("createRequest edges", () => {
  const mk = () => createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["client"] }) } });
  const input = { title: "t", body: "b" };

  it("rejects a missing default branch head and an unreadable committed document", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = mk();
    f.client.getBranchHead = async () => null;
    expect(await createRequest(f.client, (await f.state())!, input)).toMatchObject({ ok: false, code: "invalid" });
    const g = mk();
    const real = g.client.readFile;
    g.client.readFile = async (r, b, p) => (p.includes("REQ-") ? null : real(r, b, p));
    expect(await createRequest(g.client, (await g.state())!, input)).toMatchObject({ ok: false });
    log.mockRestore();
  });

  it("rethrows an expired session before anything is created, and asks to retry after a later auth failure", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = mk();
    f.failNext("ensureLabels", new VcsAuthError("expired"));
    await expect(createRequest(f.client, (await f.state())!, input)).rejects.toBeInstanceOf(VcsAuthError);
    const g = mk();
    g.failNext("createChangeRequest", new VcsAuthError("expired"));
    await expect(createRequest(g.client, (await g.state())!, input)).rejects.toBeInstanceOf(VcsAuthError);
    log.mockRestore();
  });
});
