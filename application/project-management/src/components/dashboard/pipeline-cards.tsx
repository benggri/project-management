"use client";

import { HelpTip } from "@/components/help/help-tip";
import { useT } from "@/i18n/client";
import type { Summary } from "@/lib/pm/graph";
import { cn } from "@/lib/utils";

export function hasProgress(value: string): boolean {
  return /[1-9]/.test(value.replace(/\/\s*\d+/g, ""));
}

export function PipelineCards({ summary: s }: Readonly<{ summary: Summary }>) {
  const { t } = useT();
  const cards = [
    {
      label: t("entity.requirement"),
      value: `${s.req}`,
      note: [
        t("dashboard.pipeline.reqNote"),
        ...(s.reqDraft > 0 ? [t("dashboard.pipeline.reqDraft", { count: s.reqDraft })] : []),
        ...(s.reqRejected > 0 ? [t("dashboard.pipeline.reqRejected", { count: s.reqRejected })] : []),
      ].join(" · "),
    },
    {
      label: t("dashboard.pipeline.requirements"),
      value: `${t("entity.functional-requirement")} ${s.fr} · ${t("entity.non-functional-requirement")} ${s.nfr}`,
      note: t("dashboard.pipeline.requirementsNote"),
    },
    { label: t("status.approved"), value: `${s.approved}/${s.fr + s.nfr}`, note: t("dashboard.pipeline.approvedNote") },
    { label: t("entity.task"), value: `${s.tasks}`, note: t("dashboard.pipeline.tasksNote") },
    {
      label: t("entity.test"),
      filled: s.testsTotal > 0,
      value:
        s.testsTotal === 0
          ? t("shell.notApplicable")
          : t("dashboard.pipeline.testsValue", { passed: s.testsPassed, total: s.testsTotal }),
      note: t("dashboard.pipeline.testsNote"),
    },
    { label: t("dashboard.pipeline.released"), value: `${s.released}`, note: t("dashboard.pipeline.releasedNote") },
  ];
  return (
    <div className="flex items-start gap-6">
      <ol
        aria-label={t("dashboard.pipeline.label")}
        className="relative grid min-w-0 flex-1 auto-cols-[7rem] grid-flow-col gap-0 overflow-x-auto sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-[repeat(6,minmax(7rem,1fr))]"
      >
        {cards.map((c, i) => (
          <li key={c.label} className="relative flex min-w-28 flex-col gap-1 pt-6 pr-3">
            <span
              aria-hidden
              className={cn(
                "absolute top-1.5 left-0 size-2.5 rounded-full border-2 border-primary",
                ("filled" in c ? c.filled : hasProgress(c.value)) && "bg-primary",
              )}
            />
            {i < cards.length - 1 ? (
              <span aria-hidden className="absolute top-2.5 right-0 left-3 h-0.5 bg-border" />
            ) : null}
            <span className="text-xs text-muted-foreground">{c.label}</span>
            <span className="text-xl font-semibold tabular-nums">{c.value}</span>
            <span className="text-xs text-muted-foreground">{c.note}</span>
          </li>
        ))}
      </ol>
      <HelpTip tip="pipeline" />
    </div>
  );
}
