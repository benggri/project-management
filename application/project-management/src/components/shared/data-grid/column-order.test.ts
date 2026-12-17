import { describe, expect, it } from "vitest";
import { normalizeColumnOrder } from "./column-order";

const D = ["id", "title", "status", "owner"];

describe("normalizeColumnOrder", () => {
  it("returns defaults for non-array input", () => {
    expect(normalizeColumnOrder(null, D)).toEqual(D);
    expect(normalizeColumnOrder("x", D)).toEqual(D);
    expect(normalizeColumnOrder({}, D)).toEqual(D);
  });

  it("drops unknown ids and non-strings", () => {
    expect(normalizeColumnOrder(["id", "zzz", 3, "owner", "title", "status"], D)).toEqual([
      "id",
      "owner",
      "title",
      "status",
    ]);
  });

  it("inserts missing ids at their default position", () => {
    expect(normalizeColumnOrder(["id", "owner", "title"], D)).toEqual(["id", "owner", "status", "title"]);
    expect(normalizeColumnOrder(["id"], D)).toEqual(D);
  });

  it("removes duplicates", () => {
    expect(normalizeColumnOrder(["id", "title", "title", "status", "owner", "id"], D)).toEqual(D);
  });

  it("keeps the first column pinned at the front", () => {
    expect(normalizeColumnOrder(["title", "id", "status", "owner"], D)).toEqual(["id", "title", "status", "owner"]);
    expect(normalizeColumnOrder(["owner", "title"], D)).toEqual(["id", "owner", "status", "title"]);
  });
});
