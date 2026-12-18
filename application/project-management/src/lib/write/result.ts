import { createTranslator } from "@/i18n/translate";
import type { Msg } from "@/i18n/types";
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
  type RepoRef,
  type VcsClient,
  type VcsUser,
} from "@/lib/vcs";

export interface WriteDeps {
  serviceClient?: (ref: RepoRef) => Promise<VcsClient>;
}

export interface ResultLink {
  label: string;
  url: string;
}

export type WriteResult =
  | { ok: true; message: string; links: ResultLink[]; redirectTo?: string }
  | {
      ok: false;
      code: "conflict" | "protected" | "merge-conflict" | "forbidden" | "invalid" | "partial";
      message: string;
      links: ResultLink[];
    };

export const CONFLICT_MESSAGE = "다른 사람이 먼저 수정했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.";
export const PROTECTED_MESSAGE = "승인했지만 브랜치 보호 때문에 병합하지 못했습니다. GitHub에서 병합하세요.";
export const PROTECTED_REJECT_MESSAGE = "반려했지만 브랜치 보호 때문에 병합하지 못했습니다. GitHub에서 병합하세요.";
export const PARTIAL_MESSAGE = (id: string) =>
  `${id} 등록이 일부만 완료되었습니다. 만들어진 항목은 아래 링크에서 확인하고 GitHub에서 이어서 처리하세요.`;
export const FAILED_MESSAGE = (id: string) => `${id} 등록에 실패했습니다. 잠시 후 다시 시도하세요.`;
export const MERGE_CONFLICT_MESSAGE = "기본 브랜치와 충돌합니다. GitHub에서 해결하세요.";
export const DIRECT_CONTINUED_MESSAGE = (id: string) => `브랜치 보호로 PR #${id}에 이어서 반영했습니다`;
export const DIRECT_TOO_MANY_FILES = (id: string) =>
  `PR #${id}의 변경 파일이 너무 많습니다. GitHub에서 병합한 뒤 다시 시도하세요`;
export const LOCKED_MESSAGE = (id: string) => `다른 변경 요청(PR #${id})에서 수정 중인 문서입니다`;
export const NOT_ON_DIRECT_BRANCH_MESSAGE =
  "이어서 반영 중인 변경 요청(pm:direct) 브랜치에 이 문서가 없어 수정할 수 없습니다. 그 변경 요청을 처리한 뒤 다시 시도하세요";
export const STORY_NOT_ON_DIRECT_BRANCH_MESSAGE =
  "Story가 이어서 반영 중인 변경 요청(pm:direct) 브랜치에 없어 BUG를 만들 수 없습니다. 그 변경 요청을 처리한 뒤 다시 시도하세요";
export const MULTI_DOC_MESSAGE = "문서 1개짜리 PR만 앱에서 승인할 수 있습니다";

export const MEMBERS_BROKEN_MESSAGE =
  "members.md가 올바르지 않아 골격 초기화를 할 수 없습니다. 경고 패널을 확인해 고치세요";
export const SKELETON_COMPLETE_MESSAGE = "골격 파일이 이미 모두 있습니다";
export const SKELETON_OPEN_MESSAGE = "이미 열린 골격 초기화 PR이 있습니다";
export const SKELETON_PARTIAL_MESSAGE =
  "골격 파일은 브랜치에 커밋했지만 PR을 만들지 못했습니다. 아래 브랜치에서 GitHub로 이어서 처리하세요.";
export const REPO_NAME_MESSAGE = "이름은 영문·숫자·-·_·. 으로 100자 이하여야 합니다";
export const REPO_PARTIAL_MESSAGE =
  "저장소는 만들었지만 골격을 넣지 못했습니다. 대시보드에서 [골격 초기화 PR 만들기]로 이어가세요";
export const SKELETON_CREATED_MESSAGE = "골격 초기화 PR을 만들었습니다";
export const REPO_OWNER_NOT_FOUND_MESSAGE = "소유자를 찾을 수 없습니다";
export const REPO_NO_APP_ACCESS_MESSAGE =
  "저장소를 만들었지만 GitHub App이 이 저장소에 접근할 수 없습니다. App 설치 설정에서 이 저장소를 추가하세요.";
export const REPO_CREATED_MESSAGE = "저장소를 만들었습니다";
export const INVALID_REQUEST_MESSAGE = "잘못된 요청입니다";
export const MEMBERS_EDIT_REFUSED = (reason: string) => `역할 파일을 앱에서 수정할 수 없습니다: ${reason}`;
export const MEMBERS_PR_CREATED_MESSAGE = "역할 변경 PR을 만들었습니다";
export const MEMBERS_PARTIAL_MESSAGE =
  "역할 변경은 브랜치에 커밋했지만 PR을 만들지 못했습니다. 아래 브랜치에서 GitHub로 이어서 처리하세요.";

export const SERVICE_TOKEN_MESSAGE =
  "대리 작성용 토큰을 받지 못했습니다. 관리자에게 GitHub App 설치를 확인해 달라고 요청하세요";
export const APP_PERMISSION_MESSAGE =
  "GitHub App 권한이 부족합니다. 관리자에게 App 권한 설정을 확인해 달라고 요청하세요";
export const SERVICE_NOTICE = "저장소 쓰기 권한이 없어 GitHub App이 대신 PR을 만듭니다. 작성자로 회원님이 기록됩니다.";
export const serviceAuthorLine = (login: string) => `작성자: @${login} (GitHub App 대리 작성)`;
export const coAuthorTrailer = (user: VcsUser) => `\n\nCo-authored-by: ${user.login} <${user.commitEmail}>`;

// Task 6: WriteResult.message가 Msg가 되면 이 ko 번역(lib/pm의 Msg를 받는 자리)을 없앤다.
const ko = createTranslator("ko");
export const koText = (message: Msg | string): string => ko.msg(message);

export const invalid = (message: Msg | string, links: ResultLink[] = []): WriteResult => ({
  ok: false,
  code: "invalid",
  message: ko.msg(message),
  links,
});

export const forbidden = (message: Msg | string, links: ResultLink[] = []): WriteResult => ({
  ok: false,
  code: "forbidden",
  message: ko.msg(message),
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
  if (e instanceof VcsForbiddenError) return forbidden(authMode() === "app" ? APP_PERMISSION_MESSAGE : "권한이 없습니다", links);
  if (e instanceof FrontMatterError) return invalid("front-matter가 없는 문서는 앱에서 수정할 수 없습니다", links);
  if (e instanceof VcsNotFoundError) return invalid("대상을 찾을 수 없습니다. 이미 삭제되었는지 확인하세요.", links);
  throw e;
}
