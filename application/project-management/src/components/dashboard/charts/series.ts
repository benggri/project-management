import { STATUS_LABEL } from "@/components/dashboard/status-labels";
import type { Tone } from "@/components/shared/status-badge";

const TONE_COLOR: Record<Tone, { fill: string; stroke: string }> = {
  success: { fill: "var(--success)", stroke: "var(--success-foreground)" },
  warning: { fill: "var(--warning)", stroke: "var(--warning-foreground)" },
  danger: { fill: "var(--danger)", stroke: "var(--danger-foreground)" },
  info: { fill: "var(--chart-2)", stroke: "var(--chart-2)" },
  neutral: { fill: "var(--muted-foreground)", stroke: "var(--muted-foreground)" },
};

// 같은 톤의 두 번째 값은 불투명도 60%로 구분한다.
const DIMMED = new Set(["testing", "none"]);

export interface Series {
  key: string;
  label: string;
  fill: string;
  stroke: string;
  opacity: number;
}

export function seriesOf(key: string): Series {
  const status = STATUS_LABEL[key] ?? STATUS_LABEL.none;
  return { key, label: status.label, ...TONE_COLOR[status.tone], opacity: DIMMED.has(key) ? 0.6 : 1 };
}
