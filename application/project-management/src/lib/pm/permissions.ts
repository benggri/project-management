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
  | "review.comment"
  | "skeleton.init"
  | "members.edit"
  | "work.create"
  | "work.assign"
  | "work.status"
  | "test.write"
  | "bug.create"
  | "release.write"
  | "work.edit"
  | "doc.supersede";

export interface PermissionContext {
  roles: Role[];
  permission: Permission;
  membersKnown: boolean;
  isAuthor?: boolean;
  isDocAuthor?: boolean;
  serviceWriter?: boolean;
}

export type Decision = { allowed: true; via: "user" | "service" } | { allowed: false; reason: string };

type RoleListed = "work.edit" | "doc.supersede";
const ROLES_FOR: Record<Exclude<WriteAction, "review.comment" | "skeleton.init" | RoleListed>, Role[]> = {
  "members.edit": ["owner", "manager"],
  "request.create": ["client", "business-unit", "owner", "manager", "developer", "qa"],
  "request.edit": ["client", "business-unit", "owner", "manager"],
  "request.proxy": ["owner", "manager"],
  "request.decide": ["owner"],
  "requirement.split": ["manager"],
  "requirement.edit": ["manager"],
  "requirement.decide": ["owner"],
  "work.create": ["manager"],
  "work.assign": ["manager"],
  "work.status": ["owner", "manager", "developer", "qa", "client", "business-unit"],
  "test.write": ["qa", "manager"],
  "bug.create": ["qa", "manager"],
  "release.write": ["owner", "manager"],
};

export const NOT_OWN_REQUEST_REASON = "본인이 작성한 요청만 수정할 수 있습니다";

const NO_ROLE_REASON = "역할이 지정되지 않았습니다(members.md에 추가 필요)";

const WORK_EDIT_ROLES: Record<string, Role[]> = {
  epic: ["manager"],
  story: ["manager"],
  task: ["manager"],
  "ops-task": ["manager"],
  test: ["qa", "manager"],
  bug: ["qa", "manager"],
  release: ["owner", "manager"],
};

export function workEditDecision(ctx: PermissionContext, type: string): Decision {
  if (!Object.hasOwn(WORK_EDIT_ROLES, type)) return { allowed: false, reason: "이 문서는 여기서 수정할 수 없습니다" };
  return can("work.edit", ctx, WORK_EDIT_ROLES[type]);
}

const LIFECYCLE_ROLES: Record<string, Role[]> = {
  requirement: ["client", "business-unit", "owner", "manager"],
  "functional-requirement": ["manager"],
  "non-functional-requirement": ["manager"],
  task: ["manager"],
  "ops-task": ["manager"],
  bug: ["qa", "manager"],
  test: ["qa", "manager"],
};

export function lifecycleDecision(ctx: PermissionContext, type: string): Decision {
  if (!Object.hasOwn(LIFECYCLE_ROLES, type)) return { allowed: false, reason: "이 문서는 대체·폐기할 수 없습니다" };
  return can("doc.supersede", { ...ctx, isAuthor: false }, LIFECYCLE_ROLES[type]);
}

export function can(action: WriteAction, ctx: PermissionContext, editRoles?: Role[]): Decision {
  if (action === "skeleton.init") {
    return atLeast(ctx.permission, "write") ? { allowed: true, via: "user" } : { allowed: false, reason: "저장소 쓰기 권한이 없습니다" };
  }
  const isComment = action === "review.comment";
  if (!ctx.membersKnown && !isComment) return { allowed: false, reason: "역할 파일이 필요합니다(골격 초기화)" };
  const delegated =
    ctx.serviceWriter === true &&
    (action === "request.create" || action === "request.edit") &&
    ctx.roles.some((r) => r === "client" || r === "business-unit") &&
    ctx.permission === "read";
  if (delegated) {
    if (action === "request.create" || ctx.isDocAuthor) return { allowed: true, via: "service" };
    return { allowed: false, reason: NOT_OWN_REQUEST_REASON };
  }
  if (!atLeast(ctx.permission, isComment ? "read" : "write")) {
    return { allowed: false, reason: "저장소 쓰기 권한이 없습니다" };
  }
  if (isComment) {
    if (!ctx.membersKnown && !ctx.roles.some((r) => r !== "stakeholder")) {
      return { allowed: false, reason: "역할 파일이 필요합니다(골격 초기화)" };
    }
    if (ctx.roles.length === 0) return { allowed: false, reason: NO_ROLE_REASON };
    return ctx.roles.some((r) => r !== "stakeholder")
      ? { allowed: true, via: "user" }
      : { allowed: false, reason: "stakeholder 역할은 댓글을 작성할 수 없습니다" };
  }
  if (action === "request.edit" && ctx.isAuthor) return { allowed: true, via: "user" };
  if (ctx.roles.length === 0) return { allowed: false, reason: NO_ROLE_REASON };
  const roleListed = action === "work.edit" || action === "doc.supersede";
  if (roleListed && !editRoles) return { allowed: false, reason: "문서 유형을 알 수 없습니다" };
  const needed = roleListed ? editRoles! : ROLES_FOR[action];
  if (ctx.roles.some((r) => needed.includes(r))) return { allowed: true, via: "user" };
  return {
    allowed: false,
    reason: needed.length === 1 ? `${needed[0]} 역할이 필요합니다` : `다음 역할 중 하나가 필요합니다: ${needed.join(", ")}`,
  };
}
