import { describe, expect, it } from "vitest";
import { bundleLink, newDocPath, nextDocId, slugify } from "@/lib/pm/ids";

describe("ids", () => {
  it("nextDocId counts open change requests", () => {
    expect(nextDocId("REQ", ["docs/requirements/REQ-001-a.md", "docs/x/REQ-007.md"])).toBe("REQ-008");
    expect(nextDocId("REQ", [])).toBe("REQ-001");
    expect(nextDocId("REQ", ["docs/requirements/REQ-999.md"])).toBe("REQ-1000");
    expect(nextDocId("FR", ["docs/a/NFR-003.md", "docs/a/FR-002-x.md"])).toBe("FR-003");
  });

  it("slugify", () => {
    expect(slugify("Social Login!")).toBe("social-login");
    expect(slugify("소셜 로그인")).toBe("");
    expect(slugify("a".repeat(60))).toHaveLength(40);
  });

  it("newDocPath", () => {
    expect(newDocPath("FR", "FR-002", "소셜")).toBe("docs/requirements/functional/FR-002.md");
    expect(newDocPath("REQ", "REQ-001", "Hi There")).toBe("docs/requirements/REQ-001-hi-there.md");
    expect(newDocPath("NFR", "NFR-004", "x")).toBe("docs/requirements/non-functional/NFR-004-x.md");
  });

  it("nextDocId reads epic/story folder ids", () => {
    const paths = ["docs/development/epic/EPIC-002-auth/epic.md", "docs/epics/EPIC-007/epic.md"];
    expect(nextDocId("EPIC", paths)).toBe("EPIC-008");
    expect(nextDocId("STORY", ["docs/development/epic/EPIC-002-a/story/STORY-004-x/story.md"])).toBe("STORY-005");
    expect(nextDocId("STORY", paths)).toBe("STORY-001");
  });

  it("nextDocId TASK/OPS from file names", () => {
    expect(nextDocId("TASK", ["docs/a/task/TASK-003-x.md", "docs/a/task/TASK-010.md", "docs/a/BUG-020.md"])).toBe("TASK-011");
    expect(nextDocId("OPS", [])).toBe("OPS-001");
    expect(nextDocId("BUG", ["docs/bug/BUG-002-x.md"])).toBe("BUG-003");
    expect(nextDocId("TEST", ["docs/test/TEST-001-ok.md"])).toBe("TEST-002");
  });

  it("nextDocId uses only the leading id of a file name", () => {
    expect(nextDocId("REQ", ["docs/requirements/REQ-007-REQ-099.md"])).toBe("REQ-008");
  });

  it("bundleLink", () => {
    expect(bundleLink("docs/requirements/functional/FR-001-a.md")).toBe("/requirements/functional/FR-001-a.md");
  });
});
