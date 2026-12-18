import { describe, expect, it } from "vitest";
import { toEdits, type GridRow } from "@/components/write/members-editor";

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
