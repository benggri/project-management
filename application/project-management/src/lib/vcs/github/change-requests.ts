import { githubFetch } from "@/lib/vcs/github/http";
import { isServiceAuthor } from "@/lib/vcs/github/shared";
import {
  VcsAuthError,
  VcsChangeRequestPartialError,
  VcsConflictError,
  VcsForbiddenError,
  VcsMergeConflictError,
  VcsProtectedError,
  type ChangeRequest,
  type Conversation,
  type RepoRef,
  type ReviewEntry,
} from "@/lib/vcs/types";

const MAX_REVIEWS = 100;

const seg = encodeURIComponent;
const repoPath = (r: RepoRef) => `/repos/${seg(r.owner)}/${seg(r.name)}`;
const slashed = (s: string) => s.split("/").map(seg).join("/");

interface GhPull {
  number: number;
  html_url: string;
  title: string;
  body: string | null;
  state: string;
  merged_at: string | null;
  base: { ref: string; repo?: { full_name: string } | null };
  head: { ref: string; sha: string; repo?: { full_name: string } | null };
  user: { login: string } | null;
  labels?: { name: string }[];
  mergeable?: boolean | null;
  created_at: string;
  updated_at: string;
}

interface GhIssue {
  number: number;
  html_url: string;
  state: string;
}

function crState(p: GhPull): ChangeRequest["state"] {
  if (p.merged_at) return "merged";
  return p.state === "open" ? "open" : "closed";
}

function mergeMethodFor(flags: {
  allow_squash_merge?: boolean;
  allow_merge_commit?: boolean;
  allow_rebase_merge?: boolean;
}) {
  if (flags.allow_squash_merge !== false) return "squash";
  if (flags.allow_merge_commit) return "merge";
  return flags.allow_rebase_merge ? "rebase" : "squash";
}

async function toChangeRequest(token: string, repo: RepoRef, p: GhPull, appSlug?: string): Promise<ChangeRequest> {
  const files = await githubFetch<{ filename: string; status?: string }[]>(
    token,
    `${repoPath(repo)}/pulls/${p.number}/files?per_page=100`,
  );
  return {
    id: String(p.number),
    url: p.html_url,
    title: p.title,
    body: p.body ?? "",
    state: crState(p),
    baseBranch: p.base.ref,
    headBranch: p.head.ref,
    headSha: p.head.sha,
    author: p.user?.login ?? "",
    labels: (p.labels ?? []).map((l) => l.name),
    changedPaths: (files.data ?? []).map((f) => f.filename),
    addedPaths: (files.data ?? []).filter((f) => f.status === "added").map((f) => f.filename),
    fromFork: (p.head.repo?.full_name ?? null) !== (p.base.repo?.full_name ?? null),
    byService: isServiceAuthor(p.user?.login ?? "", appSlug, "rest"),
    mergeable: p.mergeable ?? null,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

export async function createChangeRequest(
  token: string,
  repo: RepoRef,
  input: { head: string; base: string; title: string; body: string; labels: string[] },
  appSlug?: string,
): Promise<ChangeRequest> {
  const base = repoPath(repo);
  const created = await githubFetch<GhPull>(token, `${base}/pulls`, {
    method: "POST",
    body: { head: input.head, base: input.base, title: input.title, body: input.body },
  });
  if (!created.data) throw new Error("GitHub returned no change request");
  const withLabels = { ...created.data, labels: input.labels.map((name) => ({ name })) };
  if (input.labels.length > 0) {
    try {
      await githubFetch(token, `${base}/issues/${created.data.number}/labels`, {
        method: "POST",
        body: { labels: input.labels },
      });
    } catch (e) {
      if (e instanceof VcsAuthError) throw e;
      throw new VcsChangeRequestPartialError(
        "Failed to attach labels",
        await toChangeRequest(token, repo, { ...created.data, labels: [] }, appSlug),
      );
    }
  }
  return toChangeRequest(token, repo, withLabels, appSlug);
}

export async function getChangeRequest(
  token: string,
  repo: RepoRef,
  id: string,
  appSlug?: string,
): Promise<ChangeRequest | null> {
  const { status, data } = await githubFetch<GhPull>(token, `${repoPath(repo)}/pulls/${seg(id)}`);
  if (status === 404 || !data) return null;
  return toChangeRequest(token, repo, data, appSlug);
}

export async function updateChangeRequest(
  token: string,
  repo: RepoRef,
  id: string,
  input: { title?: string; body?: string; state?: "closed" },
): Promise<void> {
  await githubFetch(token, `${repoPath(repo)}/pulls/${seg(id)}`, { method: "PATCH", body: input });
}

const VERDICT_FROM_STATE: Record<string, ReviewEntry["verdict"]> = {
  APPROVED: "approve",
  CHANGES_REQUESTED: "request-changes",
};

const EVENT_FROM_VERDICT: Record<ReviewEntry["verdict"], string> = {
  approve: "APPROVE",
  "request-changes": "REQUEST_CHANGES",
  comment: "COMMENT",
};

export async function listReviews(token: string, repo: RepoRef, id: string): Promise<ReviewEntry[]> {
  const base = `${repoPath(repo)}/pulls/${seg(id)}`;
  const [reviews, comments] = await Promise.all([
    githubFetch<{ user: { login: string } | null; body: string | null; submitted_at?: string; state: string }[]>(
      token,
      `${base}/reviews?per_page=${MAX_REVIEWS}`,
    ),
    githubFetch<{ user: { login: string } | null; body: string | null; created_at: string }[]>(
      token,
      `${repoPath(repo)}/issues/${seg(id)}/comments?per_page=${MAX_REVIEWS}`,
    ),
  ]);
  const entries: ReviewEntry[] = [];
  for (const r of reviews.data ?? []) {
    if (r.state === "PENDING" || !r.submitted_at) continue;
    entries.push({
      author: r.user?.login ?? "",
      body: r.body ?? "",
      at: r.submitted_at,
      verdict: VERDICT_FROM_STATE[r.state] ?? "comment",
    });
  }
  for (const c of comments.data ?? []) {
    entries.push({ author: c.user?.login ?? "", body: c.body ?? "", at: c.created_at, verdict: "comment" });
  }
  entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return entries.slice(0, MAX_REVIEWS);
}

export async function reviewChangeRequest(
  token: string,
  repo: RepoRef,
  id: string,
  input: { verdict: ReviewEntry["verdict"]; body: string },
): Promise<void> {
  const res = await githubFetch(token, `${repoPath(repo)}/pulls/${seg(id)}/reviews`, {
    method: "POST",
    body: { event: EVENT_FROM_VERDICT[input.verdict], body: input.body },
    allowStatus: [422],
  });
  if (res.status === 422) {
    const message = (res.data as { message?: string } | null)?.message ?? "";
    // 자기 변경 요청 승인·수정 요청만 권한 문제로 본다. 나머지 422는 입력 오류다.
    if (/own/i.test(message)) throw new VcsForbiddenError("Cannot review own change request");
    throw new Error(`GitHub rejected the review: ${message}`);
  }
}

export async function mergeChangeRequest(
  token: string,
  repo: RepoRef,
  id: string,
  input: { expectedHeadSha: string },
): Promise<void> {
  const base = repoPath(repo);
  const info = await githubFetch<{
    allow_squash_merge?: boolean;
    allow_merge_commit?: boolean;
    allow_rebase_merge?: boolean;
  }>(token, base);
  const flags = info.data ?? {};
  const method = mergeMethodFor(flags);

  const res = await githubFetch(token, `${base}/pulls/${seg(id)}/merge`, {
    method: "PUT",
    body: { sha: input.expectedHeadSha, merge_method: method },
    allowStatus: [405, 409],
  });
  if (res.status === 409) throw new VcsConflictError("Change request head moved");
  if (res.status === 405) {
    const cr = await getChangeRequest(token, repo, id);
    if (cr?.mergeable === false) throw new VcsMergeConflictError("Change request has conflicts");
    throw new VcsProtectedError("Merge blocked by branch protection");
  }

  // 병합 이후 정리는 실패해도 병합 결과에 영향이 없다.
  try {
    const pull = await githubFetch<GhPull>(token, `${base}/pulls/${seg(id)}`);
    const head = pull.data?.head;
    const sameRepo = head?.repo?.full_name.toLowerCase() === `${repo.owner}/${repo.name}`.toLowerCase();
    // 포크의 head 이름이 기본 저장소의 브랜치와 겹칠 수 있으므로 같은 저장소의 비기본 브랜치만 삭제한다.
    if (pull.data && head && sameRepo && head.ref !== pull.data.base.ref) {
      await githubFetch(token, `${base}/git/refs/heads/${slashed(head.ref)}`, {
        method: "DELETE",
        allowStatus: [403, 404, 422],
      });
    }
  } catch {
    // ignore
  }
}

export async function createConversation(
  token: string,
  repo: RepoRef,
  input: { title: string; body: string; labels: string[] },
): Promise<Conversation> {
  const { data } = await githubFetch<GhIssue>(token, `${repoPath(repo)}/issues`, {
    method: "POST",
    body: input,
  });
  if (!data) throw new Error("GitHub returned no conversation");
  return { id: String(data.number), url: data.html_url, state: data.state === "open" ? "open" : "closed" };
}

export async function updateConversation(
  token: string,
  repo: RepoRef,
  id: string,
  input: { title?: string; body?: string; state?: "closed"; closeReason?: "completed" | "not-planned" },
): Promise<void> {
  const { closeReason, ...rest } = input;
  const body: Record<string, unknown> = { ...rest };
  if (closeReason) body.state_reason = closeReason === "not-planned" ? "not_planned" : "completed";
  await githubFetch(token, `${repoPath(repo)}/issues/${seg(id)}`, { method: "PATCH", body });
}

export async function commentConversation(token: string, repo: RepoRef, id: string, body: string): Promise<void> {
  await githubFetch(token, `${repoPath(repo)}/issues/${seg(id)}/comments`, { method: "POST", body: { body } });
}

export async function listConversationComments(
  token: string,
  repo: RepoRef,
  id: string,
): Promise<{ author: string; body: string; at: string }[]> {
  const res = await githubFetch<{ user: { login: string } | null; body: string | null; created_at: string }[]>(
    token,
    `${repoPath(repo)}/issues/${seg(id)}/comments?per_page=${MAX_REVIEWS}`,
  );
  return (res.data ?? []).map((c) => ({ author: c.user?.login ?? "", body: c.body ?? "", at: c.created_at }));
}

export async function getBranchProtection(
  token: string,
  repo: RepoRef,
  branch: string,
): Promise<{ directCommit: boolean; reviewRequired: boolean } | "unknown"> {
  const res = await githubFetch<{ required_pull_request_reviews?: unknown }>(
    token,
    `${repoPath(repo)}/branches/${slashed(branch)}/protection`,
    { allowStatus: [403] },
  );
  if (res.status === 403) return "unknown";
  if (res.status === 404) return { directCommit: true, reviewRequired: false };
  return { directCommit: false, reviewRequired: !!res.data?.required_pull_request_reviews };
}
