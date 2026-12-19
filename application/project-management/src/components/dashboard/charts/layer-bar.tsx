"use client";

import { useT } from "@/i18n/client";
import { msg as makeMsg } from "@/i18n/types";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartCard, SeriesLegend } from "@/components/dashboard/charts/chart-card";
import { seriesOf } from "@/components/dashboard/charts/series";
import { LAYER_LABEL } from "@/components/dashboard/status-labels";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/shared/ui";

const TASK_ORDER = ["todo", "in-progress", "review", "testing", "done", "none"];

export function LayerBar({ data }: Readonly<{ data: { layer: string; counts: Record<string, number> }[] }>) {
  const { t, msg } = useT();
  const total = (key: string) => data.reduce((n, d) => n + (d.counts[key] ?? 0), 0);
  const series = TASK_ORDER.filter((k) => total(k) > 0).map((k) => ({ ...seriesOf(k), value: total(k) }));
  const rows = data.map((d) => ({
    layer: msg(LAYER_LABEL[d.layer] ?? d.layer),
    ...Object.fromEntries(series.map((s) => [s.key, d.counts[s.key] ?? 0])),
  }));
  const n = series.reduce((sum, s) => sum + s.value, 0);
  return (
    <ChartCard
      title={t("charts.layerTitle")}
      tip="chart-layer"
      summary={t("charts.layerSummary", { layers: makeMsg("charts.layerCount", { count: data.length }), count: n })}
      state={data.length === 0 ? "empty" : "ok"}
      table={{
        head: [t("charts.layerColumn"), ...series.map((s) => msg(s.label))],
        rows: rows.map((r) => [r.layer, ...series.map((s) => (r as Record<string, string | number>)[s.key])]),
      }}
      legend={<SeriesLegend items={series} />}
    >
      <ChartContainer config={{}} className="aspect-auto h-full w-full">
        <BarChart accessibilityLayer={false} data={rows}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="layer" tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} width={28} tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={msg(s.label)}
              stackId="task"
              fill={s.fill}
              fillOpacity={s.opacity}
              stroke={s.stroke}
              strokeWidth={1.5}
              strokeDasharray={s.dash || undefined}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
}
