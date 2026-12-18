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
  opts: { sha?: string; truncated?: boolean; pulls?: () => unknown[] } = {},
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
      const repository: Record<string, unknown> = {};
      if (query.includes("pullRequests(")) {
        if (opts.pulls) repository.pullRequests = { nodes: opts.pulls() };
        return HttpResponse.json({ data: { repository } });
      }
      calls.queries.push(query);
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
      changeRequests: [],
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
    expect(snap).toEqual({ commitSha: "sha1", docs: [], truncated: false, changeRequests: [] });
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
      changeRequests: [],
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
      changeRequests: [],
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
      changeRequests: [],
    });
  });

  describe("open change requests", () => {
    let updatedAt = "2026-12-17T01:00:00Z";
    const pull = (head: string, files: { path: string; changeType?: string }[], totalCount = files.length) => ({
      number: 7,
      url: "https://github.com/acme/prs/pull/7",
      title: "FR 추가",
      body: "본문",
      headRefName: "pm/fr-002-abcd",
      headRefOid: head,
      baseRefName: "feat/x",
      author: { login: "kim" },
      labels: { nodes: [{ name: "pm:requirement" }] },
      files: { totalCount, nodes: files },
      mergeable: "CONFLICTING",
      createdAt: "2026-12-17T00:00:00Z",
      updatedAt,
      isCrossRepository: false,
    });

    it("readDocs includes open pm change request docs in same blob batch", async () => {
      const repo = { owner: "acme", name: "prs" };
      const calls = mockRepo(repo, [{ path: "docs/a.md", type: "blob" }], {
        pulls: () => [
          pull("headA", [
            { path: "docs/b.md", changeType: "ADDED" },
            { path: "docs/gone.md", changeType: "DELETED" },
            { path: "src/x.md", changeType: "ADDED" },
          ]),
        ],
      });
      const snap = await createGithubClient("t-docs-pr-1").readDocs(repo, "feat/x");
      expect(calls.queries).toHaveLength(1);
      expect(calls.queries[0]).toContain('"sha1:docs/a.md"');
      expect(calls.queries[0]).toContain('"headA:docs/b.md"');
      expect(calls.queries[0]).not.toContain("gone.md");
      expect(calls.queries[0]).not.toContain("src/x.md");
      expect(snap.docs).toEqual([{ path: "docs/a.md", content: "body of docs/a.md" }]);
      expect(snap.changeRequests).toHaveLength(1);
      const [cr] = snap.changeRequests;
      expect(cr.docs).toEqual([{ path: "docs/b.md", content: "body of docs/b.md" }]);
      expect(cr.filesTruncated).toBe(false);
      expect(cr.changeRequest).toMatchObject({
        id: "7", state: "open", headSha: "headA", headBranch: "pm/fr-002-abcd", baseBranch: "feat/x",
        author: "kim", labels: ["pm:requirement"], mergeable: false,
        changedPaths: ["docs/b.md", "docs/gone.md", "src/x.md"],
      });
    });

    it("readDocs marks slug-only author as byService in app mode", async () => {
      const repo = { owner: "acme", name: "prs-bot" };
      mockRepo(repo, [{ path: "docs/a.md", type: "blob" }], {
        pulls: () => [{ ...pull("headB", [{ path: "docs/b.md" }]), author: { login: "pm-app" } }, pull("headC", [])],
      });
      const app = await createGithubClient("t-docs-pr-3", { mode: "app", appSlug: "pm-app" }).readDocs(repo, "feat/x");
      expect(app.changeRequests.map((c) => c.changeRequest.byService)).toEqual([true, false]);
      // 스냅샷 메모는 저장소·sha 기준이라 OAuth 확인은 다른 저장소로 한다.
      const repo2 = { owner: "acme", name: "prs-bot-oauth" };
      mockRepo(repo2, [{ path: "docs/a.md", type: "blob" }], {
        pulls: () => [{ ...pull("headB", [{ path: "docs/b.md" }]), author: { login: "pm-app" } }, pull("headC", [])],
      });
      const oauth = await createGithubClient("t-docs-pr-4").readDocs(repo2, "feat/x");
      expect(oauth.changeRequests.map((c) => c.changeRequest.byService)).toEqual([false, false]);
    });

    it("memo key changes when change request head moves", async () => {
      const repo = { owner: "acme", name: "prs-memo" };
      let head = "h1";
      const calls = mockRepo(repo, [{ path: "docs/a.md", type: "blob" }], {
        pulls: () => [pull(head, [{ path: "docs/b.md" }])],
      });
      const c = createGithubClient("t-docs-pr-2");
      await c.readDocs(repo, "feat/x");
      await c.readDocs(repo, "feat/x");
      expect(calls.queries).toHaveLength(1);
      head = "h2";
      const moved = await c.readDocs(repo, "feat/x");
      expect(calls.queries).toHaveLength(2);
      expect(calls.queries[1]).toContain('"h2:docs/b.md"');
      expect(moved.changeRequests[0].changeRequest.headSha).toBe("h2");
    });

    it("memo key changes when change request metadata changes without a new commit", async () => {
      const repo = { owner: "acme", name: "prs-meta" };
      updatedAt = "2026-12-17T01:00:00Z";
      const calls = mockRepo(repo, [{ path: "docs/a.md", type: "blob" }], {
        pulls: () => [pull("h1", [{ path: "docs/b.md" }])],
      });
      const c = createGithubClient("t-docs-pr-meta");
      await c.readDocs(repo, "feat/x");
      updatedAt = "2026-12-17T02:00:00Z";
      await c.readDocs(repo, "feat/x");
      expect(calls.queries).toHaveLength(2);
    });

    it("assigns change request docs to the right owner when blobs spill into a second chunk", async () => {
      const repo = { owner: "acme", name: "prs-spill" };
      const tree = Array.from({ length: 99 }, (_, i) => ({ path: `docs/f${i}.md`, type: "blob" }));
      const calls = mockRepo(repo, tree, {
        pulls: () => [pull("h1", [{ path: "docs/p1.md" }, { path: "docs/p2.md" }, { path: "docs/p3.md" }])],
      });
      const snap = await createGithubClient("t-docs-pr-spill").readDocs(repo, "feat/x");
      expect(calls.queries).toHaveLength(2);
      expect(snap.docs).toHaveLength(99);
      expect(snap.changeRequests[0].docs.map((d) => d.path)).toEqual(["docs/p1.md", "docs/p2.md", "docs/p3.md"]);
    });

    it("derives addedPaths and fromFork", async () => {
      const repo = { owner: "acme", name: "prs-added" };
      mockRepo(repo, [{ path: "docs/a.md", type: "blob" }], {
        pulls: () => [
          { ...pull("h1", [{ path: "docs/b.md", changeType: "ADDED" }, { path: "docs/a.md", changeType: "MODIFIED" }]), isCrossRepository: true },
        ],
      });
      const [cr] = (await createGithubClient("t-docs-pr-added").readDocs(repo, "feat/x")).changeRequests;
      expect(cr.changeRequest.addedPaths).toEqual(["docs/b.md"]);
      expect(cr.changeRequest.fromFork).toBe(true);
    });

    it("flags filesTruncated over 100", async () => {
      const repo = { owner: "acme", name: "prs-trunc" };
      mockRepo(repo, [{ path: "docs/a.md", type: "blob" }], {
        pulls: () => [pull("h1", [{ path: "docs/b.md" }], 101)],
      });
      const snap = await createGithubClient("t-docs-pr-3").readDocs(repo, "feat/x");
      expect(snap.changeRequests[0].filesTruncated).toBe(true);
    });
  });
});
