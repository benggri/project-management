import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";

const R = "https://api.github.com/repos/acme/app";
const repo = { owner: "acme", name: "app" };
const client = () => createGithubClient("tok");
const empty = () => new HttpResponse(null, { status: 204 });

const sparsePull = {
  number: 5,
  html_url: "https://github.com/acme/app/pull/5",
  title: "T",
  body: null,
  state: "closed",
  merged_at: null,
  base: { ref: "main" },
  head: { ref: "x", sha: "s" },
  user: null,
  created_at: "a",
  updated_at: "b",
};

describe("github change requests with sparse payloads", () => {
  it("maps a closed PR that has no body, author, labels, files or repos", async () => {
    server.use(
      http.get(`${R}/pulls/5`, () => HttpResponse.json(sparsePull)),
      http.get(`${R}/pulls/5/files`, empty),
    );
    expect(await client().getChangeRequest(repo, "5")).toMatchObject({
      body: "",
      state: "closed",
      author: "",
      labels: [],
      changedPaths: [],
      addedPaths: [],
      fromFork: false,
      mergeable: null,
    });
  });

  it("returns null when the PR payload is empty", async () => {
    server.use(http.get(`${R}/pulls/5`, empty));
    expect(await client().getChangeRequest(repo, "5")).toBeNull();
  });

  it("createChangeRequest fails when GitHub returns nothing and skips labels when none are given", async () => {
    server.use(http.post(`${R}/pulls`, empty));
    await expect(client().createChangeRequest(repo, { head: "h", base: "main", title: "t", body: "", labels: [] })).rejects.toThrow("no change request");
    server.use(
      http.post(`${R}/pulls`, () => HttpResponse.json(sparsePull, { status: 201 })),
      http.get(`${R}/pulls/5/files`, () => HttpResponse.json([{ filename: "docs/a.md", status: "added" }])),
    );
    expect(await client().createChangeRequest(repo, { head: "h", base: "main", title: "t", body: "", labels: [] })).toMatchObject({ addedPaths: ["docs/a.md"] });
  });

  it("listReviews tolerates empty payloads, pending reviews and missing users", async () => {
    server.use(
      http.get(`${R}/pulls/5/reviews`, () =>
        HttpResponse.json([
          { user: null, body: null, submitted_at: "2026-01-01T00:00:00Z", state: "APPROVED" },
          { user: { login: "a" }, body: "x", state: "COMMENTED" },
          { user: { login: "b" }, body: "y", submitted_at: "2026-01-02T00:00:00Z", state: "PENDING" },
        ]),
      ),
      http.get(`${R}/issues/5/comments`, () => HttpResponse.json([{ user: null, body: null, created_at: "2026-01-03T00:00:00Z" }])),
    );
    expect(await client().listReviews(repo, "5")).toEqual([
      { author: "", body: "", at: "2026-01-01T00:00:00Z", verdict: "approve" },
      { author: "", body: "", at: "2026-01-03T00:00:00Z", verdict: "comment" },
    ]);
    server.use(http.get(`${R}/pulls/5/reviews`, empty), http.get(`${R}/issues/5/comments`, empty));
    expect(await client().listReviews(repo, "5")).toEqual([]);
  });

  it("review 422 without a message is an input error", async () => {
    server.use(http.post(`${R}/pulls/5/reviews`, () => new HttpResponse(null, { status: 422 })));
    await expect(client().reviewChangeRequest(repo, "5", { verdict: "approve", body: "" })).rejects.toThrow("rejected the review");
  });

  it("merge keeps the head branch when it is the base branch and tolerates a missing pull", async () => {
    let deleted = false;
    server.use(
      http.get(R, empty),
      http.put(`${R}/pulls/5/merge`, () => HttpResponse.json({ merged: true })),
      http.get(`${R}/pulls/5`, () => HttpResponse.json({ ...sparsePull, head: { ref: "main", sha: "s", repo: { full_name: "acme/app" } } })),
      http.delete(`${R}/git/refs/heads/main`, () => {
        deleted = true;
        return empty();
      }),
    );
    await client().mergeChangeRequest(repo, "5", { expectedHeadSha: "s" });
    expect(deleted).toBe(false);
    server.use(http.get(`${R}/pulls/5`, empty));
    await expect(client().mergeChangeRequest(repo, "5", { expectedHeadSha: "s" })).resolves.toBeUndefined();
  });

  it("merge 405 on a PR that cannot be read is treated as protection", async () => {
    server.use(
      http.get(R, () => HttpResponse.json({ allow_squash_merge: false, allow_merge_commit: false, allow_rebase_merge: false })),
      http.put(`${R}/pulls/5/merge`, () => HttpResponse.json({}, { status: 405 })),
      http.get(`${R}/pulls/5`, () => HttpResponse.json({}, { status: 404 })),
    );
    await expect(client().mergeChangeRequest(repo, "5", { expectedHeadSha: "s" })).rejects.toThrow("branch protection");
  });

  it("createConversation maps a closed Issue and fails on empty payloads; updateConversation maps completed", async () => {
    server.use(http.post(`${R}/issues`, () => HttpResponse.json({ number: 3, html_url: "u", state: "closed" }, { status: 201 })));
    expect(await client().createConversation(repo, { title: "t", body: "", labels: [] })).toMatchObject({ state: "closed" });
    server.use(http.post(`${R}/issues`, empty));
    await expect(client().createConversation(repo, { title: "t", body: "", labels: [] })).rejects.toThrow("no conversation");
    let body: Record<string, unknown> = {};
    server.use(
      http.patch(`${R}/issues/3`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({});
      }),
    );
    await client().updateConversation(repo, "3", { state: "closed", closeReason: "completed" });
    expect(body).toMatchObject({ state_reason: "completed" });
  });
});
