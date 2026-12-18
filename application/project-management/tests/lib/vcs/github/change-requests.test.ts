import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";
import {
  VcsChangeRequestPartialError,
  VcsConflictError,
  VcsForbiddenError,
  VcsMergeConflictError,
  VcsProtectedError,
} from "@/lib/vcs/types";

const R = "https://api.github.com/repos/acme/app";
const repo = { owner: "acme", name: "app" };
const client = () => createGithubClient("tok");

const ghPull = (over: Record<string, unknown> = {}) => ({
  number: 34,
  html_url: "https://github.com/acme/app/pull/34",
  title: "T",
  body: "B",
  state: "open",
  merged_at: null,
  base: { ref: "main", repo: { full_name: "acme/app" } },
  head: { ref: "pm/req-001-abcd", sha: "sha1", repo: { full_name: "acme/app" } },
  user: { login: "kim" },
  labels: [{ name: "pm:request" }],
  mergeable: true,
  created_at: "2026-12-17T00:00:00Z",
  updated_at: "2026-12-17T01:00:00Z",
  ...over,
});

function mockMerge(opts: {
  repoFlags?: Record<string, unknown>;
  mergeStatus?: number;
  pull?: Record<string, unknown>;
}) {
  const seen: { merge?: Record<string, unknown>; deleted: boolean } = { deleted: false };
  server.use(
    http.get(R, () => HttpResponse.json(opts.repoFlags ?? {})),
    http.put(`${R}/pulls/34/merge`, async ({ request }) => {
      seen.merge = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({ merged: true }, { status: opts.mergeStatus ?? 200 });
    }),
    http.get(`${R}/pulls/34`, () => HttpResponse.json(ghPull(opts.pull))),
    http.get(`${R}/pulls/34/files`, () => HttpResponse.json([])),
    http.delete(`${R}/git/refs/heads/pm/req-001-abcd`, () => {
      seen.deleted = true;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return seen;
}

describe("change requests", () => {
  it("createChangeRequest surfaces the created PR when label attachment fails", async () => {
    server.use(
      http.post(`${R}/pulls`, () => HttpResponse.json(ghPull({ number: 7 }), { status: 201 })),
      http.post(`${R}/issues/7/labels`, () => HttpResponse.json({ message: "boom" }, { status: 500 })),
      http.get(`${R}/pulls/7/files`, () => HttpResponse.json([{ filename: "docs/a.md" }])),
    );
    const err = await client()
      .createChangeRequest(repo, { head: "h", base: "main", title: "t", body: "", labels: ["pm:request"] })
      .catch((e) => e);
    expect(err).toBeInstanceOf(VcsChangeRequestPartialError);
    expect(err.changeRequest.id).toBe("7");
  });

  it("createChangeRequest adds labels and maps fields", async () => {
    let pullBody: Record<string, unknown> = {};
    let labelBody: Record<string, unknown> = {};
    server.use(
      http.post(`${R}/pulls`, async ({ request }) => {
        pullBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(ghPull({ labels: [] }), { status: 201 });
      }),
      http.post(`${R}/issues/34/labels`, async ({ request }) => {
        labelBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json([]);
      }),
      http.get(`${R}/pulls/34/files`, () => HttpResponse.json([{ filename: "docs/a.md" }])),
    );
    const cr = await client().createChangeRequest(repo, {
      head: "pm/req-001-abcd",
      base: "main",
      title: "T",
      body: "B",
      labels: ["pm:request"],
    });
    expect(pullBody).toEqual({ head: "pm/req-001-abcd", base: "main", title: "T", body: "B" });
    expect(labelBody).toEqual({ labels: ["pm:request"] });
    expect(cr).toMatchObject({
      id: "34",
      url: "https://github.com/acme/app/pull/34",
      state: "open",
      baseBranch: "main",
      headBranch: "pm/req-001-abcd",
      headSha: "sha1",
      author: "kim",
      labels: ["pm:request"],
      changedPaths: ["docs/a.md"],
      mergeable: true,
    });
  });

  it("getChangeRequest returns merged state and null on 404", async () => {
    server.use(
      http.get(`${R}/pulls/34`, () => HttpResponse.json(ghPull({ state: "closed", merged_at: "2026-12-17T02:00:00Z" }))),
      http.get(`${R}/pulls/34/files`, () => HttpResponse.json([])),
      http.get(`${R}/pulls/99`, () => new HttpResponse(null, { status: 404 })),
    );
    expect((await client().getChangeRequest(repo, "34"))?.state).toBe("merged");
    expect(await client().getChangeRequest(repo, "99")).toBeNull();
  });

  it("merge picks squash when allowed", async () => {
    const seen = mockMerge({ repoFlags: { allow_squash_merge: true, allow_merge_commit: true } });
    await client().mergeChangeRequest(repo, "34", { expectedHeadSha: "sha1" });
    expect(seen.merge).toEqual({ sha: "sha1", merge_method: "squash" });
    expect(seen.deleted).toBe(true);
  });

  it("merge does not delete a fork head branch", async () => {
    const seen = mockMerge({
      pull: { head: { ref: "develop", sha: "sha1", repo: { full_name: "fork/app" } } },
    });
    await client().mergeChangeRequest(repo, "34", { expectedHeadSha: "sha1" });
    expect(seen.deleted).toBe(false);
  });

  it("merge resolves when cleanup fetch fails", async () => {
    const seen = mockMerge({});
    server.use(http.get(`${R}/pulls/34`, () => new HttpResponse(null, { status: 500 })));
    await expect(client().mergeChangeRequest(repo, "34", { expectedHeadSha: "sha1" })).resolves.toBeUndefined();
    expect(seen.merge).toBeDefined();
  });

  it("merge falls back to merge", async () => {
    const seen = mockMerge({ repoFlags: { allow_squash_merge: false, allow_merge_commit: true } });
    await client().mergeChangeRequest(repo, "34", { expectedHeadSha: "sha1" });
    expect(seen.merge?.merge_method).toBe("merge");
  });

  it("merge falls back to rebase when only rebase is allowed", async () => {
    const seen = mockMerge({ repoFlags: { allow_squash_merge: false, allow_merge_commit: false, allow_rebase_merge: true } });
    await client().mergeChangeRequest(repo, "34", { expectedHeadSha: "sha1" });
    expect(seen.merge?.merge_method).toBe("rebase");
  });

  it("merge defaults to squash when the repo reports no merge flags", async () => {
    const seen = mockMerge({ repoFlags: {} });
    await client().mergeChangeRequest(repo, "34", { expectedHeadSha: "sha1" });
    expect(seen.merge?.merge_method).toBe("squash");
  });

  it("merge 409 → VcsConflictError", async () => {
    mockMerge({ mergeStatus: 409 });
    await expect(client().mergeChangeRequest(repo, "34", { expectedHeadSha: "old" })).rejects.toBeInstanceOf(
      VcsConflictError,
    );
  });

  it("merge 405 with mergeable false → VcsMergeConflictError", async () => {
    mockMerge({ mergeStatus: 405, pull: { mergeable: false } });
    await expect(client().mergeChangeRequest(repo, "34", { expectedHeadSha: "sha1" })).rejects.toBeInstanceOf(
      VcsMergeConflictError,
    );
  });

  it("merge 405 otherwise → VcsProtectedError", async () => {
    mockMerge({ mergeStatus: 405, pull: { mergeable: true } });
    await expect(client().mergeChangeRequest(repo, "34", { expectedHeadSha: "sha1" })).rejects.toBeInstanceOf(
      VcsProtectedError,
    );
  });

  it("review maps verdict and 422 → VcsForbiddenError", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${R}/pulls/34/reviews`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({});
      }),
    );
    await client().reviewChangeRequest(repo, "34", { verdict: "request-changes", body: "no" });
    expect(body).toEqual({ event: "REQUEST_CHANGES", body: "no" });

    server.use(
      http.post(`${R}/pulls/34/reviews`, () => HttpResponse.json({ message: "own PR" }, { status: 422 })),
    );
    await expect(
      client().reviewChangeRequest(repo, "34", { verdict: "approve", body: "" }),
    ).rejects.toBeInstanceOf(VcsForbiddenError);
  });

  it("review 422 for a validation problem is not reported as forbidden", async () => {
    server.use(
      http.post(`${R}/pulls/34/reviews`, () => HttpResponse.json({ message: "Review body can't be blank" }, { status: 422 })),
    );
    const err = await client().reviewChangeRequest(repo, "34", { verdict: "request-changes", body: "" }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(VcsForbiddenError);
  });

  it("updateChangeRequest patches fields", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.patch(`${R}/pulls/34`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(ghPull());
      }),
    );
    await client().updateChangeRequest(repo, "34", { title: "N", state: "closed" });
    expect(body).toEqual({ title: "N", state: "closed" });
  });

  it("listReviews merges reviews and comments sorted by time", async () => {
    server.use(
      http.get(`${R}/pulls/34/reviews`, () =>
        HttpResponse.json([
          { user: { login: "a" }, body: "ok", submitted_at: "2026-12-17T03:00:00Z", state: "APPROVED" },
          { user: { login: "d" }, body: "old", submitted_at: "2026-12-17T02:00:00Z", state: "DISMISSED" },
          { user: { login: "p" }, body: "", submitted_at: "2026-12-17T00:30:00Z", state: "PENDING" },
        ]),
      ),
      http.get(`${R}/issues/34/comments`, () =>
        HttpResponse.json([{ user: { login: "b" }, body: "hi", created_at: "2026-12-17T01:00:00Z" }]),
      ),
    );
    const list = await client().listReviews(repo, "34");
    expect(list).toEqual([
      { author: "b", body: "hi", at: "2026-12-17T01:00:00Z", verdict: "comment" },
      { author: "d", body: "old", at: "2026-12-17T02:00:00Z", verdict: "comment" },
      { author: "a", body: "ok", at: "2026-12-17T03:00:00Z", verdict: "approve" },
    ]);
  });
});

describe("conversations", () => {
  it("createConversation posts with labels and maps", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${R}/issues`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ number: 7, html_url: "https://github.com/acme/app/issues/7", state: "open" }, { status: 201 });
      }),
    );
    const c = await client().createConversation(repo, { title: "T", body: "B", labels: ["pm:request"] });
    expect(body).toEqual({ title: "T", body: "B", labels: ["pm:request"] });
    expect(c).toEqual({ id: "7", url: "https://github.com/acme/app/issues/7", state: "open" });
  });

  it("updateConversation maps not-planned", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.patch(`${R}/issues/7`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({});
      }),
    );
    await client().updateConversation(repo, "7", { state: "closed", closeReason: "not-planned" });
    expect(body).toEqual({ state: "closed", state_reason: "not_planned" });
  });

  it("listConversationComments maps issue comments in order", async () => {
    server.use(
      http.get(`${R}/issues/7/comments`, () =>
        HttpResponse.json([
          { user: { login: "a" }, body: "first", created_at: "2026-12-17T01:00:00Z" },
          { user: null, body: null, created_at: "2026-12-17T02:00:00Z" },
        ]),
      ),
    );
    expect(await client().listConversationComments(repo, "7")).toEqual([
      { author: "a", body: "first", at: "2026-12-17T01:00:00Z" },
      { author: "", body: "", at: "2026-12-17T02:00:00Z" },
    ]);
  });

  it("listConversationComments returns [] on 404", async () => {
    server.use(http.get(`${R}/issues/7/comments`, () => new HttpResponse(null, { status: 404 })));
    expect(await client().listConversationComments(repo, "7")).toEqual([]);
  });

  it("commentConversation posts a comment", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${R}/issues/7/comments`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    await client().commentConversation(repo, "7", "hello");
    expect(body).toEqual({ body: "hello" });
  });
});

describe("getBranchProtection", () => {
  const at = (status: number, json?: unknown) =>
    server.use(
      http.get(`${R}/branches/main/protection`, () =>
        json === undefined ? new HttpResponse(null, { status }) : HttpResponse.json(json, { status }),
      ),
    );

  it("404 → direct commit allowed", async () => {
    at(404);
    expect(await client().getBranchProtection(repo, "main")).toEqual({ directCommit: true, reviewRequired: false });
  });

  it("200 → review required reflects rule", async () => {
    at(200, { required_pull_request_reviews: { required_approving_review_count: 1 } });
    expect(await client().getBranchProtection(repo, "main")).toEqual({ directCommit: false, reviewRequired: true });
    at(200, {});
    expect(await client().getBranchProtection(repo, "main")).toEqual({ directCommit: false, reviewRequired: false });
  });

  it("403 → unknown", async () => {
    at(403, { message: "forbidden" });
    expect(await client().getBranchProtection(repo, "main")).toBe("unknown");
  });
});
