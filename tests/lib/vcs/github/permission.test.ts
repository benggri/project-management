import { describe, expect, it } from "vitest";
import { toPermission } from "@/lib/vcs/github/permission";
import { atLeast } from "@/lib/vcs/types";

describe("toPermission", () => {
  it("maps GitHub permission flags to the neutral Permission", () => {
    expect(toPermission({ admin: true, push: true, pull: true })).toBe("admin");
    expect(toPermission({ maintain: true, push: true, pull: true })).toBe("write");
    expect(toPermission({ push: true, pull: true })).toBe("write");
    expect(toPermission({ triage: true, pull: true })).toBe("read");
    expect(toPermission({ pull: true })).toBe("read");
    expect(toPermission({})).toBe("none");
    expect(toPermission(undefined)).toBe("none");
  });
});

describe("atLeast", () => {
  it("orders permissions none < read < write < admin", () => {
    expect(atLeast("write", "read")).toBe(true);
    expect(atLeast("read", "write")).toBe(false);
    expect(atLeast("admin", "admin")).toBe(true);
    expect(atLeast("none", "read")).toBe(false);
  });
});
