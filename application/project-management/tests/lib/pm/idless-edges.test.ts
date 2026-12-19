import { describe, expect, it } from "vitest";
import { parseDocument } from "@/lib/pm/okf";
import { buildGraph } from "@/lib/pm/graph";
import { buildDocDetail } from "@/lib/pm/detail";
import { buildWorkItems } from "@/lib/pm/work";
import { buildBoardCards, missingMessage } from "@/lib/pm/board";
import { tr } from "../../helpers/i18n";

const EPIC = "docs/development/epic/plain";
const STORY = `${EPIC}/story/plain`;
const TASK = `${STORY}/task/plain.md`;
const files: Record<string, string> = {
  [`${EPIC}/epic.md`]: "---\ntype: epic\n---\n",
  [`${STORY}/story.md`]: "---\ntype: story\n---\n",
  [TASK]: "---\ntype: task\nx-pm-status: todo\n---\n",
  [`${STORY}/task/other.md`]: "---\ntype: task\nx-pm-status: done\n---\n",
};
const g = buildGraph(Object.entries(files).map(([path, content]) => parseDocument({ path, content })!));

describe("documents without ids or titles fall back to their path", () => {
  it("labels work items and board cards by path, with the story chain", () => {
    const work = buildWorkItems(g).find((w) => w.path === TASK)!;
    expect(work).toMatchObject({ id: null, title: TASK, story: `${STORY}/story.md`, epic: `${EPIC}/epic.md` });
    const card = buildBoardCards(g, { review: () => null, lock: () => null }).find((c) => c.path === TASK)!;
    expect(card).toMatchObject({ id: TASK, title: TASK, storyLabel: `${EPIC}/epic.md ▸ ${STORY}/story.md` });
  });

  it("orders children by path and shows path titles in the detail", () => {
    const d = buildDocDetail(g, `${STORY}/story.md`)!;
    expect(d.children.map((c) => c.title)).toEqual([`${STORY}/task/other.md`, TASK]);
    expect(d.ancestors.map((a) => a.title)).toEqual([`${EPIC}/epic.md`]);
  });

  it("names a missing document by its path when it has no id", () => {
    expect(tr(missingMessage("docs/none.md"))).toContain("docs/none.md");
  });
});
