import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";
import { VcsConflictError, VcsForbiddenError } from "@/lib/vcs/types";

const API = "https://api.github.com";
const created = (full: string) => ({
  name: full.split("/")[1],
  full_name: full,
  private: true,
  default_branch: "main",
  owner: { login: full.split("/")[0] },
  permissions: { pull: true, push: true, admin: true },
});
const kim = { login: "kim", kind: "user", admin: true } as const;

describe("github client: repository creation", () => {
  it("listCreatableOwners returns user then orgs with admin flag", async () => {
    server.use(
      http.get(`${API}/user`, () => HttpResponse.json({ login: "kim", name: null, avatar_url: "" })),
      http.get(`${API}/user/memberships/orgs`, ({ request }) => {
        const q = new URL(request.url).searchParams;
        expect(q.get("state")).toBe("active");
        return HttpResponse.json([
          { role: "member", organization: { login: "zeta" } },
          { role: "admin", organization: { login: "acme" } },
        ]);
      }),
    );
    expect(await createGithubClient("t-owners").listCreatableOwners()).toEqual([
      kim,
      { login: "acme", kind: "org", admin: true },
      { login: "zeta", kind: "org", admin: false },
    ]);
  });

  it("createRepository posts to /user/repos with auto_init", async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/user/repos`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(created("kim/new"), { status: 201 });
      }),
    );
    const repo = await createGithubClient("t-c1").createRepository({
      owner: kim,
      name: "new",
      description: "d",
      private: true,
    });
    expect(body).toEqual({ name: "new", description: "d", private: true, auto_init: true });
    expect(repo).toMatchObject({ fullName: "kim/new", owner: "kim", defaultBranch: "main", permission: "admin" });
  });

  it("posts to /orgs/acme/repos for org", async () => {
    let hit = false;
    server.use(
      http.post(`${API}/orgs/acme/repos`, () => {
        hit = true;
        return HttpResponse.json(created("acme/new"), { status: 201 });
      }),
    );
    const repo = await createGithubClient("t-c2").createRepository({
      owner: { login: "acme", kind: "org", admin: true },
      name: "new",
      description: "",
      private: false,
    });
    expect(hit).toBe(true);
    expect(repo.fullName).toBe("acme/new");
  });

  it("maps 422 to VcsConflictError", async () => {
    server.use(http.post(`${API}/user/repos`, () => HttpResponse.json({ message: "exists" }, { status: 422 })));
    await expect(
      createGithubClient("t-c3").createRepository({ owner: kim, name: "dup", description: "", private: false }),
    ).rejects.toBeInstanceOf(VcsConflictError);
  });

  it("maps 403 to VcsForbiddenError", async () => {
    server.use(http.post(`${API}/orgs/acme/repos`, () => HttpResponse.json({}, { status: 403 })));
    await expect(
      createGithubClient("t-c4").createRepository({
        owner: { login: "acme", kind: "org", admin: false },
        name: "x",
        description: "",
        private: false,
      }),
    ).rejects.toBeInstanceOf(VcsForbiddenError);
  });
});
