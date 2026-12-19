import { describe, expect, it } from "vitest";
import { FrontMatterError } from "@/lib/pm/okf-write";
import { applyMemberEdits, readEditorRows, type MemberEdit } from "@/lib/pm/members-write";

const wrap = (body: string) => `---\ntype: members\n${body}---\n`;
const apply = (body: string, ...edits: MemberEdit[]) => applyMemberEdits(wrap(body), edits);
const upd = (login: string, roles: string[], layers: string[] = []) =>
  ({ op: "update", login, roles, layers }) as MemberEdit;

describe("readEditorRows edge shapes", () => {
  it("handles non-list members, duplicate logins and non-list roles", () => {
    expect(readEditorRows(wrap("x-pm-members: nope\n"))).toEqual([]);
    expect(readEditorRows("---\n---\n")).toEqual([]);
    const rows = readEditorRows(wrap("x-pm-members:\n  - login: a\n    roles: owner\n    layers: x\n  - login: A\n  - [1]\n  - login: \"\"\n"));
    expect(rows).toEqual([{ login: "a", roles: [], unknownRoles: [], layers: [] }]);
  });
});

describe("applyMemberEdits structural errors", () => {
  it("rejects a non-object front matter and a non-array members value", () => {
    expect(() => applyMemberEdits("---\n- a\n---\n", [{ op: "remove", login: "a" }])).toThrow(FrontMatterError);
    expect(() => apply("x-pm-members: text\n", { op: "remove", login: "a" })).toThrow(FrontMatterError);
  });
  it("refuses to touch flow member lists", () => {
    expect(() => apply("x-pm-members: [{login: a, roles: [owner]}]\n", { op: "remove", login: "a" })).toThrow(FrontMatterError);
    expect(() => apply("x-pm-members: [{login: a, roles: [owner]}]\n", { op: "add", login: "b", roles: ["qa"], layers: [] })).toThrow(FrontMatterError);
  });
  it("treats update/remove of unknown logins or missing lists as no-ops", () => {
    const body = "x-pm-members:\n  - login: a\n    roles: [owner]\n";
    expect(apply(body, { op: "remove", login: "zz" })).toBe(wrap(body));
    expect(apply(body, upd("zz", ["qa"]))).toBe(wrap(body));
    expect(apply("", { op: "remove", login: "a" })).toBe(wrap(""));
    expect(apply("", upd("a", ["qa"]))).toBe(wrap(""));
  });
  it("ignores non-map items when matching logins", () => {
    const body = "x-pm-members:\n  - 7\n  - login: a\n    roles: [owner]\n";
    expect(apply(body, { op: "remove", login: "a" })).toBe(wrap("x-pm-members:\n  - 7\n"));
  });
});

describe("applyMemberEdits adding", () => {
  it("adds into an empty flow list and to a block list without layers", () => {
    expect(apply("x-pm-members: []\n", { op: "add", login: "b", roles: ["qa"], layers: [] })).toBe(
      wrap("x-pm-members:\n  - login: b\n    roles: [qa]\n"),
    );
    expect(apply("x-pm-members:\n- login: a\n  roles: [owner]\n", { op: "add", login: "b", roles: ["qa"], layers: ["fe"] })).toContain("- login: b");
  });
  it("adds to a document without a trailing newline in the yaml", () => {
    expect(applyMemberEdits("---\ntype: members\n---\n", [{ op: "add", login: "b", roles: ["qa"], layers: [] }])).toContain("x-pm-members:");
    expect(apply("x-pm-members:\n", { op: "add", login: "b", roles: ["qa"], layers: [] })).toContain("login: b");
  });
});

describe("applyMemberEdits updating roles and layers", () => {
  it("adds roles to an empty or scalar roles value and removes a layers value", () => {
    expect(apply("x-pm-members:\n  - login: a\n    roles:\n", upd("a", ["owner"]))).toContain("roles: [owner]");
    expect(apply("x-pm-members:\n  - login: a\n    roles: owner\n", upd("a", ["qa"]))).toContain("roles: [qa]");
    expect(apply("x-pm-members:\n  - login: a\n    roles: [owner]\n    layers: fe\n", upd("a", ["owner"]))).not.toContain("layers");
    expect(apply("x-pm-members:\n  - login: a\n    roles: [owner]\n    layers:\n", upd("a", ["owner"]))).toBe(
      wrap("x-pm-members:\n  - login: a\n    roles: [owner]\n    layers:\n"),
    );
  });
  it("adds a missing roles key and a layers key to flow-style items", () => {
    expect(apply("x-pm-members:\n  - login: a\n", upd("a", ["qa"], ["fe"]))).toContain("roles: [qa]");
    expect(apply("x-pm-members:\n  - login: a\n    layers:\n", upd("a", ["qa"], ["fe"]))).toContain("layers: [fe]");
  });
  it("refuses to add a key inside a flow item", () => {
    expect(() => apply("x-pm-members:\n  - {login: a}\n", upd("a", ["qa"]))).toThrow(FrontMatterError);
  });
  it("rewrites a padded flow list", () => {
    expect(apply("x-pm-members:\n  - login: a\n    roles: [ owner ]\n", upd("a", ["owner", "qa"]))).toContain("[ owner, qa ]");
    expect(apply("x-pm-members:\n  - login: a\n    roles: [owner]\n", upd("a", [], []))).toContain("roles: []");
  });
  it("deletes a layers key that shares a line with the next key", () => {
    expect(apply("x-pm-members:\n  - {login: a, layers: [x], roles: [qa]}\n", upd("a", ["qa"]))).toContain("roles");
  });
  it("cannot delete a trailing layers key in a flow item", () => {
    expect(() => apply("x-pm-members:\n  - {login: a, roles: [qa], layers: [x]}\n", upd("a", ["qa"]))).toThrow(FrontMatterError);
  });
  it("edits CRLF block lists", () => {
    const src = "---\r\ntype: members\r\nx-pm-members:\r\n  - login: a\r\n    roles:\r\n      - owner\r\n---\r\n";
    expect(applyMemberEdits(src, [upd("a", ["owner", "qa"])])).toContain("\r\n      - qa");
  });
});

describe("applyMemberEdits whitespace and layout variants", () => {
  const add = { op: "add", login: "b", roles: ["qa"], layers: [] } as MemberEdit;
  it("keeps CRLF line endings, a missing trailing newline and the body", () => {
    expect(
      applyMemberEdits("---\r\ntype: members\r\nx-pm-members:\r\n  - login: a\r\n    roles: [owner]\r\n---\r\n", [add]),
    ).toBe("---\r\ntype: members\r\nx-pm-members:\r\n  - login: a\r\n    roles: [owner]\r\n  - login: b\r\n    roles: [qa]\r\n---\r\n");
    expect(applyMemberEdits("---\ntype: members\n---", [add])).toBe("---\ntype: members\nx-pm-members:\n  - login: b\n    roles: [qa]\n---");
    expect(applyMemberEdits("---\ntype: members\n---\n\n본문", [add])).toBe(
      "---\ntype: members\nx-pm-members:\n  - login: b\n    roles: [qa]\n---\n\n본문",
    );
  });
  it("fills an empty members key and quotes layers with spaces", () => {
    expect(applyMemberEdits("---\nx-pm-members:\n---\n", [add])).toBe("---\nx-pm-members:\n  - login: b\n    roles: [qa]\n---\n");
    expect(apply("x-pm-members:\n  - login: a\n    roles: [owner]\n", upd("a", ["owner"], ["x y"]))).toBe(
      wrap('x-pm-members:\n  - login: a\n    roles: [owner]\n    layers: ["x y"]\n'),
    );
  });
  it("extends a block roles list and drops a scalar layers value in the middle of an item", () => {
    expect(apply("x-pm-members:\n  - login: a\n    roles:\n      - owner\n", upd("a", ["owner", "qa"]))).toBe(
      wrap("x-pm-members:\n  - login: a\n    roles:\n      - owner\n      - qa\n"),
    );
    expect(apply("x-pm-members:\n  - login: a\n    roles: [owner]\n    layers: fe\n    z: 1\n", upd("a", ["owner"]))).toBe(
      wrap("x-pm-members:\n  - login: a\n    roles: [owner]\n    z: 1\n"),
    );
  });
  it("refuses a flow-style member item when its keys must change", () => {
    expect(() => apply("x-pm-members:\n  - {login: a}\n", upd("a", ["qa"]))).toThrow(FrontMatterError);
  });
});
