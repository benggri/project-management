import { STATUS_LABEL, statusLabel } from "@/components/dashboard/status-labels";
import type { Msg } from "@/i18n/types";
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

export type Marker = "circle" | "square" | "triangle" | "diamond" | "cross" | "bar";

// 색 말고 모양·윤곽선 점선으로도 계열을 구분한다. 같은 묶음(문서·Task·릴리스 등) 안에서 겹치지 않게 짝을 맞췄다.
const ENCODINGS: { dash: string; marker: Marker }[] = [
  { dash: "", marker: "circle" },
  { dash: "5 3", marker: "square" },
  { dash: "2 2", marker: "triangle" },
  { dash: "8 3 2 3", marker: "diamond" },
  { dash: "1 3", marker: "cross" },
  { dash: "10 4", marker: "bar" },
];

const ENCODING_INDEX: Record<string, number> = {
  draft: 0, "in-review": 1, approved: 2, "changes-requested": 3,
  todo: 0, "in-progress": 1, review: 2, testing: 3, done: 4, none: 5,
  open: 0, closed: 1,
  ready: 2, passed: 3, failed: 4,
  accepted: 0, rejected: 1,
  planned: 2, released: 3,
};

// 모르는 키는 none과 같은 모양이 되므로, 새 상태를 추가하면 ENCODING_INDEX에도 넣는다(테스트가 확인한다).
export const encodingOf = (key: string) => ENCODINGS[Object.hasOwn(ENCODING_INDEX, key) ? ENCODING_INDEX[key] : 5];
export const hasEncoding = (key: string) => Object.hasOwn(ENCODING_INDEX, key);

export interface Series {
  key: string;
  label: Msg | string;
  fill: string;
  stroke: string;
  opacity: number;
  dash: string;
  marker: Marker;
}

export function seriesOf(key: string): Series {
  const status = statusLabel(key) ?? STATUS_LABEL.none;
  const { fill } = TONE_COLOR[status.tone];
  const dimmed = DIMMED.has(key);
  // 윤곽선은 전경색 점선으로 그려 색을 못 보는 사용자도 계열을 구분하고, 흐린 계열도 3:1 대비를 얻는다.
  return { key, label: status.label, fill, stroke: "var(--foreground)", opacity: dimmed ? 0.6 : 1, ...encodingOf(key) };
}
