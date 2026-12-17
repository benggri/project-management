import { githubFetch, githubGraphql } from "@/lib/vcs/github/http";
import type { DocsSnapshot, RawDoc, RepoRef } from "@/lib/vcs/types";

const CHUNK_SIZE = 100;
const MAX_SNAPSHOTS = 50;

// 커밋은 불변이므로 repo+sha 단위로 안전하게 재사용한다. 첫 키가 가장 오래된 항목.
const snapshots = new Map<string, DocsSnapshot>();

const seg = encodeURIComponent;

function remember(key: string, snapshot: DocsSnapshot) {
  snapshots.delete(key);
  snapshots.set(key, snapshot);
  while (snapshots.size > MAX_SNAPSHOTS) {
    snapshots.delete(snapshots.keys().next().value as string);
  }
}

function buildQuery(repo: RepoRef, sha: string, paths: string[]): string {
  const fields = paths
    .map((p, i) => `f${i}: object(expression:${JSON.stringify(`${sha}:${p}`)}) { ... on Blob { text } }`)
    .join("\n");
  return `query { repository(owner:${JSON.stringify(repo.owner)}, name:${JSON.stringify(repo.name)}) {\n${fields}\n} }`;
}

export async function readDocs(
  token: string,
  repo: RepoRef,
  branch: string,
): Promise<DocsSnapshot> {
  const base = `/repos/${seg(repo.owner)}/${seg(repo.name)}/git`;
  const encodedBranch = branch.split("/").map(seg).join("/");

  const ref = await githubFetch<{ object: { sha: string } }>(
    token,
    `${base}/ref/heads/${encodedBranch}`,
  );
  if (ref.status === 404 || ref.status === 409 || !ref.data) return { commitSha: null, docs: [], truncated: false };
  const sha = ref.data.object.sha;

  const key = `${repo.owner}/${repo.name}@${sha}`;
  const hit = snapshots.get(key);
  if (hit) return hit;

  const tree = await githubFetch<{
    tree: { path: string; type: string }[];
    truncated: boolean;
  }>(token, `${base}/trees/${seg(sha)}?recursive=1`);
  if (!tree.data) return { commitSha: null, docs: [], truncated: false };

  const paths = tree.data.tree
    .filter((e) => e.type === "blob" && e.path.startsWith("docs/") && e.path.endsWith(".md"))
    .map((e) => e.path);

  const docs: RawDoc[] = [];
  let complete = true;
  for (let i = 0; i < paths.length; i += CHUNK_SIZE) {
    const chunk = paths.slice(i, i + CHUNK_SIZE);
    const result = await githubGraphql<{
      repository: Record<string, { text: string | null } | null> | null;
    }>(token, buildQuery(repo, sha, chunk));
    if (!result.repository) throw new Error("incomplete docs response");
    const repository = result.repository;
    chunk.forEach((path, idx) => {
      const entry = repository[`f${idx}`];
      if (entry === undefined) complete = false;
      const text = entry?.text;
      if (typeof text === "string") docs.push({ path, content: text });
    });
  }

  const snapshot: DocsSnapshot = { commitSha: sha, docs, truncated: tree.data.truncated };
  if (complete) remember(key, snapshot);
  return snapshot;
}
