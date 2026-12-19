import { describe, expect, it } from "vitest";
import { docIdFromPath, parseDocument, resolveLink } from "@/lib/pm/okf";
import {
  candidateTargets,
  lifecycleChangeOf,
  lifecycleSentence,
  replacementContent,
  restoreContent,
  retireContent,
  revalidateLifecycle,
  resolveChain,
} from "@/lib/pm/lifecycle";
import { appendRunRow, lastRunMemo } from "@/lib/pm/test-run";
import { describeChange } from "@/lib/pm/board";
import { pathFromSegments } from "@/lib/pm/detail";
import { tr } from "../../helpers/i18n";

const doc = (path: string, fm: string, body = "\n# T\n") => parseDocument({ path, content: `---\n${fm}\n---\n${body}` })!;

describe("okf edges", () => {
  it("finds ids from epic/story folders, unclosed and unparsable front matter and non-string status", () => {
    expect(docIdFromPath("docs/development/epic/EPIC-001-a/epic.md")).toBe("EPIC-001");
    expect(docIdFromPath("epic.md")).toBeNull();
    expect(parseDocument({ path: "docs/a.md", content: "---\ntype: task\nno end" })!.warnings).toHaveLength(1);
    expect(parseDocument({ path: "docs/a.md", content: "---\ntype: [task\n---\nbody" })!.warnings).toHaveLength(1);
    expect(doc("docs/a.md", "type: task\nx-pm-status: 3").warnings.length).toBeGreaterThan(0);
  });

  it("resolves links relative to docs only", () => {
    expect(resolveLink("docs/a/b.md", "#top")).toBeNull();
    expect(resolveLink("docs/a/b.md", "https://x.y")).toBeNull();
    expect(resolveLink("docs/a/b.md", "../../../x.md")).toBeNull();
    expect(resolveLink("docs/a/b.md", "../c.md")).toBe("docs/c.md");
    expect(resolveLink("docs/a/b.md", "/c.md")).toBe("docs/c.md");
    expect(resolveLink("docs/a/b.md", "/")).toBeNull();
    expect(resolveLink("a/b.md", "c.md")).toBeNull();
  });
});

describe("detail path edges", () => {
  it("rejects undecodable, dotted and empty segments", () => {
    expect(pathFromSegments(["a", "%E0%A4%A"])).toBe("");
    expect(pathFromSegments(["a", ".."])).toBe("");
    expect(pathFromSegments([])).toBe("");
    expect(pathFromSegments(["a", "b.md"])).toBe("docs/a/b.md");
  });
});

describe("lifecycle edges", () => {
  const A = doc("docs/requirements/functional/FR-001-a.md", "type: functional-requirement\ntitle: A");
  const retiredA = doc("docs/requirements/functional/FR-001-a.md", "type: functional-requirement\ntitle: A\nstatus: deprecated");
  const noId = doc("docs/zz.md", "type: functional-requirement\ntitle: Z");

  it("does not follow a non-retired chain, and breaks on a missing target", () => {
    expect(resolveChain(new Map([[A.path, A]]), A)).toMatchObject({ steps: [], problem: null });
  });

  it("sorts candidates for docs without ids by path", () => {
    const other = doc("docs/requirements/functional/FR-002-b.md", "type: functional-requirement\ntitle: B");
    const names = candidateTargets([noId, other, A], A).map((d) => d.path);
    expect(names).toEqual(["docs/zz.md", "docs/requirements/functional/FR-002-b.md"]);
  });

  it("keeps CRLF in replacement bodies and falls back for restore of live docs", () => {
    const crlf = replacementContent("---\r\ntype: task\r\ntitle: O\r\n---\r\n\r\nbody\r\n", { type: "task", title: "N", body: "a\nb", author: "x" });
    expect(crlf).toContain("a\r\nb");
    expect(restoreContent(retireContent("---\ntype: task\n---\n", null))).not.toContain("deprecated");
  });

  it("recognizes lifecycle changes only for matching heads", () => {
    const main = new Map([[A.path, A]]);
    const cr = { changedPaths: [A.path], addedPaths: [] };
    expect(lifecycleChangeOf(cr, [], main)).toBeNull();
    expect(lifecycleChangeOf(cr, [A], new Map())).toBeNull();
    const badSuper = doc(A.path, "type: functional-requirement\ntitle: A\nstatus: deprecated\nsuperseded_by: 7");
    expect(lifecycleChangeOf(cr, [badSuper], main)).toBeNull();
    const supersededNoStatus = doc(A.path, "type: functional-requirement\ntitle: A\nsuperseded_by: /requirements/functional/FR-002-b.md");
    expect(lifecycleChangeOf(cr, [supersededNoStatus], main)).toBeNull();
    expect(lifecycleChangeOf(cr, [A], new Map([[A.path, retiredA]]))).toMatchObject({ kind: "restore" });
    expect(lifecycleChangeOf(cr, [retiredA], main)).toMatchObject({ kind: "retire" });
    const twoMissing = { changedPaths: [A.path, "docs/n.md"], addedPaths: ["docs/n.md"] };
    expect(lifecycleChangeOf(twoMissing, [retiredA], main)).toBeNull();
    expect(lifecycleChangeOf(twoMissing, [retiredA, noId], new Map())).toBeNull();
  });

  it("revalidates restore and prints sentences without a new id", () => {
    expect(revalidateLifecycle({ kind: "restore", oldPath: A.path }, [A])).not.toBeNull();
    expect(revalidateLifecycle({ kind: "restore", oldPath: A.path }, [retiredA])).toBeNull();
    expect(tr(lifecycleSentence({ kind: "supersede", oldPath: A.path, targetPath: "x" }, { old: "FR-001" }))).toBe("이 변경이 병합되면 FR-001이(가) 다른 문서로 대체됩니다");
  });
});

describe("test run edges", () => {
  it("creates a table in an empty body and reports no memo without history", () => {
    const row = "| 2026-01-01 00:00 | kim | 통과 | |";
    expect(String(appendRunRow("", row, "ko"))).toContain(row);
    expect(String(appendRunRow("# T\r\n\r\ntext\r\n", row, "ko"))).toBe("# T\r\n\r\ntext\r\n\r\n" + String(appendRunRow("", row, "ko")).replace(/\n/g, "\r\n"));
    expect(lastRunMemo("# nothing")).toBeNull();
  });

  it("appends after a last row without a trailing newline", () => {
    const first = String(appendRunRow("# T\n", "| a | b | c | d |", "ko"));
    const trimmed = first.trimEnd();
    expect(String(appendRunRow(trimmed, "| e | f | g | h |", "ko")).split("\n").at(-1)).toContain("| e |");
  });
});

describe("board describe", () => {
  const card = { id: "TASK-001" } as never;
  it("describes assignee-only and combined changes", () => {
    expect(tr(describeChange({ path: "p", assignee: { from: null, to: "a" } } as never, card))).toBe("- TASK-001: 담당 없음 → a");
    expect(tr(describeChange({ path: "p", status: { from: "todo", to: "done" }, assignee: { from: "a", to: null } } as never, card))).toBe("- TASK-001: todo → done, 담당 a → 없음");
  });
});

