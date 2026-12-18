"use client";

import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import type { SortingState } from "@tanstack/react-table";
import { LAYER_LABEL, STATUS_LABEL, statusLabel } from "@/components/dashboard/status-labels";
import { RetiredBadge } from "@/components/dashboard/retired-badge";
import { DataGrid, type DataGridColumnDef } from "@/components/shared/data-grid/data-grid";
import { docHrefIn } from "@/lib/pm/detail";
import { cn } from "@/lib/utils";
import { StateMessage } from "@/components/shared/state-message";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Button,
  Checkbox,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui";
import {
  EMPTY_WORK_FILTER,
  WORK_STATUS_ORDER,
  compareWorkId,
  compareWorkStatus,
  compareWorkType,
  filterWork,
  type WorkFilter,
  type WorkItemView,
  type WorkType,
} from "@/lib/pm/work";

const TYPE_LABEL: Record<WorkType, string> = {
  epic: "Epic",
  story: "Story",
  task: "Task",
  "ops-task": "OPS",
  bug: "BUG",
};

const TYPE_ITEMS = [
  { value: "all", label: "유형: 전체" },
  ...(Object.keys(TYPE_LABEL) as WorkType[]).map((t) => ({ value: t, label: TYPE_LABEL[t] })),
];
const STATUS_ITEMS = [
  { value: "all", label: "상태: 전체" },
  ...WORK_STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABEL[s].label })),
  { value: "none", label: STATUS_LABEL.none.label },
];

const ROW_HEIGHT = 64;

const makeColumns = (repoPath: string): DataGridColumnDef<WorkItemView>[] => [
  {
    id: "work",
    size: 320,
    meta: { label: "작업" },
    header: "작업",
    accessorFn: (v) => v,
    sortDescFirst: false,
    sortFn: (a, b) => compareWorkId(a.original, b.original),
    cell: ({ row: { original: v } }) => (
      <div className={cn("line-clamp-2 whitespace-normal", v.retired && "text-muted-foreground")}>
        <Link href={docHrefIn(repoPath, v.path)} className="font-mono text-[13px] font-medium tabular-nums underline">
          {v.id ?? v.title}
        </Link>{" "}
        {v.id ? v.title : null}
        {v.retired ? (
          <>
            {" "}
            <RetiredBadge retired={v.retired} />
          </>
        ) : null}
      </div>
    ),
  },
  {
    id: "type",
    size: 100,
    meta: { label: "유형" },
    header: "유형",
    accessorFn: (v) => v.type,
    sortDescFirst: false,
    sortFn: (a, b) => compareWorkType(a.original.type, b.original.type) || compareWorkId(a.original, b.original),
    cell: ({ row: { original: v } }) => TYPE_LABEL[v.type],
  },
  {
    id: "status",
    size: 130,
    meta: { label: "상태" },
    header: "상태",
    accessorFn: (v) => v.status ?? undefined,
    sortUndefined: "last",
    sortDescFirst: false,
    sortFn: (a, b) => compareWorkStatus(a.original.status, b.original.status) || compareWorkId(a.original, b.original),
    cell: ({ row: { original: v } }) => {
      const s = statusLabel(v.status ?? "none") ?? { ...STATUS_LABEL.none, label: v.status ?? "" };
      return (
        <StatusBadge tone={s.tone} icon={s.icon}>
          <MsgText msg={s.label} />
        </StatusBadge>
      );
    },
  },
  {
    id: "assignee",
    size: 130,
    meta: { label: "담당자" },
    header: "담당자",
    enableSorting: false,
    accessorFn: (v) => v.assignee,
    cell: ({ row: { original: v } }) => (v.assignee ? `@${v.assignee}` : "-"),
  },
  {
    id: "layer",
    size: 110,
    meta: { label: "레이어" },
    header: "레이어",
    enableSorting: false,
    accessorFn: (v) => v.layer,
    cell: ({ row: { original: v } }) => (v.layer ? <MsgText msg={LAYER_LABEL[v.layer] ?? v.layer} /> : "-"),
  },
  {
    id: "epic",
    size: 120,
    meta: { label: "Epic" },
    header: "Epic",
    enableSorting: false,
    accessorFn: (v) => v.epic,
    cell: ({ row: { original: v } }) => <span className="font-mono text-[13px] whitespace-nowrap">{v.epic ?? "-"}</span>,
  },
  {
    id: "story",
    size: 120,
    meta: { label: "Story" },
    header: "Story",
    enableSorting: false,
    accessorFn: (v) => v.story,
    cell: ({ row: { original: v } }) => <span className="font-mono text-[13px] whitespace-nowrap">{v.story ?? "-"}</span>,
  },
  {
    id: "requirements",
    size: 110,
    meta: { label: "요구사항" },
    header: "요구사항",
    enableSorting: false,
    accessorFn: (v) => v.requirementCount,
    cell: ({ row: { original: v } }) => v.requirementCount,
  },
];

const getRowId = (v: WorkItemView) => v.key;

export function WorkExplorer({ items, repoPath }: { items: WorkItemView[]; repoPath: string }) {
  const t = useT();
  const statusItems = STATUS_ITEMS.map((i) => ({ value: i.value, label: t.msg(i.label) }));
  const columns = useMemo(() => makeColumns(repoPath), [repoPath]);
  const [filter, setFilter] = useState<WorkFilter>(EMPTY_WORK_FILTER);
  const [sorting, setSorting] = useState<SortingState>([{ id: "work", desc: false }]);

  const shown = useMemo(() => filterWork(items, filter), [items, filter]);
  const active =
    filter.query !== "" || filter.type !== "all" || filter.status !== "all" || filter.includeRetired;
  const reset = () => setFilter(EMPTY_WORK_FILTER);

  return (
    <>
      <h2 id="work-heading" className="text-section font-semibold">
        작업
      </h2>
      {items.length === 0 ? (
        <StateMessage as="h3" icon={SearchX} title="작업 문서가 없습니다" description="docs/ 아래에 Epic, Story, Task 문서를 추가하세요." />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="작업 검색"
              placeholder="ID·제목·담당자 검색"
              value={filter.query}
              onChange={(e) => setFilter({ ...filter, query: e.target.value })}
              className="w-full sm:w-64"
            />
            <Select
              items={TYPE_ITEMS}
              value={filter.type}
              onValueChange={(v) => setFilter({ ...filter, type: v as WorkFilter["type"] })}
            >
              <SelectTrigger aria-label="작업 유형">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPE_ITEMS.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              items={statusItems}
              value={filter.status}
              onValueChange={(v) => setFilter({ ...filter, status: v as WorkFilter["status"] })}
            >
              <SelectTrigger aria-label="작업 상태">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusItems.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label="대체·폐기 포함"
                checked={filter.includeRetired}
                onCheckedChange={(c) => setFilter({ ...filter, includeRetired: c === true })}
              />
              대체·폐기 포함
            </label>
            <span role="status" className="ml-auto text-sm text-muted-foreground">
              {items.length}건 중 {shown.length}건
            </span>
            {active ? (
              <Button type="button" variant="outline" size="sm" onClick={reset}>
                필터 초기화
              </Button>
            ) : null}
          </div>

          {shown.length === 0 ? (
            <StateMessage
              as="h3"
              icon={SearchX}
              title="조건에 맞는 작업이 없습니다"
              description="검색어나 필터를 바꿔 보세요."
              action={
                <Button type="button" variant="outline" onClick={reset}>
                  필터 초기화
                </Button>
              }
            />
          ) : (
            <DataGrid
              gridId="work"
              label="작업 목록"
              data={shown}
              columns={columns}
              getRowId={getRowId}
              sorting={sorting}
              onSortingChange={setSorting}
              labelledBy="work-heading"
              rowHeight={ROW_HEIGHT}
            />
          )}
        </>
      )}
    </>
  );
}
