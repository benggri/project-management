"use client";

import { useT } from "@/i18n/client";
import type { Msg } from "@/i18n/types";
import type { Translator } from "@/i18n/translate";
import { MsgText } from "@/i18n/msg-text";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import type { SortingState } from "@tanstack/react-table";
import { APPROVAL_LABEL, REVIEW_BADGE_LABEL, TAG_LABEL, failedLabel } from "@/components/dashboard/status-labels";
import { RetiredBadge } from "@/components/dashboard/retired-badge";
import { HelpTip } from "@/components/help/help-tip";
import { DataGrid, type DataGridColumnDef } from "@/components/shared/data-grid/data-grid";
import { ProgressMeter } from "@/components/shared/progress-meter";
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
import { DisabledReason } from "@/components/write/disabled-reason";
import { docHrefIn } from "@/lib/pm/detail";
import { cn } from "@/lib/utils";
import type { Decision } from "@/lib/pm/permissions";
import {
  EMPTY_FILTER,
  compareTraceId,
  filterTraces,
  isFilterActive,
  traceMetric,
  type TraceFilter,
  type TraceView,
} from "@/lib/pm/view";

const ROW_HEIGHT = 64;

const metricDiff = (a: TraceView, b: TraceView, key: "tasks" | "tests") =>
  (traceMetric(a, key) ?? -1) - (traceMetric(b, key) ?? -1);

function BreakdownAction({ repoPath, view }: Readonly<{ repoPath: string; view: TraceView }>) {
  const { t } = useT();
  const decision = view.breakdown;
  if (!decision || !view.id) return null;
  if (decision.allowed) {
    return (
      <Link href={`/repos/${repoPath}/requirements/${encodeURIComponent(view.id)}/breakdown`} className="shrink-0 text-sm underline">
        {t("dashboard.trace.breakdown")}
      </Link>
    );
  }
  return (
    <DisabledReason decision={decision} inline>
      <span className="shrink-0 text-sm text-muted-foreground">{t("dashboard.trace.breakdown")}</span>
    </DisabledReason>
  );
}

function SplitRefusal({ reason }: Readonly<{ reason: Msg }>) {
  const { t, msg } = useT();
  return (
    <span className="text-sm text-muted-foreground" title={msg(reason)}>
      <span aria-disabled="true">{t("dashboard.trace.split")}</span>
      <span className="sr-only"> ({msg(reason)})</span>
    </span>
  );
}

function SplitEntry({ splitReq, split, repoPath }: Readonly<{ splitReq: string; split: Decision; repoPath: string }>) {
  const { t } = useT();
  if (!split.allowed) return <SplitRefusal reason={split.reason} />;
  return (
    <Link href={`/repos/${repoPath}/requirements/${encodeURIComponent(splitReq)}/split`} className="text-sm underline">
      {t("dashboard.trace.split")}
    </Link>
  );
}

const makeColumns = (repoPath: string, split: Decision | null, { t }: Translator): DataGridColumnDef<TraceView>[] => [
  {
    id: "requirement",
    size: 280,
    meta: { label: t("dashboard.trace.colRequirement") },
    header: t("dashboard.trace.colRequirement"),
    accessorFn: (v) => v,
    sortDescFirst: false,
    sortFn: (a, b) => compareTraceId(a.original, b.original),
    cell: ({ row: { original: v } }) => (
      <div className={cn("flex items-start gap-2", v.retired && "text-muted-foreground")}>
        <div className="line-clamp-2 min-w-0 whitespace-normal">
          {v.id || v.title ? (
            <>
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
            </>
          ) : (
            v.path
          )}
        </div>
        <BreakdownAction repoPath={repoPath} view={v} />
      </div>
    ),
  },
  {
    id: "kind",
    size: 90,
    meta: { label: t("dashboard.trace.kind") },
    header: t("dashboard.trace.kind"),
    enableSorting: false,
    accessorFn: (v) => v.kind,
    cell: ({ row: { original: v } }) =>
      v.kind === "fr" ? t("entity.functional-requirement") : t("entity.non-functional-requirement"),
  },
  {
    id: "approval",
    size: 120,
    meta: { label: t("dashboard.trace.approval") },
    header: t("dashboard.trace.approval"),
    enableSorting: false,
    accessorFn: (v) => v.approved,
    cell: ({ row: { original: v } }) => {
      const a = APPROVAL_LABEL[v.approved ? "approved" : "pending"];
      const rb = v.badge ? REVIEW_BADGE_LABEL[v.badge] : null;
      const badge = rb ? (
        <StatusBadge tone={rb.tone} icon={rb.icon}>
          <MsgText msg={rb.label} />
        </StatusBadge>
      ) : null;
      return (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge tone={a.tone} icon={a.icon}>
            <MsgText msg={a.label} />
          </StatusBadge>
          {badge && v.review ? (
            <Link href={`/repos/${repoPath}/reviews/${encodeURIComponent(v.review.id)}`}>{badge}</Link>
          ) : (
            badge
          )}
        </div>
      );
    },
  },
  {
    id: "req",
    size: 130,
    meta: { label: t("dashboard.trace.colParentReq") },
    header: t("dashboard.trace.colParentReq"),
    enableSorting: false,
    accessorFn: (v) => v.req,
    cell: ({ row: { original: v } }) => (
      <div className="flex flex-col items-start gap-0.5">
        <span className="font-mono text-[13px] whitespace-nowrap">{v.req ?? "-"}</span>
        {v.splitReq && split ? <SplitEntry splitReq={v.splitReq} split={split} repoPath={repoPath} /> : null}
      </div>
    ),
  },
  {
    id: "tasks",
    size: 170,
    meta: { label: t("entity.task") },
    header: t("entity.task"),
    sortUndefined: "last",
    sortDescFirst: false,
    accessorFn: (v) => traceMetric(v, "tasks"),
    sortFn: (a, b) => metricDiff(a.original, b.original, "tasks") || compareTraceId(a.original, b.original),
    cell: ({ row: { original: v } }) => (
      <ProgressMeter value={v.tasks.done} max={v.tasks.total} label={t("dashboard.trace.taskProgress")} />
    ),
  },
  {
    id: "tests",
    size: 230,
    meta: { label: t("entity.test") },
    header: t("entity.test"),
    sortUndefined: "last",
    sortDescFirst: false,
    accessorFn: (v) => traceMetric(v, "tests"),
    sortFn: (a, b) => metricDiff(a.original, b.original, "tests") || compareTraceId(a.original, b.original),
    cell: ({ row: { original: v } }) => {
      const f = failedLabel(v.tests.failed);
      return (
        <div className="flex flex-wrap items-center gap-2">
          <ProgressMeter value={v.tests.passed} max={v.tests.total} label={t("dashboard.trace.testPassed")} />
          {v.tests.failed > 0 ? (
            <StatusBadge tone={f.tone} icon={f.icon}>
              <MsgText msg={f.label} />
            </StatusBadge>
          ) : null}
        </div>
      );
    },
  },
  {
    id: "releases",
    size: 260,
    meta: { label: t("dashboard.trace.colReleases") },
    header: t("dashboard.trace.colReleases"),
    enableSorting: false,
    accessorFn: (v) => v.releases.length,
    cell: ({ row: { original: v } }) => {
      if (v.releases.length === 0) return "-";
      const [r, ...rest] = v.releases;
      const tag = r.tagState ? TAG_LABEL[r.tagState] : null;
      const full = v.releases.map((x) => [x.id, x.tag].filter(Boolean).join(" ")).join(", ");
      return (
        <div className="relative">
          <div title={full} aria-hidden className="flex items-center gap-2 overflow-hidden whitespace-nowrap">
            <span className="truncate">{r.id}</span>
            {r.tag ? <code className="shrink-0">{r.tag}</code> : null}
            {tag ? (
              <StatusBadge tone={tag.tone} icon={tag.icon}>
                <MsgText msg={tag.label} />
              </StatusBadge>
            ) : null}
            {rest.length ? <span className="shrink-0 text-muted-foreground">+{rest.length}</span> : null}
          </div>
          <span className="sr-only">{full}</span>
        </div>
      );
    },
  },
];

const getRowId = (v: TraceView) => v.key;

export function TraceExplorer({
  views,
  repoPath,
  filter,
  onFilterChange,
  split = null,
}: Readonly<{
  views: TraceView[];
  repoPath: string;
  filter: TraceFilter;
  onFilterChange: (f: TraceFilter) => void;
  split?: Decision | null;
}>) {
  const translator = useT();
  const { t, msg } = translator;
  const [sorting, setSorting] = useState<SortingState>([{ id: "requirement", desc: false }]);
  const kindItems = [
    { value: "all", label: t("dashboard.trace.kindAll") },
    { value: "fr", label: t("entity.functional-requirement") },
    { value: "nfr", label: t("entity.non-functional-requirement") },
  ];
  const approvalItems = [
    { value: "all", label: t("dashboard.trace.approvalAll") },
    { value: "approved", label: msg(APPROVAL_LABEL.approved.label) },
    { value: "pending", label: msg(APPROVAL_LABEL.pending.label) },
  ];

  const columns = useMemo(() => makeColumns(repoPath, split, translator), [repoPath, split, translator]);
  const shown = useMemo(() => filterTraces(views, filter), [views, filter]);
  const active = isFilterActive(filter);
  const reset = () => onFilterChange(EMPTY_FILTER);

  return (
    <section id="trace" aria-labelledby="trace-heading" className="flex scroll-mt-36 md:scroll-mt-24 flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id="trace-heading" className="text-section font-semibold">
          {t("dashboard.sections.trace")}
        </h2>
        <HelpTip tip="trace-table" />
        <HelpTip tip="trace-rail" />
      </div>
      {views.length === 0 ? (
        <StateMessage
          as="h3"
          icon={SearchX}
          title={t("dashboard.trace.emptyTitle")}
          description={t("dashboard.trace.emptyDescription")}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={t("dashboard.trace.search")}
              placeholder={t("dashboard.trace.searchPlaceholder")}
              value={filter.query}
              onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
              className="w-full sm:w-64"
            />
            <Select
              items={kindItems}
              value={filter.kind}
              onValueChange={(v) => onFilterChange({ ...filter, kind: v as TraceFilter["kind"] })}
            >
              <SelectTrigger aria-label={t("dashboard.trace.kind")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {kindItems.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              items={approvalItems}
              value={filter.approval}
              onValueChange={(v) => onFilterChange({ ...filter, approval: v as TraceFilter["approval"] })}
            >
              <SelectTrigger aria-label={t("dashboard.trace.approval")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {approvalItems.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label={t("dashboard.trace.failedOnly")}
                checked={filter.failedOnly}
                onCheckedChange={(c) => onFilterChange({ ...filter, failedOnly: c === true })}
              />
              {t("dashboard.trace.failedOnly")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label={t("dashboard.includeRetired")}
                checked={filter.includeRetired}
                onCheckedChange={(c) => onFilterChange({ ...filter, includeRetired: c === true })}
              />
              {t("dashboard.includeRetired")}
            </label>
            <output className="ml-auto text-sm text-muted-foreground">
              {t("dashboard.filteredCount", { total: views.length, count: shown.length })}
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
              title={t("dashboard.trace.noMatchTitle")}
              description={t("dashboard.filterHint")}
              action={
                <Button type="button" variant="outline" onClick={reset}>
                  {t("dashboard.resetFilters")}
                </Button>
              }
            />
          ) : (
            <DataGrid
              gridId="trace"
              label={t("dashboard.trace.gridLabel")}
              data={shown}
              columns={columns}
              getRowId={getRowId}
              sorting={sorting}
              onSortingChange={setSorting}
              labelledBy="trace-heading"
              rowHeight={ROW_HEIGHT}
            />
          )}
        </>
      )}
    </section>
  );
}
