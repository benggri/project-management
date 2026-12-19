import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { VcsAuthError, VcsProtectedError } from "@/lib/vcs";
import { SKELETON_PATHS } from "@/lib/pm/skeleton";
import { SKELETON_COMPLETE_MESSAGE } from "@/lib/write/result";
import { initSkeleton } from "@/lib/write/skeleton";
import { createFakeVcs, membersFile } from "./fake-vcs";

const INDEX = "---\ntype: index\ntitle: x\n---\n# x\n";

describe("initSkeleton", () => {
  it("opens one pm:init PR with all 7 skeleton files for an empty repository", async () => {
    const f = createFakeVcs();
    const r = await initSkeleton(f.client, (await f.state())!);
    expect(r).toMatchObject({ ok: true, links: [{ label: "PR" }] });
    expect(f.prs.size).toBe(1);
    const pr = [...f.prs.values()][0];
    expect(pr.labels).toEqual(["pm:init"]);
    expect(pr.title).toBe("docs/ 골격 초기화");
    for (const p of SKELETON_PATHS) expect(f.file(pr.headBranch, p)).toBeDefined();
    expect(f.file("main", "docs/index.md")).toBeUndefined();
    const commit = f.callsOf("commitFiles")[0].args[2] as {
      files: { baseBlobSha: unknown }[];
    };
    expect(commit.files).toHaveLength(7);
    expect(commit.files.every((x) => x.baseBlobSha === null)).toBe(true);
  });

  it("adds only the missing index (plus missing .gitkeep files)", async () => {
    const f = createFakeVcs({
      files: { "docs/members.md": membersFile({ kim: ["owner"] }) },
    });
    await initSkeleton(f.client, (await f.state())!);
    const commit = f.callsOf("commitFiles")[0].args[2] as {
      files: { path: string }[];
    };
    expect(commit.files.map((x) => x.path)).toEqual(["docs/index.md", ...SKELETON_PATHS.slice(2)]);
  });

  it("refuses a crafted call when the skeleton offer is not open", async () => {
    const f = createFakeVcs({
      files: { "docs/members.md": membersFile({ kim: ["owner"] }), "docs/index.md": INDEX },
    });
    const state = (await f.state())!;
    expect(state.skeleton.offer).toBe(false);
    const r = await initSkeleton(f.client, state);
    expect(r).toMatchObject({ ok: false, code: "invalid", message: SKELETON_COMPLETE_MESSAGE });
    expect(f.prs.size).toBe(0);
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });

  it("does not re-add .gitkeep files that exist", async () => {
    const files: Record<string, string> = {
      "docs/members.md": membersFile({ kim: ["owner"] }),
    };
    for (const p of SKELETON_PATHS.slice(2)) files[p] = "";
    const f = createFakeVcs({ files });
    await initSkeleton(f.client, (await f.state())!);
    const commit = f.callsOf("commitFiles")[0].args[2] as {
      files: { path: string }[];
    };
    expect(commit.files.map((x) => x.path)).toEqual(["docs/index.md"]);
  });

  it("does not open a second PR when a pm:init PR is open", async () => {
    const f = createFakeVcs();
    await initSkeleton(f.client, (await f.state())!);
    const r = await initSkeleton(f.client, (await f.state())!);
    expect(tr(r)).toMatchObject({
      ok: true,
      message: "이미 열린 골격 초기화 PR이 있습니다",
    });
    expect(r.links[0].url).toBe("https://github.com/o/r/pull/1");
    expect(f.prs.size).toBe(1);
  });

  it("explains a missing first commit", async () => {
    const f = createFakeVcs();
    const s = (await f.state())!;
    const r = await initSkeleton(f.client, {
      ...s,
      repo: { ...s.repo, defaultBranch: "none" },
    });
    expect(tr(r)).toMatchObject({
      ok: false,
      code: "invalid",
      message: "첫 커밋이 없는 저장소입니다. GitHub에서 README를 추가한 뒤 다시 시도하세요",
    });
  });

  it("forbids read-only viewers", async () => {
    const f = createFakeVcs({ permission: "read" });
    const r = await initSkeleton(f.client, (await f.state())!);
    expect(r).toMatchObject({ ok: false, code: "forbidden" });
    expect(f.prs.size).toBe(0);
  });

  it("refuses when members.md is broken", async () => {
    const f = createFakeVcs({
      files: { "docs/members.md": "no front matter\n" },
    });
    const r = await initSkeleton(f.client, (await f.state())!);
    expect(tr(r)).toMatchObject({
      ok: false,
      code: "invalid",
      message: "members.md가 올바르지 않아 골격 초기화를 할 수 없습니다. 경고 패널을 확인해 고치세요",
    });
  });

  it("says nothing to do when the skeleton is complete", async () => {
    const files: Record<string, string> = {
      "docs/members.md": membersFile({ kim: ["owner"] }),
      "docs/index.md": INDEX,
    };
    for (const p of SKELETON_PATHS.slice(2)) files[p] = "";
    const f = createFakeVcs({ files });
    const r = await initSkeleton(f.client, (await f.state())!);
    expect(tr(r)).toMatchObject({
      ok: false,
      code: "invalid",
      message: "골격 파일이 이미 모두 있습니다",
    });
  });

  it("returns partial with the branch link when the PR cannot be created", async () => {
    const f = createFakeVcs();
    f.failNext("createChangeRequest", new Error("boom"));
    const r = await initSkeleton(f.client, (await f.state())!);
    const kept = [...f.branches.keys()].find((b) => b.startsWith("pm/init-"))!;
    expect(kept).toBeDefined();
    expect(tr(r)).toMatchObject({
      ok: false,
      code: "partial",
      links: [{ label: "브랜치", url: `https://github.com/o/r/tree/${kept}` }],
    });
  });

  it("discards the branch and returns no PR link when the commit fails", async () => {
    const f = createFakeVcs();
    f.failNext("commitFiles", new VcsProtectedError("protected"));
    const r = await initSkeleton(f.client, (await f.state())!);
    expect(r.ok).toBe(false);
    expect(r.links).toEqual([]);
    expect([...f.branches.keys()]).toEqual(["main"]);
    expect(f.prs.size).toBe(0);
  });

  it("propagates VcsAuthError", async () => {
    const f = createFakeVcs();
    f.failNext("commitFiles", new VcsAuthError("expired"));
    await expect(initSkeleton(f.client, (await f.state())!)).rejects.toBeInstanceOf(VcsAuthError);
    expect([...f.branches.keys()]).toEqual(["main"]);
  });
});
