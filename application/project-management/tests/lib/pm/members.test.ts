import { describe, expect, it } from "vitest";
import type { ParsedDoc } from "@/lib/pm/okf";
import type { Member } from "@/lib/vcs/types";
import { parseMembers, reconcileMembers, rolesOf } from "@/lib/pm/members";

const doc = (fields: Record<string, unknown>): ParsedDoc => ({
  path: "docs/members.md",
  id: null,
  type: "members",
  title: null,
  status: null,
  fields: { type: "members", ...fields },
  body: "",
  warnings: [],
});

const member = (login: string, permission: Member["permission"] = "write"): Member => ({
  login,
  avatarUrl: `https://a/${login}`,
  permission,
});

describe("parseMembers", () => {
  it("parses entries and drops unknown roles with warning", () => {
    const r = parseMembers(
      doc({ "x-pm-members": [{ login: "alice", roles: ["developer", "wizard"], layers: ["be", 3] }] }),
    );
    expect(r.entries).toEqual([{ login: "alice", roles: ["developer"], layers: ["be"] }]);
    expect(r.warnings.join("\n")).toMatch(/wizard.*alice|alice.*wizard/);
  });

  it("handles undefined, wrong type and malformed items without throwing", () => {
    expect(parseMembers(undefined)).toEqual({ entries: [], warnings: [] });
    const wrong = parseMembers({ ...doc({}), type: "story" });
    expect(wrong.entries).toEqual([]);
    expect(wrong.warnings).toHaveLength(1);
    const bad = parseMembers(doc({ "x-pm-members": ["x", { roles: ["qa"] }, { login: "bob", roles: ["zzz"] }] }));
    expect(bad.entries).toEqual([{ login: "bob", roles: ["stakeholder"], layers: [] }]);
    expect(bad.warnings.length).toBeGreaterThanOrEqual(3);
    expect(parseMembers(doc({ "x-pm-members": "nope" })).warnings).toHaveLength(1);
  });

  it("keeps first of duplicate logins (case-insensitive) and warns", () => {
    const r = parseMembers(
      doc({ "x-pm-members": [{ login: "Al", roles: ["qa"] }, { login: "al", roles: ["owner"] }] }),
    );
    expect(r.entries).toEqual([{ login: "Al", roles: ["qa"], layers: [] }]);
    expect(r.warnings).toHaveLength(1);
  });
});

describe("reconcileMembers", () => {
  const entries = [
    { login: "Alice", roles: ["owner" as const], layers: ["be"] },
    { login: "ghost", roles: ["qa" as const], layers: [] },
  ];

  it("marks entry missing from collaborators as no-access", () => {
    const g = reconcileMembers(entries, [member("alice")]).find((m) => m.login === "ghost");
    expect(g).toEqual({ login: "ghost", roles: ["qa"], layers: [], permission: "none", state: "no-access", avatarUrl: null });
  });

  it("matches case-insensitively and marks collaborator without entry as role-required stakeholder", () => {
    const r = reconcileMembers(entries, [member("alice", "admin"), member("carol", "read")]);
    expect(r.find((m) => m.login === "alice")).toEqual({
      login: "alice", roles: ["owner"], layers: ["be"], permission: "admin", state: "active", avatarUrl: "https://a/alice",
    });
    expect(r.find((m) => m.login === "carol")).toMatchObject({
      roles: ["stakeholder"], layers: [], state: "role-required", permission: "read",
    });
  });
});

describe("rolesOf", () => {
  it("defaults to stakeholder, matching case-insensitively", () => {
    const entries = [{ login: "Alice", roles: ["qa" as const], layers: [] }];
    expect(rolesOf("alice", entries)).toEqual(["qa"]);
    expect(rolesOf("bob", entries)).toEqual(["stakeholder"]);
  });
});
