import { Suspense } from "react";
import { ActivitySection } from "@/components/dashboard/charts/activity-section";
import { ChartCardSkeleton } from "@/components/dashboard/charts/chart-card";
import { LayerBar } from "@/components/dashboard/charts/layer-bar";
import { StatusDonut } from "@/components/dashboard/charts/status-donut";
import { getT } from "@/i18n/server";
import type { ChartData, Count } from "@/lib/pm/charts";

const countOf = (counts: Count[], key: string) => counts.find((c) => c.key === key)?.count ?? 0;
const sum = (counts: Count[]) => counts.reduce((n, c) => n + c.count, 0);

export async function ChartsSection({
  charts,
  owner,
  repo,
  branch,
}: Readonly<{
  charts: ChartData;
  owner: string;
  repo: string;
  branch: string;
}>) {
  const { t } = await getT();
  const { requirementStatus: req, taskStatus: task, testStatus: test } = charts;
  return (
    <>
      <h2 id="charts-heading" className="text-section font-semibold">
        {t("charts.heading")}
      </h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        <StatusDonut
          title={t("charts.requirementStatus")}
          counts={req}
          summary={t("charts.requirementSummary", { count: sum(req), approved: countOf(req, "approved") })}
        />
        <StatusDonut
          title={t("charts.taskStatus")}
          counts={task}
          summary={t("charts.taskSummary", { count: sum(task), done: countOf(task, "done") })}
        />
        <StatusDonut
          title={t("charts.testResult")}
          counts={test}
          summary={
            t(
              "charts.testSummary",
              { count: sum(test), passed: countOf(test, "passed"), failed: countOf(test, "failed") },
            )
          }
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
