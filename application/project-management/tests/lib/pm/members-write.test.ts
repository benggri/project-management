import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { FrontMatterError } from "@/lib/pm/okf-write";
import { parseDocument } from "@/lib/pm/okf";
import { parseMembers } from "@/lib/pm/members";
import { applyMemberEdits, MEMBERS_UNPARSABLE_MESSAGE, type MemberEdit, readEditorRows, validateMemberEdits } from "@/lib/pm/members-write";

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
  it("matches login case-insensitively and keeps flow style and login spelling", () => {
    const out = applyMemberEdits(FIXTURE, [{ op: "update", login: "alice", roles: ["owner", "manager"], layers: [] }]);
    expect(out).toContain("login: Alice");
    expect(out).toContain("roles: [owner, ownr, manager]");
  });
  it("keeps everything else byte-identical when editing another entry", () => {
    const src = "---\ntype: members\nx-pm-members:\n  - login: Alice  # c\n    roles: [ owner ]\n  - login: bob\n    roles: [client] # tail\n---\nbody\n";
    const out = applyMemberEdits(src, [{ op: "update", login: "bob", roles: ["client", "qa"], layers: [] }]);
    expect(out).toBe(src.replace("roles: [client] # tail", "roles: [client, qa] # tail"));
  });
  it("is a no-op for unordered, duplicate or unknown-first roles", () => {
    const src = "---\ntype: members\nx-pm-members:\n  - login: a\n    roles: [developer, owner]\n  - login: b\n    roles: [ownr, owner, owner]\n    layers: [infra, db]\n---\n";
    const edits: MemberEdit[] = [
      { op: "update", login: "a", roles: ["owner", "developer"], layers: [] },
      { op: "update", login: "b", roles: ["owner"], layers: ["db", "infra"] },
    ];
    const out = applyMemberEdits(src, edits);
    expect(out).toBe(src);
    expect(tr(validateMemberEdits(src, out, edits))).toBe("변경 사항이 없습니다");
  });
  it("keeps surviving order and appends new roles in ROLES order", () => {
    const src = "---\ntype: members\nx-pm-members:\n  - login: a\n    roles: [qa, owner, x]\n---\n";
    const out = applyMemberEdits(src, [{ op: "update", login: "a", roles: ["owner", "qa", "client", "manager"], layers: [] }]);
    expect(out).toContain("roles: [qa, owner, x, client, manager]");
  });
  it("edits block lists in place, keeping style and item comments", () => {
    const src = "---\ntype: members\nx-pm-members:\n  - login: d\n    roles:\n      - developer # dev\n      - qa\n    layers: [db]\n  - login: z\n    roles: [owner]\n---\n";
    const out = applyMemberEdits(src, [{ op: "update", login: "d", roles: ["developer", "manager"], layers: [] }]);
    expect(out).toBe("---\ntype: members\nx-pm-members:\n  - login: d\n    roles:\n      - developer # dev\n      - manager\n  - login: z\n    roles: [owner]\n---\n");
  });
  it("sets roles when absent or not a list, and adds layers", () => {
    const src = "---\ntype: members\nx-pm-members:\n  - login: a\n  - login: b\n    roles: owner\n  - login: c\n    roles:  # none\n---\n";
    const out = applyMemberEdits(src, [
      { op: "update", login: "a", roles: ["client"], layers: ["db"] },
      { op: "update", login: "b", roles: ["owner", "qa"], layers: [] },
      { op: "update", login: "c", roles: ["qa"], layers: [] },
    ]);
    expect(out).toBe(
      "---\ntype: members\nx-pm-members:\n  - login: a\n    roles: [client]\n    layers: [db]\n  - login: b\n    roles: [owner, qa]\n  - login: c\n    roles: [qa]  # none\n---\n",
    );
  });
  it("adds to a missing, null or empty x-pm-members", () => {
    const add: MemberEdit[] = [{ op: "add", login: "a", roles: ["owner"], layers: ["db"] }];
    const want = "x-pm-members:\n  - login: a\n    roles: [owner]\n    layers: [db]\n";
    expect(applyMemberEdits("---\ntype: members\n---\n", add)).toBe("---\ntype: members\n" + want + "---\n");
    expect(applyMemberEdits("---\ntype: members\nx-pm-members:\n---\n", add)).toBe("---\ntype: members\n" + want + "---\n");
    expect(applyMemberEdits("---\ntype: members\nx-pm-members: []\n---\n", add)).toBe("---\ntype: members\n" + want + "---\n");
  });
  it("works with CRLF front-matter", () => {
    const src = "---\r\ntype: members\r\nx-pm-members:\r\n  - login: a\r\n    roles: [owner]\r\n---\r\nbody\r\n";
    const out = applyMemberEdits(src, [
      { op: "add", login: "b", roles: ["qa"], layers: [] },
      { op: "update", login: "a", roles: ["owner", "manager"], layers: ["db"] },
    ]);
    expect(out).toBe(
      "---\r\ntype: members\r\nx-pm-members:\r\n  - login: a\r\n    roles: [owner, manager]\r\n    layers: [db]\r\n  - login: b\r\n    roles: [qa]\r\n---\r\nbody\r\n",
    );
  });
  it("ignores add of an existing login", () => {
    expect(applyMemberEdits(FIXTURE, [{ op: "add", login: "ALICE", roles: ["qa"], layers: [] }])).toBe(FIXTURE);
  });
  it("throws FrontMatterError on unparsable YAML", () => {
    const bad = "---\ntype: members\nx-pm-members: [a\n---\n";
    expect(() => applyMemberEdits(bad, [{ op: "remove", login: "a" }])).toThrow(FrontMatterError);
  });
  it("refuses to rebuild a flow list that contains a comment", () => {
    const src = "---\ntype: members\nx-pm-members:\n  - login: a\n    roles: [owner, # c\n      manager]\n---\n";
    expect(() => applyMemberEdits(src, [{ op: "update", login: "a", roles: ["owner"], layers: [] }])).toThrow(FrontMatterError);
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

describe("flow-safe scalars", () => {
  const src = "---\ntype: members\nx-pm-members:\n  - login: a\n    roles: [owner]\n    layers: [db]\n---\n";
  it("keeps one flow item for values with separators or brackets", () => {
    const out = applyMemberEdits(src, [{ op: "update", login: "a", roles: ["owner"], layers: ["db", "a, b", "c]", "d #e", "f: g"] }]);
    expect(readEditorRows(out)[0].layers).toEqual(["db", "a, b", "c]", "d #e", "f: g"]);
    expect(out).toContain('layers: [db, "a, b", "c]", "d #e", "f: g"]');
  });
  it("keeps newline and quote values as a single scalar", () => {
    const out = applyMemberEdits(src, [{ op: "update", login: "a", roles: ["owner"], layers: ['x\ny', 'q"r', "it's"] }]);
    expect(readEditorRows(out)[0].layers).toEqual(['x\ny', 'q"r', "it's"]);
  });
  it("quotes weird logins and layers of an added member", () => {
    const out = applyMemberEdits(src, [{ op: "add", login: "n,m]", roles: ["qa"], layers: ["a, b"] }]);
    expect(readEditorRows(out).at(-1)).toEqual({ login: "n,m]", roles: ["qa"], unknownRoles: [], layers: ["a, b"] });
  });
  it("leaves plain values unquoted", () => {
    const out = applyMemberEdits(src, [{ op: "update", login: "a", roles: ["owner"], layers: ["db", "infra"] }]);
    expect(out).toContain("layers: [db, infra]");
  });
});

describe("validateMemberEdits", () => {
  it("reports an unparsable result instead of a missing owner", () => {
    const edits: MemberEdit[] = [{ op: "remove", login: "dave" }];
    expect(validateMemberEdits(FIXTURE, "no front matter", edits)).toBe(MEMBERS_UNPARSABLE_MESSAGE);
  });
  it("rejects no-op", () => {
    expect(tr(validateMemberEdits(FIXTURE, FIXTURE, []))).toBe("변경 사항이 없습니다");
  });
  it("rejects non-removed rows without roles", () => {
    const edits: MemberEdit[] = [{ op: "add", login: "erin", roles: [], layers: [] }];
    const after = applyMemberEdits(FIXTURE, edits);
    expect(tr(validateMemberEdits(FIXTURE, after, edits))).toBe("역할을 하나 이상 고르거나 행을 삭제하세요");
  });
  it("requires an owner", () => {
    const edits: MemberEdit[] = [{ op: "update", login: "Alice", roles: ["manager"], layers: [] }];
    const after = applyMemberEdits(FIXTURE, edits);
    expect(tr(validateMemberEdits(FIXTURE, after, edits))).toBe("owner가 한 명 이상 있어야 합니다");
  });
  it("rejects adding an existing login", () => {
    const edits: MemberEdit[] = [{ op: "add", login: "alice", roles: ["qa"], layers: [] }];
    expect(tr(validateMemberEdits(FIXTURE, applyMemberEdits(FIXTURE, edits), edits))).toBe("이미 명단에 있는 멤버입니다: alice");
  });
  it("allows removing and re-adding the same login in one batch", () => {
    const edits: MemberEdit[] = [
      { op: "remove", login: "dave" },
      { op: "add", login: "dave", roles: ["qa"], layers: [] },
    ];
    expect(validateMemberEdits(FIXTURE, applyMemberEdits(FIXTURE, edits), edits)).toBeNull();
  });
  it("accepts a valid edit", () => {
    const edits: MemberEdit[] = [{ op: "add", login: "erin", roles: ["client"], layers: [] }];
    const after = applyMemberEdits(FIXTURE, edits);
    expect(validateMemberEdits(FIXTURE, after, edits)).toBeNull();
  });
});
