import { describe, expect, it } from "vitest";
import { assigneeCandidates } from "@/lib/pm/assignees";
import type { MemberEntry } from "@/lib/pm/members";
import type { Member } from "@/lib/vcs/types";

const entries: MemberEntry[] = [
  { login: "zed", roles: ["developer"], layers: [] },
  { login: "Amy", roles: ["developer"], layers: ["frontend"] },
  { login: "bob", roles: ["developer"], layers: ["backend"] },
  { login: "sam", roles: ["stakeholder"], layers: [] },
  { login: "qa1", roles: ["qa"], layers: [] },
  { login: "ghost", roles: ["developer"], layers: [] },
];
const collab = (...logins: string[]): Member[] => logins.map((login) => ({ login, avatarUrl: "", permission: "write" }));

describe("assigneeCandidates", () => {
  it("filters developers by layer, empty layers match, sorted case-insensitively", () => {
    expect(assigneeCandidates(entries, null, "task", "frontend")).toEqual(["Amy", "ghost", "zed"]);
    expect(assigneeCandidates(entries, null, "bug", null)).toEqual(["Amy", "bob", "ghost", "zed"]);
  });
  it("excludes logins that are not collaborators, ignoring case", () => {
    expect(assigneeCandidates(entries, collab("amy", "ZED"), "task", null)).toEqual(["Amy", "zed"]);
  });
  it("ops excludes stakeholder-only members", () => {
    expect(assigneeCandidates(entries, null, "ops-task", "frontend")).toEqual(["Amy", "bob", "ghost", "qa1", "zed"]);
  });
});
