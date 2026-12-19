import { tr } from "../../helpers/i18n";
import { describe, expect, it, vi } from "vitest";
import { VcsAuthError, VcsConflictError, VcsForbiddenError, VcsProtectedError, type CreatableOwner } from "@/lib/vcs";
import { creatableOwnersForMode, createRepositoryWithSkeleton, validateRepoName } from "@/lib/write/repos";
import { REPO_NO_APP_ACCESS_MESSAGE } from "@/lib/write/result";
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

  it("commits the skeleton in the writer's language", async () => {
    const f = createFakeVcs();
    await createRepositoryWithSkeleton(f.client, { ...input, owner }, { locale: "en" });
    expect(f.createdRepos[0].files.get("docs/members.md")).toContain("# Members");
    expect((f.callsOf("commitFiles")[0].args[2] as { message: string }).message).toBe("docs: Initialize skeleton");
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
    expect(tr(r)).toMatchObject({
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
    expect(tr(await createRepositoryWithSkeleton(f.client, input))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "같은 이름의 저장소가 있습니다",
    });
    f.failNext("createRepository", new VcsForbiddenError("no"));
    expect(tr(await createRepositoryWithSkeleton(f.client, input))).toMatchObject({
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
    expect(tr(r)).toMatchObject({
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

describe("creatableOwnersForMode", () => {
  const owners: CreatableOwner[] = [
    { login: "Kim", kind: "user", admin: true },
    { login: "acme", kind: "org", admin: true },
    { login: "zeta", kind: "org", admin: false },
  ];
  const install = (account: string) => ({
    id: "1",
    account,
    accountKind: "user" as const,
    allRepositories: true,
    settingsUrl: "https://github.com/settings/installations/1",
  });

  it("keeps installed accounts only (case-insensitive); oauth passes through", () => {
    expect(creatableOwnersForMode(owners, [install("kim"), install("ACME")])).toEqual({
      owners: owners.slice(0, 2),
      hidden: 1,
    });
    expect(creatableOwnersForMode(owners, null)).toEqual({ owners, hidden: 0 });
  });
});

describe("createRepositoryWithSkeleton in app mode", () => {
  it("reports no app access without skeleton when repo invisible", async () => {
    const settingsUrl = "https://github.com/settings/installations/9";
    const f = createFakeVcs({
      hideCreatedRepos: true,
      installations: [{ id: "9", account: "KIM", accountKind: "user", allRepositories: false, settingsUrl }],
    });
    const r = await createRepositoryWithSkeleton(f.client, input, { sleep: async () => {} });
    expect(tr(r)).toEqual({
      ok: true,
      message: tr(REPO_NO_APP_ACCESS_MESSAGE),
      links: [
        { label: "설치 설정 열기", url: settingsUrl },
        { label: "저장소", url: "https://github.com/kim/my-project" },
      ],
    });
    expect(f.createdRepos[0].files.size).toBe(1);
  });

  it("still seeds the skeleton when the app can see the repo", async () => {
    const f = createFakeVcs({
      installations: [{ id: "9", account: "kim", accountKind: "user", allRepositories: true, settingsUrl: "u" }],
    });
    expect(await createRepositoryWithSkeleton(f.client, input, { sleep: async () => {} })).toMatchObject({
      ok: true,
      redirectTo: "/repos/kim/my-project",
    });
  });

  it("skips the access check for an all-repositories installation", async () => {
    const f = createFakeVcs({
      hideCreatedRepos: true,
      installations: [{ id: "9", account: "kim", accountKind: "user", allRepositories: true, settingsUrl: "u" }],
    });
    const spy = vi.spyOn(f.client, "getRepository");
    const r = await createRepositoryWithSkeleton(f.client, input, { sleep: async () => {} });
    expect(r).toMatchObject({ ok: true, redirectTo: "/repos/kim/my-project" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("retries the access check through a transient 404", async () => {
    const f = createFakeVcs({
      installations: [{ id: "9", account: "kim", accountKind: "user", allRepositories: false, settingsUrl: "u" }],
    });
    const real = f.client.getRepository.bind(f.client);
    const spy = vi.spyOn(f.client, "getRepository").mockResolvedValueOnce(null).mockImplementation(real);
    const sleep = vi.fn(async () => {});
    const r = await createRepositoryWithSkeleton(f.client, input, { sleep });
    expect(r).toMatchObject({ ok: true, redirectTo: "/repos/kim/my-project" });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("treats a 403 on the access check as no access", async () => {
    const settingsUrl = "https://github.com/settings/installations/9";
    const f = createFakeVcs({
      installations: [{ id: "9", account: "kim", accountKind: "user", allRepositories: false, settingsUrl }],
    });
    f.failNext("getRepository", new VcsForbiddenError("sso"));
    const r = await createRepositoryWithSkeleton(f.client, input, { sleep: async () => {} });
    expect(r).toMatchObject({ ok: true, message: REPO_NO_APP_ACCESS_MESSAGE });
  });

  it("uses the passed installations without refetching", async () => {
    const f = createFakeVcs({ hideCreatedRepos: true });
    const spy = vi.spyOn(f.client, "listInstallations");
    const settingsUrl = "https://github.com/settings/installations/3";
    const r = await createRepositoryWithSkeleton(f.client, input, {
      sleep: async () => {},
      installations: [{ id: "3", account: "kim", accountKind: "user", allRepositories: false, settingsUrl }],
    });
    expect(r).toMatchObject({ ok: true, message: REPO_NO_APP_ACCESS_MESSAGE });
    expect(spy).not.toHaveBeenCalled();
  });

  it("gives only the repository link when the owner has no installation and no install url is configured", async () => {
    const f = createFakeVcs({ hideCreatedRepos: true });
    const r = await createRepositoryWithSkeleton(f.client, input, {
      sleep: async () => {},
      installations: [{ id: "3", account: "someone-else", accountKind: "user", allRepositories: false, settingsUrl: "https://github.com/settings/installations/3" }],
    });
    expect(tr(r)).toEqual({
      ok: true,
      message: tr(REPO_NO_APP_ACCESS_MESSAGE),
      links: [{ label: "저장소", url: "https://github.com/kim/my-project" }],
    });
  });

  it("rethrows an unexpected failure of the access check", async () => {
    const f = createFakeVcs({ installations: [{ id: "9", account: "kim", accountKind: "user", allRepositories: false, settingsUrl: "u" }] });
    f.failNext("getRepository", new Error("boom"));
    await expect(createRepositoryWithSkeleton(f.client, input, { sleep: async () => {} })).rejects.toThrow("boom");
  });
});

describe("createRepositoryWithSkeleton failures that must surface", () => {
  it("rethrows unknown create errors and expired credentials during the skeleton commit", async () => {
    const f = createFakeVcs();
    f.failNext("createRepository", new Error("boom"));
    await expect(createRepositoryWithSkeleton(f.client, input, { sleep: async () => {} })).rejects.toThrow("boom");
    const g = createFakeVcs();
    g.failNext("commitFiles", new VcsAuthError("expired"));
    await expect(createRepositoryWithSkeleton(g.client, input, { sleep: async () => {} })).rejects.toBeInstanceOf(VcsAuthError);
  });
});
