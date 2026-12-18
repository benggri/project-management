import type { MessageKey } from "@/i18n/types";
import type { ReviewBadge } from "@/lib/pm/review";

// 표시 문구는 사전(status.*, reviewBadge.*)에 있다. 아이콘·색은 components/dashboard/status-labels.ts에 둔다.
const STATUS_KEYS = {
  draft: "status.draft",
  "in-review": "status.in-review",
  approved: "status.approved",
  "changes-requested": "status.changes-requested",
  accepted: "status.accepted",
  rejected: "status.rejected",
  todo: "status.todo",
  "in-progress": "status.in-progress",
  review: "status.review",
  testing: "status.testing",
  done: "status.done",
  open: "status.open",
  closed: "status.closed",
  ready: "status.ready",
  passed: "status.passed",
  failed: "status.failed",
  planned: "status.planned",
  released: "status.released",
  none: "status.none",
} as const satisfies Record<string, MessageKey>;

export const statusKey = (status: string | null): MessageKey | undefined =>
  status !== null && Object.hasOwn(STATUS_KEYS, status) ? STATUS_KEYS[status as keyof typeof STATUS_KEYS] : undefined;

export const reviewBadgeKey = (badge: Exclude<ReviewBadge, null>): MessageKey => `reviewBadge.${badge}`;
