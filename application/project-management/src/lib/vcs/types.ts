export type Permission = "none" | "read" | "write" | "admin";

export interface RepoRef {
  owner: string;
  name: string;
}

export interface VcsUser {
  login: string;
  name: string | null;
  avatarUrl: string;
}

export interface RepoSummary extends RepoRef {
  fullName: string;
  private: boolean;
  defaultBranch: string;
  permission: Permission;
}

export interface Member {
  login: string;
  avatarUrl: string;
  permission: Permission;
}

// path: 저장소 루트 기준 ("docs/...")
export interface RawDoc {
  path: string;
  content: string;
}

export interface DocsSnapshot {
  commitSha: string | null;
  docs: RawDoc[];
  truncated: boolean;
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
}

export interface VcsClient {
  getViewer(): Promise<VcsUser>;
  listRepositories(): Promise<RepoSummary[]>;
  // 404 → null
  getRepository(repo: RepoRef): Promise<RepoSummary | null>;
  // 403 → VcsForbiddenError
  listMembers(repo: RepoRef): Promise<Member[]>;
  readDocs(repo: RepoRef, branch: string): Promise<DocsSnapshot>;
  tagExists(repo: RepoRef, tag: string): Promise<boolean>;
  // 커밋 시각(ISO) 목록. 최대 300건까지만 읽고 더 있으면 truncated.
  listCommitDates(repo: RepoRef, branch: string, path: string, since: Date): Promise<{ dates: string[]; truncated: boolean }>;
}

export interface OAuthProvider {
  id: "github";
  authorizeUrl(params: { state: string; redirectUri: string }): string;
  exchangeCode(params: { code: string; redirectUri: string }): Promise<TokenSet>;
}

// 401
export class VcsAuthError extends Error {}

// 403
export class VcsForbiddenError extends Error {}

const PERMISSION_RANK: Record<Permission, number> = {
  none: 0,
  read: 1,
  write: 2,
  admin: 3,
};

export const atLeast = (p: Permission, min: Permission): boolean =>
  PERMISSION_RANK[p] >= PERMISSION_RANK[min];
