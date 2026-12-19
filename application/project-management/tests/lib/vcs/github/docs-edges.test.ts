import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";

const API = "https://api.github.com";
const base = (o: string, n: string) => `${API}/repos/${o}/${n}/git`;

function mockPulls(repo: { owner: string; name: string }, nodes: unknown[], tree: unknown = { tree: [{ path: "docs/a.md", type: "blob" }] }) {
  server.use(
    http.get(`${base(repo.owner, repo.name)}/ref/heads/main`, () => HttpResponse.json({ object: { sha: "s" } })),
    http.get(`${base(repo.owner, repo.name)}/trees/s`, () => (tree ? HttpResponse.json(tree) : new HttpResponse(null, { status: 204 }))),
    http.post(`${API}/graphql`, async ({ request }) => {
      const { query } = (await request.json()) as { query: string };
      if (query.includes("pullRequests(")) return HttpResponse.json({ data: { repository: { pullRequests: { nodes } } } });
      return HttpResponse.json({ data: { repository: { f0: { text: "x" } } } });
    }),
  );
}

const sparse = (n: number, mergeable: string | null) => ({
  number: n,
  url: `u${n}`,
  title: "t",
  body: null,
  headRefName: `h${n}`,
  headRefOid: `o${n}`,
  baseRefName: "main",
  author: null,
  labels: null,
  files: null,
  mergeable,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
});

describe("readDocs sparse change requests", () => {
  it("fills defaults for missing author, labels, files, body and maps mergeable states", async () => {
    const repo = { owner: "acme", name: "sparse" };
    mockPulls(repo, [sparse(1, "MERGEABLE"), sparse(2, "CONFLICTING"), sparse(3, "UNKNOWN")]);
    const snap = await createGithubClient("t-edge-1").readDocs(repo, "main");
    const crs = snap.changeRequests.map((c) => c.changeRequest);
    expect(crs.map((c) => c.mergeable)).toEqual([true, false, null]);
    expect(crs[0]).toMatchObject({ author: "", body: "", labels: [], changedPaths: [], addedPaths: [], fromFork: false });
    expect(snap.changeRequests[0]).toMatchObject({ filesTruncated: false });
  });

  it("returns an empty snapshot when the tree response has no body", async () => {
    const repo = { owner: "acme", name: "notree" };
    mockPulls(repo, [], null);
    expect((await createGithubClient("t-edge-2").readDocs(repo, "main")).docs).toEqual([]);
  });

  it("treats a missing pullRequests connection as none", async () => {
    const repo = { owner: "acme", name: "nopulls" };
    server.use(
      http.get(`${base("acme", "nopulls")}/ref/heads/main`, () => HttpResponse.json({ object: { sha: "s" } })),
      http.get(`${base("acme", "nopulls")}/trees/s`, () => HttpResponse.json({ tree: [{ path: "docs/a.md", type: "blob" }] })),
      http.post(`${API}/graphql`, async ({ request }) => {
        const { query } = (await request.json()) as { query: string };
        return HttpResponse.json({ data: { repository: query.includes("pullRequests(") ? {} : { f0: { text: "x" } } } });
      }),
    );
    const snap = await createGithubClient("t-edge-3").readDocs(repo, "main");
    expect(snap.changeRequests).toEqual([]);
    expect(snap.docs).toHaveLength(1);
  });
});
