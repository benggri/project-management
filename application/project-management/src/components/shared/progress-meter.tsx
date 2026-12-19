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
  return (
    <div className="flex items-center gap-2">
      <meter
        aria-label={label}
        value={value}
        min={0}
        max={max}
        className="h-2 w-24 appearance-none overflow-hidden rounded-full bg-muted [&::-moz-meter-bar]:bg-primary [&::-webkit-meter-bar]:h-2 [&::-webkit-meter-bar]:border-0 [&::-webkit-meter-bar]:bg-muted [&::-webkit-meter-even-less-good-value]:bg-primary [&::-webkit-meter-optimum-value]:bg-primary [&::-webkit-meter-suboptimum-value]:bg-primary"
      />
      <span className="text-sm tabular-nums">
        {value}/{max}
      </span>
    </div>
  );
}
