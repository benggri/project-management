import { msg, type Msg } from "@/i18n/types";
import type { Role } from "@/lib/pm/members";
import { STATUSES } from "@/lib/pm/okf";
import type { Decision } from "@/lib/pm/permissions";

export type BoardType = "task" | "bug" | "ops-task";
export const BOARD_TYPES: readonly BoardType[] = ["task", "bug", "ops-task"];

export function finalStatus(type: BoardType): "done" | "closed" | null {
  return type === "task" ? "done" : type === "bug" ? "closed" : null;
}

export interface TransitionInput {
  type: BoardType;
  from: string | null;
  to: string;
  assignee: string | null;
  viewer: string;
  roles: Role[];
}

const deny = (reason: Msg): Decision => ({ allowed: false, reason });
const ALLOW: Decision = { allowed: true, via: "user" };

export function canTransition(i: TransitionInput): Decision {
  const statuses = STATUSES[i.type];
  const { type, from, to, roles } = i;
  if (!statuses.includes(to)) return deny(msg("pm.transition.unknownStatus"));
  if (from === to) return deny(msg("pm.transition.sameStatus"));
  const isManager = roles.includes("manager");
  const isQa = roles.includes("qa");
  const fin = finalStatus(type);

  if (from === null || !statuses.includes(from)) {
    return isManager && to !== fin ? ALLOW : deny(msg("pm.transition.noStatusManagerOnly"));
  }

  if (fin && (to === fin || from === fin)) {
    if (!isQa) {
      if (from === fin) return deny(msg("pm.transition.reopenQaOnly"));
      return deny(msg(type === "task" ? "pm.transition.doneQaOnly" : "pm.transition.closeQaOnly"));
    }
    if (to === fin) {
      return from === "testing"
        ? ALLOW
        : deny(msg(type === "task" ? "pm.transition.doneFromTesting" : "pm.transition.closeFromTesting"));
    }
    return to === "in-progress" ? ALLOW : deny(msg("pm.transition.reopenToInProgress"));
  }

  if (isQa && type !== "ops-task" && from === "testing" && to === "in-progress") return ALLOW;
  if (isManager) return ALLOW;
  if (i.assignee !== null && i.assignee.toLowerCase() === i.viewer.toLowerCase()) {
    const ok = type === "ops-task" ? roles.length > 0 : roles.includes("developer");
    if (ok) return ALLOW;
  }
  return deny(msg(i.assignee === null ? "pm.transition.unassignedManagerOnly" : "pm.transition.assigneeOnly"));
}
