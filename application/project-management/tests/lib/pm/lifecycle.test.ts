import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { buildGraph, currentLinks } from "@/lib/pm/graph";
import {
  candidateTargets,
  isRetired,
  lifecycleChangeOf,
  lifecycleChanges,
  lifecycleEditLocked,
  lifecycleSentence,
  pendingLifecycle,
  pendingLifecycleOf,
  pendingSupersedes,
  replacementContent,
  replacementPath,
  resolveChain,
  restoreContent,
  retireContent,
  revalidateLifecycle,
  supersededByPath,
  supersedeTargetProblem,
} from "@/lib/pm/lifecycle";
import type { ChangeRequest } from "@/lib/vcs";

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
    expect(tr(self)).toEqual(["대체 순환: FR-001 → FR-001"]);
    expect(tr(messages([retired("001", "002"), retired("002", "001")]))).toEqual(["대체 순환: FR-001 → FR-002 → FR-001"]);
    const long = Array.from({ length: 12 }, (_, i) => {
      const n = String(i + 1).padStart(3, "0");
      return i === 11 ? fr(n) : retired(n, String(i + 2).padStart(3, "0"));
    });
    expect(tr(messages(long))).toEqual(["대체 체인이 너무 깁니다"]);
  });

  it("type mismatch yields no latest and warning 다른 유형 문서로 대체됨: TASK-002", () => {
    const old = fr("001", "status: deprecated\nsuperseded_by: /development/TASK-002-x.md");
    const task = doc("docs/development/TASK-002-x.md", "type: task");
    const g = buildGraph([old, task]);
    expect(tr(g.warnings.map((w) => w.message))).toEqual(["다른 유형 문서로 대체됨: TASK-002"]);
    expect(g.latestOf(old.path)).toBeNull();
  });

  it("superseded_by without deprecated warns and doc stays current", () => {
    const a = fr("001", `superseded_by: ${frLink("002")}`);
    const g = buildGraph([a, fr("002")]);
    expect(tr(g.warnings.map((w) => w.message))).toEqual(["superseded_by는 status: deprecated일 때만 쓰입니다"]);
    expect(g.isCurrent(a.path)).toBe(true);
    expect(g.latestOf(a.path)).toBe(a);
  });

  it("missing superseded_by target reports 끊어진 링크 once", () => {
    expect(tr(messages([retired("001", "009")]))).toEqual([`끊어진 링크: ${frLink("009")}`]);
  });

  it("current task linking superseded FR warns 대체된 문서를 가리킴: FR-001 → FR-007", () => {
    const task = doc("docs/development/TASK-001-x.md", `type: task\nx-pm-requirements: [${frLink("001")}]`);
    expect(tr(messages([retired("001", "007"), fr("007"), task]))).toEqual(["대체된 문서를 가리킴: FR-001 → FR-007"]);
    const alone = fr("001", "status: deprecated");
    expect(tr(messages([alone, task]))).toEqual(["폐기된 문서를 가리킴: FR-001"]);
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
    expect(tr(messages(docs))).toEqual(["대체 순환: FR-002 → FR-003 → FR-002"]);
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
    expect(tr(supersedeTargetProblem(docs, a, b.path, pending))).toBe("고른 문서로 대체하면 대체 순환이 생깁니다");
    expect(tr(supersedeTargetProblem(docs, a, "nope.md"))).toBe("같은 유형의 현재 문서만 고를 수 있습니다");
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

const crOf = (changedPaths: string[], addedPaths: string[] = [], labels = ["pm:requirement"]): ChangeRequest =>
  ({ id: "9", url: "https://x/pr/9", title: "", labels, changedPaths, addedPaths }) as unknown as ChangeRequest;
const P = (n: string) => `docs/requirements/functional/FR-${n}-x.md`;
const mainOf = (...docs: ParsedDoc[]) => new Map(docs.map((d) => [d.path, d]));

describe("lifecycleChangeOf", () => {
  it("recognizes supersede-new, supersede, retire, restore", () => {
    const old = fr("001", "title: A");
    const oldRetired = fr("001", `title: A\nstatus: deprecated\nsuperseded_by: ${frLink("007")}`);
    expect(lifecycleChangeOf(crOf([P("001"), P("007")], [P("007")]), [oldRetired, fr("007")], mainOf(old))).toEqual({
      kind: "supersede-new", oldPath: P("001"), newPath: P("007"),
    });
    expect(lifecycleChangeOf(crOf([P("001")]), [oldRetired], mainOf(old))).toEqual({
      kind: "supersede", oldPath: P("001"), targetPath: P("007"),
    });
    const bare = fr("001", "title: A\nstatus: deprecated");
    expect(lifecycleChangeOf(crOf([P("001")]), [bare], mainOf(old))).toEqual({ kind: "retire", oldPath: P("001") });
    expect(lifecycleChangeOf(crOf([P("001")]), [old], mainOf(bare))).toEqual({ kind: "restore", oldPath: P("001") });
  });

  it("two-doc PR that also edits the old body is not a lifecycle PR", () => {
    const old = fr("001", "title: A");
    const edited = parseDocument({
      path: P("001"),
      content: `---\ntype: functional-requirement\ntitle: A\nstatus: deprecated\nsuperseded_by: ${frLink("007")}\n---\n# changed\n`,
    })!;
    expect(lifecycleChangeOf(crOf([P("001"), P("007")], [P("007")]), [edited, fr("007")], mainOf(old))).toBeNull();
    const otherKey = fr("001", `title: B\nstatus: deprecated\nsuperseded_by: ${frLink("007")}`);
    expect(lifecycleChangeOf(crOf([P("001")]), [otherKey], mainOf(old))).toBeNull();
  });

  it("superseded_by pointing elsewhere is not lifecycle", () => {
    const old = fr("001", "title: A");
    const elsewhere = fr("001", `title: A\nstatus: deprecated\nsuperseded_by: ${frLink("009")}`);
    expect(lifecycleChangeOf(crOf([P("001"), P("007")], [P("007")]), [elsewhere, fr("007")], mainOf(old))).toBeNull();
    expect(lifecycleChangeOf(crOf([P("001"), P("007")], [P("001"), P("007")]), [elsewhere, fr("007")], mainOf(old))).toBeNull();
  });

  it("lifecycleChanges keys by change request id", () => {
    const old = fr("001", "title: A");
    const bare = fr("001", "title: A\nstatus: deprecated");
    const m = lifecycleChanges([old], [{ changeRequest: crOf([P("001")]), docs: [bare] }]);
    expect(m.get("9")).toEqual({ kind: "retire", oldPath: P("001") });
  });
});

describe("lifecycleChangeOf races", () => {
  const old = fr("001", "title: A");
  const bare = fr("001", "title: A\nstatus: deprecated");
  it("still recognizes a retire when main already has the same values", () => {
    expect(lifecycleChangeOf(crOf([P("001")]), [bare], mainOf(bare))).toEqual({ kind: "retire", oldPath: P("001") });
  });
  it("recognizes a two-doc PR whose old doc is already retired on main", () => {
    const to = fr("001", `title: A\nstatus: deprecated\nsuperseded_by: ${frLink("007")}`);
    expect(lifecycleChangeOf(crOf([P("001"), P("007")], [P("007")]), [to, fr("007")], mainOf(retired("001", "003")))).toBeNull();
    expect(lifecycleChangeOf(crOf([P("001"), P("007")], [P("007")]), [to, fr("007")], mainOf(bare))).toEqual({
      kind: "supersede-new", oldPath: P("001"), newPath: P("007"),
    });
  });
  it("reads a one-doc PR titled as a restore as a restore even when main is already current", () => {
    const current = old;
    const restoreCr = (title: string) => ({ ...crOf([P("001")]), title }) as ChangeRequest;
    for (const title of ["[FR-001] Restore", "[FR-001] 되살리기"]) {
      expect(lifecycleChangeOf(restoreCr(title), [old], mainOf(current))).toEqual({ kind: "restore", oldPath: P("001") });
    }
    expect(lifecycleChangeOf(restoreCr("[FR-001] Edit"), [old], mainOf(current))).toBeNull();
    const stable = fr("001", "title: A\nstatus: stable");
    expect(lifecycleChangeOf(crOf([P("001")]), [old], mainOf(stable))).toBeNull();
  });
});

describe("revalidateLifecycle reasons", () => {
  const main = (...d: ParsedDoc[]) => d;
  const base = fr("001", "title: A");
  it.each([
    ["target missing", { kind: "supersede", oldPath: P("001"), targetPath: P("009") } as const, main(base), "대체 문서가 없습니다"],
    ["old already retired", { kind: "retire", oldPath: P("001") } as const, main(fr("001", "status: deprecated")), "옛 문서가 이미 폐기됐습니다"],
    ["restore of a current doc", { kind: "restore", oldPath: P("001") } as const, main(base), "옛 문서가 폐기 상태가 아닙니다"],
    ["target retired", { kind: "supersede", oldPath: P("001"), targetPath: P("002") } as const, main(base, retired("002", "003"), fr("003")), "대체 문서가 폐기됐습니다"],
    [
      "type differs",
      { kind: "supersede", oldPath: P("001"), targetPath: "docs/development/TASK-001-x.md" } as const,
      main(base, doc("docs/development/TASK-001-x.md", "type: task")),
      "유형이 다릅니다",
    ],
  ])("%s", (_n, change, docs, reason) => {
    expect(tr(revalidateLifecycle(change, docs))).toBe(reason);
  });

  it("rejects self-targets and retired targets, passes valid changes", () => {
    const a = fr("001", "title: A");
    const b = retired("002", "001");
    expect(tr(revalidateLifecycle({ kind: "supersede", oldPath: P("001"), targetPath: P("002") }, [a, b]))).toBe("대체 문서가 폐기됐습니다");
    const c = fr("003");
    expect(revalidateLifecycle({ kind: "supersede", oldPath: P("001"), targetPath: P("003") }, [a, c])).toBeNull();
    expect(tr(revalidateLifecycle({ kind: "supersede", oldPath: P("001"), targetPath: P("001") }, [a]))).toBe("대체 순환이 생깁니다");
    expect(revalidateLifecycle({ kind: "supersede-new", oldPath: P("001"), newPath: P("007") }, [a], fr("007"))).toBeNull();
    expect(tr(
      revalidateLifecycle({ kind: "supersede-new", oldPath: P("001"), newPath: P("007") }, [a], doc("docs/a.md", "type: task")),
    )).toBe("유형이 다릅니다");
  });
});

describe("pendingLifecycle", () => {
  it("reports direct PR deprecation as 반영 대기", () => {
    const task = (front: string) => doc("docs/development/TASK-001-x.md", `type: task\n${front}`);
    const open = [
      { changeRequest: crOf(["docs/development/TASK-001-x.md"], [], ["pm:direct"]), docs: [task("status: deprecated")] },
    ];
    expect(pendingLifecycle("docs/development/TASK-001-x.md", mainOf(task("")), open)).toEqual({
      changeRequestId: "9", url: "https://x/pr/9", verb: "retire", direct: true,
    });
    expect(pendingLifecycle("docs/development/TASK-002-x.md", mainOf(task("")), open)).toBeNull();
    expect(pendingLifecycle("docs/development/TASK-001-x.md", mainOf(), open)).toBeNull();
  });

  it("sees a direct PR's per-doc change even when the PR also carries other edits", () => {
    const paths = [P("001"), P("002"), P("003"), P("004")];
    const open = [
      {
        changeRequest: crOf(paths, [], ["pm:direct"]),
        docs: [
          fr("001", "status: deprecated"),
          fr("002", `status: deprecated\nsuperseded_by: ${frLink("004")}`),
          fr("003", "title: restored"),
          fr("004", "title: edited"),
        ],
      },
    ];
    const main = mainOf(fr("001"), fr("002"), fr("003", "status: deprecated"), fr("004"));
    const verb = (n: string) => pendingLifecycle(P(n), main, open)?.verb ?? null;
    expect(["001", "002", "003", "004"].map(verb)).toEqual(["retire", "supersede", "restore", null]);
    expect(pendingLifecycle(P("001"), main, open)).toMatchObject({ direct: true, changeRequestId: "9" });
  });

  it("pendingLifecycle reports each doc of a two-doc pm:direct PR", () => {
    const open = [
      {
        changeRequest: crOf([P("001"), P("002")], [], ["pm:direct"]),
        docs: [fr("001", "status: deprecated"), fr("002", `status: deprecated\nsuperseded_by: ${frLink("003")}`)],
      },
    ];
    const main = mainOf(fr("001"), fr("002"));
    expect(pendingLifecycle(P("001"), main, open)?.verb).toBe("retire");
    expect(pendingLifecycle(P("002"), main, open)?.verb).toBe("supersede");
  });

  it("two-doc supersede-new PR stays recognized for the old doc only", () => {
    const open = [
      {
        changeRequest: crOf([P("001"), P("007")], [P("007")], ["pm:direct"]),
        docs: [retired("001", "007"), fr("007")],
      },
    ];
    const main = mainOf(fr("001"));
    expect(pendingLifecycle(P("001"), main, open)?.verb).toBe("supersede");
    expect(pendingLifecycle(P("007"), main, open)).toBeNull();
  });
});

describe("revalidateLifecycle with pending PRs", () => {
  const a = fr("001", "title: A");
  const sup = (to: string) => ({ kind: "supersede", oldPath: P("001"), targetPath: P(to) }) as const;
  const pendingOf = (...docs: ParsedDoc[]) => pendingLifecycleOf([{ docs }]);

  it("rejects a target another PR retires or supersedes", () => {
    const main = [a, fr("002"), fr("003")];
    expect(tr(revalidateLifecycle(sup("002"), main, undefined, pendingOf(retired("002", "003"))))).toBe("대체 문서가 폐기됐습니다");
    expect(tr(revalidateLifecycle(sup("002"), main, undefined, pendingOf(fr("002", "status: deprecated"))))).toBe("대체 문서가 폐기됐습니다");
  });

  it("rejects a cycle through pending supersedes", () => {
    expect(tr(revalidateLifecycle(sup("002"), [a, fr("002")], undefined, pendingOf(retired("002", "001"))))).toBe("대체 순환이 생깁니다");
  });

  it("rejects supersede-new whose new doc is missing from head", () => {
    const change = { kind: "supersede-new", oldPath: P("001"), newPath: P("007") } as const;
    expect(tr(revalidateLifecycle(change, [a]))).toBe("대체 문서가 없습니다");
  });
});

describe("lifecycleSentence", () => {
  it("review page lifecycle description for supersede-new, supersede, retire and restore", () => {
    const ids = { old: "FR-001", new: "FR-002" };
    expect(tr(lifecycleSentence({ kind: "supersede-new", oldPath: "a", newPath: "b" }, ids))).toBe(
      "이 변경이 병합되면 FR-001이(가) FR-002(으)로 대체됩니다",
    );
    expect(tr(lifecycleSentence({ kind: "supersede", oldPath: "a", targetPath: "b" }, ids))).toBe(
      "이 변경이 병합되면 FR-001이(가) FR-002(으)로 대체됩니다",
    );
    expect(tr(lifecycleSentence({ kind: "retire", oldPath: "a" }, ids))).toBe("이 변경이 병합되면 FR-001이(가) 폐기됩니다");
    expect(tr(lifecycleSentence({ kind: "restore", oldPath: "a" }, ids))).toBe(
      "이 변경이 병합되면 FR-001이(가) 되살아납니다",
    );
    expect(tr(lifecycleSentence({ kind: "supersede", oldPath: "a", targetPath: "b" }, { old: "FR-001" }))).toBe(
      "이 변경이 병합되면 FR-001이(가) 다른 문서로 대체됩니다",
    );
  });
});

describe("lifecycleEditLocked", () => {
  it("locks lifecycle PRs on the old doc but not the new doc of supersede-new", () => {
    expect(lifecycleEditLocked(null)).toBe(false);
    expect(lifecycleEditLocked({ kind: "supersede-new", oldPath: "a", newPath: "b" })).toBe(false);
    for (const change of [
      { kind: "supersede", oldPath: "a", targetPath: "b" },
      { kind: "retire", oldPath: "a" },
      { kind: "restore", oldPath: "a" },
    ] as const) {
      expect(lifecycleEditLocked(change)).toBe(true);
    }
  });
});
