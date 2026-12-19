"use client";

import { useT } from "@/i18n/client";

export function ProgressMeter({
  value,
  max,
  label,
}: Readonly<{
  value: number;
  max: number;
  label: string;
}>) {
  const { t } = useT();
  if (max <= 0) {
    return <span className="text-sm text-muted-foreground">{t("shell.notApplicable")}</span>;
  }
  const percent = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className="flex items-center gap-2">
      <div
        role="meter"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        className="h-2 w-24 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-sm tabular-nums">
        {value}/{max}
      </span>
    </div>
  );
}
