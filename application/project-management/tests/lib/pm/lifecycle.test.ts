import { describe, expect, it } from "vitest";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { buildGraph, currentLinks } from "@/lib/pm/graph";
import {
  candidateTargets,
  isRetired,
  pendingSupersedes,
  replacementContent,
  replacementPath,
  resolveChain,
  restoreContent,
  retireContent,
  supersededByPath,
  supersedeTargetProblem,
} from "@/lib/pm/lifecycle";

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

describe("lifecycle write helpers", () => {
  const old = `---\ntype: task\ntitle: Old\n# keep me\nx-custom: 1\nstatus: stable\nx-pm-status: done\nx-pm-review: abc\nverified: true\nx-pm-issue: o/r#1\nx-pm-author: kim\nparent: /development/E/epic.md\n---\n\nold body\n`;

  it("replacementContent drops review keys, resets status, keeps unknown keys and links", () => {
    const out = replacementContent(old, { type: "task", title: "New", body: "new body", author: "lee" });
    expect(out).toBe(
      `---\ntype: task\ntitle: New\n# keep me\nx-custom: 1\nx-pm-status: todo\nparent: /development/E/epic.md\n---\n\nnew body\n`,
    );
  });

  it("replacementContent sets x-pm-author only for requirement", () => {
    const base = "---\ntype: requirement\ntitle: A\n---\n\nb\n";
    expect(replacementContent(base, { type: "requirement", title: "B", body: "n", author: "lee" })).toContain("x-pm-author: lee");
    expect(replacementContent(old, { type: "task", title: "B", body: "n", author: "lee" })).not.toContain("x-pm-author");
  });

  it("retire then restore round-trips CRLF, comments and unknown keys", () => {
    const src = "---\r\ntype: task\r\n# note\r\nx-custom: keep\r\ntitle: T\r\n---\r\n\r\nbody\r\n";
    const retiredText = retireContent(src, "/development/TASK-002-x.md");
    expect(retiredText).toBe(
      "---\r\ntype: task\r\n# note\r\nx-custom: keep\r\ntitle: T\r\nstatus: deprecated\r\nsuperseded_by: /development/TASK-002-x.md\r\n---\r\n\r\nbody\r\n",
    );
    expect(retireContent(retiredText, null)).not.toContain("superseded_by");
    expect(restoreContent(retiredText)).toBe(src);
  });

  it("replacementPath keeps task folder and uses requirement dirs", () => {
    expect(replacementPath("docs/development/E/S/TASK-001-a.md", "task", "TASK-009", "Hello World")).toBe(
      "docs/development/E/S/TASK-009-hello-world.md",
    );
    expect(replacementPath("docs/development/E/S/TASK-001-a.md", "task", "TASK-009", "한글")).toBe("docs/development/E/S/TASK-009.md");
    expect(replacementPath("x.md", "functional-requirement", "FR-007", "A b")).toBe("docs/requirements/functional/FR-007-a-b.md");
    expect(replacementPath("x.md", "requirement", "REQ-002", "A")).toBe("docs/requirements/REQ-002-a.md");
  });

  const pr = (d: ParsedDoc): ParsedDoc => ({ ...d, review: { isNew: true } as ParsedDoc["review"] });

  it("candidateTargets excludes other types, self, retired, PR-only docs, and cycle-makers", () => {
    const self = fr("001");
    const docs = [
      self,
      fr("002"),
      fr("003", "status: deprecated"),
      pr(fr("004")),
      fr("005", `status: deprecated\nsuperseded_by: ${frLink("001")}`),
      doc("docs/development/TASK-002-x.md", "type: task"),
    ];
    expect(candidateTargets(docs, self).map((d) => d.id)).toEqual(["FR-002"]);
  });

  it("supersedeTargetProblem sees cycle through pending PR supersede", () => {
    const a = fr("001");
    const b = fr("002");
    const docs = [a, b];
    expect(supersedeTargetProblem(docs, a, b.path)).toBeNull();
    const pending = new Map([[b.path, a.path]]);
    expect(supersedeTargetProblem(docs, a, b.path, pending)).toBe("고른 문서로 대체하면 대체 순환이 생깁니다");
    expect(supersedeTargetProblem(docs, a, "nope.md")).toBe("같은 유형의 현재 문서만 고를 수 있습니다");
  });

  it("pendingSupersedes maps retired heads to targets", () => {
    const m = pendingSupersedes([{ docs: [retired("001", "002"), fr("003")] }]);
    expect([...m]).toEqual([["docs/requirements/functional/FR-001-x.md", "docs/requirements/functional/FR-002-x.md"]]);
  });

  it("pendingSupersedes skips restore heads and non-string or external superseded_by", () => {
    const restored = fr("001", `superseded_by: ${frLink("002")}`);
    const external = fr("003", "status: deprecated\nsuperseded_by: https://example.com/x.md");
    const numeric = fr("004", "status: deprecated\nsuperseded_by: 5");
    expect(pendingSupersedes([{ docs: [restored, external, numeric] }]).size).toBe(0);
  });
});
