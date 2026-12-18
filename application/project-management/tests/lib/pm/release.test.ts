import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { isValidDate, isValidRepoName, isValidTagName, releasePath, releaseStatusDecision } from "@/lib/pm/release";

describe("isValidTagName", () => {
  it("accepts", () => {
    for (const t of ["v1.0.0", "release/2026-12"]) expect(isValidTagName(t)).toBe(true);
  });
  it("rejects", () => {
    const bad = ["", ".v1", "v1.", "a..b", "a b", "a~b", "a^b", "a:b", "a?b", "a*b", "a[b", "a\\b", "a//b", "/a", "a/", "a.lock", "a@{b", "@", "a\x01b", "a/.b", "a.lock/b", "a".repeat(256)];
    for (const t of bad) expect(isValidTagName(t), JSON.stringify(t)).toBe(false);
  });
});

describe("dates, repo, path", () => {
  it("validates dates", () => {
    expect(isValidDate("2026-12-18")).toBe(true);
    for (const d of ["2026-02-30", "2026-1-1", "26-12-18"]) expect(isValidDate(d)).toBe(false);
  });
  it("validates repo names", () => {
    expect(isValidRepoName("acme/app")).toBe(true);
    for (const r of ["acme", "a/b/c", "a /b"]) expect(isValidRepoName(r)).toBe(false);
  });
  it("builds path", () => expect(releasePath("2026-12-18")).toBe("docs/release/RELEASE-2026-12-18.md"));
});

describe("releaseStatusDecision", () => {
  const ctx = (r: "owner" | "manager" | "qa") => ({ roles: [r], permission: "write" as const, membersKnown: true });
  const tag = { name: "v9", repo: "acme/work", exists: true };
  it("is owner/manager only", () => {
    expect(releaseStatusDecision(ctx("owner"), "planned", "released", tag)).toEqual({ allowed: true, via: "user" });
    expect(releaseStatusDecision(ctx("manager"), "planned", "released", tag)).toEqual({ allowed: true, via: "user" });
    expect(releaseStatusDecision(ctx("qa"), "planned", "released", tag).allowed).toBe(false);
  });
  it("requires an existing tag for released", () => {
    expect(tr(releaseStatusDecision(ctx("owner"), "planned", "released", { ...tag, name: null }))).toEqual({
      allowed: false,
      reason: "태그(x-pm-tag)가 없습니다",
    });
    expect(tr(releaseStatusDecision(ctx("owner"), "planned", "released", { ...tag, exists: false }))).toEqual({
      allowed: false,
      reason: "태그 v9가 acme/work에 없습니다. 태그를 만든 뒤 다시 시도하세요",
    });
  });
  it("allows revert regardless of tag; rejects same/unknown", () => {
    expect(releaseStatusDecision(ctx("owner"), "released", "planned", { ...tag, exists: false })).toEqual({ allowed: true, via: "user" });
    expect(tr(releaseStatusDecision(ctx("owner"), "planned", "planned", tag))).toEqual({ allowed: false, reason: "같은 상태입니다" });
    expect(tr(releaseStatusDecision(ctx("owner"), "planned", "bogus", tag))).toEqual({ allowed: false, reason: "이 유형에 없는 상태입니다" });
  });
});
