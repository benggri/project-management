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
import { REVIEW_BADGE_TEXT, STATUS_TEXT } from "@/lib/pm/status-text";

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
  "in-review": { label: REVIEW_BADGE_TEXT["in-review"], tone: "warning", icon: Clock },
  "changes-requested": { label: REVIEW_BADGE_TEXT["changes-requested"], tone: "danger", icon: Pencil },
  "approved-pending-merge": { label: REVIEW_BADGE_TEXT["approved-pending-merge"], tone: "info", icon: CircleCheck },
  "change-in-review": { label: REVIEW_BADGE_TEXT["change-in-review"], tone: "info", icon: Eye },
  "approval-stale": { label: REVIEW_BADGE_TEXT["approval-stale"], tone: "warning", icon: Clock },
  "supersede-in-review": { label: REVIEW_BADGE_TEXT["supersede-in-review"], tone: "info", icon: Eye },
  "retire-in-review": { label: REVIEW_BADGE_TEXT["retire-in-review"], tone: "info", icon: Eye },
  "restore-in-review": { label: REVIEW_BADGE_TEXT["restore-in-review"], tone: "info", icon: Eye },
};

export const STATUS_LABEL: Record<string, StatusLabel> = {
  draft: { label: STATUS_TEXT.draft, tone: "neutral", icon: FileEdit },
  "in-review": { label: STATUS_TEXT["in-review"], tone: "warning", icon: Clock },
  approved: { label: STATUS_TEXT.approved, tone: "success", icon: CircleCheck },
  "changes-requested": { label: STATUS_TEXT["changes-requested"], tone: "danger", icon: Pencil },
  todo: { label: STATUS_TEXT.todo, tone: "neutral", icon: CircleDashed },
  "in-progress": { label: STATUS_TEXT["in-progress"], tone: "info", icon: Loader },
  review: { label: STATUS_TEXT.review, tone: "warning", icon: Eye },
  testing: { label: STATUS_TEXT.testing, tone: "warning", icon: FlaskConical },
  done: { label: STATUS_TEXT.done, tone: "success", icon: CircleCheck },
  open: { label: STATUS_TEXT.open, tone: "warning", icon: FolderOpen },
  closed: { label: STATUS_TEXT.closed, tone: "success", icon: FolderCheck },
  ready: { label: STATUS_TEXT.ready, tone: "warning", icon: PackageCheck },
  passed: { label: STATUS_TEXT.passed, tone: "success", icon: CircleCheck },
  failed: { label: STATUS_TEXT.failed, tone: "danger", icon: CircleX },
  accepted: { label: STATUS_TEXT.accepted, tone: "success", icon: CircleCheck },
  rejected: { label: STATUS_TEXT.rejected, tone: "danger", icon: CircleX },
  planned: { label: STATUS_TEXT.planned, tone: "info", icon: CalendarClock },
  released: { label: STATUS_TEXT.released, tone: "success", icon: Rocket },
  none: { label: STATUS_TEXT.none, tone: "neutral", icon: CircleHelp },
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
