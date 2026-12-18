import { Suspense } from "react";
import { ActivitySection } from "@/components/dashboard/charts/activity-section";
import { ChartCardSkeleton } from "@/components/dashboard/charts/chart-card";
import { LayerBar } from "@/components/dashboard/charts/layer-bar";
import { StatusDonut } from "@/components/dashboard/charts/status-donut";
import type { ChartData, Count } from "@/lib/pm/charts";

const countOf = (counts: Count[], key: string) => counts.find((c) => c.key === key)?.count ?? 0;
const sum = (counts: Count[]) => counts.reduce((n, c) => n + c.count, 0);

export function ChartsSection({
  charts,
  owner,
  repo,
  branch,
}: {
  charts: ChartData;
  owner: string;
  repo: string;
  branch: string;
}) {
  const { requirementStatus: req, taskStatus: task, testStatus: test } = charts;
  return (
    <>
      <h2 id="charts-heading" className="text-section font-semibold">
        현황 차트
      </h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        <StatusDonut
          title="요구사항 승인 상태"
          counts={req}
          summary={`요구사항 ${sum(req)}건 중 승인 ${countOf(req, "approved")}건`}
        />
        <StatusDonut
          title="Task 상태"
          counts={task}
          summary={`Task ${sum(task)}건 중 완료 ${countOf(task, "done")}건`}
        />
        <StatusDonut
          title="테스트 결과"
          counts={test}
          summary={`테스트 ${sum(test)}건 중 통과 ${countOf(test, "passed")}건 · 실패 ${countOf(test, "failed")}건`}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <LayerBar data={charts.tasksByLayer} />
        <Suspense fallback={<ChartCardSkeleton />}>
          <ActivitySection owner={owner} repo={repo} branch={branch} />
        </Suspense>
      </div>
    </>
  );
}
