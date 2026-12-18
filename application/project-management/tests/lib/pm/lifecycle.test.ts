import { describe, expect, it } from "vitest";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { buildGraph, currentLinks } from "@/lib/pm/graph";
import { isRetired, resolveChain, supersededByPath } from "@/lib/pm/lifecycle";

const doc = (path: string, front: string): ParsedDoc => parseDocument({ path, content: `---\n${front}\n---\n# t\n` })!;
const fr = (n: string, front = "") => doc(`docs/requirements/functional/FR-${n}-x.md`, `type: functional-requirement\n${front}`);
const frLink = (n: string) => `/requirements/functional/FR-${n}-x.md`;
const retired = (n: string, to: string) => fr(n, `status: deprecated\nsuperseded_by: ${frLink(to)}`);
const messages = (docs: ParsedDoc[]) => buildGraph(docs).warnings.map((w) => w.message);

describe("lifecycle", () => {
  it("isRetired only for status deprecated", () => {
    expect(isRetired(fr("001", "status: deprecated"))).toBe(true);
    for (const s of ["status: stable", "status: Deprecated", ""]) expect(isRetired(fr("001", s))).toBe(false);
  });

  it("resolveChain follows A→B→C to C with steps [B, C]", () => {
    const docs = [retired("001", "002"), retired("002", "003"), fr("003")];
    const byPath = new Map(docs.map((d) => [d.path, d]));
    const chain = resolveChain(byPath, docs[0]);
    expect(chain.latest?.id).toBe("FR-003");
    expect(chain.steps.map((d) => d.id)).toEqual(["FR-002", "FR-003"]);
    expect(chain.problem).toBeNull();
  });

  it("self, two-cycle and over-long chains terminate with one warning each", () => {
    const self = messages([retired("001", "001")]);
    expect(self).toEqual(["대체 순환: FR-001 → FR-001"]);
    expect(messages([retired("001", "002"), retired("002", "001")])).toEqual(["대체 순환: FR-001 → FR-002 → FR-001"]);
    const long = Array.from({ length: 12 }, (_, i) => {
      const n = String(i + 1).padStart(3, "0");
      return i === 11 ? fr(n) : retired(n, String(i + 2).padStart(3, "0"));
    });
    expect(messages(long)).toEqual(["대체 체인이 너무 깁니다"]);
  });

  it("type mismatch yields no latest and warning 다른 유형 문서로 대체됨: TASK-002", () => {
    const old = fr("001", "status: deprecated\nsuperseded_by: /development/TASK-002-x.md");
    const task = doc("docs/development/TASK-002-x.md", "type: task");
    const g = buildGraph([old, task]);
    expect(g.warnings.map((w) => w.message)).toEqual(["다른 유형 문서로 대체됨: TASK-002"]);
    expect(g.latestOf(old.path)).toBeNull();
  });

  it("superseded_by without deprecated warns and doc stays current", () => {
    const a = fr("001", `superseded_by: ${frLink("002")}`);
    const g = buildGraph([a, fr("002")]);
    expect(g.warnings.map((w) => w.message)).toEqual(["superseded_by는 status: deprecated일 때만 쓰입니다"]);
    expect(g.isCurrent(a.path)).toBe(true);
    expect(g.latestOf(a.path)).toBe(a);
  });

  it("missing superseded_by target reports 끊어진 링크 once", () => {
    expect(messages([retired("001", "009")])).toEqual([`끊어진 링크: ${frLink("009")}`]);
  });

  it("current task linking superseded FR warns 대체된 문서를 가리킴: FR-001 → FR-007", () => {
    const task = doc("docs/development/TASK-001-x.md", `type: task\nx-pm-requirements: [${frLink("001")}]`);
    expect(messages([retired("001", "007"), fr("007"), task])).toEqual(["대체된 문서를 가리킴: FR-001 → FR-007"]);
    const alone = fr("001", "status: deprecated");
    expect(messages([alone, task])).toEqual(["폐기된 문서를 가리킴: FR-001"]);
  });

  it("release links and links from retired docs do not warn", () => {
    const rel = doc("docs/release/RELEASE-2026-12-01.md", `type: release\nx-pm-requirements: [${frLink("001")}]`);
    const oldTask = doc(
      "docs/development/TASK-001-x.md",
      `type: task\nstatus: deprecated\nx-pm-requirements: [${frLink("001")}]`,
    );
    expect(messages([fr("001", "status: deprecated"), rel, oldTask])).toEqual([]);
  });

  it("currentLinks maps to latest and dedupes; drops retired-only targets", () => {
    const task = doc(
      "docs/development/TASK-001-x.md",
      `type: task\nx-pm-requirements: [${frLink("001")}, ${frLink("007")}, ${frLink("005")}]`,
    );
    const g = buildGraph([retired("001", "007"), fr("007"), fr("005", "status: deprecated"), task]);
    expect(currentLinks(g, task, "x-pm-requirements")).toEqual([fr("007").path]);
  });

  it("tail into a cycle warns once for the cycle", () => {
    const docs = [retired("001", "002"), retired("002", "003"), retired("003", "002")];
    expect(messages(docs)).toEqual(["대체 순환: FR-002 → FR-003 → FR-002"]);
  });

  it("non-string and external superseded_by give no path", () => {
    expect(supersededByPath(fr("001", "status: deprecated\nsuperseded_by: [a, b]"))).toBeNull();
    expect(supersededByPath(fr("001", "status: deprecated\nsuperseded_by: https://example.com/x.md"))).toBeNull();
    expect(supersededByPath(retired("001", "002"))).toBe(fr("002").path);
  });
});
