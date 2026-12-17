import { describe, expect, it } from "vitest";
import { newDocPath, nextDocId, slugify } from "@/lib/pm/ids";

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
    expect(slugify("a".repeat(60)).length).toBe(40);
  });

  it("newDocPath", () => {
    expect(newDocPath("FR", "FR-002", "소셜")).toBe("docs/requirements/functional/FR-002.md");
    expect(newDocPath("REQ", "REQ-001", "Hi There")).toBe("docs/requirements/REQ-001-hi-there.md");
    expect(newDocPath("NFR", "NFR-004", "x")).toBe("docs/requirements/non-functional/NFR-004-x.md");
  });
});
