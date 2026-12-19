import { stripTrailing } from "@/lib/strings";
import { githubApiUrl } from "@/lib/env";
import { githubFetch } from "@/lib/vcs/github/http";
import { toPermission } from "@/lib/vcs/github/permission";
import type { RepoSummary } from "@/lib/vcs/types";

export interface GhRepo {
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
  owner: { login: string };
  permissions?: NonNullable<Parameters<typeof toPermission>[0]>;
}

export function nextPath(link: string | null): string | null {
  const target = [...(link ?? "").matchAll(/<([^<>]+)>([^<]*)/g)].find((m) => /^\s*;\s*rel="next"/.test(m[2]))?.[1];
  if (!target) return null;
  try {
    const url = new URL(target);
    const api = new URL(githubApiUrl());
    if (url.origin !== api.origin) return null;
    const prefix = stripTrailing(api.pathname, "/");
    const path = url.pathname.startsWith(`${prefix}/`) ? url.pathname.slice(prefix.length) : url.pathname;
    return path + url.search;
  } catch {
    return null;
  }
}

export async function paginate<T>(token: string, first: string, maxPages: number): Promise<T[]> {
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

export const toRepoSummary = (r: GhRepo): RepoSummary => ({
  owner: r.owner.login,
  name: r.name,
  fullName: r.full_name,
  private: r.private,
  defaultBranch: r.default_branch,
  permission: toPermission(r.permissions),
});

// REST는 항상 `slug[bot]`을 돌려주고, 맨 slug는 GraphQL의 Bot 작성자에서만 나온다.
export const isServiceAuthor = (login: string, slug: string | undefined, source: "rest" | "graphql"): boolean => {
  if (!slug) return false;
  const l = login.toLowerCase();
  const s = slug.toLowerCase();
  return l === `${s}[bot]` || (source === "graphql" && l === s);
};
