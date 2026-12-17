import { describe, expect, it } from "vitest";
import type { TraceRow } from "@/lib/pm/graph";
import type { ParsedDoc } from "@/lib/pm/okf";
import {
  EMPTY_FILTER, attention, filterTraces, isFilterActive, sortTraces, toTraceViews, warningsDefaultOpen,
  type TraceView,
} from "@/lib/pm/view";

const doc = (o: Partial<ParsedDoc>): ParsedDoc => ({
  path: "docs/requirements/functional/FR-001.md", id: "FR-001", type: "functional-requirement",
  title: "로그인", status: "draft", fields: {}, body: "", warnings: [], ...o,
});
const row = (o: Partial<TraceRow> = {}, d: Partial<ParsedDoc> = {}): TraceRow => ({
  requirement: doc(d), req: null, approved: false,
  tasks: { total: 0, done: 0 }, tests: { total: 0, passed: 0, failed: 0 }, releases: [], ...o,
});
const view = (o: Partial<TraceView> = {}): TraceView => ({
  key: "p", id: "FR-1", title: "t", path: "p", kind: "fr", approved: false, req: null,
  tasks: { done: 0, total: 0 }, tests: { passed: 0, failed: 0, total: 0 }, releases: [], ...o,
});

describe("toTraceViews", () => {
  it("maps kind, missing id/title, req and release tag states", () => {
    const [a, b] = toTraceViews([
      row({
        req: doc({ id: "REQ-1", type: "requirement" }),
        releases: [
          { id: "R1", tag: "v1", tagExists: true },
          { id: "R2", tag: "v2", tagExists: false },
          { id: "R3", tag: "v3", tagExists: null },
          { id: "R4", tag: null, tagExists: null },
        ],
      }),
      row({}, { type: "non-functional-requirement", id: null, title: null, path: "docs/x.md" }),
    ]);
    expect(a.kind).toBe("fr");
    expect(a.req).toBe("REQ-1");
    expect(a.key).toBe(a.path);
    expect(a.releases.map((r) => r.tagState)).toEqual(["found", "missing", "unknown", null]);
    expect(b).toMatchObject({ kind: "nfr", id: null, title: "", path: "docs/x.md", req: null });
  });
});

describe("filterTraces", () => {
  const vs = [
    view({ id: "FR-001", title: "로그인", path: "a.md" }),
    view({ id: "NFR-1", title: "성능", path: "broken/b.md", kind: "nfr", approved: true, tests: { passed: 0, failed: 2, total: 2 } }),
  ];
  it("matches title, id (case-insensitive) and path", () => {
    expect(filterTraces(vs, { ...EMPTY_FILTER, query: "로그인" })).toEqual([vs[0]]);
    expect(filterTraces(vs, { ...EMPTY_FILTER, query: "fr-001" })).toEqual([vs[0]]);
    expect(filterTraces(vs, { ...EMPTY_FILTER, query: "broken" })).toEqual([vs[1]]);
  });
  it("filters by kind, approval, failedOnly with AND", () => {
    expect(filterTraces(vs, { ...EMPTY_FILTER, kind: "nfr" })).toEqual([vs[1]]);
    expect(filterTraces(vs, { ...EMPTY_FILTER, approval: "pending" })).toEqual([vs[0]]);
    expect(filterTraces(vs, { ...EMPTY_FILTER, failedOnly: true })).toEqual([vs[1]]);
    expect(filterTraces(vs, { ...EMPTY_FILTER, approval: "pending", failedOnly: true })).toEqual([]);
  });
});

describe("sortTraces", () => {
  it("sorts ids numerically and falls back to path when id is null", () => {
    const vs = [view({ id: "FR-10" }), view({ id: "FR-2" }), view({ id: null, path: "FR-1/x.md" })];
    const copy = [...vs];
    expect(sortTraces(vs, "id", "asc").map((v) => v.id ?? v.path)).toEqual(["FR-1/x.md", "FR-2", "FR-10"]);
    expect(vs).toEqual(copy);
  });
  it("sorts tasks by ratio with empty rows last in both directions", () => {
    const vs = [
      view({ id: "A", tasks: { done: 0, total: 0 } }),
      view({ id: "B", tasks: { done: 1, total: 2 } }),
      view({ id: "C", tasks: { done: 3, total: 3 } }),
    ];
    expect(sortTraces(vs, "tasks", "asc").map((v) => v.id)).toEqual(["B", "C", "A"]);
    expect(sortTraces(vs, "tasks", "desc").map((v) => v.id)).toEqual(["C", "B", "A"]);
  });
});

describe("isFilterActive", () => {
  it("ignores blank query", () => {
    expect(isFilterActive(EMPTY_FILTER)).toBe(false);
    expect(isFilterActive({ ...EMPTY_FILTER, query: "  " })).toBe(false);
    expect(isFilterActive({ ...EMPTY_FILTER, failedOnly: true })).toBe(true);
  });
});

describe("attention", () => {
  const summary = { req: 0, fr: 2, nfr: 1, approved: 1, tasks: 0, testsPassed: 0, testsTotal: 0, released: 0 };
  it("counts pending, failed and warnings", () => {
    const vs = [view({ tests: { passed: 0, failed: 2, total: 2 } }), view({ tests: { passed: 0, failed: 1, total: 1 } })];
    expect(attention(summary, vs, 3, true)).toEqual({ pendingApproval: 2, failedTests: 3, warnings: 4 });
    expect(attention({ ...summary, approved: 5 }, [], 0, false)).toEqual({ pendingApproval: 0, failedTests: 0, warnings: 0 });
  });
});

describe("warningsDefaultOpen", () => {
  it("opens up to 10", () => {
    expect(warningsDefaultOpen(10)).toBe(true);
    expect(warningsDefaultOpen(11)).toBe(false);
  });
});
