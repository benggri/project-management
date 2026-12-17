import {
  VcsAuthError,
  VcsConflictError,
  VcsForbiddenError,
  VcsMergeConflictError,
  VcsProtectedError,
} from "@/lib/vcs";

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
export const MERGE_CONFLICT_MESSAGE = "기본 브랜치와 충돌합니다. GitHub에서 해결하세요.";
export const MULTI_DOC_MESSAGE = "문서 1개짜리 PR만 앱에서 승인할 수 있습니다";

export const invalid = (message: string, links: ResultLink[] = []): WriteResult => ({
  ok: false,
  code: "invalid",
  message,
  links,
});

export const forbidden = (message: string, links: ResultLink[] = []): WriteResult => ({
  ok: false,
  code: "forbidden",
  message,
  links,
});

// VcsAuthError와 알 수 없는 오류는 다시 던진다(세션 만료 처리·500).
export function toWriteError(e: unknown, links: ResultLink[] = []): WriteResult {
  if (e instanceof VcsAuthError) throw e;
  if (e instanceof VcsConflictError) return { ok: false, code: "conflict", message: CONFLICT_MESSAGE, links };
  if (e instanceof VcsProtectedError) return { ok: false, code: "protected", message: PROTECTED_MESSAGE, links };
  if (e instanceof VcsMergeConflictError) {
    return { ok: false, code: "merge-conflict", message: MERGE_CONFLICT_MESSAGE, links };
  }
  if (e instanceof VcsForbiddenError) return forbidden("권한이 없습니다", links);
  throw e;
}
