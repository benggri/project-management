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

export interface FileContent {
  content: string;
  blobSha: string;
}

// content null = 삭제, baseBlobSha null = 새 파일(이미 있으면 충돌)
export interface FileChange {
  path: string;
  content: string | null;
  baseBlobSha: string | null;
}

export interface CommitResult {
  commitSha: string;
}

export interface ChangeRequest {
  id: string;
  url: string;
  title: string;
  body: string;
  state: "open" | "merged" | "closed";
  baseBranch: string;
  headBranch: string;
  headSha: string;
  author: string;
  labels: string[];
  changedPaths: string[];
  mergeable: boolean | null;
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  url: string;
  state: "open" | "closed";
}

export interface ReviewEntry {
  author: string;
  body: string;
  at: string;
  verdict: "approve" | "request-changes" | "comment";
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
  // 브랜치가 없으면 null
  getBranchHead(repo: RepoRef, branch: string): Promise<string | null>;
  // 404 → null
  readFile(repo: RepoRef, ref: string, path: string): Promise<FileContent | null>;
  // 이미 있으면 VcsConflictError
  createBranch(repo: RepoRef, name: string, fromSha: string): Promise<void>;
  commitFiles(
    repo: RepoRef,
    branch: string,
    input: { message: string; files: FileChange[]; expectedHeadSha?: string },
  ): Promise<CommitResult>;
  ensureLabels(repo: RepoRef, labels: string[]): Promise<void>;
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

// 기준 blob SHA 불일치, 경로 이미 존재, head 이동, non-fast-forward
export class VcsConflictError extends Error {}

// 브랜치 보호로 커밋·병합 거부
export class VcsProtectedError extends Error {}

// 병합 충돌(mergeable false)
export class VcsMergeConflictError extends Error {}

const PERMISSION_RANK: Record<Permission, number> = {
  none: 0,
  read: 1,
  write: 2,
  admin: 3,
};

export const atLeast = (p: Permission, min: Permission): boolean =>
  PERMISSION_RANK[p] >= PERMISSION_RANK[min];
