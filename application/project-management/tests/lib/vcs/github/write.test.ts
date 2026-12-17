import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";
import { githubFetch } from "@/lib/vcs/github/http";
import { VcsConflictError, VcsNotFoundError, VcsProtectedError } from "@/lib/vcs/types";

const API = "https://api.github.com";
const R = `${API}/repos/acme/app`;
const repo = { owner: "acme", name: "app" };
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

interface Calls {
  order: string[];
  refs: (string | null)[];
  tree?: Record<string, unknown>;
  commit?: Record<string, unknown>;
  ref?: Record<string, unknown>;
}

function mockCommit(opts: { head?: string; blobs?: Record<string, string | null>; patch?: () => Response }): Calls {
  const calls: Calls = { order: [], refs: [] };
  const head = opts.head ?? "head1";
  server.use(
    http.get(`${R}/git/ref/heads/feat`, () => {
      calls.order.push("ref");
      return HttpResponse.json({ object: { sha: head } });
    }),
    http.get(`${R}/git/commits/${head}`, () => HttpResponse.json({ sha: head, tree: { sha: "tree1" } })),
    http.get(`${R}/contents/*`, ({ request, params }) => {
      const path = decodeURIComponent(params["0"] as string);
      calls.order.push(`contents:${path}`);
      calls.refs.push(new URL(request.url).searchParams.get("ref"));
      const sha = opts.blobs?.[path];
      return sha ? HttpResponse.json({ sha, content: b64("x"), encoding: "base64" }) : new HttpResponse(null, { status: 404 });
    }),
    http.post(`${R}/git/trees`, async ({ request }) => {
      calls.order.push("tree");
      calls.tree = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({ sha: "tree2" }, { status: 201 });
    }),
    http.post(`${R}/git/commits`, async ({ request }) => {
      calls.order.push("commit");
      calls.commit = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({ sha: "commit2" }, { status: 201 });
    }),
    http.patch(`${R}/git/refs/heads/feat`, async ({ request }) => {
      calls.order.push("patch");
      calls.ref = (await request.json()) as Record<string, unknown>;
      return opts.patch ? opts.patch() : HttpResponse.json({ object: { sha: "commit2" } });
    }),
  );
  return calls;
}

describe("commitFiles", () => {
  it("creates tree, commit and fast-forwards ref", async () => {
    const calls = mockCommit({ blobs: { "docs/a.md": "blobA", "docs/old.md": "blobOld" } });
    const res = await createGithubClient("t-w1").commitFiles(repo, "feat", {
      message: "msg",
      expectedHeadSha: "head1",
      files: [
        { path: "docs/a.md", content: "A2", baseBlobSha: "blobA" },
        { path: "docs/new.md", content: "N", baseBlobSha: null },
        { path: "docs/old.md", content: null, baseBlobSha: "blobOld" },
      ],
    });
    expect(res).toEqual({ commitSha: "commit2" });
    expect(calls.refs.every((r) => r === "head1")).toBe(true);
    expect(calls.order).toEqual([
      "ref",
      "contents:docs/a.md",
      "contents:docs/new.md",
      "contents:docs/old.md",
      "tree",
      "commit",
      "patch",
    ]);
    expect(calls.tree).toEqual({
      base_tree: "tree1",
      tree: [
        { path: "docs/a.md", mode: "100644", type: "blob", content: "A2" },
        { path: "docs/new.md", mode: "100644", type: "blob", content: "N" },
        { path: "docs/old.md", mode: "100644", type: "blob", sha: null },
      ],
    });
    expect(calls.commit).toMatchObject({ message: "msg", tree: "tree2", parents: ["head1"] });
    expect(calls.ref).toEqual({ sha: "commit2", force: false });
  });

  it("throws VcsConflictError on blob sha mismatch", async () => {
    const calls = mockCommit({ blobs: { "docs/a.md": "other" } });
    await expect(
      createGithubClient("t-w2").commitFiles(repo, "feat", {
        message: "m",
        files: [{ path: "docs/a.md", content: "A", baseBlobSha: "blobA" }],
      }),
    ).rejects.toBeInstanceOf(VcsConflictError);
    expect(calls.order).not.toContain("tree");
  });

  it("throws VcsConflictError when new file already exists", async () => {
    mockCommit({ blobs: { "docs/a.md": "blobA" } });
    await expect(
      createGithubClient("t-w3").commitFiles(repo, "feat", {
        message: "m",
        files: [{ path: "docs/a.md", content: "A", baseBlobSha: null }],
      }),
    ).rejects.toBeInstanceOf(VcsConflictError);
  });

  it("throws VcsConflictError when expectedHeadSha differs", async () => {
    const calls = mockCommit({ head: "head2" });
    await expect(
      createGithubClient("t-w4").commitFiles(repo, "feat", {
        message: "m",
        expectedHeadSha: "head1",
        files: [{ path: "docs/n.md", content: "A", baseBlobSha: null }],
      }),
    ).rejects.toBeInstanceOf(VcsConflictError);
    expect(calls.order).toEqual(["ref"]);
  });

  it("throws VcsProtectedError on protected ref update", async () => {
    mockCommit({
      patch: () => HttpResponse.json({ message: "Protected branch update failed" }, { status: 422 }),
    });
    await expect(
      createGithubClient("t-w5").commitFiles(repo, "feat", {
        message: "m",
        files: [{ path: "docs/n.md", content: "A", baseBlobSha: null }],
      }),
    ).rejects.toBeInstanceOf(VcsProtectedError);
  });

  it("throws VcsConflictError on non-fast-forward 422", async () => {
    mockCommit({ patch: () => HttpResponse.json({ message: "Update is not a fast forward" }, { status: 422 }) });
    await expect(
      createGithubClient("t-w6").commitFiles(repo, "feat", {
        message: "m",
        files: [{ path: "docs/n.md", content: "A", baseBlobSha: null }],
      }),
    ).rejects.toBeInstanceOf(VcsConflictError);
  });
});

describe("readFile / branches / labels", () => {
  it("readFile decodes base64 and returns blobSha / null on 404", async () => {
    server.use(
      http.get(`${R}/contents/*`, ({ params }) => {
        const path = decodeURIComponent(params["0"] as string);
        return path === "docs/a.md"
          ? HttpResponse.json({ sha: "b1", content: b64("한글\n") + "\n", encoding: "base64" })
          : new HttpResponse(null, { status: 404 });
      }),
    );
    const c = createGithubClient("t-r1");
    expect(await c.readFile(repo, "main", "docs/a.md")).toEqual({ content: "한글\n", blobSha: "b1" });
    expect(await c.readFile(repo, "main", "docs/none.md")).toBeNull();
  });

  it("readFile falls back to the blob API for files over 1MB", async () => {
    server.use(
      http.get(`${R}/contents/*`, () => HttpResponse.json({ sha: "big1", content: "", encoding: "none" })),
      http.get(`${R}/git/blobs/big1`, () => HttpResponse.json({ sha: "big1", content: b64("큰 파일\n"), encoding: "base64" })),
    );
    expect(await createGithubClient("t-big").readFile(repo, "main", "docs/big.md")).toEqual({
      content: "큰 파일\n",
      blobSha: "big1",
    });
  });

  it("commitFiles on a missing branch throws VcsNotFoundError", async () => {
    server.use(http.get(`${R}/git/ref/heads/gone`, () => new HttpResponse(null, { status: 404 })));
    await expect(
      createGithubClient("t-gone").commitFiles(repo, "gone", { message: "m", files: [] }),
    ).rejects.toBeInstanceOf(VcsNotFoundError);
  });

  it("getBranchHead returns sha or null; createBranch posts the ref", async () => {
    let body: unknown;
    server.use(
      http.get(`${R}/git/ref/heads/main`, () => HttpResponse.json({ object: { sha: "s1" } })),
      http.get(`${R}/git/ref/heads/nope`, () => new HttpResponse(null, { status: 404 })),
      http.post(`${R}/git/refs`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    const c = createGithubClient("t-b1");
    expect(await c.getBranchHead(repo, "main")).toBe("s1");
    expect(await c.getBranchHead(repo, "nope")).toBeNull();
    await c.createBranch(repo, "pm/req-001-ab12", "s1");
    expect(body).toEqual({ ref: "refs/heads/pm/req-001-ab12", sha: "s1" });
  });

  it("deleteBranch issues DELETE on the ref and ignores a missing ref", async () => {
    const hits: string[] = [];
    server.use(
      http.delete(`${R}/git/refs/heads/pm/x`, () => {
        hits.push("pm/x");
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(`${R}/git/refs/heads/gone`, () => HttpResponse.json({ message: "Reference does not exist" }, { status: 422 })),
    );
    const c = createGithubClient("t-b3");
    await c.deleteBranch(repo, "pm/x");
    await c.deleteBranch(repo, "gone");
    expect(hits).toEqual(["pm/x"]);
  });

  it("createBranch maps 422 to VcsConflictError", async () => {
    server.use(http.post(`${R}/git/refs`, () => HttpResponse.json({ message: "Reference already exists" }, { status: 422 })));
    await expect(createGithubClient("t-b2").createBranch(repo, "x", "s")).rejects.toBeInstanceOf(VcsConflictError);
  });

  it("ensureLabels creates only missing labels", async () => {
    const created: unknown[] = [];
    server.use(
      http.get(`${R}/labels/:name`, ({ params }) =>
        params.name === "pm:request" ? HttpResponse.json({ name: "pm:request" }) : new HttpResponse(null, { status: 404 }),
      ),
      http.post(`${R}/labels`, async ({ request }) => {
        const b = (await request.json()) as { name: string };
        created.push(b);
        return b.name === "pm:direct"
          ? HttpResponse.json({ message: "Validation Failed" }, { status: 422 })
          : HttpResponse.json(b, { status: 201 });
      }),
    );
    await createGithubClient("t-l1").ensureLabels(repo, ["pm:request", "pm:requirement", "pm:direct"]);
    expect(created).toEqual([
      { name: "pm:requirement", color: "5319e7" },
      { name: "pm:direct", color: "5319e7" },
    ]);
  });
});

describe("githubFetch allowStatus", () => {
  it("returns 422 body without throwing", async () => {
    server.use(http.post(`${API}/x422`, () => HttpResponse.json({ message: "Protected" }, { status: 422 })));
    const res = await githubFetch<{ message: string }>("t-as", "/x422", { method: "POST", body: {}, allowStatus: [422] });
    expect(res.status).toBe(422);
    expect(res.data).toEqual({ message: "Protected" });
    await expect(githubFetch("t-as", "/x422", { method: "POST", body: {} })).rejects.toThrow();
  });
});
