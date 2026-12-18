import { describe, expect, it, vi } from "vitest";
import { VcsConflictError, VcsForbiddenError, VcsProtectedError, type CreatableOwner } from "@/lib/vcs";
import { createRepositoryWithSkeleton, validateRepoName } from "@/lib/write/repos";
import { createFakeVcs } from "./fake-vcs";

const owner: CreatableOwner = { login: "kim", kind: "user", admin: true };
const input = { owner, name: "my-project", description: "설명", private: true };

describe("createRepositoryWithSkeleton", () => {
  it("creates the repository and commits the 7 skeleton files to the default branch", async () => {
    const f = createFakeVcs();
    const sleep = vi.fn(async () => {});
    const r = await createRepositoryWithSkeleton(f.client, { ...input, name: "my-project", owner }, { sleep });
    expect(r).toMatchObject({ ok: true, redirectTo: "/repos/kim/my-project" });
    const repo = f.createdRepos[0];
    expect(repo.files.size).toBe(8);
    expect(repo.files.get("docs/index.md")).toContain("description: 설명");
    expect(repo.files.get("docs/members.md")).toContain("login: kim");
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries branch head", async () => {
    const f = createFakeVcs({ headAppearsAfter: 2 });
    const sleep = vi.fn(async () => {});
    const r = await createRepositoryWithSkeleton(f.client, input, { sleep });
    expect(r.ok).toBe(true);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("returns partial when head never appears", async () => {
    const f = createFakeVcs({ headAppearsAfter: 99 });
    const sleep = vi.fn(async () => {});
    const r = await createRepositoryWithSkeleton(f.client, input, { sleep });
    expect(r).toMatchObject({
      ok: false,
      code: "partial",
      message: "저장소는 만들었지만 골격을 넣지 못했습니다. 대시보드에서 [골격 초기화 PR 만들기]로 이어가세요",
      links: [
        { label: "저장소", url: "https://github.com/kim/my-project" },
        { label: "대시보드", url: "/repos/kim/my-project" },
      ],
    });
    expect(sleep).toHaveBeenCalledTimes(5);
    expect(f.createdRepos).toHaveLength(1);
  });

  it("returns partial when the skeleton commit is rejected", async () => {
    const f = createFakeVcs();
    f.failNext("commitFiles", new VcsProtectedError("protected"));
    const r = await createRepositoryWithSkeleton(f.client, input, {
      sleep: async () => {},
    });
    expect(r).toMatchObject({ ok: false, code: "partial" });
  });

  it("maps 422 and 403", async () => {
    const f = createFakeVcs();
    f.failNext("createRepository", new VcsConflictError("exists"));
    expect(await createRepositoryWithSkeleton(f.client, input)).toMatchObject({
      ok: false,
      code: "invalid",
      message: "같은 이름의 저장소가 있습니다",
    });
    f.failNext("createRepository", new VcsForbiddenError("no"));
    expect(await createRepositoryWithSkeleton(f.client, input)).toMatchObject({
      ok: false,
      code: "forbidden",
      message: "이 조직에 저장소를 만들 권한이 없습니다",
    });
  });

  it("rejects invalid names without calling the API", async () => {
    const f = createFakeVcs();
    const r = await createRepositoryWithSkeleton(f.client, {
      ...input,
      name: "..",
    });
    expect(r).toMatchObject({
      ok: false,
      code: "invalid",
      message: "이름은 영문·숫자·-·_·. 으로 100자 이하여야 합니다",
    });
    expect(f.callsOf("createRepository")).toHaveLength(0);
  });
});

describe("validateRepoName", () => {
  it("accepts and rejects", () => {
    expect(validateRepoName("my.proj_1-a")).toBeNull();
    expect(validateRepoName("한글")).not.toBeNull();
    expect(validateRepoName("..")).not.toBeNull();
    expect(validateRepoName(".")).not.toBeNull();
    expect(validateRepoName("a".repeat(100))).toBeNull();
    expect(validateRepoName("a".repeat(101))).not.toBeNull();
  });
});
