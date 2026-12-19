import { msg } from "@/i18n/types";
import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { applyPending, buildBoardCards, describeChange, nextAllowedColumn, reapplyPending, type BoardChange } from "@/lib/pm/board";
import { buildGraph } from "@/lib/pm/graph";
import { parseDocument } from "@/lib/pm/okf";

const EPIC = "docs/development/epic/EPIC-001-auth";
const STORY = `${EPIC}/story/STORY-001-kakao`;
const doc = (path: string, fm: string) => parseDocument({ path, content: `---\n${fm}\n---\n\n# x\n` })!;
const label = (s: string | null) => s ?? "상태 없음";

const graph = () =>
  buildGraph([
    doc(`${EPIC}/epic.md`, "type: epic\ntitle: Auth"),
    doc(`${STORY}/story.md`, "type: story\ntitle: Kakao"),
    doc(`${STORY}/task/TASK-001-a.md`, "type: task\ntitle: A\nx-pm-status: in-progress\nx-pm-assignee: dave\nx-pm-layer: frontend"),
    doc(`${STORY}/task/TASK-002-b.md`, "type: task\ntitle: B\nx-pm-status: weird"),
    doc("docs/ops/OPS-001-c.md", "type: ops-task\ntitle: C\nx-pm-status: todo"),
  ]);
const opts = { review: () => null, lock: () => null };
const T1 = `${STORY}/task/TASK-001-a.md`;

describe("board domain", () => {
  it("buildBoardCards maps unknown status to null and keeps rawStatus", () => {
    const cards = buildBoardCards(graph(), opts);
    expect(cards.map((c) => c.id)).toEqual(["OPS-001", "TASK-001", "TASK-002"]);
    const t2 = cards.find((c) => c.id === "TASK-002")!;
    expect(t2).toMatchObject({ status: null, rawStatus: "weird", assignee: null });
    expect(cards.find((c) => c.id === "TASK-001")).toMatchObject({ status: "in-progress", assignee: "dave", layer: "frontend" });
  });

  it("storyLabel from ancestors", () => {
    const cards = buildBoardCards(graph(), opts);
    expect(cards.find((c) => c.id === "TASK-001")).toMatchObject({ storyPath: `${STORY}/story.md`, storyLabel: "EPIC-001 ▸ STORY-001" });
    expect(cards.find((c) => c.id === "OPS-001")).toMatchObject({ storyPath: null, storyLabel: null });
  });

  it("applyPending overlays status and assignee", () => {
    const cards = buildBoardCards(graph(), opts);
    const out = applyPending(cards, [
      { path: T1, status: { from: "in-progress", to: "testing" }, assignee: { from: "dave", to: null } },
    ]);
    expect(out.find((c) => c.id === "TASK-001")).toMatchObject({ status: "testing", assignee: null, rawStatus: "in-progress" });
    expect(out.find((c) => c.id === "OPS-001")).toEqual(cards.find((c) => c.id === "OPS-001"));
  });

  it("reapplyPending keeps matching and drops moved", () => {
    const cards = buildBoardCards(graph(), { review: () => null, lock: (p) => (p.includes("OPS") ? msg("pm.passthrough", { text: "PR #9 잠금" }) : null) });
    const pending: BoardChange[] = [
      { path: T1, status: { from: "in-progress", to: "review" } },
      { path: `${STORY}/task/TASK-002-b.md`, status: { from: "todo", to: "in-progress" } },
      { path: `${STORY}/task/TASK-009-x.md`, status: { from: "todo", to: "review" } },
      { path: "docs/ops/OPS-001-c.md", status: { from: "todo", to: "done" } },
      { path: T1, assignee: { from: "erin", to: "dave" } },
    ];
    const { kept, dropped } = reapplyPending(pending, cards, label);
    expect(kept).toEqual([pending[0]]);
    expect(tr(dropped.map((d) => d.message))).toEqual([
      "다른 사람이 먼저 바꿨습니다: TASK-002 todo → weird",
      "TASK-009을(를) 찾을 수 없어 대기에서 뺐습니다",
      "PR #9 잠금",
      "다른 사람이 먼저 바꿨습니다: TASK-001 담당 erin → dave",
    ]);
  });

  it("describeChange lines", () => {
    const [t1] = buildBoardCards(graph(), opts).filter((c) => c.id === "TASK-001");
    expect(tr(describeChange({ path: T1, status: { from: "in-progress", to: "testing" } }, t1))).toBe("- TASK-001: in-progress → testing");
    expect(tr(describeChange({ path: T1, assignee: { from: "dave", to: null } }, t1))).toBe("- TASK-001: 담당 dave → 없음");
  });
});

describe("nextAllowedColumn", () => {
  const columns = [null, "todo", "in-progress", "review", "testing", "done"];
  const card = { ...buildBoardCards(graph(), opts).find((c) => c.id === "TASK-001")!, status: "in-progress" };
  const allow = (ok: string[]) => (to: string) => (ok.includes(to) ? { allowed: true as const, via: "user" as const } : { allowed: false as const, reason: msg("pm.passthrough", { text: "x" }) });

  it("skips disallowed columns", () => {
    expect(nextAllowedColumn(columns, card, 1, allow(["testing", "done"]))).toBe("testing");
    expect(nextAllowedColumn(columns, card, -1, allow(["todo"]))).toBe("todo");
  });

  it("returns null at edge", () => {
    expect(nextAllowedColumn(columns, card, 1, allow([]))).toBeNull();
    expect(nextAllowedColumn(columns, { ...card, status: "todo" }, -1, allow(["todo"]))).toBeNull();
    expect(nextAllowedColumn(columns, { ...card, status: "done" }, 1, allow(["todo"]))).toBeNull();
  });
});

describe("board with retired docs", () => {
  it("buildBoardCards skips retired docs", () => {
    const g = buildGraph([
      doc("docs/dev/TASK-001-a.md", "type: task\nx-pm-status: todo\nstatus: deprecated"),
      doc("docs/dev/TASK-002-b.md", "type: task\nx-pm-status: todo"),
      doc("docs/dev/BUG-001-c.md", "type: bug\nx-pm-status: open\nstatus: deprecated"),
    ]);
    expect(buildBoardCards(g, opts).map((c) => c.id)).toEqual(["TASK-002"]);
  });
});

describe("board retired assigned task", () => {
  it("does not show a retired task assigned to a user", () => {
    const g = buildGraph([doc("docs/dev/TASK-009-a.md", "type: task\nx-pm-status: todo\nx-pm-assignee: dave\nstatus: deprecated")]);
    expect(buildBoardCards(g, opts)).toEqual([]);
  });
});
