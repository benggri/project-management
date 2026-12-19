"use client";

import { useT } from "@/i18n/client";
import type { HelpTipId } from "@/lib/help/sections";
import { MsgText } from "@/i18n/msg-text";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ChartColumn, TriangleAlert } from "lucide-react";
import { HelpTip } from "@/components/help/help-tip";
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
export function ChartFrame({ summary, children, size = "md" }: Readonly<{
  summary: string;
  children: ReactNode;
  size?: "sm" | "md";
}>) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <div role="img" aria-label={summary} className={cn("w-full overflow-hidden", size === "sm" ? "h-40" : "h-56")}>
      {mounted ? children : <Skeleton className="size-full" />}
    </div>
  );
}

const MARKER_PATH: Record<Series["marker"], string> = {
  circle: "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 0 0 0-11Z",
  square: "M3 3h10v10H3Z",
  triangle: "M8 2.5 14 13.5H2Z",
  diamond: "M8 1.5 14.5 8 8 14.5 1.5 8Z",
  cross: "M6 2h4v4h4v4h-4v4H6v-4H2V6h4Z",
  bar: "M2 5h12v6H2Z",
};

function MarkerSwatch({ series: s }: Readonly<{ series: Series }>) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0" data-marker={s.marker}>
      <path
        d={MARKER_PATH[s.marker]}
        fill={s.fill}
        fillOpacity={s.opacity}
        stroke="var(--foreground)"
        strokeWidth={1.5}
        strokeDasharray={s.dash || undefined}
      />
    </svg>
  );
}

export function SeriesLegend({ items }: Readonly<{ items: (Series & { value: number })[] }>) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {items.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <MarkerSwatch series={s} />
          <span>
            <MsgText msg={s.label} />
          </span>
          <span className="font-medium tabular-nums">{s.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function ChartCardSkeleton({ size = "md" }: Readonly<{ size?: "sm" | "md" }>) {
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-5 w-48" />
      <Skeleton className={cn("w-full", size === "sm" ? "h-40" : "h-56")} />
      <Skeleton className="h-8 w-24" />
    </div>
  );
}

function ChartStateMessage({ state }: Readonly<{ state: "empty" | "error" }>) {
  const { t } = useT();
  if (state === "empty") {
    return (
      <StateMessage
        icon={ChartColumn}
        title={t("charts.emptyTitle")}
        description={t("charts.emptyDescription")}
      />
    );
  }
  return (
    <StateMessage
      icon={TriangleAlert}
      tone="danger"
      title={t("charts.errorTitle")}
      description={t("charts.errorDescription")}
    />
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
  tip,
}: Readonly<{
  title: string;
  summary: string;
  table: ChartTable;
  children?: ReactNode;
  state?: "ok" | "empty" | "error";
  note?: string;
  legend?: ReactNode;
  size?: "sm" | "md";
  tip?: HelpTipId;
}>) {
  const { t } = useT();
  const [showTable, setShowTable] = useState(false);
  return (
    <div data-testid="chart-card" className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {tip ? <HelpTip tip={tip} /> : null}
      </div>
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
            {t("charts.showTable")}
          </Button>
          {showTable && (
            <Table aria-label={t("charts.tableLabel", { title })}>
              <TableHeader>
                <TableRow>
                  {table.head.map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((row, i) => (
                  <TableRow key={`${i}:${row.join("|")}`}>
                    {row.map((cell, j) => (
                      <TableCell key={table.head[j]}>{cell}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </>
      ) : (
        <ChartStateMessage state={state} />
      )}
    </div>
  );
}
