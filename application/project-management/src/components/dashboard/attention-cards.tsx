"use client";

import { CircleX, Clock, TriangleAlert, type LucideIcon } from "lucide-react";
import { HelpTip } from "@/components/help/help-tip";
import { toneClasses, type Tone } from "@/components/shared/status-badge";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { Attention, TraceFilter } from "@/lib/pm/view";

function AttentionCard({
  icon: Icon,
  label,
  value,
  tone,
  onClick,
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  tone: Tone;
  onClick?: () => void;
  href?: string;
}) {
  const content = (
    <>
      <span className={cn("rounded-full p-2", toneClasses[value === 0 ? "neutral" : tone])}>
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="text-sm">{label}</span>
      <span className="ml-auto font-mono text-lg font-semibold tabular-nums">{value}</span>
    </>
  );
  const cls = cn(
    "flex items-center gap-3 rounded-xl border bg-card p-4 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
    value === 0 && "text-muted-foreground",
  );
  return href ? (
    <a href={href} className={cls}>
      {content}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {content}
    </button>
  );
}

export function AttentionCards({ attention, onApply }: Readonly<{
  attention: Attention;
  onApply: (patch: Partial<TraceFilter>) => void;
}>) {
  const { t } = useT();
  return (
    <div className="flex items-start gap-6">
      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-3">
        <AttentionCard
          icon={Clock}
          label={t("dashboard.attention.pendingApproval")}
          value={attention.pendingApproval}
          tone="warning"
          onClick={() => onApply({ approval: "pending" })}
        />
        <AttentionCard
          icon={CircleX}
          label={t("dashboard.attention.failedTests")}
          value={attention.failedTests}
          tone="danger"
          onClick={() => onApply({ failedOnly: true })}
        />
        <AttentionCard
          icon={TriangleAlert}
          label={t("dashboard.attention.warnings")}
          value={attention.warnings}
          tone="warning"
          href="#warnings"
        />
      </div>
      <HelpTip tip="attention" />
    </div>
  );
}
