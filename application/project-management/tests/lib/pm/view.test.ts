import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import type { TraceRow } from "@/lib/pm/graph";
import type { ParsedDoc } from "@/lib/pm/okf";
import {
  EMPTY_FILTER, attention, filterTraces, isFilterActive, compareTraceId, traceMetric, toTraceViews, warningsDefaultOpen,
  type TraceView,
} from "@/lib/pm/view";

const doc = (o: Partial<ParsedDoc>): ParsedDoc => ({
  path: "docs/requirements/functional/FR-001.md", id: "FR-001", type: "functional-requirement",
  title: "로그인", status: "draft", fields: {}, body: "", warnings: [], ...o,
});
const row = (o: Partial<TraceRow> = {}, d: Partial<ParsedDoc> = {}): TraceRow => ({
  requirement: doc(d), req: null, approved: false,
  tasks: { total: 0, done: 0 }, tests: { total: 0, passed: 0, failed: 0 }, releases: [], retired: false, ...o,
});
const view = (o: Partial<TraceView> = {}): TraceView => ({
  key: "p", id: "FR-1", title: "t", path: "p", kind: "fr", approved: false, review: null, badge: null, req: null, splitReq: null, breakdown: null,
  tasks: { done: 0, total: 0 }, tests: { passed: 0, failed: 0, total: 0 }, releases: [], retired: null, ...o,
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

  it("derives breakdown decisions from the permission context", () => {
    const ctx = { roles: ["manager" as const], permission: "write" as const, membersKnown: true };
    const rows = [row({}, { status: "approved" }), row({}, { status: "in-review" }), row({}, { id: null, status: "approved" })];
    expect(tr(toTraceViews(rows, ctx).map((v) => v.breakdown))).toEqual([
      { allowed: true, via: "user" },
      { allowed: false, reason: "승인된 요구사항에서만 분해할 수 있습니다" },
      null,
    ]);
    expect(toTraceViews(rows, { ...ctx, membersKnown: false }).map((v) => v.breakdown)).toEqual([null, null, null]);
    expect(toTraceViews(rows, { ...ctx, permission: "read" }).map((v) => v.breakdown)).toEqual([null, null, null]);
    expect(toTraceViews(rows).map((v) => v.breakdown)).toEqual([null, null, null]);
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

describe("compareTraceId", () => {
  it("sorts ids numerically and falls back to path when id is null", () => {
    const vs = [view({ id: "FR-10" }), view({ id: "FR-2" }), view({ id: null, path: "FR-1/x.md" })];
    expect([...vs].sort(compareTraceId).map((v) => v.id ?? v.path)).toEqual(["FR-1/x.md", "FR-2", "FR-10"]);
  });
});

describe("traceMetric", () => {
  it("returns the ratio, or undefined when the denominator is 0", () => {
    expect(traceMetric(view({ tasks: { done: 1, total: 2 } }), "tasks")).toBe(0.5);
    expect(traceMetric(view({ tasks: { done: 0, total: 0 } }), "tasks")).toBeUndefined();
    expect(traceMetric(view({ tests: { passed: 3, failed: 0, total: 3 } }), "tests")).toBe(1);
    expect(traceMetric(view(), "tests")).toBeUndefined();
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
  const summary = { req: 0, reqDraft: 0, reqRejected: 0, staleApproved: 0, fr: 2, nfr: 1, approved: 1, tasks: 0, testsPassed: 0, testsTotal: 0, released: 0 };
  it("counts pending, failed and warnings", () => {
    const vs = [view({ tests: { passed: 0, failed: 2, total: 2 } }), view({ tests: { passed: 0, failed: 1, total: 1 } })];
    expect(attention(summary, vs, 3, true)).toEqual({ pendingApproval: 2, failedTests: 3, warnings: 4 });
    expect(attention({ ...summary, staleApproved: 2 }, [], 0, false).pendingApproval).toBe(4);
    expect(attention({ ...summary, approved: 5 }, [], 0, false)).toEqual({ pendingApproval: 0, failedTests: 0, warnings: 0 });
  });
});

describe("warningsDefaultOpen", () => {
  it("opens up to 10", () => {
    expect(warningsDefaultOpen(10)).toBe(true);
    expect(warningsDefaultOpen(11)).toBe(false);
  });
});

describe("retired traces", () => {
  it("toTraceViews labels superseded vs retired and filterTraces hides them unless includeRetired", () => {
    const vs = toTraceViews([
      row({ retired: true, superseded: true, latest: doc({ id: "FR-007" }) }, { id: "FR-001" }),
      row({ retired: true }, { id: "FR-002" }),
      row({}, { id: "FR-003" }),
    ]);
    expect(vs.map((v) => v.retired)).toEqual(["superseded", "retired", null]);
    expect(filterTraces(vs, EMPTY_FILTER).map((v) => v.id)).toEqual(["FR-003"]);
    expect(filterTraces(vs, { ...EMPTY_FILTER, includeRetired: true })).toHaveLength(3);
    expect(isFilterActive({ ...EMPTY_FILTER, includeRetired: true })).toBe(true);
  });
});
