import { githubApiUrl, githubOAuthUrl, type AuthMode } from "@/lib/env";
import * as cr from "@/lib/vcs/github/change-requests";
import { readDocs } from "@/lib/vcs/github/docs";
import { listAppRepositories, listInstallations } from "@/lib/vcs/github/installations";
import { githubFetch } from "@/lib/vcs/github/http";
import { toPermission } from "@/lib/vcs/github/permission";
import { createRepository, listCreatableOwners } from "@/lib/vcs/github/repos";
import { nextPath, paginate, toRepoSummary, type GhRepo } from "@/lib/vcs/github/shared";
import { commitFiles, createBranch, deleteBranch, ensureLabels, getBranchHead, readFile } from "@/lib/vcs/github/write";
import type { Member, RepoRef, VcsClient, VcsUser } from "@/lib/vcs/types";

const MAX_REPO_PAGES = 5;
const MAX_MEMBER_PAGES = 50;
const MAX_COMMIT_PAGES = 3;

interface GhCollaborator {
  login: string;
  avatar_url: string;
  permissions?: NonNullable<Parameters<typeof toPermission>[0]>;
}

interface GhCommit {
  commit: { committer?: { date?: string } | null };
}

function commitEmail(id: number, login: string): string {
  const host = new URL(githubApiUrl()).hostname === "api.github.com" ? "github.com" : new URL(githubOAuthUrl()).hostname;
  return `${id}+${login}@users.noreply.${host}`;
}

const seg = encodeURIComponent;
const repoPath = (r: RepoRef) => `/repos/${seg(r.owner)}/${seg(r.name)}`;

export function createGithubClient(token: string, opts: { mode?: AuthMode; appSlug?: string } = {}): VcsClient {
  const app = opts.mode === "app";
  const slug = opts.appSlug;
  return {
    async getViewer(): Promise<VcsUser> {
      const { data } = await githubFetch<{ id: number; login: string; name: string | null; avatar_url: string }>(
        token,
        "/user",
      );
      if (!data) throw new Error("GitHub returned no user");
      return {
        login: data.login,
        name: data.name,
        avatarUrl: data.avatar_url,
        commitEmail: commitEmail(data.id, data.login),
      };
    },

    async listRepositories(installations) {
      if (app) return listAppRepositories(token, installations ?? undefined);
      const repos = await paginate<GhRepo>(
        token,
        "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member",
        MAX_REPO_PAGES,
      );
      return repos.map(toRepoSummary);
    },

    listInstallations: async () => (app ? listInstallations(token) : null),

    listCreatableOwners: () => listCreatableOwners(token),
    createRepository: (input) => createRepository(token, input),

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

    readDocs: (repo, branch) => readDocs(token, repo, branch, slug),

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
    createChangeRequest: (repo, input) => cr.createChangeRequest(token, repo, input, slug),
    getChangeRequest: (repo, id) => cr.getChangeRequest(token, repo, id, slug),
    updateChangeRequest: (repo, id, input) => cr.updateChangeRequest(token, repo, id, input),
    listReviews: (repo, id) => cr.listReviews(token, repo, id),
    reviewChangeRequest: (repo, id, input) => cr.reviewChangeRequest(token, repo, id, input),
    mergeChangeRequest: (repo, id, input) => cr.mergeChangeRequest(token, repo, id, input),
    createConversation: (repo, input) => cr.createConversation(token, repo, input),
    updateConversation: (repo, id, input) => cr.updateConversation(token, repo, id, input),
    commentConversation: (repo, id, body) => cr.commentConversation(token, repo, id, body),
    listConversationComments: (repo, id) => cr.listConversationComments(token, repo, id),
    getBranchProtection: (repo, branch) => cr.getBranchProtection(token, repo, branch),

    async tagExists(repo, tag) {
      const encoded = tag.split("/").map(seg).join("/");
      const { status } = await githubFetch(token, `${repoPath(repo)}/git/ref/tags/${encoded}`);
      return status === 200;
    },
  };
}
