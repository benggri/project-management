export type Permission = "none" | "read" | "write" | "admin";

export interface RepoRef {
  owner: string;
  name: string;
}

export interface VcsUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  // 커밋 Co-authored-by에 쓰는 noreply 이메일
  commitEmail: string;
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

export const PM_LABELS = ["pm:request", "pm:requirement", "pm:members", "pm:init", "pm:direct"] as const;

// 열린 PR 파일을 읽는 한도(GraphQL 한 페이지 최대치)
export const MAX_CR_FILES = 100;

export interface OpenChangeRequestDocs {
  changeRequest: ChangeRequest;
  docs: RawDoc[];
  filesTruncated: boolean;
}

export interface DocsSnapshot {
  commitSha: string | null;
  docs: RawDoc[];
  truncated: boolean;
  changeRequests: OpenChangeRequestDocs[];
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  refreshExpiresAt?: number;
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
  // 이 변경 요청이 새로 추가하는 파일(수정·삭제 제외)
  addedPaths: string[];
  // 다른 저장소(포크)에서 온 변경 요청
  fromFork: boolean;
  // GitHub App(봇)이 만든 변경 요청
  byService: boolean;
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

export interface CreatableOwner {
  login: string;
  kind: "user" | "org";
  // user는 항상 true
  admin: boolean;
}

export interface CreateRepositoryInput {
  owner: CreatableOwner;
  name: string;
  description: string;
  private: boolean;
}

export interface ServiceInstallation {
  id: string;
  account: string;
  accountKind: "user" | "org";
  allRepositories: boolean;
  settingsUrl: string;
}

export interface VcsClient {
  getViewer(): Promise<VcsUser>;
  // [본인, ...조직(login 오름차순)]
  listCreatableOwners(): Promise<CreatableOwner[]>;
  // 기본 브랜치가 생기도록 초기 커밋 포함
  createRepository(input: CreateRepositoryInput): Promise<RepoSummary>;
  // App 모드는 이미 조회한 설치 목록을 넘기면 다시 조회하지 않는다.
  listRepositories(installations?: ServiceInstallation[] | null): Promise<RepoSummary[]>;
  // 설치 개념이 없는 모드(OAuth)는 null
  listInstallations(): Promise<ServiceInstallation[] | null>;
  // 404 → null
  getRepository(repo: RepoRef): Promise<RepoSummary | null>;
  // 403 → VcsForbiddenError
  listMembers(repo: RepoRef): Promise<Member[]>;
  readDocs(repo: RepoRef, branch: string): Promise<DocsSnapshot>;
  tagExists(repo: RepoRef, tag: string): Promise<boolean>;
  // 커밋 시각(ISO) 목록. 최대 300건까지만 읽고 더 있으면 truncated.
  listCommitDates(
    repo: RepoRef,
    branch: string,
    path: string,
    since: Date,
  ): Promise<{ dates: string[]; truncated: boolean }>;
  // 브랜치가 없으면 null
  getBranchHead(repo: RepoRef, branch: string): Promise<string | null>;
  // 404 → null
  readFile(repo: RepoRef, ref: string, path: string): Promise<FileContent | null>;
  // 이미 있으면 VcsConflictError
  createBranch(repo: RepoRef, name: string, fromSha: string): Promise<void>;
  // 이미 없으면 무시
  deleteBranch(repo: RepoRef, name: string): Promise<void>;
  commitFiles(
    repo: RepoRef,
    branch: string,
    input: { message: string; files: FileChange[]; expectedHeadSha?: string },
  ): Promise<CommitResult>;
  ensureLabels(repo: RepoRef, labels: string[]): Promise<void>;
  createChangeRequest(
    repo: RepoRef,
    input: { head: string; base: string; title: string; body: string; labels: string[] },
  ): Promise<ChangeRequest>;
  // 404 → null
  getChangeRequest(repo: RepoRef, id: string): Promise<ChangeRequest | null>;
  updateChangeRequest(
    repo: RepoRef,
    id: string,
    input: { title?: string; body?: string; state?: "closed" },
  ): Promise<void>;
  // 리뷰 + 일반 댓글, 시간순, 최대 100
  listReviews(repo: RepoRef, id: string): Promise<ReviewEntry[]>;
  // 자기 변경 요청 승인·수정 요청 불가 → VcsForbiddenError
  reviewChangeRequest(
    repo: RepoRef,
    id: string,
    input: { verdict: ReviewEntry["verdict"]; body: string },
  ): Promise<void>;
  // head 이동 → VcsConflictError, 병합 충돌 → VcsMergeConflictError, 보호 → VcsProtectedError
  mergeChangeRequest(repo: RepoRef, id: string, input: { expectedHeadSha: string }): Promise<void>;
  createConversation(repo: RepoRef, input: { title: string; body: string; labels: string[] }): Promise<Conversation>;
  updateConversation(
    repo: RepoRef,
    id: string,
    input: { title?: string; body?: string; state?: "closed"; closeReason?: "completed" | "not-planned" },
  ): Promise<void>;
  commentConversation(repo: RepoRef, id: string, body: string): Promise<void>;
  // 시간순, 최대 100건. Issue가 없으면 빈 배열
  listConversationComments(repo: RepoRef, id: string): Promise<{ author: string; body: string; at: string }[]>;
  // 권한이 없어 확인 못 하면 "unknown"
  getBranchProtection(
    repo: RepoRef,
    branch: string,
  ): Promise<{ directCommit: boolean; reviewRequired: boolean } | "unknown">;
}

export interface OAuthProvider {
  id: "github";
  authorizeUrl(params: { state: string; redirectUri: string; codeChallenge?: string }): string;
  exchangeCode(params: { code: string; redirectUri: string; codeVerifier?: string }): Promise<TokenSet>;
  // 거부(error 필드, 400/401) → VcsAuthError. 네트워크·5xx·JSON 아님 → 일반 Error. OAuth 모드 → Error("refresh not supported")
  refresh(refreshToken: string): Promise<TokenSet>;
}

// 401
export class VcsAuthError extends Error {}

// 403
export class VcsForbiddenError extends Error {}

// 쓰기 대상(변경 요청·Issue·브랜치 등)이 없음(404)
export class VcsNotFoundError extends Error {}

// 기준 blob SHA 불일치, 경로 이미 존재, head 이동, non-fast-forward
export class VcsConflictError extends Error {}

// 변경 요청은 만들어졌지만 라벨 부착 같은 후속 단계가 실패했다. 변경 요청은 존재한다.
export class VcsChangeRequestPartialError extends Error {
  constructor(
    message: string,
    readonly changeRequest: ChangeRequest,
  ) {
    super(message);
  }
}

// 브랜치 보호로 커밋·병합 거부
export class VcsProtectedError extends Error {}

// 서비스(GitHub App 설치) 클라이언트를 만들 수 없음
export class VcsServiceUnavailableError extends Error {}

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
