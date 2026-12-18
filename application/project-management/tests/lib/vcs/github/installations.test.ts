import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";

const API = "https://api.github.com";
const repo = (full: string, extra: Record<string, unknown> = {}) => ({
  name: full.split("/")[1],
  full_name: full,
  private: true,
  default_branch: "main",
  owner: { login: full.split("/")[0] },
  ...extra,
});
const inst = (id: number, login: string, type = "User", sel = "selected") => ({
  id,
  html_url: `https://github.com/settings/installations/${id}`,
  repository_selection: sel,
  account: { login, type },
});

describe("github client: app mode", () => {
  it("merges installations with pagination and dedupe", async () => {
    const many = Array.from({ length: 100 }, (_, i) => repo(`kim/r${i}`, { permissions: { push: true } }));
    server.use(
      http.get(`${API}/user/installations`, () =>
        HttpResponse.json({ total_count: 2, installations: [inst(1, "kim"), inst(2, "acme", "Organization")] }),
      ),
      http.get(`${API}/user/installations/1/repositories`, ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get("page") === "2") {
          return HttpResponse.json({ total_count: 101, repositories: [repo("kim/r100")] });
        }
        return HttpResponse.json(
          { total_count: 101, repositories: many },
          { headers: { Link: `<${API}/user/installations/1/repositories?per_page=100&page=2>; rel="next"` } },
        );
      }),
      http.get(`${API}/user/installations/2/repositories`, () =>
        HttpResponse.json({
          total_count: 2,
          repositories: [repo("KIM/r0", { permissions: { admin: true } }), repo("acme/x", { permissions: { admin: true } })],
        }),
      ),
    );
    const list = await createGithubClient("t-app1", { mode: "app" }).listRepositories();
    expect(list).toHaveLength(102);
    expect(list.filter((r) => r.fullName.toLowerCase() === "kim/r0")).toHaveLength(1);
    expect(list.find((r) => r.fullName === "acme/x")?.permission).toBe("admin");
    expect(list.find((r) => r.fullName === "kim/r1")?.permission).toBe("write");
    // 첫 번째 설치의 항목이 남는다
    expect(list.find((r) => r.fullName === "kim/r0")?.permission).toBe("write");
  });

  it("listRepositories with known installations does not refetch /user/installations", async () => {
    let installationCalls = 0;
    server.use(
      http.get(`${API}/user/installations`, () => {
        installationCalls++;
        return HttpResponse.json({ installations: [inst(1, "kim")] });
      }),
      http.get(`${API}/user/installations/1/repositories`, () => HttpResponse.json({ repositories: [repo("kim/a")] })),
    );
    const c = createGithubClient("t-app-known", { mode: "app" });
    const installations = await c.listInstallations();
    expect((await c.listRepositories(installations)).map((r) => r.fullName)).toEqual(["kim/a"]);
    expect(installationCalls).toBe(1);
  });

  it("missing permissions maps to read", async () => {
    server.use(
      http.get(`${API}/user/installations`, () => HttpResponse.json({ installations: [inst(1, "kim")] })),
      http.get(`${API}/user/installations/1/repositories`, () => HttpResponse.json({ repositories: [repo("kim/a")] })),
    );
    const list = await createGithubClient("t-app2", { mode: "app" }).listRepositories();
    expect(list[0].permission).toBe("read");
  });

  it("listInstallations maps html_url, repository_selection all, account type Organization → org", async () => {
    server.use(
      http.get(`${API}/user/installations`, () =>
        HttpResponse.json({ installations: [inst(7, "acme", "Organization", "all"), inst(8, "kim")] }),
      ),
    );
    expect(await createGithubClient("t-app3", { mode: "app" }).listInstallations()).toEqual([
      { id: "7", account: "acme", accountKind: "org", allRepositories: true, settingsUrl: "https://github.com/settings/installations/7" },
      { id: "8", account: "kim", accountKind: "user", allRepositories: false, settingsUrl: "https://github.com/settings/installations/8" },
    ]);
  });

  it("oauth client listInstallations returns null and listRepositories still uses /user/repos", async () => {
    server.use(http.get(`${API}/user/repos`, () => HttpResponse.json([repo("kim/a", { permissions: { pull: true } })])));
    const c = createGithubClient("t-oauth");
    expect(await c.listInstallations()).toBeNull();
    expect((await c.listRepositories()).map((r) => r.fullName)).toEqual(["kim/a"]);
  });

  it("follows installation list pagination", async () => {
    server.use(
      http.get(`${API}/user/installations`, ({ request }) => {
        if (new URL(request.url).searchParams.get("page") === "2") {
          return HttpResponse.json({ installations: [inst(2, "acme", "Organization")] });
        }
        return HttpResponse.json(
          { installations: [inst(1, "kim")] },
          { headers: { Link: `<${API}/user/installations?per_page=100&page=2>; rel="next"` } },
        );
      }),
    );
    const list = await createGithubClient("t-app4", { mode: "app" }).listInstallations();
    expect(list?.map((i) => i.account)).toEqual(["kim", "acme"]);
  });

  it("stops after 10 repository pages per installation", async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/user/installations`, () => HttpResponse.json({ installations: [inst(1, "kim")] })),
      http.get(`${API}/user/installations/1/repositories`, ({ request }) => {
        calls++;
        const page = Number(new URL(request.url).searchParams.get("page") ?? "1");
        return HttpResponse.json(
          { repositories: [repo(`kim/p${page}`)] },
          { headers: { Link: `<${API}/user/installations/1/repositories?per_page=100&page=${page + 1}>; rel="next"` } },
        );
      }),
    );
    const list = await createGithubClient("t-app5", { mode: "app" }).listRepositories();
    expect(calls).toBe(10);
    expect(list).toHaveLength(10);
  });

  it("skips an installation whose repositories return 404 but still throws on other errors", async () => {
    server.use(
      http.get(`${API}/user/installations`, () =>
        HttpResponse.json({ installations: [inst(1, "kim"), inst(2, "acme", "Organization")] }),
      ),
      http.get(`${API}/user/installations/1/repositories`, () => HttpResponse.json({ message: "nf" }, { status: 404 })),
      http.get(`${API}/user/installations/2/repositories`, () => HttpResponse.json({ repositories: [repo("acme/x")] })),
    );
    const list = await createGithubClient("t-app6", { mode: "app" }).listRepositories();
    expect(list.map((r) => r.fullName)).toEqual(["acme/x"]);

    server.use(
      http.get(`${API}/user/installations/2/repositories`, () => HttpResponse.json({ message: "boom" }, { status: 500 })),
    );
    await expect(createGithubClient("t-app7", { mode: "app" }).listRepositories()).rejects.toThrow();
  });
});
