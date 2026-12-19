import { msg, type Msg } from "@/i18n/types";
import { bundleLink, nextDocId, slugSuffix } from "@/lib/pm/ids";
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
const named = (id: string, title: string) => `${id}${slugSuffix(title)}`;

type DocRef = { existing: string } | { title: string } | null;
const newRef = (r: DocRef): { title: string } | null => (r && "title" in r ? r : null);
const existingDir = (r: DocRef): string | null => (r && "existing" in r ? dirOf(r.existing) : null);

function breakdownProblem(input: BreakdownInput): Msg | null {
  const { items, story } = input;
  const epic = story && "existing" in story ? null : input.epic;
  if (items.length > MAX_BREAKDOWN_ITEMS) return msg("pm.breakdown.tooMany", { count: MAX_BREAKDOWN_ITEMS });
  if (story && "title" in story && !epic) return msg("pm.breakdown.storyNeedsEpic");
  if (items.length > 0 && !story) return msg("pm.breakdown.itemsNeedStory");
  const newEpic = newRef(epic);
  const newStory = newRef(story);
  if (!newEpic && !newStory && items.length === 0) return msg("pm.breakdown.nothing");

  const titles = [
    ...(newEpic ? [[msg("entity.epic"), newEpic.title.trim()] as const] : []),
    ...(newStory ? [[msg("entity.story"), newStory.title.trim()] as const] : []),
    ...items.map((i, n) => [msg("pm.breakdown.itemLabel", { n: String(n + 1) }), i.title.trim()] as const),
  ];
  const bad = titles.find(([, title]) => !validTitle(title));
  return bad ? msg("pm.breakdown.titleInvalid", { label: bad[0], problem: TITLE_PROBLEM }) : null;
}

function itemSpec(item: BreakdownItem) {
  if (item.type === "task") {
    const fields: [string, unknown][] = [
      ["x-pm-status", "todo"],
      ["x-pm-layer", item.layer ?? undefined],
      ["x-pm-assignee", item.assignee ?? undefined],
    ];
    return { kind: "TASK", type: "task", fields } as const;
  }
  const fields: [string, unknown][] = [
    ["x-pm-status", "todo"],
    ["x-pm-assignee", item.assignee ?? undefined],
  ];
  return { kind: "OPS", type: "ops-task", fields } as const;
}

export function planBreakdown(input: BreakdownInput, usedPaths: string[]): { docs: PlannedDoc[] } | { error: Msg } {
  const error = breakdownProblem(input);
  if (error) return { error };
  const { items, story } = input;
  const epic = story && "existing" in story ? null : input.epic;
  const newEpic = newRef(epic);
  const newStory = newRef(story);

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

  let epicDir = existingDir(epic);
  if (newEpic) {
    const title = newEpic.title.trim();
    epicDir = dirOf(add("EPIC", "epic", title, (id) => `docs/development/epic/${named(id, title)}/epic.md`, []));
  }
  let storyDir = existingDir(story);
  if (newStory && epicDir) {
    const title = newStory.title.trim();
    storyDir = dirOf(add("STORY", "story", title, (id) => `${epicDir}/story/${named(id, title)}/story.md`, []));
  }
  for (const item of items) {
    const title = item.title.trim();
    const spec = itemSpec(item);
    add(spec.kind, spec.type, title, (id) => `${storyDir}/${spec.type}/${named(id, title)}.md`, spec.fields);
  }
  return { docs };
}
