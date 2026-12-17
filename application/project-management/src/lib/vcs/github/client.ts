import { githubApiUrl } from "@/lib/env";
import * as cr from "@/lib/vcs/github/change-requests";
import { readDocs } from "@/lib/vcs/github/docs";
import { githubFetch } from "@/lib/vcs/github/http";
import { toPermission } from "@/lib/vcs/github/permission";
import { commitFiles, createBranch, deleteBranch, ensureLabels, getBranchHead, readFile } from "@/lib/vcs/github/write";
import type { Member, RepoRef, RepoSummary, VcsClient, VcsUser } from "@/lib/vcs/types";

const MAX_REPO_PAGES = 5;
const MAX_MEMBER_PAGES = 50;
const MAX_COMMIT_PAGES = 3;

interface GhRepo {
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
  owner: { login: string };
  permissions?: Parameters<typeof toPermission>[0];
}

interface GhCollaborator {
  login: string;
  avatar_url: string;
  permissions?: Parameters<typeof toPermission>[0];
}

interface GhCommit {
  commit: { committer?: { date?: string } | null };
}

const seg = encodeURIComponent;
const repoPath = (r: RepoRef) => `/repos/${seg(r.owner)}/${seg(r.name)}`;

function nextPath(link: string | null): string | null {
  const m = link?.match(/<([^>]+)>\s*;\s*rel="next"/);
  if (!m) return null;
  try {
    const url = new URL(m[1]);
    const api = new URL(githubApiUrl());
    if (url.origin !== api.origin) return null;
    const prefix = api.pathname.replace(/\/+$/, "");
    const path = url.pathname.startsWith(`${prefix}/`) ? url.pathname.slice(prefix.length) : url.pathname;
    return path + url.search;
  } catch {
    return null;
  }
}

async function paginate<T>(token: string, first: string, maxPages: number): Promise<T[]> {
  const items: T[] = [];
  let path: string | null = first;
  for (let page = 0; path && page < maxPages; page++) {
    const res: Awaited<ReturnType<typeof githubFetch<T[]>>> = await githubFetch<T[]>(token, path);
    if (res.status === 404 && page > 0) break;
    if (!res.data) throw new Error(`GitHub resource not found: ${path}`);
    items.push(...res.data);
    path = nextPath(res.link);
  }
  return items;
}

const toRepoSummary = (r: GhRepo): RepoSummary => ({
  owner: r.owner.login,
  name: r.name,
  fullName: r.full_name,
  private: r.private,
  defaultBranch: r.default_branch,
  permission: toPermission(r.permissions),
});

export function createGithubClient(token: string): VcsClient {
  return {
    async getViewer(): Promise<VcsUser> {
      const { data } = await githubFetch<{ login: string; name: string | null; avatar_url: string }>(
        token,
        "/user",
      );
      if (!data) throw new Error("GitHub returned no user");
      return { login: data.login, name: data.name, avatarUrl: data.avatar_url };
    },

    async listRepositories() {
      const repos = await paginate<GhRepo>(
        token,
        "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member",
        MAX_REPO_PAGES,
      );
      return repos.map(toRepoSummary);
    },

    async getRepository(repo) {
      const { status, data } = await githubFetch<GhRepo>(token, repoPath(repo));
      if (status === 404 || !data) return null;
      return toRepoSummary(data);
    },

    async listMembers(repo): Promise<Member[]> {
      const list = await paginate<GhCollaborator>(
        token,
        `${repoPath(repo)}/collaborators?per_page=100`,
        MAX_MEMBER_PAGES,
      );
      return list.map((c) => ({
        login: c.login,
        avatarUrl: c.avatar_url,
        permission: toPermission(c.permissions),
      }));
    },

    readDocs: (repo, branch) => readDocs(token, repo, branch),

    async listCommitDates(repo, branch, path, since) {
      const query = `sha=${seg(branch)}&path=${seg(path)}&since=${seg(since.toISOString())}&per_page=100`;
      const dates: string[] = [];
      let next: string | null = `${repoPath(repo)}/commits?${query}`;
      for (let page = 0; next && page < MAX_COMMIT_PAGES; page++) {
        const res: Awaited<ReturnType<typeof githubFetch<GhCommit[]>>> = await githubFetch<GhCommit[]>(token, next);
        if (!res.data) throw new Error(`GitHub resource not found: ${next}`);
        for (const c of res.data) if (c.commit.committer?.date) dates.push(c.commit.committer.date);
        next = nextPath(res.link);
      }
      return { dates, truncated: next !== null };
    },

    getBranchHead: (repo, branch) => getBranchHead(token, repo, branch),
    readFile: (repo, ref, path) => readFile(token, repo, ref, path),
    createBranch: (repo, name, fromSha) => createBranch(token, repo, name, fromSha),
    deleteBranch: (repo, name) => deleteBranch(token, repo, name),
    commitFiles: (repo, branch, input) => commitFiles(token, repo, branch, input),
    ensureLabels: (repo, labels) => ensureLabels(token, repo, labels),
    createChangeRequest: (repo, input) => cr.createChangeRequest(token, repo, input),
    getChangeRequest: (repo, id) => cr.getChangeRequest(token, repo, id),
    updateChangeRequest: (repo, id, input) => cr.updateChangeRequest(token, repo, id, input),
    listReviews: (repo, id) => cr.listReviews(token, repo, id),
    reviewChangeRequest: (repo, id, input) => cr.reviewChangeRequest(token, repo, id, input),
    mergeChangeRequest: (repo, id, input) => cr.mergeChangeRequest(token, repo, id, input),
    createConversation: (repo, input) => cr.createConversation(token, repo, input),
    updateConversation: (repo, id, input) => cr.updateConversation(token, repo, id, input),
    commentConversation: (repo, id, body) => cr.commentConversation(token, repo, id, body),
    getBranchProtection: (repo, branch) => cr.getBranchProtection(token, repo, branch),

    async tagExists(repo, tag) {
      const encoded = tag.split("/").map(seg).join("/");
      const { status } = await githubFetch(token, `${repoPath(repo)}/git/ref/tags/${encoded}`);
      return status === 200;
    },
  };
}
