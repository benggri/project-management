import { githubFetch } from "@/lib/vcs/github/http";
import {
  VcsConflictError,
  VcsNotFoundError,
  VcsProtectedError,
  type CommitResult,
  type FileChange,
  type FileContent,
  type RepoRef,
} from "@/lib/vcs/types";

const LABEL_COLOR = "5319e7";

const seg = encodeURIComponent;
const repoPath = (r: RepoRef) => `/repos/${seg(r.owner)}/${seg(r.name)}`;
const slashed = (s: string) => s.split("/").map(seg).join("/");

interface GhContent {
  sha: string;
  content?: string;
  encoding?: string;
}

export async function getBranchHead(token: string, repo: RepoRef, branch: string): Promise<string | null> {
  const { status, data } = await githubFetch<{ object: { sha: string } }>(
    token,
    `${repoPath(repo)}/git/ref/heads/${slashed(branch)}`,
  );
  // 빈 저장소는 409
  if (status !== 200 || !data) return null;
  return data.object.sha;
}

export async function readFile(token: string, repo: RepoRef, ref: string, path: string): Promise<FileContent | null> {
  const { status, data } = await githubFetch<GhContent>(
    token,
    `${repoPath(repo)}/contents/${slashed(path)}?ref=${seg(ref)}`,
  );
  if (status === 404 || !data || typeof data.content !== "string") return null;
  let encoded = data.content;
  // 1MB를 넘는 파일은 contents API가 본문을 비워 보내므로 blob API로 읽는다.
  if (data.encoding === "none" || (encoded === "" && data.encoding !== "base64")) {
    const blob = await githubFetch<GhContent>(token, `${repoPath(repo)}/git/blobs/${seg(data.sha)}`);
    if (!blob.data || typeof blob.data.content !== "string") return null;
    encoded = blob.data.content;
  }
  return { content: Buffer.from(encoded, "base64").toString("utf8"), blobSha: data.sha };
}

export async function createBranch(token: string, repo: RepoRef, name: string, fromSha: string): Promise<void> {
  const res = await githubFetch(token, `${repoPath(repo)}/git/refs`, {
    method: "POST",
    body: { ref: `refs/heads/${name}`, sha: fromSha },
    allowStatus: [422],
  });
  if (res.status === 422) throw new VcsConflictError(`Branch already exists: ${name}`);
}

export async function deleteBranch(token: string, repo: RepoRef, name: string): Promise<void> {
  await githubFetch(token, `${repoPath(repo)}/git/refs/heads/${slashed(name)}`, {
    method: "DELETE",
    allowStatus: [404, 422],
  });
}

export async function commitFiles(
  token: string,
  repo: RepoRef,
  branch: string,
  input: { message: string; files: FileChange[]; expectedHeadSha?: string },
): Promise<CommitResult> {
  const base = repoPath(repo);
  const head = await getBranchHead(token, repo, branch);
  if (!head) throw new VcsNotFoundError(`Branch not found: ${branch}`);
  if (input.expectedHeadSha !== undefined && input.expectedHeadSha !== head) {
    throw new VcsConflictError("Branch head moved");
  }

  for (const f of input.files) {
    const { status, data } = await githubFetch<GhContent>(
      token,
      `${base}/contents/${slashed(f.path)}?ref=${seg(head)}`,
    );
    const current = status === 404 || !data ? null : data.sha;
    if (current !== f.baseBlobSha) throw new VcsConflictError(`File changed: ${f.path}`);
  }

  const headCommit = await githubFetch<{ tree: { sha: string } }>(token, `${base}/git/commits/${head}`);
  if (!headCommit.data) throw new Error(`GitHub commit not found: ${head}`);

  const tree = await githubFetch<{ sha: string }>(token, `${base}/git/trees`, {
    method: "POST",
    body: {
      base_tree: headCommit.data.tree.sha,
      tree: input.files.map((f) =>
        f.content === null
          ? { path: f.path, mode: "100644", type: "blob", sha: null }
          : { path: f.path, mode: "100644", type: "blob", content: f.content },
      ),
    },
  });
  if (!tree.data) throw new Error("GitHub returned no tree");

  const commit = await githubFetch<{ sha: string }>(token, `${base}/git/commits`, {
    method: "POST",
    body: { message: input.message, tree: tree.data.sha, parents: [head] },
  });
  if (!commit.data) throw new Error("GitHub returned no commit");

  const ref = await githubFetch<{ message?: string }>(token, `${base}/git/refs/heads/${slashed(branch)}`, {
    method: "PATCH",
    body: { sha: commit.data.sha, force: false },
    allowStatus: [422],
  });
  if (ref.status === 422) {
    if (/protected/i.test(ref.data?.message ?? "")) throw new VcsProtectedError("Branch is protected");
    throw new VcsConflictError("Branch update rejected");
  }
  return { commitSha: commit.data.sha };
}

export async function ensureLabels(token: string, repo: RepoRef, labels: string[]): Promise<void> {
  const base = repoPath(repo);
  for (const name of labels) {
    const found = await githubFetch(token, `${base}/labels/${seg(name)}`);
    if (found.status !== 404) continue;
    // 422 = 동시에 만들어져 이미 존재
    await githubFetch(token, `${base}/labels`, {
      method: "POST",
      body: { name, color: LABEL_COLOR },
      allowStatus: [422],
    });
  }
}
