import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";
import { VcsForbiddenError } from "@/lib/vcs/types";

const API = "https://api.github.com";

interface Mock {
  trees: number;
  queries: string[];
}

function mockRepo(
  repo: { owner: string; name: string },
  tree: { path: string; type: string }[],
  opts: { sha?: string; truncated?: boolean } = {},
): Mock {
  const sha = opts.sha ?? "sha1";
  const calls: Mock = { trees: 0, queries: [] };
  const base = `${API}/repos/${repo.owner}/${repo.name}/git`;
  server.use(
    http.get(`${base}/ref/heads/feat/x`, () => HttpResponse.json({ object: { sha } })),
    http.get(`${base}/trees/${sha}`, () => {
      calls.trees += 1;
      return HttpResponse.json({ sha, tree, truncated: opts.truncated ?? false });
    }),
    http.post(`${API}/graphql`, async ({ request }) => {
      const { query } = (await request.json()) as { query: string };
      calls.queries.push(query);
      const repository: Record<string, unknown> = {};
      for (const m of query.matchAll(/(f\d+): object\(expression:("(?:[^"\\]|\\.)*")\)/g)) {
        const expr = JSON.parse(m[2]) as string;
        repository[m[1]] = { text: `body of ${expr.slice(expr.indexOf(":") + 1)}` };
      }
      return HttpResponse.json({ data: { repository } });
    }),
  );
  return calls;
}

describe("github client: readDocs", () => {
  it("reads only docs/**/*.md blobs", async () => {
    const repo = { owner: "acme", name: "only-md" };
    const calls = mockRepo(repo, [
      { path: "docs/a.md", type: "blob" },
      { path: "docs/x.png", type: "blob" },
      { path: "docs/sub", type: "tree" },
      { path: "src/b.md", type: "blob" },
    ]);
    const snap = await createGithubClient("t-docs-1").readDocs(repo, "feat/x");
    expect(snap).toEqual({
      commitSha: "sha1",
      docs: [{ path: "docs/a.md", content: "body of docs/a.md" }],
      truncated: false,
    });
    expect(calls.queries).toHaveLength(1);
    expect(calls.queries[0]).toContain('"sha1:docs/a.md"');
    expect(calls.queries[0]).not.toContain("src/b.md");
  });

  it("chunks graphql by 100", async () => {
    const repo = { owner: "acme", name: "chunky" };
    const tree = Array.from({ length: 150 }, (_, i) => ({ path: `docs/f${i}.md`, type: "blob" }));
    const calls = mockRepo(repo, tree);
    const snap = await createGithubClient("t-docs-2").readDocs(repo, "feat/x");
    expect(calls.queries).toHaveLength(2);
    expect(snap.docs).toHaveLength(150);
    expect(snap.docs[149]).toEqual({ path: "docs/f149.md", content: "body of docs/f149.md" });
  });

  it("propagates truncated", async () => {
    const repo = { owner: "acme", name: "trunc" };
    mockRepo(repo, [{ path: "docs/a.md", type: "blob" }], { truncated: true });
    const snap = await createGithubClient("t-docs-3").readDocs(repo, "feat/x");
    expect(snap.truncated).toBe(true);
  });

  it("excludes blobs with null text", async () => {
    const repo = { owner: "acme", name: "nulltext" };
    mockRepo(repo, [
      { path: "docs/a.md", type: "blob" },
      { path: "docs/b.md", type: "blob" },
    ]);
    server.use(
      http.post(`${API}/graphql`, () =>
        HttpResponse.json({
          data: { repository: { f0: { text: null }, f1: { text: "B" } } },
        }),
      ),
    );
    const snap = await createGithubClient("t-docs-4").readDocs(repo, "feat/x");
    expect(snap.docs).toEqual([{ path: "docs/b.md", content: "B" }]);
  });

  it("returns empty snapshot when docs missing", async () => {
    const repo = { owner: "acme", name: "nodocs" };
    const calls = mockRepo(repo, [{ path: "src/b.md", type: "blob" }]);
    const snap = await createGithubClient("t-docs-5").readDocs(repo, "feat/x");
    expect(snap).toEqual({ commitSha: "sha1", docs: [], truncated: false });
    expect(calls.queries).toHaveLength(0);
  });

  it("returns empty snapshot when branch missing", async () => {
    const repo = { owner: "acme", name: "nobranch" };
    server.use(
      http.get(`${API}/repos/acme/nobranch/git/ref/heads/gone`, () => new HttpResponse(null, { status: 404 })),
    );
    expect(await createGithubClient("t-docs-6").readDocs(repo, "gone")).toEqual({
      commitSha: null,
      docs: [],
      truncated: false,
    });
  });

  it("reuses snapshot for same commit", async () => {
    const repo = { owner: "acme", name: "memo" };
    const calls = mockRepo(repo, [{ path: "docs/a.md", type: "blob" }]);
    const c = createGithubClient("t-docs-7");
    const first = await c.readDocs(repo, "feat/x");
    const second = await c.readDocs(repo, "feat/x");
    expect(second).toEqual(first);
    expect(calls.trees).toBe(1);
    expect(calls.queries).toHaveLength(1);
  });

  it("does not serve memoized docs to another token that cannot see the ref", async () => {
    const repo = { owner: "acme", name: "memo-authz" };
    const calls = mockRepo(repo, [{ path: "docs/a.md", type: "blob" }]);
    const a = await createGithubClient("t-docs-8a").readDocs(repo, "feat/x");
    expect(a.docs).toHaveLength(1);
    const trees = calls.trees;
    const queries = calls.queries.length;

    server.use(
      http.get(`${API}/repos/acme/memo-authz/git/ref/heads/feat/x`, ({ request }) =>
        new HttpResponse(null, {
          status: request.headers.get("authorization") === "Bearer t-docs-8b" ? 404 : 403,
        }),
      ),
    );
    expect(await createGithubClient("t-docs-8b").readDocs(repo, "feat/x")).toEqual({
      commitSha: null,
      docs: [],
      truncated: false,
    });
    await expect(createGithubClient("t-docs-8c").readDocs(repo, "feat/x")).rejects.toBeInstanceOf(
      VcsForbiddenError,
    );
    expect(calls.trees).toBe(trees);
    expect(calls.queries).toHaveLength(queries);
  });

  it("throws and does not memoize when graphql repository is null", async () => {
    const repo = { owner: "acme", name: "null-repo" };
    mockRepo(repo, [{ path: "docs/a.md", type: "blob" }]);
    server.use(
      http.post(`${API}/graphql`, () => HttpResponse.json({ data: { repository: null } })),
    );
    const c = createGithubClient("t-docs-9");
    await expect(c.readDocs(repo, "feat/x")).rejects.toThrow("incomplete docs response");

    const ok = mockRepo(repo, [{ path: "docs/a.md", type: "blob" }]);
    const snap = await c.readDocs(repo, "feat/x");
    expect(snap.docs).toHaveLength(1);
    expect(ok.trees).toBe(1);
  });

  it("does not memoize when an expected alias is missing", async () => {
    const repo = { owner: "acme", name: "missing-alias" };
    mockRepo(repo, [
      { path: "docs/a.md", type: "blob" },
      { path: "docs/b.md", type: "blob" },
    ]);
    server.use(
      http.post(`${API}/graphql`, () =>
        HttpResponse.json({ data: { repository: { f0: { text: "A" } } } }),
      ),
    );
    const c = createGithubClient("t-docs-10");
    const partial = await c.readDocs(repo, "feat/x");
    expect(partial.docs).toEqual([{ path: "docs/a.md", content: "A" }]);

    const ok = mockRepo(repo, [
      { path: "docs/a.md", type: "blob" },
      { path: "docs/b.md", type: "blob" },
    ]);
    const full = await c.readDocs(repo, "feat/x");
    expect(full.docs).toHaveLength(2);
    expect(ok.queries).toHaveLength(1);
  });

  it("treats 409 (empty repository) as an empty snapshot", async () => {
    server.use(
      http.get(`${API}/repos/acme/empty/git/ref/heads/main`, () =>
        HttpResponse.json({ message: "Git Repository is empty." }, { status: 409 }),
      ),
    );
    expect(await createGithubClient("t-empty").readDocs({ owner: "acme", name: "empty" }, "main")).toEqual({
      commitSha: null,
      docs: [],
      truncated: false,
    });
  });
});
