import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/pm/members";
import { workEditDecision, can } from "@/lib/pm/permissions";

describe("can()", () => {
  it("denies by role with message", () => {
    expect(can("request.decide", { roles: ["client"], permission: "write", membersKnown: true })).toEqual({
      allowed: false,
      reason: "owner 역할이 필요합니다",
    });
    const d = can("request.proxy", { roles: ["qa"], permission: "write", membersKnown: true });
    expect(d).toEqual({ allowed: false, reason: "다음 역할 중 하나가 필요합니다: owner, manager" });
  });
  it("denies without write permission", () => {
    expect(can("request.decide", { roles: ["owner"], permission: "read", membersKnown: true })).toEqual({
      allowed: false,
      reason: "저장소 쓰기 권한이 없습니다",
    });
  });
  it("without members file", () => {
    expect(can("request.create", { roles: [], permission: "write", membersKnown: false })).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });
  it("allows developer create and author edit", () => {
    expect(can("request.create", { roles: ["developer"], permission: "write", membersKnown: true })).toEqual({ allowed: true });
    expect(can("request.edit", { roles: ["developer"], permission: "write", membersKnown: true, isAuthor: true })).toEqual({ allowed: true });
    expect(can("request.edit", { roles: ["developer"], permission: "write", membersKnown: true }).allowed).toBe(false);
  });
  it("review.comment without a members file asks for the roles file instead of blaming stakeholder", () => {
    expect(can("review.comment", { roles: ["stakeholder"], permission: "read", membersKnown: false })).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });

  it("a login missing from members.md gets the unassigned-role reason, not the stakeholder one", () => {
    const reason = "역할이 지정되지 않았습니다(members.md에 추가 필요)";
    for (const a of ["request.create", "request.decide", "requirement.split", "review.comment"] as const) {
      expect(can(a, { roles: [], permission: "write", membersKnown: true })).toEqual({ allowed: false, reason });
    }
    expect(can("review.comment", { roles: [], permission: "read", membersKnown: false })).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });

  it("review.comment", () => {
    expect(can("review.comment", { roles: ["qa"], permission: "read", membersKnown: true })).toEqual({ allowed: true });
    expect(can("review.comment", { roles: ["stakeholder"], permission: "read", membersKnown: true }).allowed).toBe(false);
    expect(can("review.comment", { roles: ["qa"], permission: "none", membersKnown: true }).allowed).toBe(false);
    expect(can("review.comment", { roles: ["qa"], permission: "read", membersKnown: false })).toEqual({ allowed: true });
  });

  it("skeleton.init needs only write permission, even without members file", () => {
    expect(can("skeleton.init", { roles: [], permission: "write", membersKnown: false })).toEqual({ allowed: true });
    expect(can("skeleton.init", { roles: [], permission: "read", membersKnown: false })).toEqual({
      allowed: false,
      reason: "저장소 쓰기 권한이 없습니다",
    });
  });
  it("members.edit requires owner or manager", () => {
    expect(can("members.edit", { roles: ["manager"], permission: "write", membersKnown: true })).toEqual({ allowed: true });
    expect(can("members.edit", { roles: ["client"], permission: "write", membersKnown: true })).toEqual({
      allowed: false,
      reason: "다음 역할 중 하나가 필요합니다: owner, manager",
    });
    expect(can("members.edit", { roles: ["owner"], permission: "write", membersKnown: false })).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });
  it("work actions", () => {
    const ctx = (roles: Role[]) => ({ roles, permission: "write" as const, membersKnown: true });
    expect(can("work.create", ctx(["manager"]))).toEqual({ allowed: true });
    expect(can("work.assign", ctx(["developer"]))).toEqual({ allowed: false, reason: "manager 역할이 필요합니다" });
    expect(can("work.create", ctx(["owner"]))).toEqual({ allowed: false, reason: "manager 역할이 필요합니다" });
    expect(can("work.status", ctx(["developer"]))).toEqual({ allowed: true });
    expect(can("work.status", ctx(["qa"]))).toEqual({ allowed: true });
    for (const r of ["owner", "client", "business-unit"] as const) {
      expect(can("work.status", ctx([r]))).toEqual({ allowed: true });
    }
    expect(can("work.status", ctx(["stakeholder"])).allowed).toBe(false);
    expect(can("work.create", { roles: [], permission: "write", membersKnown: false })).toEqual({
      allowed: false,
      reason: "역할 파일이 필요합니다(골격 초기화)",
    });
  });
  it("work.edit without a type is denied with a real reason", () => {
    expect(can("work.edit", { roles: ["manager"], permission: "write", membersKnown: true })).toEqual({
      allowed: false,
      reason: "문서 유형을 알 수 없습니다",
    });
  });
  it("test/bug/release actions and workEditDecision", () => {
    const ctx = (roles: Role[], membersKnown = true) => ({ roles, permission: "write" as const, membersKnown });
    for (const a of ["test.write", "bug.create"] as const) {
      expect(can(a, ctx(["qa"]))).toEqual({ allowed: true });
      expect(can(a, ctx(["manager"]))).toEqual({ allowed: true });
      expect(can(a, ctx(["developer"]))).toEqual({ allowed: false, reason: "다음 역할 중 하나가 필요합니다: qa, manager" });
    }
    expect(can("release.write", ctx(["owner"]))).toEqual({ allowed: true });
    expect(can("release.write", ctx(["qa"])).allowed).toBe(false);
    for (const t of ["task", "epic", "story", "ops-task"]) {
      expect(workEditDecision(ctx(["manager"]), t)).toEqual({ allowed: true });
      expect(workEditDecision(ctx(["qa"]), t)).toEqual({ allowed: false, reason: "manager 역할이 필요합니다" });
    }
    expect(workEditDecision(ctx(["qa"]), "bug")).toEqual({ allowed: true });
    expect(workEditDecision(ctx(["owner"]), "bug").allowed).toBe(false);
    expect(workEditDecision(ctx(["owner"]), "release")).toEqual({ allowed: true });
    expect(workEditDecision(ctx(["qa"]), "release")).toEqual({
      allowed: false,
      reason: "다음 역할 중 하나가 필요합니다: owner, manager",
    });
    expect(workEditDecision(ctx(["manager"]), "functional-requirement")).toEqual({
      allowed: false,
      reason: "이 문서는 여기서 수정할 수 없습니다",
    });
    expect(workEditDecision(ctx(["manager"], false), "task")).toEqual({ allowed: false, reason: "역할 파일이 필요합니다(골격 초기화)" });
    expect(workEditDecision({ ...ctx(["manager"]), permission: "read" }, "task")).toEqual({ allowed: false, reason: "저장소 쓰기 권한이 없습니다" });
  });
});
