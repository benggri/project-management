import { isRetired } from "@/lib/pm/lifecycle";
import type { ParsedDoc } from "@/lib/pm/okf";

export interface Count {
  key: string;
  count: number;
}

export const REQUIREMENT_STATUSES = ["draft", "in-review", "approved", "changes-requested"] as const;
export const TASK_STATUSES = ["todo", "in-progress", "review", "testing", "done"] as const;
export const TEST_STATUSES = ["passed", "failed", "ready", "draft"] as const;
export const LAYERS = ["frontend", "bff", "backend", "db", "infra"] as const;

export interface ChartData {
  requirementStatus: Count[];
  taskStatus: Count[];
  testStatus: Count[];
  tasksByLayer: { layer: string; counts: Record<string, number> }[];
}

// 목록 밖 값과 상태 없음은 모두 "none"으로 센다.
const statusKey = (status: string | null, known: readonly string[]) =>
  status !== null && known.includes(status) ? status : "none";

function tally(docs: ParsedDoc[], known: readonly string[]): Count[] {
  const counts: Record<string, number> = Object.fromEntries([...known, "none"].map((k) => [k, 0]));
  for (const d of docs) counts[statusKey(d.status, known)] += 1;
  return Object.entries(counts).map(([key, count]) => ({ key, count }));
}

export function buildChartData(all: ParsedDoc[]): ChartData {
  const docs = all.filter((d) => !isRetired(d));
  const tasks = docs.filter((d) => d.type === "task");
  const layerOf = (d: ParsedDoc) => {
    const v = d.fields["x-pm-layer"];
    return typeof v === "string" && (LAYERS as readonly string[]).includes(v) ? v : "unassigned";
  };
  const tasksByLayer = [...LAYERS, "unassigned"].flatMap((layer) => {
    const inLayer = tasks.filter((t) => layerOf(t) === layer);
    if (inLayer.length === 0) return [];
    return [{ layer, counts: Object.fromEntries(tally(inLayer, TASK_STATUSES).map((c) => [c.key, c.count])) }];
  });
  return {
    requirementStatus: tally(
      docs.filter((d) => d.type === "functional-requirement" || d.type === "non-functional-requirement"),
      REQUIREMENT_STATUSES,
    ),
    taskStatus: tally(tasks, TASK_STATUSES),
    testStatus: tally(docs.filter((d) => d.type === "test"), TEST_STATUSES),
    tasksByLayer,
  };
}
