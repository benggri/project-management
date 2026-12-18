import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/pm/members";
import { can } from "@/lib/pm/permissions";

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
});
