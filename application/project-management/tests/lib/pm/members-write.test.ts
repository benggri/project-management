import { describe, expect, it } from "vitest";
import { parseDocument } from "@/lib/pm/okf";
import { parseMembers } from "@/lib/pm/members";
import { applyMemberEdits, type MemberEdit, readEditorRows, validateMemberEdits } from "@/lib/pm/members-write";

const FIXTURE =
  "---\ntype: members\n# 역할 목록\nx-owner-note: keep\nx-pm-members:\n  - login: Alice  # 대표\n    roles: [owner, ownr]\n    x-note: 창업자\n  - login: dave\n    roles:\n      - developer\n    layers: [frontend, mobile]\n  - 42\n---\n# 멤버\r\n본문\r\n";

const entries = (content: string) => parseMembers(parseDocument({ path: "docs/members.md", content })!).entries;

describe("readEditorRows", () => {
  it("reads roles, unknown roles and layers; skips broken items", () => {
    const rows = readEditorRows(FIXTURE);
    expect(rows).toEqual([
      { login: "Alice", roles: ["owner"], unknownRoles: ["ownr"], layers: [] },
      { login: "dave", roles: ["developer"], unknownRoles: [], layers: ["frontend", "mobile"] },
    ]);
  });
});

describe("applyMemberEdits", () => {
  it("preserves comments, unknown roles, unknown keys and broken items", () => {
    const out = applyMemberEdits(FIXTURE, [
      { op: "update", login: "dave", roles: ["developer", "qa"], layers: ["frontend", "mobile"] },
    ]);
    for (const s of ["# 역할 목록", "x-owner-note: keep", "# 대표", "x-note: 창업자", "ownr", "- 42", "# 멤버\r\n본문\r\n"]) {
      expect(out).toContain(s);
    }
    expect(entries(out).find((e) => e.login === "dave")?.roles).toEqual(["developer", "qa"]);
    expect(out).toContain("layers: [frontend, mobile]");
  });
  it("matches login case-insensitively and keeps flow style", () => {
    const out = applyMemberEdits(FIXTURE, [{ op: "update", login: "alice", roles: ["owner", "manager"], layers: [] }]);
    expect(out).toContain("login: Alice");
    expect(out).toContain("roles: [owner, manager, ownr]");
  });
  it("leaves unchanged values untouched", () => {
    const out = applyMemberEdits(FIXTURE, [{ op: "update", login: "dave", roles: ["developer"], layers: ["frontend", "mobile"] }]);
    const daveBlock = "  - login: dave\n    roles:\n      - developer\n    layers: [frontend, mobile]\n";
    expect(out).toContain(daveBlock);
  });
  it("removes layers key when emptied", () => {
    const out = applyMemberEdits(FIXTURE, [{ op: "update", login: "dave", roles: ["developer"], layers: [] }]);
    expect(out).not.toContain("layers:");
  });
  it("adds a member at the end", () => {
    const out = applyMemberEdits(FIXTURE, [{ op: "add", login: "erin", roles: ["client"], layers: [] }]);
    expect(out).toContain("login: erin");
    expect(out).toContain("roles: [client]");
    expect(out.slice(out.indexOf("login: erin"))).not.toContain("layers");
    expect(entries(out).at(-1)).toEqual({ login: "erin", roles: ["client"], layers: [] });
  });
  it("removes a member but keeps broken items", () => {
    const out = applyMemberEdits(FIXTURE, [{ op: "remove", login: "dave" }]);
    expect(out).not.toContain("dave");
    expect(out).toContain("- 42");
  });
});

describe("validateMemberEdits", () => {
  it("rejects no-op", () => {
    expect(validateMemberEdits(FIXTURE, FIXTURE, [])).toBe("변경 사항이 없습니다");
  });
  it("rejects non-removed rows without roles", () => {
    const edits: MemberEdit[] = [{ op: "add", login: "erin", roles: [], layers: [] }];
    const after = applyMemberEdits(FIXTURE, edits);
    expect(validateMemberEdits(FIXTURE, after, edits)).toBe("역할을 하나 이상 고르거나 행을 삭제하세요");
  });
  it("requires an owner", () => {
    const edits: MemberEdit[] = [{ op: "update", login: "Alice", roles: ["manager"], layers: [] }];
    const after = applyMemberEdits(FIXTURE, edits);
    expect(validateMemberEdits(FIXTURE, after, edits)).toBe("owner가 한 명 이상 있어야 합니다");
  });
  it("accepts a valid edit", () => {
    const edits: MemberEdit[] = [{ op: "add", login: "erin", roles: ["client"], layers: [] }];
    const after = applyMemberEdits(FIXTURE, edits);
    expect(validateMemberEdits(FIXTURE, after, edits)).toBeNull();
  });
});
