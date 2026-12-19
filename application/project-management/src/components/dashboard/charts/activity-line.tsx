"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartCard, SeriesLegend } from "@/components/dashboard/charts/chart-card";
import { useT } from "@/i18n/client";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/shared/ui";
import type { ActivityResult } from "@/lib/pm/activity";

export function ActivityLine({ result }: Readonly<{ result: ActivityResult }>) {
  const { t } = useT();
  if (result.kind === "error") {
    return (
      <ChartCard
        title={t("charts.activityTitle")}
        tip="chart-activity"
        summary=""
        state="error"
        table={{ head: [], rows: [] }}
      />
    );
  }
  return (
    <ChartCard
      title={t("charts.activityTitle")}
      tip="chart-activity"
      summary={t("charts.activitySummary", { count: result.total })}
      note={result.truncated ? t("charts.activityNote", { from: result.from }) : undefined}
      table={{
        head: [t("charts.dateColumn"), t("charts.commitColumn")],
        rows: result.points.map((p) => [p.date, p.count]),
      }}
      legend={
        <SeriesLegend
          items={[
            {
              key: "commits",
              label: t("charts.commitColumn"),
              fill: "var(--chart-1)",
              stroke: "var(--chart-1)",
              opacity: 1,
              dash: "",
              marker: "circle",
              value: result.total,
            },
          ]}
        />
      }
    >
      <ChartContainer
        config={{ count: { label: t("charts.commitColumn"), color: "var(--chart-1)" } }}
        className="aspect-auto h-full w-full"
      >
        <LineChart accessibilityLayer={false} data={result.points}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={24} tickFormatter={(d: string) => d.slice(5)} />
          <YAxis allowDecimals={false} width={28} tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Line
            dataKey="count"
            name={t("charts.commitColumn")}
            type="linear"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={{ r: 2.5, fill: "var(--chart-1)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </ChartCard>
  );
}
