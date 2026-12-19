import { msg, type Msg, type MsgParam } from "@/i18n/types";
import { FrontMatterError } from "@/lib/pm/okf-write";
import { authMode } from "@/lib/env";
import {
  VcsAuthError,
  VcsConflictError,
  VcsForbiddenError,
  VcsMergeConflictError,
  VcsNotFoundError,
  VcsProtectedError,
  VcsServiceUnavailableError,
  createServiceVcsClient,
  type RepoRef,
  type VcsClient,
  type VcsUser,
} from "@/lib/vcs";

export interface WriteDeps {
  serviceClient?: (ref: RepoRef) => Promise<VcsClient>;
}

const errorLabel = (e: unknown): string => {
  if (e instanceof VcsServiceUnavailableError) return e.message;
  return e instanceof Error ? e.name : "error";
};

// 서비스 토큰을 받지 못하면 null(원인은 서버 로그에만 남긴다).
export async function serviceClientOrNull(ref: RepoRef, deps: WriteDeps): Promise<VcsClient | null> {
  try {
    return await (deps.serviceClient ?? createServiceVcsClient)(ref);
  } catch (e) {
    console.error("service client unavailable", errorLabel(e));
    return null;
  }
}

export interface ResultLink {
  label: Msg | string;
  url: string;
}

export type WriteResult =
  | { ok: true; message: Msg; links: ResultLink[]; redirectTo?: string }
  | {
      ok: false;
      code: "conflict" | "protected" | "merge-conflict" | "forbidden" | "invalid" | "partial";
      message: Msg;
      links: ResultLink[];
    };

export const CONFLICT_MESSAGE = msg("write.conflict");
export const PROTECTED_MESSAGE = msg("write.protected");
export const PROTECTED_REJECT_MESSAGE = msg("write.protectedReject");
export const PARTIAL_MESSAGE = (what: MsgParam) => msg("write.partial", { what });
export const FAILED_MESSAGE = (what: MsgParam) => msg("write.failed", { what });
export const MERGE_CONFLICT_MESSAGE = msg("write.mergeConflict");
export const DIRECT_CONTINUED_MESSAGE = (id: string) => msg("write.directContinued", { id });
export const DIRECT_TOO_MANY_FILES = (id: string) => msg("write.directTooMany", { id });
export const LOCKED_MESSAGE = (id: string) => msg("write.locked", { id });
export const NOT_ON_DIRECT_BRANCH_MESSAGE = msg("write.notOnDirectBranch");
export const STORY_NOT_ON_DIRECT_BRANCH_MESSAGE = msg("write.storyNotOnDirectBranch");
export const MULTI_DOC_MESSAGE = msg("write.multiDoc");

export const MEMBERS_BROKEN_MESSAGE = msg("write.membersBroken");
export const SKELETON_COMPLETE_MESSAGE = msg("write.skeletonComplete");
export const SKELETON_OPEN_MESSAGE = msg("write.skeletonOpen");
export const SKELETON_PARTIAL_MESSAGE = msg("write.skeletonPartial");
export const REPO_NAME_MESSAGE = msg("write.repoName");
export const REPO_PARTIAL_MESSAGE = msg("write.repoPartial");
export const SKELETON_CREATED_MESSAGE = msg("write.skeletonCreated");
export const REPO_OWNER_NOT_FOUND_MESSAGE = msg("write.repoOwnerNotFound");
export const REPO_NO_APP_ACCESS_MESSAGE = msg("write.repoNoAppAccess");
export const REPO_CREATED_MESSAGE = msg("write.repoCreated");
export const INVALID_REQUEST_MESSAGE = msg("write.invalidRequest");
export const REPO_NOT_FOUND_MESSAGE = msg("write.repoNotFound");
export const MEMBERS_EDIT_REFUSED = (reason: MsgParam) => msg("write.membersEditRefused", { reason });
export const MEMBERS_PR_CREATED_MESSAGE = msg("write.membersPrCreated");
export const MEMBERS_PARTIAL_MESSAGE = msg("write.membersPartial");

export const SERVICE_TOKEN_MESSAGE = msg("write.serviceToken");
export const APP_PERMISSION_MESSAGE = msg("write.appPermission");
export const SERVICE_NOTICE = msg("write.serviceNotice");
export const coAuthorTrailer = (user: VcsUser) => `\n\nCo-authored-by: ${user.login} <${user.commitEmail}>`;

export const invalid = (message: Msg, links: ResultLink[] = []): WriteResult => ({
  ok: false,
  code: "invalid",
  message,
  links,
});

export const forbidden = (message: Msg, links: ResultLink[] = []): WriteResult => ({
  ok: false,
  code: "forbidden",
  message,
  links,
});

// VcsAuthError와 알 수 없는 오류는 다시 던진다(세션 만료 처리·500).
// 대리 경로의 VcsAuthError는 사용자 세션 만료가 아니라 서비스 토큰 문제다.
export function toWriteError(e: unknown, links: ResultLink[] = [], delegated = false): WriteResult {
  if (e instanceof VcsAuthError) {
    if (delegated) return forbidden(SERVICE_TOKEN_MESSAGE, links);
    throw e;
  }
  if (e instanceof VcsConflictError) return { ok: false, code: "conflict", message: CONFLICT_MESSAGE, links };
  if (e instanceof VcsProtectedError) return { ok: false, code: "protected", message: PROTECTED_MESSAGE, links };
  if (e instanceof VcsMergeConflictError) {
    return { ok: false, code: "merge-conflict", message: MERGE_CONFLICT_MESSAGE, links };
  }
  if (e instanceof VcsServiceUnavailableError) return forbidden(SERVICE_TOKEN_MESSAGE, links);
  if (e instanceof VcsForbiddenError) return forbidden(
    authMode() === "app" ? APP_PERMISSION_MESSAGE : msg("write.noPermission"),
    links,
  );
  if (e instanceof FrontMatterError) return invalid(msg("write.frontMatterMissing"), links);
  if (e instanceof VcsNotFoundError) return invalid(msg("write.targetNotFound"), links);
  throw e;
}
