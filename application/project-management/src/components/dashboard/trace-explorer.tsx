"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, CircleX, Clock, SearchX, TriangleAlert, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { SectionNav } from "@/components/dashboard/section-nav";
import { APPROVAL_LABEL, TAG_LABEL, failedLabel } from "@/components/dashboard/status-labels";
import { ProgressMeter } from "@/components/shared/progress-meter";
import { StateMessage } from "@/components/shared/state-message";
import { StatusBadge, toneClasses, type Tone } from "@/components/shared/status-badge";
import {
  Button,
  Checkbox,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui";
import { cn } from "@/lib/utils";
import {
  EMPTY_FILTER,
  filterTraces,
  isFilterActive,
  sortTraces,
  type Attention,
  type SortDir,
  type SortKey,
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

function AttentionCard({
  icon: Icon,
  label,
  value,
  tone,
  onClick,
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  tone: Tone;
  onClick?: () => void;
  href?: string;
}) {
  const content = (
    <>
      <span className={cn("rounded-full p-2", toneClasses[value === 0 ? "neutral" : tone])}>
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="text-sm">{label}</span>
      <span className="ml-auto text-lg font-semibold tabular-nums">{value}</span>
    </>
  );
  const cls = cn(
    "flex items-center gap-3 rounded-lg border p-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
    value === 0 && "text-muted-foreground",
  );
  return href ? (
    <a href={href} className={cls}>
      {content}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {content}
    </button>
  );
}

function SortHead({
  label,
  sortKey,
  active,
  dir,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  active: SortKey;
  dir: SortDir;
  onSort: (k: SortKey) => void;
}) {
  const on = active === sortKey;
  const Icon = !on ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead aria-sort={!on ? "none" : dir === "asc" ? "ascending" : "descending"}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1 rounded outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {label}
        <Icon className="size-3.5" aria-hidden />
      </button>
    </TableHead>
  );
}

export function TraceExplorer({
  views,
  attention,
  memberCount,
}: {
  views: TraceView[];
  attention: Attention;
  memberCount: number | null;
}) {
  const [filter, setFilter] = useState<TraceFilter>(EMPTY_FILTER);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "id", dir: "asc" });

  const shown = useMemo(() => sortTraces(filterTraces(views, filter), sort.key, sort.dir), [views, filter, sort]);
  const active = isFilterActive(filter);
  const reset = () => setFilter(EMPTY_FILTER);
  const apply = (patch: Partial<TraceFilter>) => {
    setFilter({ ...EMPTY_FILTER, ...patch });
    document.getElementById("trace")?.scrollIntoView({ block: "start" });
  };
  const onSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <AttentionCard icon={Clock} label="승인 대기" value={attention.pendingApproval} tone="warning" onClick={() => apply({ approval: "pending" })} />
        <AttentionCard icon={CircleX} label="실패 테스트" value={attention.failedTests} tone="danger" onClick={() => apply({ failedOnly: true })} />
        <AttentionCard icon={TriangleAlert} label="경고" value={attention.warnings} tone="warning" href="#warnings" />
      </div>

      <SectionNav warnings={attention.warnings} members={memberCount} />

      <section id="trace" aria-labelledby="trace-heading" className="flex scroll-mt-14 flex-col gap-3">
        <h2 id="trace-heading" className="text-lg font-semibold">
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
                onChange={(e) => setFilter({ ...filter, query: e.target.value })}
                className="w-full sm:w-64"
              />
              <Select
                items={KIND_ITEMS}
                value={filter.kind}
                onValueChange={(v) => setFilter({ ...filter, kind: v as TraceFilter["kind"] })}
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
                onValueChange={(v) => setFilter({ ...filter, approval: v as TraceFilter["approval"] })}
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
                <Checkbox aria-label="실패 테스트만" checked={filter.failedOnly} onCheckedChange={(c) => setFilter({ ...filter, failedOnly: c === true })} />
                실패 테스트만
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
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <SortHead label="요구사항" sortKey="id" active={sort.key} dir={sort.dir} onSort={onSort} />
                      <TableHead>유형</TableHead>
                      <TableHead>승인</TableHead>
                      <TableHead>상위 REQ</TableHead>
                      <SortHead label="Task" sortKey="tasks" active={sort.key} dir={sort.dir} onSort={onSort} />
                      <SortHead label="테스트" sortKey="tests" active={sort.key} dir={sort.dir} onSort={onSort} />
                      <TableHead>배포</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((v) => {
                      const a = APPROVAL_LABEL[v.approved ? "approved" : "pending"];
                      const f = failedLabel(v.tests.failed);
                      return (
                        <TableRow key={v.key}>
                          <TableCell className="whitespace-normal">
                            {v.id || v.title ? (
                              <>
                                <span className="font-semibold">{v.id}</span> {v.title}
                              </>
                            ) : (
                              v.path
                            )}
                          </TableCell>
                          <TableCell>{v.kind === "fr" ? "FR" : "NFR"}</TableCell>
                          <TableCell>
                            <StatusBadge tone={a.tone} icon={a.icon}>
                              {a.label}
                            </StatusBadge>
                          </TableCell>
                          <TableCell>{v.req ?? "-"}</TableCell>
                          <TableCell>
                            <ProgressMeter value={v.tasks.done} max={v.tasks.total} label="Task 진행" />
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-2">
                              <ProgressMeter value={v.tests.passed} max={v.tests.total} label="테스트 통과" />
                              {v.tests.failed > 0 ? (
                                <StatusBadge tone={f.tone} icon={f.icon}>
                                  {f.label}
                                </StatusBadge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            {v.releases.length
                              ? v.releases.map((r, i) => {
                                  const t = r.tagState ? TAG_LABEL[r.tagState] : null;
                                  return (
                                    <div key={`${r.id}:${i}`} className="flex flex-wrap items-center gap-2">
                                      <span>{r.id}</span>
                                      {r.tag ? <code>{r.tag}</code> : null}
                                      {t ? (
                                        <StatusBadge tone={t.tone} icon={t.icon}>
                                          {t.label}
                                        </StatusBadge>
                                      ) : null}
                                    </div>
                                  );
                                })
                              : "-"}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
