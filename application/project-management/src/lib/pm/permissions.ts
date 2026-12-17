import type { Role } from "@/lib/pm/members";
import { atLeast, type Permission } from "@/lib/vcs/types";

export type WriteAction =
  | "request.create"
  | "request.edit"
  | "request.proxy"
  | "request.decide"
  | "requirement.split"
  | "requirement.edit"
  | "requirement.decide"
  | "review.comment";

export interface PermissionContext {
  roles: Role[];
  permission: Permission;
  membersKnown: boolean;
  isAuthor?: boolean;
}

export type Decision = { allowed: true } | { allowed: false; reason: string };

const ROLES_FOR: Record<Exclude<WriteAction, "review.comment">, Role[]> = {
  "request.create": ["client", "business-unit", "owner", "manager", "developer", "qa"],
  "request.edit": ["client", "business-unit", "owner", "manager"],
  "request.proxy": ["owner", "manager"],
  "request.decide": ["owner"],
  "requirement.split": ["manager"],
  "requirement.edit": ["manager"],
  "requirement.decide": ["owner"],
};

export function can(action: WriteAction, ctx: PermissionContext): Decision {
  const isComment = action === "review.comment";
  if (!ctx.membersKnown && !isComment) return { allowed: false, reason: "역할 파일이 필요합니다(골격 초기화)" };
  if (!atLeast(ctx.permission, isComment ? "read" : "write")) {
    return { allowed: false, reason: "저장소 쓰기 권한이 없습니다" };
  }
  if (isComment) {
    if (!ctx.membersKnown && ctx.roles.every((r) => r === "stakeholder")) {
      return { allowed: false, reason: "역할 파일이 필요합니다(골격 초기화)" };
    }
    return ctx.roles.some((r) => r !== "stakeholder")
      ? { allowed: true }
      : { allowed: false, reason: "stakeholder 역할은 댓글을 작성할 수 없습니다" };
  }
  if (action === "request.edit" && ctx.isAuthor) return { allowed: true };
  const needed = ROLES_FOR[action];
  if (ctx.roles.some((r) => needed.includes(r))) return { allowed: true };
  return {
    allowed: false,
    reason: needed.length === 1 ? `${needed[0]} 역할이 필요합니다` : `다음 역할 중 하나가 필요합니다: ${needed.join(", ")}`,
  };
}
