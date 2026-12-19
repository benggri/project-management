"use client";

import { useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n/types";
import type { Translator } from "@/i18n/translate";
import { MsgText } from "@/i18n/msg-text";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import type { SortingState } from "@tanstack/react-table";
import { LAYER_LABEL, STATUS_LABEL, statusLabel } from "@/components/dashboard/status-labels";
import { RetiredBadge } from "@/components/dashboard/retired-badge";
import { HelpTip } from "@/components/help/help-tip";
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

const TYPE_ORDER: WorkType[] = ["epic", "story", "task", "ops-task", "bug"];
const typeKey = (type: WorkType) => `entity.${type}` as MessageKey;
const STATUS_KEYS = [...WORK_STATUS_ORDER, "none"];

const ROW_HEIGHT = 64;

const makeColumns = (repoPath: string, { t }: Translator): DataGridColumnDef<WorkItemView>[] => [
  {
    id: "work",
    size: 320,
    meta: { label: t("dashboard.work.colWork") },
    header: t("dashboard.work.colWork"),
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
    meta: { label: t("dashboard.work.colType") },
    header: t("dashboard.work.colType"),
    accessorFn: (v) => v.type,
    sortDescFirst: false,
    sortFn: (a, b) => compareWorkType(a.original.type, b.original.type) || compareWorkId(a.original, b.original),
    cell: ({ row: { original: v } }) => t(typeKey(v.type)),
  },
  {
    id: "status",
    size: 130,
    meta: { label: t("dashboard.work.colStatus") },
    header: t("dashboard.work.colStatus"),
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
    meta: { label: t("dashboard.work.colAssignee") },
    header: t("dashboard.work.colAssignee"),
    enableSorting: false,
    accessorFn: (v) => v.assignee,
    cell: ({ row: { original: v } }) => (v.assignee ? `@${v.assignee}` : "-"),
  },
  {
    id: "layer",
    size: 110,
    meta: { label: t("dashboard.work.colLayer") },
    header: t("dashboard.work.colLayer"),
    enableSorting: false,
    accessorFn: (v) => v.layer,
    cell: ({ row: { original: v } }) => (v.layer ? <MsgText msg={LAYER_LABEL[v.layer] ?? v.layer} /> : "-"),
  },
  {
    id: "epic",
    size: 120,
    meta: { label: t("entity.epic") },
    header: t("entity.epic"),
    enableSorting: false,
    accessorFn: (v) => v.epic,
    cell: ({ row: { original: v } }) => <span className="font-mono text-[13px] whitespace-nowrap">{v.epic ?? "-"}</span>,
  },
  {
    id: "story",
    size: 120,
    meta: { label: t("entity.story") },
    header: t("entity.story"),
    enableSorting: false,
    accessorFn: (v) => v.story,
    cell: ({ row: { original: v } }) => <span className="font-mono text-[13px] whitespace-nowrap">{v.story ?? "-"}</span>,
  },
  {
    id: "requirements",
    size: 110,
    meta: { label: t("dashboard.work.colRequirements") },
    header: t("dashboard.work.colRequirements"),
    enableSorting: false,
    accessorFn: (v) => v.requirementCount,
    cell: ({ row: { original: v } }) => v.requirementCount,
  },
];

const getRowId = (v: WorkItemView) => v.key;

export function WorkExplorer({ items, repoPath }: Readonly<{ items: WorkItemView[]; repoPath: string }>) {
  const translator = useT();
  const { t, msg } = translator;
  const typeItems = [
    { value: "all", label: t("dashboard.work.typeAll") },
    ...TYPE_ORDER.map((type) => ({ value: type, label: t(typeKey(type)) })),
  ];
  const statusItems = [
    { value: "all", label: t("dashboard.work.statusAll") },
    ...STATUS_KEYS.map((s) => ({ value: s, label: msg(STATUS_LABEL[s].label) })),
  ];
  const columns = useMemo(() => makeColumns(repoPath, translator), [repoPath, translator]);
  const [filter, setFilter] = useState<WorkFilter>(EMPTY_WORK_FILTER);
  const [sorting, setSorting] = useState<SortingState>([{ id: "work", desc: false }]);

  const shown = useMemo(() => filterWork(items, filter), [items, filter]);
  const active =
    filter.query !== "" || filter.type !== "all" || filter.status !== "all" || filter.includeRetired;
  const reset = () => setFilter(EMPTY_WORK_FILTER);

  return (
    <>
      <div className="flex items-center gap-2">
        <h2 id="work-heading" className="text-section font-semibold">
          {t("dashboard.sections.work")}
        </h2>
        <HelpTip tip="work-table" />
      </div>
      {items.length === 0 ? (
        <StateMessage
          as="h3"
          icon={SearchX}
          title={t("dashboard.work.emptyTitle")}
          description={t("dashboard.work.emptyDescription")}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={t("dashboard.work.search")}
              placeholder={t("dashboard.work.searchPlaceholder")}
              value={filter.query}
              onChange={(e) => setFilter({ ...filter, query: e.target.value })}
              className="w-full sm:w-64"
            />
            <Select
              items={typeItems}
              value={filter.type}
              onValueChange={(v) => setFilter({ ...filter, type: v as WorkFilter["type"] })}
            >
              <SelectTrigger aria-label={t("dashboard.work.typeLabel")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {typeItems.map((i) => (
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
              <SelectTrigger aria-label={t("dashboard.work.statusLabel")}>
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
                aria-label={t("dashboard.includeRetired")}
                checked={filter.includeRetired}
                onCheckedChange={(c) => setFilter({ ...filter, includeRetired: c === true })}
              />
              {t("dashboard.includeRetired")}
            </label>
            <output className="ml-auto text-sm text-muted-foreground">
              {t("dashboard.filteredCount", { total: items.length, count: shown.length })}
            </output>
            {active ? (
              <Button type="button" variant="outline" size="sm" onClick={reset}>
                {t("dashboard.resetFilters")}
              </Button>
            ) : null}
          </div>

          {shown.length === 0 ? (
            <StateMessage
              as="h3"
              icon={SearchX}
              title={t("dashboard.work.noMatchTitle")}
              description={t("dashboard.filterHint")}
              action={
                <Button type="button" variant="outline" onClick={reset}>
                  {t("dashboard.resetFilters")}
                </Button>
              }
            />
          ) : (
            <DataGrid
              gridId="work"
              label={t("dashboard.work.gridLabel")}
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
