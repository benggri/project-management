import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubClient } from "@/lib/vcs/github/client";
import { VcsConflictError, VcsProtectedError } from "@/lib/vcs/types";

const API = "https://api.github.com";
const R = `${API}/repos/acme/edge`;
const repo = { owner: "acme", name: "edge" };
const empty = () => new HttpResponse(null, { status: 204 });

function commitMocks(over: { commit?: () => Response; headCommit?: () => Response; tree?: () => Response; commits?: () => Response; patch?: () => Response }) {
  server.use(
    http.get(`${R}/git/ref/heads/feat`, () => HttpResponse.json({ object: { sha: "h" } })),
    http.get(`${R}/git/commits/h`, over.headCommit ?? (() => HttpResponse.json({ tree: { sha: "t1" } }))),
    http.post(`${R}/git/trees`, over.tree ?? (() => HttpResponse.json({ sha: "t2" }, { status: 201 }))),
    http.post(`${R}/git/commits`, over.commits ?? (() => HttpResponse.json({ sha: "c2" }, { status: 201 }))),
    http.patch(`${R}/git/refs/heads/feat`, over.patch ?? (() => HttpResponse.json({}))),
  );
}
const input = { message: "m", files: [{ path: "docs/n.md", content: "N", baseBlobSha: null }] };

describe("github commitFiles failures", () => {
  it("fails when GitHub omits the head commit, tree or new commit", async () => {
    commitMocks({ headCommit: empty });
    await expect(createGithubClient("t-we-1").commitFiles(repo, "feat", { ...input, files: [] })).rejects.toThrow("commit not found");
    commitMocks({ tree: empty });
    await expect(createGithubClient("t-we-2").commitFiles(repo, "feat", { ...input, files: [] })).rejects.toThrow("no tree");
    commitMocks({ commits: empty });
    await expect(createGithubClient("t-we-3").commitFiles(repo, "feat", { ...input, files: [] })).rejects.toThrow("no commit");
  });

  it("distinguishes protected and rejected ref updates", async () => {
    commitMocks({ patch: () => HttpResponse.json({ message: "Protected branch update failed" }, { status: 422 }) });
    await expect(createGithubClient("t-we-4").commitFiles(repo, "feat", { ...input, files: [] })).rejects.toBeInstanceOf(VcsProtectedError);
    commitMocks({ patch: () => new HttpResponse(null, { status: 422 }) });
    await expect(createGithubClient("t-we-5").commitFiles(repo, "feat", { ...input, files: [] })).rejects.toBeInstanceOf(VcsConflictError);
  });
});

describe("github readFile large files", () => {
  it("falls back to the blob API when contents is empty, and is null when the blob is unreadable", async () => {
    server.use(
      http.get(`${R}/contents/docs/big.md`, () => HttpResponse.json({ sha: "bs", content: "", encoding: "none" })),
      http.get(`${R}/git/blobs/bs`, () => HttpResponse.json({ content: Buffer.from("BIG").toString("base64"), encoding: "base64" })),
    );
    expect(await createGithubClient("t-we-6").readFile(repo, "main", "docs/big.md")).toMatchObject({ content: "BIG", blobSha: "bs" });
    server.use(http.get(`${R}/git/blobs/bs`, empty));
    expect(await createGithubClient("t-we-7").readFile(repo, "main", "docs/big.md")).toBeNull();
  });
});
