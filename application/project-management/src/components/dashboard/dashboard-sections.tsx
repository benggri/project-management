"use client";

import { useState, type ReactNode } from "react";
import { AttentionCards } from "@/components/dashboard/attention-cards";
import { SectionNav } from "@/components/dashboard/section-nav";
import { TraceExplorer } from "@/components/dashboard/trace-explorer";
import type { Decision } from "@/lib/pm/permissions";
import { EMPTY_FILTER, type Attention, type TraceFilter, type TraceView } from "@/lib/pm/view";

export function DashboardSections({
  views,
  repoPath,
  attention,
  workCount,
  memberCount,
  charts,
  work,
  split,
  breakdown,
}: {
  views: TraceView[];
  repoPath: string;
  attention: Attention;
  workCount: number;
  memberCount: number | null;
  charts: ReactNode;
  work: ReactNode;
  split?: Decision | null;
  breakdown?: Decision | null;
}) {
  const [filter, setFilter] = useState<TraceFilter>(EMPTY_FILTER);
  const apply = (patch: Partial<TraceFilter>) => {
    setFilter({ ...EMPTY_FILTER, ...patch });
    document.getElementById("trace")?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <AttentionCards attention={attention} onApply={apply} />
      <SectionNav work={workCount} warnings={attention.warnings} members={memberCount} />
      <section id="charts" aria-labelledby="charts-heading" className="flex scroll-mt-14 flex-col gap-3">
        {charts}
      </section>
      <TraceExplorer views={views} repoPath={repoPath} filter={filter} onFilterChange={setFilter} split={split} breakdown={breakdown} />
      <section id="work" aria-labelledby="work-heading" className="flex scroll-mt-14 flex-col gap-3">
        {work}
      </section>
    </>
  );
}
