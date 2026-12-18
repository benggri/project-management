import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { parseDocument } from "@/lib/pm/okf";
import { parseMembers } from "@/lib/pm/members";
import { opsChangeRequests, skeletonFiles, skeletonDecision, skeletonStatus, SKELETON_PATHS, type SkeletonStatus } from "@/lib/pm/skeleton";
import type { ChangeRequest } from "@/lib/vcs";

const doc = (path: string, content: string) => parseDocument({ path, content })!;
const MEMBERS_OK = "---\ntype: members\nx-pm-members:\n  - login: alice\n    roles: [owner]\n---\n# 멤버\n";
const INDEX_OK = "---\ntype: index\ntitle: X\n---\n# X\n";
const EMPTY: SkeletonStatus = { missingIndex: true, missingMembers: true, membersBroken: false, offer: true };

describe("skeletonStatus", () => {
  it("offers for an empty repository", () => {
    expect(skeletonStatus([], [])).toEqual(EMPTY);
  });
  it("offers when only index is missing", () => {
    const s = skeletonStatus(["docs/members.md"], [doc("docs/members.md", MEMBERS_OK)]);
    expect(s).toEqual({ missingIndex: true, missingMembers: false, membersBroken: false, offer: true });
  });
  it("treats unparsable members.md as broken", () => {
    const s = skeletonStatus(["docs/members.md"], []);
    expect(s.membersBroken).toBe(true);
    expect(s.missingMembers).toBe(false);
    expect(s.offer).toBe(false);
  });
  it("does not miss index when an index-type doc lives elsewhere", () => {
    const s = skeletonStatus(["docs/home.md", "docs/members.md"], [doc("docs/home.md", INDEX_OK), doc("docs/members.md", MEMBERS_OK)]);
    expect(s.missingIndex).toBe(false);
    expect(s.offer).toBe(false);
  });
  it("treats members warnings as broken", () => {
    const bad = "---\ntype: members\nx-pm-members:\n  - login: a\n    roles: [ownr]\n---\n";
    const s = skeletonStatus(["docs/members.md"], [doc("docs/members.md", bad)]);
    expect(s.membersBroken).toBe(true);
    expect(s.offer).toBe(false);
  });
});

describe("skeletonFiles", () => {
  it("creates all 7 files for an empty repository", () => {
    const files = skeletonFiles({ existingPaths: [], status: EMPTY, viewer: "alice", title: "My Repo", description: "" });
    expect(files.map((f) => f.path)).toEqual([...SKELETON_PATHS]);
    const index = parseDocument({ path: "docs/index.md", content: files[0].content })!;
    expect(index.type).toBe("index");
    expect(index.title).toBe("My Repo");
    expect(index.fields.okf_version).toBe("0.3");
    expect("description" in index.fields).toBe(false);
    expect(files[0].content).toContain("# My Repo");
    const members = parseDocument({ path: "docs/members.md", content: files[1].content });
    expect(parseMembers(members!).entries).toEqual([{ login: "alice", roles: ["owner"], layers: [] }]);
    expect(files.slice(2).every((f) => f.content === "")).toBe(true);
  });
  it("writes the members heading in the writer's language", () => {
    const heading = (locale?: "ko" | "en") =>
      skeletonFiles({ existingPaths: [], status: EMPTY, viewer: "a", title: "T", locale })[1].content;
    expect(heading()).toContain("# 멤버");
    expect(heading("en")).toContain("# Members");
  });
  it("includes description when given", () => {
    const files = skeletonFiles({ existingPaths: [], status: EMPTY, viewer: "a", title: "T", description: "설명" });
    expect(files[0].content).toContain("description: 설명");
  });
  it("skips .gitkeep when the folder already has files", () => {
    const files = skeletonFiles({ existingPaths: ["docs/test/plan.md"], status: EMPTY, viewer: "a", title: "T" });
    expect(files.map((f) => f.path)).not.toContain("docs/test/.gitkeep");
  });
  it("skips .gitkeep that already exists", () => {
    const files = skeletonFiles({ existingPaths: ["docs/release/.gitkeep"], status: EMPTY, viewer: "a", title: "T" });
    expect(files.map((f) => f.path)).not.toContain("docs/release/.gitkeep");
  });
  it("omits members when only index is missing", () => {
    const status = { ...EMPTY, missingMembers: false };
    const files = skeletonFiles({ existingPaths: ["docs/members.md"], status, viewer: "a", title: "T" });
    expect(files.map((f) => f.path)).not.toContain("docs/members.md");
    expect(files[0].path).toBe("docs/index.md");
  });
});

describe("opsChangeRequests", () => {
  const cr = (id: string, labels: string[], createdAt: string, extra: Partial<ChangeRequest> = {}): ChangeRequest => ({
    id, url: "", title: "", body: "", state: "open", baseBranch: "main", headBranch: "h", headSha: "s", author: "a",
    labels, changedPaths: [], addedPaths: [], fromFork: false, byService: false, mergeable: null, createdAt, updatedAt: createdAt, ...extra,
  });
  it("classifies by label, sorts ascending, excludes forks and non-default base", () => {
    const out = opsChangeRequests(
      [
        cr("3", ["pm:init"], "2026-01-03"),
        cr("1", ["pm:init"], "2026-01-01"),
        cr("2", ["pm:members"], "2026-01-02"),
        cr("4", ["pm:direct"], "2026-01-04"),
        cr("5", ["pm:init"], "2026-01-00", { fromFork: true }),
        cr("6", ["pm:members"], "2026-01-00", { baseBranch: "dev" }),
        cr("7", ["pm:request"], "2026-01-00"),
      ],
      "main",
    );
    expect(out.init.map((c) => c.id)).toEqual(["1", "3"]);
    expect(out.members.map((c) => c.id)).toEqual(["2"]);
    expect(out.direct.map((c) => c.id)).toEqual(["4"]);
  });
});

describe("skeletonDecision", () => {
  it("denies read permission first", () => {
    expect(tr(skeletonDecision("read", null))).toEqual({ allowed: false, reason: "저장소 쓰기 권한이 없습니다" });
  });
  it("denies a repository without commits", () => {
    expect(tr(skeletonDecision("write", null))).toEqual({
      allowed: false,
      reason: "첫 커밋이 없는 저장소입니다. GitHub에서 README를 추가한 뒤 다시 시도하세요",
    });
  });
  it("allows write with a commit", () => {
    expect(skeletonDecision("write", "abc")).toEqual({ allowed: true, via: "user" });
  });
});
