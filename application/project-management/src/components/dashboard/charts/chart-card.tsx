"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ChartColumn, TriangleAlert } from "lucide-react";
import { StateMessage } from "@/components/shared/state-message";
import { Button, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/shared/ui";
import { cn } from "@/lib/utils";
import type { Series } from "@/components/dashboard/charts/series";

export interface ChartTable {
  head: string[];
  rows: (string | number)[][];
}

const subscribe = () => () => {};

// 서버·첫 클라이언트 렌더는 같은 자리표시자를 그리고, 마운트 뒤에만 Recharts를 그린다.
export function ChartFrame({ summary, children, size = "md" }: { summary: string; children: ReactNode; size?: "sm" | "md" }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <div role="img" aria-label={summary} className={cn("w-full overflow-hidden", size === "sm" ? "h-40" : "h-56")}>
      {mounted ? children : <Skeleton className="size-full" />}
    </div>
  );
}

export function SeriesLegend({ items }: { items: (Series & { value: number })[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {items.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-3 rounded-sm border"
            style={{ backgroundColor: s.fill, borderColor: s.stroke, opacity: s.opacity }}
          />
          <span>{s.label}</span>
          <span className="font-medium tabular-nums">{s.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function ChartCardSkeleton({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-5 w-48" />
      <Skeleton className={cn("w-full", size === "sm" ? "h-40" : "h-56")} />
      <Skeleton className="h-8 w-24" />
    </div>
  );
}

export function ChartCard({
  title,
  summary,
  table,
  children,
  state = "ok",
  note,
  legend,
  size,
}: {
  title: string;
  summary: string;
  table: ChartTable;
  children?: ReactNode;
  state?: "ok" | "empty" | "error";
  note?: string;
  legend?: ReactNode;
  size?: "sm" | "md";
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <div data-testid="chart-card" className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {state === "ok" ? (
        <>
          <p className="text-sm text-muted-foreground">{summary}</p>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
          <ChartFrame summary={summary} size={size}>{children}</ChartFrame>
          {legend}
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            aria-expanded={showTable}
            onClick={() => setShowTable((v) => !v)}
          >
            표로 보기
          </Button>
          {showTable && (
            <Table aria-label={`${title} 표`}>
              <TableHeader>
                <TableRow>
                  {table.head.map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((row, i) => (
                  <TableRow key={i}>
                    {row.map((cell, j) => (
                      <TableCell key={j}>{cell}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </>
      ) : state === "empty" ? (
        <StateMessage icon={ChartColumn} title="표시할 데이터가 없습니다" description="해당하는 문서가 아직 없습니다." />
      ) : (
        <StateMessage
          icon={TriangleAlert}
          tone="danger"
          title="변경 추이를 불러오지 못했습니다"
          description="잠시 후 다시 시도하세요. 나머지 대시보드는 정상입니다."
        />
      )}
    </div>
  );
}
