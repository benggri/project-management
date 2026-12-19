import { compareStrings } from "@/lib/strings";
import { githubFetch, githubGraphql } from "@/lib/vcs/github/http";
import { isServiceAuthor } from "@/lib/vcs/github/shared";
import {
  MAX_CR_FILES,
  PM_LABELS,
  type ChangeRequest,
  type DocsSnapshot,
  type OpenChangeRequestDocs,
  type RawDoc,
  type RepoRef,
} from "@/lib/vcs/types";

const CHUNK_SIZE = 100;
const MAX_SNAPSHOTS = 50;

// 커밋은 불변이므로 repo+sha 단위로 안전하게 재사용한다. 첫 키가 가장 오래된 항목.
const snapshots = new Map<string, DocsSnapshot>();

const seg = encodeURIComponent;

function mergeableOf(state: string | null | undefined): boolean | null {
  if (state === "MERGEABLE") return true;
  return state === "CONFLICTING" ? false : null;
}

function remember(key: string, snapshot: DocsSnapshot) {
  snapshots.delete(key);
  snapshots.set(key, snapshot);
  while (snapshots.size > MAX_SNAPSHOTS) {
    snapshots.delete(snapshots.keys().next().value as string);
  }
}

const EMPTY: DocsSnapshot = { commitSha: null, docs: [], truncated: false, changeRequests: [] };

interface BlobRef {
  sha: string;
  path: string;
}

function buildQuery(repo: RepoRef, refs: BlobRef[]): string {
  const fields = refs
    .map((r, i) => {
      const expression = JSON.stringify(`${r.sha}:${r.path}`);
      return `f${i}: object(expression:${expression}) { ... on Blob { text } }`;
    })
    .join("\n");
  return `query { repository(owner:${JSON.stringify(repo.owner)}, name:${JSON.stringify(repo.name)}) {\n${fields}\n} }`;
}

interface PullNode {
  number: number;
  url: string;
  title: string;
  body: string | null;
  headRefName: string;
  headRefOid: string;
  baseRefName: string;
  author: { login: string } | null;
  labels: { nodes: { name: string }[] } | null;
  isCrossRepository?: boolean;
  files: { totalCount: number; nodes: { path: string; changeType?: string }[] } | null;
  mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN" | null;
  createdAt: string;
  updatedAt: string;
}

function pullRequestsQuery(repo: RepoRef, branch: string): string {
  const labels = JSON.stringify([...PM_LABELS]);
  return `query { repository(owner:${JSON.stringify(repo.owner)}, name:${JSON.stringify(repo.name)}) {
pullRequests(states: OPEN, labels: ${labels}, baseRefName: ${JSON.stringify(branch)}, first: 100) {
nodes { number url title body headRefName headRefOid baseRefName isCrossRepository author { login } labels(first: 20) { nodes { name } } files(first: ${MAX_CR_FILES}) { totalCount nodes { path changeType } } mergeable createdAt updatedAt }
} } }`;
}

const isDocPath = (p: string) => p.startsWith("docs/") && p.endsWith(".md");

function toChangeRequest(n: PullNode, appSlug?: string): ChangeRequest {
  return {
    id: String(n.number),
    url: n.url,
    title: n.title,
    body: n.body ?? "",
    state: "open",
    baseBranch: n.baseRefName,
    headBranch: n.headRefName,
    headSha: n.headRefOid,
    author: n.author?.login ?? "",
    labels: (n.labels?.nodes ?? []).map((l) => l.name),
    changedPaths: (n.files?.nodes ?? []).map((f) => f.path),
    addedPaths: (n.files?.nodes ?? []).filter((f) => f.changeType === "ADDED").map((f) => f.path),
    fromFork: n.isCrossRepository === true,
    byService: isServiceAuthor(n.author?.login ?? "", appSlug, "graphql"),
    mergeable: mergeableOf(n.mergeable),
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

export async function readDocs(
  token: string,
  repo: RepoRef,
  branch: string,
  appSlug?: string,
): Promise<DocsSnapshot> {
  const base = `/repos/${seg(repo.owner)}/${seg(repo.name)}/git`;
  const encodedBranch = branch.split("/").map(seg).join("/");

  const ref = await githubFetch<{ object: { sha: string } }>(
    token,
    `${base}/ref/heads/${encodedBranch}`,
  );
  if (ref.status === 404 || ref.status === 409 || !ref.data) return EMPTY;
  const sha = ref.data.object.sha;

  const prs = await githubGraphql<{
    repository: { pullRequests?: { nodes: PullNode[] } | null } | null;
  }>(token, pullRequestsQuery(repo, branch));
  if (!prs.repository) throw new Error("incomplete docs response");
  const pulls = (prs.repository.pullRequests?.nodes ?? []).filter((n) => n.baseRefName === branch);
  // 제목·라벨·mergeable 같은 PR 메타데이터가 바뀌면 메모를 무효화하도록 updatedAt도 키에 넣는다.
  const heads = pulls.map((n) => `${n.headRefOid}@${n.updatedAt}`).sort(compareStrings);

  const key = [`${repo.owner}/${repo.name}@${sha}`, ...heads].join("+");
  const hit = snapshots.get(key);
  if (hit) return hit;

  const tree = await githubFetch<{
    tree: { path: string; type: string }[];
    truncated: boolean;
  }>(token, `${base}/trees/${seg(sha)}?recursive=1`);
  if (!tree.data) return EMPTY;

  const paths = tree.data.tree
    .filter((e) => e.type === "blob" && e.path.startsWith("docs/") && e.path.endsWith(".md"))
    .map((e) => e.path);

  const crTargets = pulls.map((n) => ({
    changeRequest: toChangeRequest(n, appSlug),
    filesTruncated: (n.files?.totalCount ?? 0) > MAX_CR_FILES,
    paths: (n.files?.nodes ?? []).filter((f) => f.changeType !== "DELETED" && isDocPath(f.path)).map((f) => f.path),
  }));

  const refs: (BlobRef & { owner: number })[] = [
    ...paths.map((path) => ({ sha, path, owner: -1 })),
    ...crTargets.flatMap((t, i) =>
      t.paths.map((path) => ({ sha: t.changeRequest.headSha, path, owner: i })),
    ),
  ];

  const docs: RawDoc[] = [];
  const crDocs: RawDoc[][] = crTargets.map(() => []);
  let complete = true;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const chunk = refs.slice(i, i + CHUNK_SIZE);
    const result = await githubGraphql<{
      repository: Record<string, { text: string | null } | null> | null;
    }>(token, buildQuery(repo, chunk));
    if (!result.repository) throw new Error("incomplete docs response");
    const repository = result.repository;
    chunk.forEach((r, idx) => {
      const entry = repository[`f${idx}`];
      if (entry === undefined) complete = false;
      const text = entry?.text;
      if (typeof text === "string") (r.owner < 0 ? docs : crDocs[r.owner]).push({ path: r.path, content: text });
    });
  }

  const changeRequests: OpenChangeRequestDocs[] = crTargets.map((t, i) => ({
    changeRequest: t.changeRequest,
    docs: crDocs[i],
    filesTruncated: t.filesTruncated,
  }));
  const snapshot: DocsSnapshot = { commitSha: sha, docs, truncated: tree.data.truncated, changeRequests };
  if (complete) remember(key, snapshot);
  return snapshot;
}
