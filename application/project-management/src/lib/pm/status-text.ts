import type { ReviewBadge } from "@/lib/pm/review";

// 화면과 lib가 같이 쓰는 상태 문구. 아이콘·색은 components/dashboard/status-labels.ts에 둔다.
export const STATUS_TEXT = {
  draft: "작성 중",
  "in-review": "검토 중",
  approved: "승인",
  "changes-requested": "수정 요청",
  accepted: "수락",
  rejected: "반려",
  todo: "할 일",
  "in-progress": "진행 중",
  review: "리뷰",
  testing: "테스트 중",
  done: "완료",
  open: "열림",
  closed: "닫힘",
  ready: "준비",
  passed: "통과",
  failed: "실패",
  planned: "계획",
  released: "배포됨",
  none: "상태 없음",
} as const;

export const REVIEW_BADGE_TEXT: Record<Exclude<ReviewBadge, null>, string> = {
  "in-review": "검토 중",
  "changes-requested": "수정 요청",
  "approved-pending-merge": "승인됨 · 병합 대기",
  "change-in-review": "변경 검토 중",
  "approval-stale": "마지막 변경 전에 승인됨",
  "supersede-in-review": "대체 검토 중",
  "retire-in-review": "폐기 검토 중",
  "restore-in-review": "되살리기 검토 중",
};

export const statusText = (status: string | null): string | undefined =>
  status !== null && Object.hasOwn(STATUS_TEXT, status) ? STATUS_TEXT[status as keyof typeof STATUS_TEXT] : undefined;
