import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { bodyHash } from "@/lib/pm/okf-write";
import { isApprovalStale, mergeOpenChangeRequests, reviewBadge, reviewRowsOf, serviceAuthorOf } from "@/lib/pm/review";
import type { LifecycleChange } from "@/lib/pm/lifecycle";
import type { ChangeRequest } from "@/lib/vcs/types";

const cr = (id: string): ChangeRequest => ({
  id, url: `https://x/pr/${id}`, title: "t", body: "", state: "open", baseBranch: "main",
  headBranch: `pm/${id}`, headSha: `sha${id}`, author: "a", labels: [], changedPaths: [], addedPaths: [], fromFork: false, byService: false,
  mergeable: true, createdAt: "", updatedAt: "",
});
const parse = (path: string, status: string, extra = "", body = "# T\n"): ParsedDoc =>
  parseDocument({ path, content: `---\ntype: functional-requirement\nx-pm-status: ${status}\n${extra}---\n${body}` })!;

const FR1 = "docs/requirements/functional/FR-001.md";
const FR2 = "docs/requirements/functional/FR-002.md";

describe("mergeOpenChangeRequests", () => {
  it("adds new docs with isNew and marks existing docs", () => {
    const { docs, warnings } = mergeOpenChangeRequests(
      [parse(FR1, "approved")],
      [{ changeRequest: cr("7"), docs: [parse(FR1, "in-review"), parse(FR2, "in-review")] }],
    );
    expect(warnings).toEqual([]);
    expect(docs.map((d) => [d.path, d.status, d.review?.isNew])).toEqual([
      [FR1, "approved", false],
      [FR2, "in-review", true],
    ]);
    expect(docs[1].review).toEqual({ changeRequestId: "7", url: "https://x/pr/7", isNew: true, headSha: "sha7" });
  });

  it("warns on overlap using the first change request, and on truncated files", () => {
    const { docs, warnings } = mergeOpenChangeRequests(
      [],
      [
        { changeRequest: cr("1"), docs: [parse(FR2, "in-review")], filesTruncated: true },
        { changeRequest: cr("2"), docs: [parse(FR2, "approved")] },
      ],
    );
    expect(docs).toHaveLength(1);
    expect(docs[0].review?.changeRequestId).toBe("1");
    expect(tr(warnings.map((w) => w.message))).toEqual([
      "변경 요청 #1의 파일이 100개를 넘어 일부만 읽었습니다",
      "여러 변경 요청이 같은 문서를 수정 중: #1, #2",
    ]);
  });
});

describe("isApprovalStale", () => {
  it("is false without a hash or when hash matches, true when body changed", () => {
    expect(isApprovalStale(parse(FR1, "approved"))).toBe(false);
    const hash = bodyHash("# T\n");
    const fm = (h: string) => `x-pm-review:\n  body-hash: "${h}"\n`;
    expect(isApprovalStale(parse(FR1, "approved", fm(hash)))).toBe(false);
    expect(isApprovalStale(parse(FR1, "approved", fm("sha256:0")))).toBe(true);
    expect(isApprovalStale(parse(FR1, "in-review", fm("sha256:0")))).toBe(false);
  });
});

describe("reviewBadge", () => {
  const review = (isNew: boolean) => ({ changeRequestId: "1", url: "u", isNew, headSha: "s" });
  it.each([
    ["in-review", true, "in-review"],
    ["changes-requested", true, "changes-requested"],
    ["approved", true, "approved-pending-merge"],
    ["approved", false, "change-in-review"],
    ["in-review", false, "change-in-review"],
  ])("status %s isNew %s -> %s", (status, isNew, expected) => {
    expect(reviewBadge({ ...parse(FR1, status), review: review(isNew) })).toBe(expected);
  });

  it("shows approval-stale only without review, else null", () => {
    expect(reviewBadge(parse(FR1, "approved", 'x-pm-review:\n  body-hash: "sha256:0"\n'))).toBe("approval-stale");
    expect(reviewBadge(parse(FR1, "approved"))).toBeNull();
  });

  it("names the change request in the truncated-files warning", () => {
    const { warnings } = mergeOpenChangeRequests([], [{ changeRequest: cr("7"), docs: [], filesTruncated: true }]);
    expect(warnings[0].path).toBe("#7");
  });
});

describe("serviceAuthorOf", () => {
  const line = "Refs x\n\n작성자: @kim (GitHub App 대리 작성)";
  it("is ignored unless byService", () => {
    expect(serviceAuthorOf({ byService: false, body: line })).toBeNull();
    expect(serviceAuthorOf({ byService: true, body: line })).toBe("kim");
    expect(serviceAuthorOf({ byService: true, body: "없음" })).toBeNull();
  });

  it("ignores an author line that is not in the last paragraph", () => {
    const forged = "Refs a\n작성자: @evil (GitHub App 대리 작성)\n\n작성자: @kim (GitHub App 대리 작성)";
    expect(serviceAuthorOf({ byService: true, body: forged })).toBe("kim");
    expect(serviceAuthorOf({ byService: true, body: "Refs a\n작성자: @evil (GitHub App 대리 작성)" })).toBeNull();
  });

  it("review list author falls back to the service author line", () => {
    const doc = parseDocument({ path: "docs/requirements/REQ-001.md", content: "---\ntype: requirement\ntitle: t\n---\n\nb\n" })!;
    const cr = { id: "1", url: "u", title: "t", body: line, byService: true, author: "app[bot]", labels: ["pm:request"], createdAt: "a", updatedAt: "b" } as unknown as ChangeRequest;
    const rows = reviewRowsOf([{ ...doc, review: { changeRequestId: "1", url: "u", isNew: true, headSha: "s" } }], [cr]);
    expect(rows[0].author).toBe("kim");
  });
});

describe("reviewRowsOf lifecycle", () => {
  const rev = (d: ParsedDoc, isNew: boolean): ParsedDoc => ({ ...d, review: { changeRequestId: "5", url: "u", isNew, headSha: "s" } });
  const lcr = { ...cr("5"), labels: ["pm:requirement"] };

  it("shows one row per lifecycle PR with badge", () => {
    const twoDoc: LifecycleChange = { kind: "supersede-new", oldPath: FR1, newPath: FR2 };
    const rows = reviewRowsOf([rev(parse(FR1, "approved"), false), rev(parse(FR2, "in-review"), true)], [lcr], new Map([["5", twoDoc]]));
    expect(rows.map((r) => [r.docId, r.badge])).toEqual([["FR-002", "supersede-in-review"]]);
    for (const [kind, badge] of [["supersede", "supersede-in-review"], ["retire", "retire-in-review"], ["restore", "restore-in-review"]] as const) {
      const change = { kind, oldPath: FR1, targetPath: FR2 } as LifecycleChange;
      const one = reviewRowsOf([rev(parse(FR1, "approved"), false)], [lcr], new Map([["5", change]]));
      expect(one.map((r) => [r.docId, r.badge])).toEqual([["FR-001", badge]]);
    }
  });
});
