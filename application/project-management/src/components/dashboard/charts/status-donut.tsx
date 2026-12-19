"use client";

import { useT } from "@/i18n/client";
import { Pie, PieChart } from "recharts";
import { ChartCard, SeriesLegend } from "@/components/dashboard/charts/chart-card";
import { seriesOf } from "@/components/dashboard/charts/series";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/shared/ui";

export function StatusDonut({
  title,
  counts,
  summary,
}: Readonly<{
  title: string;
  counts: { key: string; count: number }[];
  summary: string;
}>) {
  const { t, msg } = useT();
  const items = counts.filter((c) => c.count > 0).map((c) => ({ ...seriesOf(c.key), value: c.count }));
  // recharts는 name을 그대로 그리므로 Msg가 아닌 번역된 문자열을 넘긴다.
  const pieData = items.map((s) => ({
    ...s,
    label: msg(s.label),
    fillOpacity: s.opacity,
    strokeDasharray: s.dash || undefined,
  }));
  return (
    <ChartCard
      title={title}
      tip="chart-status"
      summary={summary}
      size="sm"
      state={items.length === 0 ? "empty" : "ok"}
      table={{ head: [t("charts.statusColumn"), t("charts.countColumn")], rows: items.map((s) => [msg(s.label), s.value]) }}
      legend={<SeriesLegend items={items} />}
    >
      <ChartContainer config={{}} className="aspect-auto h-full w-full">
        <PieChart accessibilityLayer={false}>
          <ChartTooltip content={<ChartTooltipContent hideLabel />} />
          <Pie data={pieData} dataKey="value" nameKey="label" innerRadius="55%" outerRadius="85%" strokeWidth={1.5} isAnimationActive={false} />
        </PieChart>
      </ChartContainer>
    </ChartCard>
  );
}
