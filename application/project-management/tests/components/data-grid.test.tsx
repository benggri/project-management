// @vitest-environment jsdom
import { useState } from "react";
import { act } from "react";
import type { SortingState } from "@tanstack/react-table";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DataGrid, type DataGridColumnDef } from "@/components/shared/data-grid/data-grid";
import { normalizeColumnOrder } from "@/components/shared/data-grid/column-order";
import { byLabel, click, mount, q, qa } from "@/tests/helpers/dom";

interface Row {
  id: string;
  name: string;
  score: number;
}
const rows = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: `name-${String(i).padStart(3, "0")}`, score: i }));
const columns: DataGridColumnDef<Row>[] = [
  { id: "name", header: "Name", meta: { label: "Name" }, accessorFn: (r) => r.name, cell: ({ row }) => row.original.name },
  { id: "score", header: "Score", accessorFn: (r) => r.score, cell: ({ row }) => row.original.score },
  { id: "plain", header: "Plain", enableSorting: false, accessorFn: (r) => r.id, cell: ({ row }) => row.original.id },
];

function Grid({ data = rows(3), initial = [{ id: "name", desc: false }], cols = columns }: { data?: Row[]; initial?: SortingState; cols?: DataGridColumnDef<Row>[] }) {
  const [sorting, setSorting] = useState<SortingState>(initial);
  return <DataGrid gridId="t" label="Things" data={data} columns={cols} getRowId={(r) => r.id} sorting={sorting} onSortingChange={setSorting} />;
}
const names = () => qa("tbody tr:not([aria-hidden]) td:first-child").map((td) => td.textContent);
const header = (text: string) => qa("th").find((th) => th.textContent?.includes(text))!;

beforeEach(() => localStorage.clear());

// jsdom has no layout: give each header cell a box so the keyboard sensor can find its neighbours.
function giveHeadersBoxes() {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const i = this.tagName === "TH" ? [...this.parentElement!.children].indexOf(this) : 0;
    return { x: i * 100, y: 0, left: i * 100, top: 0, width: 100, height: 40, right: i * 100 + 100, bottom: 40, toJSON() {} } as DOMRect;
  });
}
const press = (target: EventTarget, code: string) =>
  act(async () => void target.dispatchEvent(new KeyboardEvent("keydown", { code, key: code, bubbles: true, cancelable: true })));

describe("DataGrid", () => {
  it("renders an accessible table with row counts and sort state", async () => {
    await mount(<Grid />, "en");
    expect(q("section").getAttribute("aria-label")).toBe("Things");
    expect(q("table").getAttribute("aria-rowcount")).toBe("4");
    expect(names()).toEqual(["name-000", "name-001", "name-002"]);
    expect(header("Name").getAttribute("aria-sort")).toBe("ascending");
    expect(header("Score").getAttribute("aria-sort")).toBe("none");
    expect(header("Plain").hasAttribute("aria-sort")).toBe(false);
  });

  it("cycles a sort through descending and back to ascending, never leaving the grid unsorted", async () => {
    await mount(<Grid data={rows(3)} />, "en");
    const sortName = () => qa("th button").find((b) => b.textContent === "Name")!;
    await click(sortName());
    expect(header("Name").getAttribute("aria-sort")).toBe("descending");
    expect(names()[0]).toBe("name-002");
    await click(sortName());
    expect(header("Name").getAttribute("aria-sort")).toBe("ascending");
    await click(qa("th button").find((b) => b.textContent === "Score")!);
    expect(header("Score").getAttribute("aria-sort")).toBe("descending");
  });

  it("allows an unsorted start and sorts after the first click", async () => {
    await mount(<Grid initial={[]} />, "en");
    await click(qa("th button").find((b) => b.textContent === "Score")!);
    expect(header("Score").getAttribute("aria-sort")).toBe("descending");
  });

  it("virtualizes long lists with spacer rows and moves the window on scroll", async () => {
    await mount(<Grid data={rows(200)} />, "en");
    const first = names();
    expect(first.length).toBeLessThan(200);
    expect(qa("tbody tr[aria-hidden]").length).toBeGreaterThan(0);
    const box = q("section");
    box.scrollTop = 44 * 100;
    await act(async () => void box.dispatchEvent(new Event("scroll")));
    expect(names()).not.toEqual(first);
    expect(qa("tbody tr[aria-hidden]")).toHaveLength(2);
  });

  it("restores a saved column order, keeping the first column pinned, and can reset it", async () => {
    localStorage.setItem("pm:grid:t:columns", JSON.stringify(["plain", "score", "name", "ghost", "score"]));
    await mount(<Grid />, "en");
    expect(qa("th")[0].textContent).toContain("Name");
    expect(qa("th")[1].textContent).toContain("Plain");
    const reset = byLabel("Reset column order for Things") as HTMLButtonElement;
    expect(reset.disabled).toBe(false);
    await click(reset);
    expect(localStorage.getItem("pm:grid:t:columns")).toBeNull();
    expect(qa("th")[1].textContent).toContain("Score");
    expect((byLabel("Reset column order for Things") as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(q("section"));
  });

  it("falls back to the default order for corrupt or unreadable storage", async () => {
    localStorage.setItem("pm:grid:t:columns", "{not json");
    await mount(<Grid />, "ko");
    expect(qa("th")[1].textContent).toContain("Score");
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("denied");
    });
    await act(async () => void window.dispatchEvent(new Event("pm:grid:columns-change")));
    expect(qa("th")[1].textContent).toContain("Score");
    get.mockRestore();
    set.mockRestore();
    remove.mockRestore();
  });

  it("moves a column with the keyboard, persisting the new order but never before the pinned column", async () => {
    const rect = giveHeadersBoxes();
    await mount(<Grid />, "en");
    const handle = byLabel("Move column: Score");
    expect(handle.getAttribute("aria-roledescription")).toBe("movable column");
    expect(qa("button[aria-label^='Move column']").map((b) => b.getAttribute("aria-label"))).toEqual(["Move column: Score", "Move column: Plain"]);
    await press(handle, "Space");
    await press(document, "ArrowRight");
    await press(document, "Space");
    rect.mockRestore();
    expect(JSON.parse(localStorage.getItem("pm:grid:t:columns")!)).toEqual(["name", "plain", "score"]);
    expect(qa("th")[0].textContent).toContain("Name");
    expect(qa("th")[1].textContent).toContain("Plain");
  });

  it("ignores a drop onto the pinned column or onto itself", async () => {
    const rect = giveHeadersBoxes();
    await mount(<Grid />, "en");
    await press(byLabel("Move column: Score"), "Space");
    await press(document, "ArrowLeft");
    await press(document, "Space");
    rect.mockRestore();
    expect(localStorage.getItem("pm:grid:t:columns")).toBeNull();
  });

  it("refuses columns without an explicit id", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = [{ header: "No id", accessorFn: (r: Row) => r.id } as DataGridColumnDef<Row>];
    await expect(mount(<Grid cols={bad} />, "en")).rejects.toThrow(/explicit string `id`/);
    err.mockRestore();
  });
});

describe("normalizeColumnOrder", () => {
  it("returns defaults for non-arrays and empty defaults", () => {
    expect(normalizeColumnOrder("x", ["a", "b"])).toEqual(["a", "b"]);
    expect(normalizeColumnOrder(["a"], [])).toEqual([]);
  });
  it("drops unknown and duplicate ids, re-inserts missing ones and pins the first column", () => {
    expect(normalizeColumnOrder(["c", 1, "b", "b", "zzz"], ["a", "b", "c"])).toEqual(["a", "c", "b"]);
    expect(normalizeColumnOrder(["c"], ["a", "b", "c"])).toEqual(["a", "b", "c"]);
  });
});

describe("DataGrid column edge cases", () => {
  it("renders with no columns", async () => {
    await mount(<Grid cols={[]} />, "en");
    expect(qa("th")).toHaveLength(0);
    expect(q("section").getAttribute("aria-label")).toBe("Things");
  });

  it("labels a column from its header text, or its id when the header is not text", async () => {
    const cols: DataGridColumnDef<Row>[] = [
      { id: "name", header: "Name", accessorFn: (r) => r.name, cell: ({ row }) => row.original.name },
      { id: "score", header: "Score", accessorFn: (r) => r.score, cell: ({ row }) => row.original.score },
      { id: "custom-id", header: () => "Fancy", accessorFn: (r) => r.id, cell: ({ row }) => row.original.id },
    ];
    await mount(<Grid cols={cols} />, "en");
    expect(byLabel("Move column: Score")).toBeTruthy();
    expect(byLabel("Move column: custom-id")).toBeTruthy();
  });

  it("rejects a column without an explicit id", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const cols = [{ header: "No id", accessorFn: (r: Row) => r.id, cell: () => "x" }] as unknown as DataGridColumnDef<Row>[];
    await expect(mount(<Grid cols={cols} />, "en")).rejects.toThrow(/explicit string `id`/);
    error.mockRestore();
  });

  it("in production falls back to the column position instead of failing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const cols = [{ header: "No id", accessorFn: (r: Row) => r.id, cell: () => "x" }] as unknown as DataGridColumnDef<Row>[];
    await mount(<Grid cols={cols} />, "en");
    expect(qa("th")).toHaveLength(1);
    vi.unstubAllEnvs();
  });
});
