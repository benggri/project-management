import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/pm/members";
import { workEditDecision, can, lifecycleDecision } from "@/lib/pm/permissions";

describe("can()", () => {
  it("denies by role with message", () => {
    expect(tr(can("request.decide", { roles: ["client"], permission: "write", membersKnown: true }))).toEqual({
      allowed: false,
      reason: "owner 역할이 필요합니다",
    });
    const d = can("request.proxy", { roles: ["qa"], permission: "write", membersKnown: true });
    expect(tr(d)).toEqual({ allowed: false, reason: "다음 역할 중 하나가 필요합니다: owner, manager" });
  });
  it("denies without write permission", () => {
    expect(tr(can("request.decide", { roles: ["owner"], permission: "read", membersKnown: true }))).toEqual({
      allowed: false,
      reason: "저장소 쓰기 권한이 없습니다",
    });
  });
  it("without members file", () => {
    expect(tr(can("request.create", { roles: [], permission: "write", membersKnown: false }))).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });
  it("allows developer create and author edit", () => {
    expect(can("request.create", { roles: ["developer"], permission: "write", membersKnown: true })).toEqual({ allowed: true, via: "user" });
    expect(can("request.edit", { roles: ["developer"], permission: "write", membersKnown: true, isAuthor: true })).toEqual({ allowed: true, via: "user" });
    expect(can("request.edit", { roles: ["developer"], permission: "write", membersKnown: true }).allowed).toBe(false);
  });
  it("review.comment without a members file asks for the roles file instead of blaming stakeholder", () => {
    expect(tr(can("review.comment", { roles: ["stakeholder"], permission: "read", membersKnown: false }))).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });

  it("a login missing from members.md gets the unassigned-role reason, not the stakeholder one", () => {
    const reason = "역할이 지정되지 않았습니다(members.md에 추가 필요)";
    for (const a of ["request.create", "request.decide", "requirement.split", "review.comment"] as const) {
      expect(tr(can(a, { roles: [], permission: "write", membersKnown: true }))).toEqual({ allowed: false, reason });
    }
    expect(tr(can("review.comment", { roles: [], permission: "read", membersKnown: false }))).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });

  it("review.comment", () => {
    expect(can("review.comment", { roles: ["qa"], permission: "read", membersKnown: true })).toEqual({ allowed: true, via: "user" });
    expect(can("review.comment", { roles: ["stakeholder"], permission: "read", membersKnown: true }).allowed).toBe(false);
    expect(can("review.comment", { roles: ["qa"], permission: "none", membersKnown: true }).allowed).toBe(false);
    expect(can("review.comment", { roles: ["qa"], permission: "read", membersKnown: false })).toEqual({ allowed: true, via: "user" });
  });

  it("skeleton.init needs only write permission, even without members file", () => {
    expect(can("skeleton.init", { roles: [], permission: "write", membersKnown: false })).toEqual({ allowed: true, via: "user" });
    expect(tr(can("skeleton.init", { roles: [], permission: "read", membersKnown: false }))).toEqual({
      allowed: false,
      reason: "저장소 쓰기 권한이 없습니다",
    });
  });
  it("members.edit requires owner or manager", () => {
    expect(can("members.edit", { roles: ["manager"], permission: "write", membersKnown: true })).toEqual({ allowed: true, via: "user" });
    expect(tr(can("members.edit", { roles: ["client"], permission: "write", membersKnown: true }))).toEqual({
      allowed: false,
      reason: "다음 역할 중 하나가 필요합니다: owner, manager",
    });
    expect(tr(can("members.edit", { roles: ["owner"], permission: "write", membersKnown: false }))).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });
  it("work actions", () => {
    const ctx = (roles: Role[]) => ({ roles, permission: "write" as const, membersKnown: true });
    expect(can("work.create", ctx(["manager"]))).toEqual({ allowed: true, via: "user" });
    expect(tr(can("work.assign", ctx(["developer"])))).toEqual({ allowed: false, reason: "manager 역할이 필요합니다" });
    expect(tr(can("work.create", ctx(["owner"])))).toEqual({ allowed: false, reason: "manager 역할이 필요합니다" });
    expect(can("work.status", ctx(["developer"]))).toEqual({ allowed: true, via: "user" });
    expect(can("work.status", ctx(["qa"]))).toEqual({ allowed: true, via: "user" });
    for (const r of ["owner", "client", "business-unit"] as const) {
      expect(can("work.status", ctx([r]))).toEqual({ allowed: true, via: "user" });
    }
    expect(can("work.status", ctx(["stakeholder"])).allowed).toBe(false);
    expect(tr(can("work.create", { roles: [], permission: "write", membersKnown: false }))).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });
  it("work.edit without a type is denied with a real reason", () => {
    expect(tr(can("work.edit", { roles: ["manager"], permission: "write", membersKnown: true }))).toEqual({
      allowed: false,
      reason: "문서 유형을 알 수 없습니다",
    });
  });
  it("test/bug/release actions and workEditDecision", () => {
    const ctx = (roles: Role[], membersKnown = true) => ({ roles, permission: "write" as const, membersKnown });
    for (const a of ["test.write", "bug.create"] as const) {
      expect(can(a, ctx(["qa"]))).toEqual({ allowed: true, via: "user" });
      expect(can(a, ctx(["manager"]))).toEqual({ allowed: true, via: "user" });
      expect(tr(can(a, ctx(["developer"])))).toEqual({ allowed: false, reason: "다음 역할 중 하나가 필요합니다: qa, manager" });
    }
    expect(can("release.write", ctx(["owner"]))).toEqual({ allowed: true, via: "user" });
    expect(can("release.write", ctx(["qa"])).allowed).toBe(false);
    for (const t of ["task", "epic", "story", "ops-task"]) {
      expect(workEditDecision(ctx(["manager"]), t)).toEqual({ allowed: true, via: "user" });
      expect(tr(workEditDecision(ctx(["qa"]), t))).toEqual({ allowed: false, reason: "manager 역할이 필요합니다" });
    }
    expect(workEditDecision(ctx(["qa"]), "bug")).toEqual({ allowed: true, via: "user" });
    expect(workEditDecision(ctx(["owner"]), "bug").allowed).toBe(false);
    expect(workEditDecision(ctx(["owner"]), "release")).toEqual({ allowed: true, via: "user" });
    expect(tr(workEditDecision(ctx(["qa"]), "release"))).toEqual({
      allowed: false,
      reason: "다음 역할 중 하나가 필요합니다: owner, manager",
    });
    expect(tr(workEditDecision(ctx(["manager"]), "functional-requirement"))).toEqual({
      allowed: false,
      reason: "이 문서는 여기서 수정할 수 없습니다",
    });
    expect(tr(workEditDecision(ctx(["manager"], false), "task"))).toEqual({ allowed: false, reason: "역할 파일이 필요합니다(골격 초기화)" });
    expect(tr(workEditDecision({ ...ctx(["manager"]), permission: "read" }, "task"))).toEqual({ allowed: false, reason: "저장소 쓰기 권한이 없습니다" });
  });
});

const NO_WRITE = "저장소 쓰기 권한이 없습니다";
const NEED_ROLES = "역할 파일이 필요합니다(골격 초기화)";

describe("can() delegated path", () => {
  const base = { roles: ["client"] as Role[], permission: "read" as const, membersKnown: true, serviceWriter: true };
  it.each([
    ["app client read create", "request.create", base, { allowed: true, via: "service" }],
    ["app business-unit read create", "request.create", { ...base, roles: ["business-unit"] as Role[] }, { allowed: true, via: "service" }],
    ["app developer read create", "request.create", { ...base, roles: ["developer"] as Role[] }, { allowed: false, reason: NO_WRITE }],
    ["app stakeholder read create", "request.create", { ...base, roles: ["stakeholder"] as Role[] }, { allowed: false, reason: NO_WRITE }],
    ["app client write create", "request.create", { ...base, permission: "write" as const }, { allowed: true, via: "user" }],
    ["oauth client read create", "request.create", { ...base, serviceWriter: false }, { allowed: false, reason: NO_WRITE }],
    ["app client none create", "request.create", { ...base, permission: "none" as const }, { allowed: false, reason: NO_WRITE }],
    ["app client read members unknown", "request.create", { ...base, membersKnown: false }, { allowed: false, reason: NEED_ROLES }],
    ["app client read edit own", "request.edit", { ...base, isDocAuthor: true }, { allowed: true, via: "service" }],
    ["app client read edit other", "request.edit", base, { allowed: false, reason: "본인이 작성한 요청만 수정할 수 있습니다" }],
    ["app client read requirement.edit", "requirement.edit", base, { allowed: false, reason: NO_WRITE }],
    ["app client read work.status", "work.status", base, { allowed: false, reason: NO_WRITE }],
    ["app client read request.proxy", "request.proxy", base, { allowed: false, reason: NO_WRITE }],
    ["app developer+client read create", "request.create", { ...base, roles: ["developer", "client"] as Role[] }, { allowed: true, via: "service" }],
    ["app stakeholder only read edit own", "request.edit", { ...base, roles: ["stakeholder"] as Role[], isDocAuthor: true }, { allowed: false, reason: NO_WRITE }],
    ["app client write edit other", "request.edit", { ...base, permission: "write" as const }, { allowed: true, via: "user" }],
  ] as const)("%s", (_n, action, ctx, expected) => {
    expect(tr(can(action, { ...ctx, roles: [...ctx.roles] }))).toEqual(expected);
  });
});

describe("lifecycleDecision roles per type", () => {
  const ctx = (role: Role, permission: "read" | "write" = "write") => ({ roles: [role], permission, membersKnown: true });
  it.each([
    ["requirement", "client", true],
    ["functional-requirement", "owner", "manager 역할이 필요합니다"],
    ["task", "qa", "manager 역할이 필요합니다"],
    ["bug", "qa", true],
    ["test", "manager", true],
    ["epic", "manager", "이 문서는 대체·폐기할 수 없습니다"],
    ["story", "manager", "이 문서는 대체·폐기할 수 없습니다"],
    ["release", "owner", "이 문서는 대체·폐기할 수 없습니다"],
  ] as [string, Role, true | string][])("%s × %s", (type, role, expected) => {
    const d = lifecycleDecision(ctx(role), type);
    if (expected === true) expect(d).toEqual({ allowed: true, via: "user" });
    else expect(tr(d)).toEqual({ allowed: false, reason: expected });
  });
  it("client read is denied even with serviceWriter and author", () => {
    expect(tr(lifecycleDecision({ ...ctx("client", "read"), serviceWriter: true, isAuthor: true }, "requirement"))).toEqual({
      allowed: false,
      reason: "저장소 쓰기 권한이 없습니다",
    });
  });
});
