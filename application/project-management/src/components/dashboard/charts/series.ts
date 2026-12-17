import { STATUS_LABEL, statusLabel } from "@/components/dashboard/status-labels";
import type { Tone } from "@/components/shared/status-badge";

const TONE_COLOR: Record<Tone, { fill: string }> = {
  success: { fill: "var(--success-strong)" },
  warning: { fill: "var(--warning-strong)" },
  danger: { fill: "var(--danger-strong)" },
  info: { fill: "var(--chart-2)" },
  neutral: { fill: "var(--muted-foreground)" },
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
  const status = statusLabel(key) ?? STATUS_LABEL.none;
  const { fill } = TONE_COLOR[status.tone];
  const dimmed = DIMMED.has(key);
  // 60% 불투명도만으로는 3:1 대비가 안 되므로 흐린 계열은 원색 윤곽선을 더한다. 나머지는 카드색 구분선.
  return { key, label: status.label, fill, stroke: dimmed ? fill : "var(--card)", opacity: dimmed ? 0.6 : 1 };
}
