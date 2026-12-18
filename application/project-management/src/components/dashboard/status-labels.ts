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
import { msg, type Msg } from "@/i18n/types";

export interface StatusLabel {
  label: Msg;
  tone: Tone;
  icon: LucideIcon;
}

export const APPROVAL_LABEL: Record<"approved" | "pending", StatusLabel> = {
  approved: { label: msg("badge.approvalApproved"), tone: "success", icon: CircleCheck },
  pending: { label: msg("badge.approvalPending"), tone: "warning", icon: Clock },
};

export const failedLabel = (n: number): StatusLabel => ({
  label: msg("badge.failedCount", { count: n }),
  tone: "danger",
  icon: CircleX,
});

export const TAG_LABEL: Record<TagState, StatusLabel> = {
  found: { label: msg("badge.tagFound"), tone: "success", icon: Tag },
  missing: { label: msg("badge.tagMissing"), tone: "danger", icon: CircleX },
  unknown: { label: msg("badge.tagUnknown"), tone: "neutral", icon: CircleHelp },
};

export const MEMBER_LABEL: Record<MemberState, StatusLabel> = {
  active: { label: msg("badge.memberActive"), tone: "success", icon: CircleCheck },
  "role-required": { label: msg("badge.memberRoleRequired"), tone: "warning", icon: UserCog },
  "no-access": { label: msg("badge.memberNoAccess"), tone: "danger", icon: Ban },
};

export const REVIEW_BADGE_LABEL: Record<Exclude<ReviewBadge, null>, StatusLabel> = {
  "in-review": { label: msg("reviewBadge.in-review"), tone: "warning", icon: Clock },
  "changes-requested": { label: msg("reviewBadge.changes-requested"), tone: "danger", icon: Pencil },
  "approved-pending-merge": { label: msg("reviewBadge.approved-pending-merge"), tone: "info", icon: CircleCheck },
  "change-in-review": { label: msg("reviewBadge.change-in-review"), tone: "info", icon: Eye },
  "approval-stale": { label: msg("reviewBadge.approval-stale"), tone: "warning", icon: Clock },
  "supersede-in-review": { label: msg("reviewBadge.supersede-in-review"), tone: "info", icon: Eye },
  "retire-in-review": { label: msg("reviewBadge.retire-in-review"), tone: "info", icon: Eye },
  "restore-in-review": { label: msg("reviewBadge.restore-in-review"), tone: "info", icon: Eye },
};

export const STATUS_LABEL: Record<string, StatusLabel> = {
  draft: { label: msg("status.draft"), tone: "neutral", icon: FileEdit },
  "in-review": { label: msg("status.in-review"), tone: "warning", icon: Clock },
  approved: { label: msg("status.approved"), tone: "success", icon: CircleCheck },
  "changes-requested": { label: msg("status.changes-requested"), tone: "danger", icon: Pencil },
  todo: { label: msg("status.todo"), tone: "neutral", icon: CircleDashed },
  "in-progress": { label: msg("status.in-progress"), tone: "info", icon: Loader },
  review: { label: msg("status.review"), tone: "warning", icon: Eye },
  testing: { label: msg("status.testing"), tone: "warning", icon: FlaskConical },
  done: { label: msg("status.done"), tone: "success", icon: CircleCheck },
  open: { label: msg("status.open"), tone: "warning", icon: FolderOpen },
  closed: { label: msg("status.closed"), tone: "success", icon: FolderCheck },
  ready: { label: msg("status.ready"), tone: "warning", icon: PackageCheck },
  passed: { label: msg("status.passed"), tone: "success", icon: CircleCheck },
  failed: { label: msg("status.failed"), tone: "danger", icon: CircleX },
  accepted: { label: msg("status.accepted"), tone: "success", icon: CircleCheck },
  rejected: { label: msg("status.rejected"), tone: "danger", icon: CircleX },
  planned: { label: msg("status.planned"), tone: "info", icon: CalendarClock },
  released: { label: msg("status.released"), tone: "success", icon: Rocket },
  none: { label: msg("status.none"), tone: "neutral", icon: CircleHelp },
};
  
  export const statusLabel = (status: string | null): StatusLabel | undefined =>
  status !== null && Object.hasOwn(STATUS_LABEL, status) ? STATUS_LABEL[status] : undefined;

export const LAYER_LABEL: Record<string, Msg | string> = {
  frontend: "Frontend",
  bff: "BFF",
  backend: "Backend",
  db: "DB",
  infra: "Infra",
  unassigned: msg("badge.layerUnassigned"),
};
