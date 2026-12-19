import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";
import { VcsForbiddenError } from "@/lib/vcs/types";

const API = "https://api.github.com";
const repo = { owner: "acme", name: "app" };

describe("github client: viewer and repositories", () => {
  it("getViewer fails when GitHub returns no user", async () => {
    server.use(http.get(`${API}/user`, () => new HttpResponse(null, { status: 404 })));
    await expect(createGithubClient("t-nouser").getViewer()).rejects.toThrow("GitHub returned no user");
  });

  it("getViewer maps the user", async () => {
    server.use(
      http.get(`${API}/user`, () =>
        HttpResponse.json({ id: 7, login: "kim", name: "Kim", avatar_url: "http://a/1" }),
      ),
    );
    expect(await createGithubClient("t-viewer").getViewer()).toEqual({
      login: "kim",
      name: "Kim",
      avatarUrl: "http://a/1",
      commitEmail: "7+kim@users.noreply.github.com",
    });
  });

  it("listRepositories maps repos and follows Link up to 5 pages", async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/user/repos`, ({ request }) => {
        calls += 1;
        const page = Number(new URL(request.url).searchParams.get("page") ?? "1");
        return HttpResponse.json(
          [
            {
              name: `r${page}`,
              full_name: `acme/r${page}`,
              private: page === 1,
              default_branch: "main",
              owner: { login: "acme" },
              permissions: { pull: true, push: true },
            },
          ],
          {
            headers: {
              Link: `<${API}/user/repos?per_page=100&page=${page + 1}>; rel="next"`,
            },
          },
        );
      }),
    );
    const repos = await createGithubClient("t-repos").listRepositories();
    expect(calls).toBe(5);
    expect(repos).toHaveLength(5);
    expect(repos[0]).toEqual({
      owner: "acme",
      name: "r1",
      fullName: "acme/r1",
      private: true,
      defaultBranch: "main",
      permission: "write",
    });
  });
});

describe("github client: repository, members, tags", () => {
  it("getRepository maps permissions", async () => {
    server.use(
      http.get(`${API}/repos/acme/app`, () =>
        HttpResponse.json({
          name: "app",
          full_name: "acme/app",
          private: false,
          default_branch: "main",
          owner: { login: "acme" },
          permissions: { push: true, pull: true },
        }),
      ),
    );
    expect(await createGithubClient("t-get").getRepository(repo)).toEqual({
      owner: "acme",
      name: "app",
      fullName: "acme/app",
      private: false,
      defaultBranch: "main",
      permission: "write",
    });
  });

  it("getRepository returns null on 404", async () => {
    server.use(http.get(`${API}/repos/acme/app`, () => new HttpResponse(null, { status: 404 })));
    expect(await createGithubClient("t-404").getRepository(repo)).toBeNull();
  });

  it("listMembers follows Link pagination", async () => {
    server.use(
      http.get(`${API}/repos/acme/app/collaborators`, ({ request }) => {
        const page = new URL(request.url).searchParams.get("page");
        const c = (login: string, admin: boolean) => ({
          login,
          avatar_url: `http://a/${login}`,
          permissions: { admin, push: true, pull: true },
        });
        if (page === "2") return HttpResponse.json([c("c", false)]);
        return HttpResponse.json([c("a", true), c("b", false)], {
          headers: { Link: `<${API}/repositories/1/collaborators?per_page=100&page=2>; rel="next"` },
        });
      }),
      http.get(`${API}/repositories/1/collaborators`, () =>
        HttpResponse.json([
          { login: "c", avatar_url: "http://a/c", permissions: { pull: true } },
        ]),
      ),
    );
    const members = await createGithubClient("t-members").listMembers(repo);
    expect(members.map((m) => [m.login, m.permission])).toEqual([
      ["a", "admin"],
      ["b", "write"],
      ["c", "read"],
    ]);
  });

  it("listMembers ignores next links to other origins", async () => {
    server.use(
      http.get(`${API}/repos/acme/app/collaborators`, () =>
        HttpResponse.json([{ login: "a", avatar_url: "x", permissions: { pull: true } }], {
          headers: { Link: '<https://evil.example/x?page=2>; rel="next"' },
        }),
      ),
    );
    expect(await createGithubClient("t-origin").listMembers(repo)).toHaveLength(1);
  });

  it("listMembers throws when the first page is 404", async () => {
    server.use(
      http.get(`${API}/repos/acme/app/collaborators`, () => new HttpResponse(null, { status: 404 })),
    );
    await expect(createGithubClient("t-m404").listMembers(repo)).rejects.toThrow();
  });

  it("listMembers throws VcsForbiddenError on 403", async () => {
    server.use(
      http.get(`${API}/repos/acme/app/collaborators`, () => new HttpResponse(null, { status: 403 })),
    );
    await expect(createGithubClient("t-403").listMembers(repo)).rejects.toBeInstanceOf(
      VcsForbiddenError,
    );
  });

  it("tagExists true on 200 / false on 404, encoding tag segments", async () => {
    server.use(
      http.get(`${API}/repos/acme/app/git/ref/tags/v1.0%20x/y`, () => HttpResponse.json({})),
      http.get(`${API}/repos/acme/app/git/ref/tags/none`, () => new HttpResponse(null, { status: 404 })),
    );
    const c = createGithubClient("t-tag");
    expect(await c.tagExists(repo, "v1.0 x/y")).toBe(true);
    expect(await c.tagExists(repo, "none")).toBe(false);
  });

  it("tagExists false on 409 (empty repository has no tags)", async () => {
    server.use(
      http.get(`${API}/repos/acme/app/git/ref/tags/v1`, () =>
        HttpResponse.json({ message: "Git Repository is empty." }, { status: 409 }),
      ),
    );
    expect(await createGithubClient("t-tag-409").tagExists(repo, "v1")).toBe(false);
  });
});

describe("github client: listCommitDates", () => {
  const since = new Date("2026-11-17T15:00:00.000Z");
  const handler = (pages: number, seen: string[]) =>
    http.get(`${API}/repos/o/r/commits`, ({ request }) => {
      const u = new URL(request.url);
      const page = Number(u.searchParams.get("page") ?? "1");
      seen.push(`${u.searchParams.get("sha")}|${u.searchParams.get("path")}|${u.searchParams.get("since")}|${u.searchParams.get("per_page")}`);
      return HttpResponse.json([{ commit: { committer: { date: `2026-12-0${page}T00:00:00Z` } } }], {
        headers:
          page < pages
            ? { Link: `<${API}/repos/o/r/commits?sha=main&path=docs&page=${page + 1}>; rel="next"` }
            : {},
      });
    });

  it("returns committer dates from one page", async () => {
    const seen: string[] = [];
    server.use(handler(1, seen));
    expect(await createGithubClient("t-cd1").listCommitDates({ owner: "o", name: "r" }, "main", "docs", since)).toEqual({
      dates: ["2026-12-01T00:00:00Z"],
      truncated: false,
    });
    expect(seen).toEqual(["main|docs|2026-11-17T15:00:00.000Z|100"]);
  });

  it("skips commits without a committer date and fails when the history is missing", async () => {
    server.use(
      http.get(`${API}/repos/o/r/commits`, () =>
        HttpResponse.json([{ commit: { committer: null } }, { commit: { committer: { date: "2026-12-02T00:00:00Z" } } }]),
      ),
    );
    expect(await createGithubClient("t-cd4").listCommitDates({ owner: "o", name: "r" }, "main", "docs", since)).toEqual({
      dates: ["2026-12-02T00:00:00Z"],
      truncated: false,
    });
    server.use(http.get(`${API}/repos/o/r/commits`, () => new HttpResponse(null, { status: 404 })));
    await expect(createGithubClient("t-cd5").listCommitDates({ owner: "o", name: "r" }, "main", "docs", since)).rejects.toThrow(
      "GitHub resource not found",
    );
  });

  it("follows next up to 3 pages and flags truncation", async () => {
    const seen: string[] = [];
    server.use(handler(10, seen));
    const r = await createGithubClient("t-cd3").listCommitDates({ owner: "o", name: "r" }, "main", "docs", since);
    expect(seen).toHaveLength(3);
    expect(r.dates).toHaveLength(3);
    expect(r.truncated).toBe(true);
  });
});
