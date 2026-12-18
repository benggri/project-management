import { githubFetch } from "@/lib/vcs/github/http";
import { nextPath, toRepoSummary, type GhRepo } from "@/lib/vcs/github/shared";
import type { RepoSummary, ServiceInstallation } from "@/lib/vcs/types";

const MAX_INSTALLATION_PAGES = 10;
const MAX_REPO_PAGES_PER_INSTALLATION = 10;

interface GhInstallation {
  id: number;
  html_url: string;
  repository_selection?: string;
  account: { login: string; type?: string } | null;
}

type Page<T> = Record<string, T[]>;

// 응답이 { [key]: [...] } 래퍼라 shared의 paginate를 쓸 수 없다.
// skipMissing이면 첫 페이지 404(예: 요청 중 삭제된 설치)를 빈 목록으로 본다.
async function paginateWrapped<T>(
  token: string,
  first: string,
  key: string,
  maxPages: number,
  skipMissing = false,
): Promise<T[]> {
  const items: T[] = [];
  let path: string | null = first;
  for (let page = 0; path && page < maxPages; page++) {
    const res = await githubFetch<Page<T>>(token, path);
    if (res.status === 404 && (page > 0 || skipMissing)) break;
    if (!res.data) throw new Error(`GitHub resource not found: ${path}`);
    items.push(...(res.data[key] ?? []));
    path = nextPath(res.link);
  }
  return items;
}

export async function listInstallations(token: string): Promise<ServiceInstallation[]> {
  const list = await paginateWrapped<GhInstallation>(
    token,
    "/user/installations?per_page=100",
    "installations",
    MAX_INSTALLATION_PAGES,
  );
  return list
    .filter((i) => i.account)
    .map((i) => ({
      id: String(i.id),
      account: i.account!.login,
      accountKind: i.account!.type === "Organization" ? ("org" as const) : ("user" as const),
      allRepositories: i.repository_selection === "all",
      settingsUrl: i.html_url,
    }));
}

export async function listAppRepositories(
  token: string,
  known?: ServiceInstallation[],
): Promise<RepoSummary[]> {
  const installations = known ?? (await listInstallations(token));
  const lists = await Promise.all(
    installations.map((i) =>
      paginateWrapped<GhRepo & { updated_at?: string }>(
        token,
        `/user/installations/${encodeURIComponent(i.id)}/repositories?per_page=100`,
        "repositories",
        MAX_REPO_PAGES_PER_INSTALLATION,
        true,
      ),
    ),
  );
  const byName = new Map<string, GhRepo & { updated_at?: string }>();
  for (const r of lists.flat()) {
    const key = r.full_name.toLowerCase();
    if (!byName.has(key)) byName.set(key, r);
  }
  // OAuth 목록(sort=updated)과 같이 최근 갱신 순
  return [...byName.values()]
    .sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""))
    .map((r) => toRepoSummary({ ...r, permissions: r.permissions ?? { pull: true } }));
}
