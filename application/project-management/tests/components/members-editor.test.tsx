import { describe, expect, it } from "vitest";
import { setRole, toEdits, type GridRow } from "@/components/write/members-editor";

const existing = (over: Partial<GridRow> = {}): GridRow => ({
  login: "bob",
  roles: ["manager"],
  unknownRoles: [],
  layers: [],
  origin: { login: "bob", roles: ["manager"], unknownRoles: [], layers: [] },
  deleted: false,
  ...over,
});
const added = (over: Partial<GridRow> = {}): GridRow => ({
  login: "erin",
  roles: ["stakeholder"],
  unknownRoles: [],
  layers: [],
  origin: null,
  deleted: false,
  ...over,
});

describe("toEdits", () => {
  it("is empty without changes", () => {
    expect(toEdits([existing()])).toEqual([]);
  });

  it("emits one update for changed roles", () => {
    expect(toEdits([existing({ roles: ["manager", "qa"] }), existing({ login: "x" })])).toEqual([
      { op: "update", login: "bob", roles: ["manager", "qa"], layers: [] },
    ]);
  });

  it("emits update for changed layers", () => {
    expect(toEdits([existing({ layers: ["bff"] })])).toEqual([
      { op: "update", login: "bob", roles: ["manager"], layers: ["bff"] },
    ]);
  });

  it("emits add for new rows and remove for deleted rows", () => {
    expect(toEdits([added(), existing({ deleted: true, roles: ["qa"] })])).toEqual([
      { op: "add", login: "erin", roles: ["stakeholder"], layers: [] },
      { op: "remove", login: "bob" },
    ]);
  });

  it("drops a row that was added and then deleted", () => {
    expect(toEdits([added({ deleted: true })])).toEqual([]);
  });
});

describe("setRole", () => {
  it("keeps layers when toggling a non-developer role on a row without developer", () => {
    const row = existing({ layers: ["bff"], origin: { login: "bob", roles: ["manager"], unknownRoles: [], layers: ["bff"] } });
    expect(toEdits([setRole(row, "qa", true)])).toEqual([
      { op: "update", login: "bob", roles: ["manager", "qa"], layers: ["bff"] },
    ]);
  });

  it("preserves layers when developer is unchecked", () => {
    const origin = { login: "bob", roles: ["developer" as const], unknownRoles: [], layers: ["bff"] };
    const dev = existing({ roles: ["developer"], layers: ["bff"], origin });
    expect(setRole(dev, "qa", true).layers).toEqual(["bff"]);
    const off = setRole(dev, "developer", false);
    expect(off.layers).toEqual(["bff"]);
    expect(toEdits([off])).toEqual([{ op: "update", login: "bob", roles: [], layers: ["bff"] }]);
  });
});

