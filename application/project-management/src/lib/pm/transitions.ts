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

const deny = (reason: string): Decision => ({ allowed: false, reason });
const ALLOW: Decision = { allowed: true, via: "user" };

export function canTransition(i: TransitionInput): Decision {
  const statuses = STATUSES[i.type];
  const { type, from, to, roles } = i;
  if (!statuses.includes(to)) return deny("이 유형에 없는 상태입니다");
  if (from === to) return deny("같은 상태입니다");
  const isManager = roles.includes("manager");
  const isQa = roles.includes("qa");
  const fin = finalStatus(type);

  if (from === null || !statuses.includes(from)) {
    return isManager && to !== fin ? ALLOW : deny("상태가 없는 항목은 manager만 바꿀 수 있습니다");
  }

  if (fin && (to === fin || from === fin)) {
    if (!isQa) {
      if (from === fin) return deny("다시 열기는 qa만 할 수 있습니다");
      return deny(`${type === "task" ? "완료(done)" : "닫기(closed)"} 전환은 qa만 할 수 있습니다`);
    }
    if (to === fin) {
      return from === "testing"
        ? ALLOW
        : deny(`테스트(testing) 상태에서만 ${type === "task" ? "완료할" : "닫을"} 수 있습니다`);
    }
    return to === "in-progress" ? ALLOW : deny("다시 열기는 진행 중(in-progress)으로만 할 수 있습니다");
  }

  if (isQa && type !== "ops-task" && from === "testing" && to === "in-progress") return ALLOW;
  if (isManager) return ALLOW;
  if (i.assignee !== null && i.assignee.toLowerCase() === i.viewer.toLowerCase()) {
    const ok = type === "ops-task" ? roles.length > 0 : roles.includes("developer");
    if (ok) return ALLOW;
  }
  return deny(i.assignee === null ? "담당자가 없는 항목은 manager만 바꿀 수 있습니다" : "담당자만 상태를 바꿀 수 있습니다");
}
