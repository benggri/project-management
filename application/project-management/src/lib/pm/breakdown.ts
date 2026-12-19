import { msg, type Msg } from "@/i18n/types";
import { bundleLink, nextDocId, slugify } from "@/lib/pm/ids";
import { isRetired } from "@/lib/pm/lifecycle";
import type { ParsedDoc } from "@/lib/pm/okf";
import { createDocument } from "@/lib/pm/okf-write";
import { can, type Decision, type PermissionContext } from "@/lib/pm/permissions";
import { atLeast } from "@/lib/vcs/types";

export const MAX_BREAKDOWN_ITEMS = 20;
export const NOT_APPROVED_MESSAGE: Msg = msg("pm.breakdown.notApproved");

export const isRequirement = (d: ParsedDoc) => d.type === "functional-requirement" || d.type === "non-functional-requirement";
// 열린 PR에만 있거나 열린 PR이 바꾸는 문서(review 겹침)는 병합된 것이 아니다.
export const isApprovedMerged = (d: ParsedDoc) =>
  isRequirement(d) && d.status === "approved" && !d.review && !isRetired(d);

export function breakdownDecision(ctx: PermissionContext, doc: ParsedDoc): Decision {
  const decision = can("work.create", ctx);
  return decision.allowed && !isApprovedMerged(doc) ? { allowed: false, reason: NOT_APPROVED_MESSAGE } : decision;
}

// 역할 파일이 없거나 쓰기 권한이 없으면 목록·상세에서 [분해]를 아예 보이지 않는다.
// [분해]를 보일지와 활성 여부. null이면 보이지 않는다.
export function breakdownAction(ctx: PermissionContext, doc: ParsedDoc): Decision | null {
  return doc.id && isRequirement(doc) && breakdownOffered(ctx) ? breakdownDecision(ctx, doc) : null;
}

export const breakdownOffered = (ctx: PermissionContext): boolean => ctx.membersKnown && atLeast(ctx.permission, "write");

export interface BreakdownItem {
  type: "task" | "ops-task";
  title: string;
  layer: string | null;
  assignee: string | null;
}

export interface BreakdownInput {
  requirements: string[];
  epic: { existing: string } | { title: string } | null;
  story: { existing: string } | { title: string } | null;
  items: BreakdownItem[];
}

export interface PlannedDoc {
  id: string;
  path: string;
  type: "epic" | "story" | "task" | "ops-task";
  title: string;
  content: string;
}

export const MAX_TITLE = 100;
export const TITLE_PROBLEM: Msg = msg("pm.breakdown.titleProblem", { max: String(MAX_TITLE) });
const validTitle = (t: string) => t.length >= 1 && t.length <= MAX_TITLE;
const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
const named = (id: string, title: string) => `${id}${slugify(title) ? `-${slugify(title)}` : ""}`;

export function planBreakdown(input: BreakdownInput, usedPaths: string[]): { docs: PlannedDoc[] } | { error: Msg } {
  const { items } = input;
  if (items.length > MAX_BREAKDOWN_ITEMS) return { error: msg("pm.breakdown.tooMany", { count: MAX_BREAKDOWN_ITEMS }) };
  const story = input.story;
  const epic = story && "existing" in story ? null : input.epic;
  if (story && "title" in story && !epic) return { error: msg("pm.breakdown.storyNeedsEpic") };
  if (items.length > 0 && !story) return { error: msg("pm.breakdown.itemsNeedStory") };
  const newEpic = epic && "title" in epic ? epic : null;
  const newStory = story && "title" in story ? story : null;
  if (!newEpic && !newStory && items.length === 0) return { error: msg("pm.breakdown.nothing") };

  const titles = [
    ...(newEpic ? [[msg("entity.epic"), newEpic.title.trim()] as const] : []),
    ...(newStory ? [[msg("entity.story"), newStory.title.trim()] as const] : []),
    ...items.map((i, n) => [msg("pm.breakdown.itemLabel", { n: String(n + 1) }), i.title.trim()] as const),
  ];
  for (const [label, title] of titles) if (!validTitle(title)) return { error: msg("pm.breakdown.titleInvalid", { label, problem: TITLE_PROBLEM }) };

  const requirements = input.requirements.map(bundleLink);
  const used = [...usedPaths];
  const docs: PlannedDoc[] = [];
  const add = (kind: "EPIC" | "STORY" | "TASK" | "OPS", type: PlannedDoc["type"], title: string, place: (id: string) => string, fields: [string, unknown][]) => {
    const id = nextDocId(kind, used);
    const path = place(id);
    used.push(path);
    const content = createDocument([["type", type], ["title", title], ...fields, ["x-pm-requirements", requirements]], `# ${title}`);
    docs.push({ id, path, type, title, content });
    return path;
  };

  let epicDir: string | null = epic && "existing" in epic ? dirOf(epic.existing) : null;
  if (newEpic) {
    const title = newEpic.title.trim();
    epicDir = dirOf(add("EPIC", "epic", title, (id) => `docs/development/epic/${named(id, title)}/epic.md`, []));
  }
  let storyDir: string | null = story && "existing" in story ? dirOf(story.existing) : null;
  if (newStory && epicDir) {
    const title = newStory.title.trim();
    storyDir = dirOf(add("STORY", "story", title, (id) => `${epicDir}/story/${named(id, title)}/story.md`, []));
  }
  for (const item of items) {
    const title = item.title.trim();
    if (item.type === "task") {
      add("TASK", "task", title, (id) => `${storyDir}/task/${named(id, title)}.md`, [
        ["x-pm-status", "todo"],
        ["x-pm-layer", item.layer ?? undefined],
        ["x-pm-assignee", item.assignee ?? undefined],
      ]);
    } else {
      add("OPS", "ops-task", title, (id) => `${storyDir}/ops-task/${named(id, title)}.md`, [
        ["x-pm-status", "todo"],
        ["x-pm-assignee", item.assignee ?? undefined],
      ]);
    }
  }
  return { docs };
}
