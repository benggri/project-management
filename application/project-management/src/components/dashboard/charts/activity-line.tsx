"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartCard, SeriesLegend } from "@/components/dashboard/charts/chart-card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/shared/ui";
import type { ActivityResult } from "@/lib/pm/activity";

export function ActivityLine({ result }: { result: ActivityResult }) {
  if (result.kind === "error") {
    return <ChartCard title="문서 변경 추이" summary="" state="error" table={{ head: [], rows: [] }} />;
  }
  return (
    <ChartCard
      title="문서 변경 추이"
      summary={`최근 30일 docs/ 커밋 ${result.total}건`}
      note={result.truncated ? `최근 300건까지만 집계, ${result.from}부터 표시` : undefined}
      table={{ head: ["날짜", "커밋"], rows: result.points.map((p) => [p.date, p.count]) }}
      legend={
        <SeriesLegend
          items={[{ key: "commits", label: "커밋", fill: "var(--chart-1)", stroke: "var(--chart-1)", opacity: 1, dash: "", marker: "circle", value: result.total }]}
        />
      }
    >
      <ChartContainer config={{ count: { label: "커밋", color: "var(--chart-1)" } }} className="aspect-auto h-full w-full">
        <LineChart accessibilityLayer={false} data={result.points}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={24} tickFormatter={(d: string) => d.slice(5)} />
          <YAxis allowDecimals={false} width={28} tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Line dataKey="count" name="커밋" type="linear" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 2.5, fill: "var(--chart-1)" }} isAnimationActive={false} />
        </LineChart>
      </ChartContainer>
    </ChartCard>
  );
}
