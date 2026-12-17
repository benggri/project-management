import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";
import { VcsForbiddenError } from "@/lib/vcs/types";

const API = "https://api.github.com";
const repo = { owner: "acme", name: "app" };

describe("github client: viewer and repositories", () => {
  it("getViewer maps the user", async () => {
    server.use(
      http.get(`${API}/user`, () =>
        HttpResponse.json({ login: "kim", name: "Kim", avatar_url: "http://a/1" }),
      ),
    );
    expect(await createGithubClient("t-viewer").getViewer()).toEqual({
      login: "kim",
      name: "Kim",
      avatarUrl: "http://a/1",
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
