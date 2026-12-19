import { currentLinks, type DocGraph } from "@/lib/pm/graph";
import { isRetired, retiredKind, supersessionTarget } from "@/lib/pm/lifecycle";
import { compareIds } from "@/lib/pm/compare";
import type { ParsedDoc } from "@/lib/pm/okf";

export type WorkType = "epic" | "story" | "task" | "ops-task" | "bug";
export const WORK_STATUS_ORDER = ["todo", "open", "in-progress", "review", "testing", "done", "closed"] as const;

export interface WorkItemView {
  key: string;
  id: string | null;
  title: string;
  path: string;
  type: WorkType;
  status: string | null;
  assignee: string | null;
  layer: string | null;
  epic: string | null;
  story: string | null;
  requirementCount: number;
  retired: "superseded" | "retired" | null;
}

const WORK_TYPES: ReadonlySet<string> = new Set(["epic", "story", "task", "ops-task", "bug"]);

const str = (v: unknown) => (typeof v === "string" ? v : null);
const label = (d: ParsedDoc) => d.id ?? d.path;
const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

export function rolledUpStatus(g: DocGraph, doc: ParsedDoc): string | null {
  const base = doc.path.slice(doc.path.lastIndexOf("/") + 1);
  if (base !== "epic.md" && base !== "story.md") return null;
  const dir = folderOf(doc.path);
  const tasks = g.docs.filter((d) => d.type === "task" && !isRetired(d) && d.path.startsWith(dir));
  if (tasks.length === 0) return null;
  if (tasks.every((t) => t.status === "done")) return "done";
  if (tasks.every((t) => t.status === "todo")) return "todo";
  return "in-progress";
}

export function buildWorkItems(g: DocGraph): WorkItemView[] {
  return g.docs
    .filter((d) => WORK_TYPES.has(d.type))
    .map((d) => {
      let story: string | null = null;
      let epic: string | null = null;
      for (let p = g.parentOf(d.path); p; p = g.parentOf(p.path)) {
        if (p.type === "story" && story === null) story = label(p);
        else if (p.type === "epic" && epic === null) epic = label(p);
      }
      return {
        key: d.path,
        id: d.id,
        title: d.title ?? d.id ?? d.path,
        path: d.path,
        type: d.type as WorkType,
        status: d.type === "epic" || d.type === "story" ? rolledUpStatus(g, d) : d.status,
        assignee: str(d.fields["x-pm-assignee"]),
        layer: str(d.fields["x-pm-layer"]),
        epic,
        story,
        requirementCount: currentLinks(g, d, "x-pm-requirements").length,
        retired: retiredKind(isRetired(d), Boolean(supersessionTarget(g.byPath, d))),
      };
    });
}

export interface WorkFilter {
  query: string;
  type: "all" | WorkType;
  status: "all" | "none" | (typeof WORK_STATUS_ORDER)[number];
  includeRetired: boolean;
}

export const EMPTY_WORK_FILTER: WorkFilter = { query: "", type: "all", status: "all", includeRetired: false };

export function filterWork(items: WorkItemView[], f: WorkFilter): WorkItemView[] {
  const q = f.query.trim().toLowerCase();
  return items.filter((i) => {
    if (!f.includeRetired && i.retired !== null) return false;
    if (f.type !== "all" && i.type !== f.type) return false;
    if (f.status === "none" ? i.status !== null : f.status !== "all" && i.status !== f.status) return false;
    if (!q) return true;
    return [i.id, i.title, i.assignee].some((v) => v?.toLowerCase().includes(q));
  });
}

const statusRank = (s: string | null) => {
  const i = s === null ? -1 : (WORK_STATUS_ORDER as readonly string[]).indexOf(s);
  return i < 0 ? WORK_STATUS_ORDER.length : i;
};

export function compareWorkStatus(a: string | null, b: string | null): number {
  return statusRank(a) - statusRank(b);
}

const TYPE_ORDER: readonly WorkType[] = ["epic", "story", "task", "ops-task", "bug"];

export function compareWorkType(a: WorkType, b: WorkType): number {
  return TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b);
}

export const compareWorkId = (a: WorkItemView, b: WorkItemView): number =>
  compareIds(a.id ?? a.path, b.id ?? b.path);
