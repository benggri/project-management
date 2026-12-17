import { Ban, CircleCheck, CircleHelp, CircleX, Clock, Tag, UserCog, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/shared/status-badge";
import type { TagState } from "@/lib/pm/view";
import type { MemberState } from "@/lib/pm/members";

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
