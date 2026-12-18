"use client";

import { useT } from "@/i18n/client";
import type { Msg } from "@/i18n/types";
import { MsgText } from "@/i18n/msg-text";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import type { SortingState } from "@tanstack/react-table";
import { APPROVAL_LABEL, REVIEW_BADGE_LABEL, TAG_LABEL, failedLabel } from "@/components/dashboard/status-labels";
import { RetiredBadge } from "@/components/dashboard/retired-badge";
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

const KIND_ITEMS = [
  { value: "all", label: "유형: 전체" },
  { value: "fr", label: "FR" },
  { value: "nfr", label: "NFR" },
];
const APPROVAL_ITEMS = [
  { value: "all", label: "승인: 전체" },
  { value: "approved", label: "승인" },
  { value: "pending", label: "검토 중" },
];

const ROW_HEIGHT = 64;

const metricDiff = (a: TraceView, b: TraceView, key: "tasks" | "tests") =>
  (traceMetric(a, key) ?? -1) - (traceMetric(b, key) ?? -1);

function BreakdownAction({ repoPath, view }: { repoPath: string; view: TraceView }) {
  const decision = view.breakdown;
  if (!decision || !view.id) return null;
  if (decision.allowed) {
    return (
      <Link href={`/repos/${repoPath}/requirements/${encodeURIComponent(view.id)}/breakdown`} className="shrink-0 text-sm underline">
        분해
      </Link>
    );
  }
  return (
    <DisabledReason decision={decision} inline>
      <span className="shrink-0 text-sm text-muted-foreground">분해</span>
    </DisabledReason>
  );
}

function SplitRefusal({ reason }: { reason: Msg }) {
  const t = useT();
  return (
    <span className="text-sm text-muted-foreground" title={t.msg(reason)}>
      <span aria-disabled="true">FR/NFR 분리</span>
      <span className="sr-only"> ({t.msg(reason)})</span>
    </span>
  );
}

const makeColumns = (repoPath: string, split: Decision | null): DataGridColumnDef<TraceView>[] => [
  {
    id: "requirement",
    size: 280,
    meta: { label: "요구사항" },
    header: "요구사항",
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
    meta: { label: "유형" },
    header: "유형",
    enableSorting: false,
    accessorFn: (v) => v.kind,
    cell: ({ row: { original: v } }) => (v.kind === "fr" ? "FR" : "NFR"),
  },
  {
    id: "approval",
    size: 120,
    meta: { label: "승인" },
    header: "승인",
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
    meta: { label: "상위 REQ" },
    header: "상위 REQ",
    enableSorting: false,
    accessorFn: (v) => v.req,
    cell: ({ row: { original: v } }) => (
      <div className="flex flex-col items-start gap-0.5">
        <span className="font-mono text-[13px] whitespace-nowrap">{v.req ?? "-"}</span>
        {v.splitReq && split ? (
          split.allowed ? (
            <Link href={`/repos/${repoPath}/requirements/${encodeURIComponent(v.splitReq)}/split`} className="text-sm underline">
              FR/NFR 분리
            </Link>
          ) : (
            <SplitRefusal reason={split.reason} />
          )
        ) : null}
      </div>
    ),
  },
  {
    id: "tasks",
    size: 170,
    meta: { label: "Task" },
    header: "Task",
    sortUndefined: "last",
    sortDescFirst: false,
    accessorFn: (v) => traceMetric(v, "tasks"),
    sortFn: (a, b) => metricDiff(a.original, b.original, "tasks") || compareTraceId(a.original, b.original),
    cell: ({ row: { original: v } }) => <ProgressMeter value={v.tasks.done} max={v.tasks.total} label="Task 진행" />,
  },
  {
    id: "tests",
    size: 230,
    meta: { label: "테스트" },
    header: "테스트",
    sortUndefined: "last",
    sortDescFirst: false,
    accessorFn: (v) => traceMetric(v, "tests"),
    sortFn: (a, b) => metricDiff(a.original, b.original, "tests") || compareTraceId(a.original, b.original),
    cell: ({ row: { original: v } }) => {
      const f = failedLabel(v.tests.failed);
      return (
        <div className="flex flex-wrap items-center gap-2">
          <ProgressMeter value={v.tests.passed} max={v.tests.total} label="테스트 통과" />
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
    meta: { label: "배포" },
    header: "배포",
    enableSorting: false,
    accessorFn: (v) => v.releases.length,
    cell: ({ row: { original: v } }) => {
      if (v.releases.length === 0) return "-";
      const [r, ...rest] = v.releases;
      const t = r.tagState ? TAG_LABEL[r.tagState] : null;
      const full = v.releases.map((x) => [x.id, x.tag].filter(Boolean).join(" ")).join(", ");
      return (
        <div className="relative">
          <div title={full} aria-hidden className="flex items-center gap-2 overflow-hidden whitespace-nowrap">
            <span className="truncate">{r.id}</span>
            {r.tag ? <code className="shrink-0">{r.tag}</code> : null}
            {t ? (
              <StatusBadge tone={t.tone} icon={t.icon}>
                <MsgText msg={t.label} />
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
}: {
  views: TraceView[];
  repoPath: string;
  filter: TraceFilter;
  onFilterChange: (f: TraceFilter) => void;
  split?: Decision | null;
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "requirement", desc: false }]);

  const columns = useMemo(() => makeColumns(repoPath, split), [repoPath, split]);
  const shown = useMemo(() => filterTraces(views, filter), [views, filter]);
  const active = isFilterActive(filter);
  const reset = () => onFilterChange(EMPTY_FILTER);

  return (
    <section id="trace" aria-labelledby="trace-heading" className="flex scroll-mt-36 md:scroll-mt-24 flex-col gap-3">
      <h2 id="trace-heading" className="text-section font-semibold">
        추적표
      </h2>
      {views.length === 0 ? (
        <StateMessage as="h3" icon={SearchX} title="FR/NFR 문서가 없습니다" description="docs/requirements/ 아래에 FR 또는 NFR 문서를 추가하세요." />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="요구사항 검색"
              placeholder="ID·제목·경로 검색"
              value={filter.query}
              onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
              className="w-full sm:w-64"
            />
            <Select
              items={KIND_ITEMS}
              value={filter.kind}
              onValueChange={(v) => onFilterChange({ ...filter, kind: v as TraceFilter["kind"] })}
            >
              <SelectTrigger aria-label="유형">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KIND_ITEMS.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              items={APPROVAL_ITEMS}
              value={filter.approval}
              onValueChange={(v) => onFilterChange({ ...filter, approval: v as TraceFilter["approval"] })}
            >
              <SelectTrigger aria-label="승인">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {APPROVAL_ITEMS.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label="실패 테스트만"
                checked={filter.failedOnly}
                onCheckedChange={(c) => onFilterChange({ ...filter, failedOnly: c === true })}
              />
              실패 테스트만
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label="대체·폐기 포함"
                checked={filter.includeRetired}
                onCheckedChange={(c) => onFilterChange({ ...filter, includeRetired: c === true })}
              />
              대체·폐기 포함
            </label>
            <span role="status" className="ml-auto text-sm text-muted-foreground">
              {views.length}건 중 {shown.length}건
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
              title="조건에 맞는 요구사항이 없습니다"
              description="검색어나 필터를 바꿔 보세요."
              action={
                <Button type="button" variant="outline" onClick={reset}>
                  필터 초기화
                </Button>
              }
            />
          ) : (
            <DataGrid
              gridId="trace"
              label="추적표"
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
