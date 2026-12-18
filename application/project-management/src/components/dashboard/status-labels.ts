import {
  Ban,
  CalendarClock,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleX,
  Clock,
  Eye,
  FileEdit,
  FlaskConical,
  FolderCheck,
  FolderOpen,
  Loader,
  PackageCheck,
  Pencil,
  Rocket,
  Tag,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/shared/status-badge";
import type { TagState } from "@/lib/pm/view";
import type { MemberState } from "@/lib/pm/members";
import type { ReviewBadge } from "@/lib/pm/review";

export interface StatusLabel {
  label: string;
  tone: Tone;
  icon: LucideIcon;
}

export const APPROVAL_LABEL: Record<"approved" | "pending", StatusLabel> = {
  approved: { label: "승인", tone: "success", icon: CircleCheck },
  pending: { label: "검토 중", tone: "warning", icon: Clock },
};

export const failedLabel = (n: number): StatusLabel => ({ label: `실패 ${n}`, tone: "danger", icon: CircleX });

export const TAG_LABEL: Record<TagState, StatusLabel> = {
  found: { label: "태그 확인", tone: "success", icon: Tag },
  missing: { label: "태그 없음", tone: "danger", icon: CircleX },
  unknown: { label: "확인 불가", tone: "neutral", icon: CircleHelp },
};

export const MEMBER_LABEL: Record<MemberState, StatusLabel> = {
  active: { label: "활성", tone: "success", icon: CircleCheck },
  "role-required": { label: "역할 지정 필요", tone: "warning", icon: UserCog },
  "no-access": { label: "접근 불가", tone: "danger", icon: Ban },
};

export const REVIEW_BADGE_LABEL: Record<Exclude<ReviewBadge, null>, StatusLabel> = {
  "in-review": { label: "검토 중", tone: "warning", icon: Clock },
  "changes-requested": { label: "수정 요청", tone: "danger", icon: Pencil },
  "approved-pending-merge": { label: "승인됨 · 병합 대기", tone: "info", icon: CircleCheck },
  "change-in-review": { label: "변경 검토 중", tone: "info", icon: Eye },
  "approval-stale": { label: "마지막 변경 전에 승인됨", tone: "warning", icon: Clock },
};

export const STATUS_LABEL: Record<string, StatusLabel> = {
  draft: { label: "작성 중", tone: "neutral", icon: FileEdit },
  "in-review": { label: "검토 중", tone: "warning", icon: Clock },
  approved: { label: "승인", tone: "success", icon: CircleCheck },
  "changes-requested": { label: "수정 요청", tone: "danger", icon: Pencil },
  todo: { label: "할 일", tone: "neutral", icon: CircleDashed },
  "in-progress": { label: "진행 중", tone: "info", icon: Loader },
  review: { label: "리뷰", tone: "warning", icon: Eye },
  testing: { label: "테스트 중", tone: "warning", icon: FlaskConical },
  done: { label: "완료", tone: "success", icon: CircleCheck },
  open: { label: "열림", tone: "warning", icon: FolderOpen },
  closed: { label: "닫힘", tone: "success", icon: FolderCheck },
  ready: { label: "준비", tone: "warning", icon: PackageCheck },
  passed: { label: "통과", tone: "success", icon: CircleCheck },
  failed: { label: "실패", tone: "danger", icon: CircleX },
  planned: { label: "계획", tone: "info", icon: CalendarClock },
  released: { label: "배포됨", tone: "success", icon: Rocket },
  none: { label: "상태 없음", tone: "neutral", icon: CircleHelp },
};

export const statusLabel = (status: string | null): StatusLabel | undefined =>
  status !== null && Object.hasOwn(STATUS_LABEL, status) ? STATUS_LABEL[status] : undefined;

export const LAYER_LABEL: Record<string, string> = {
  frontend: "Frontend",
  bff: "BFF",
  backend: "Backend",
  db: "DB",
  infra: "Infra",
  unassigned: "미지정",
};
