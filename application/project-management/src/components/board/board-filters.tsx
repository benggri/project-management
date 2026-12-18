"use client";

import { LAYER_OPTIONS } from "@/components/board/layer-options";
import type { BoardType } from "@/lib/pm/transitions";

export interface BoardFilterValues {
  type: BoardType;
  story: string;
  layer: string;
  assignee: string;
}

const selectClass = "h-9 rounded-md border border-input bg-transparent px-2 text-sm disabled:opacity-50";
const TYPE_OPTIONS: { value: BoardType; label: string }[] = [
  { value: "task", label: "Task" },
  { value: "bug", label: "Bug" },
  { value: "ops-task", label: "OPS" },
];

export function BoardFilters({
  values,
  stories,
  assignees,
  onChange,
}: {
  values: BoardFilterValues;
  stories: { path: string; label: string }[];
  assignees: string[];
  onChange: (key: keyof BoardFilterValues, value: string) => void;
}) {
  const field = "flex flex-col gap-1 text-sm";
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className={field}>
        유형
        <select className={selectClass} value={values.type} onChange={(e) => onChange("type", e.target.value)}>
          {TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        Story
        <select className={selectClass} value={values.story} onChange={(e) => onChange("story", e.target.value)}>
          <option value="">전체</option>
          {stories.map((s) => (
            <option key={s.path} value={s.path}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        레이어
        <select
          className={selectClass}
          value={values.layer}
          disabled={values.type === "ops-task"}
          onChange={(e) => onChange("layer", e.target.value)}
        >
          <option value="">전체</option>
          {LAYER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        담당자
        <select className={selectClass} value={values.assignee} onChange={(e) => onChange("assignee", e.target.value)}>
          <option value="all">전체</option>
          <option value="me">나</option>
          <option value="none">담당자 없음</option>
          {assignees.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
