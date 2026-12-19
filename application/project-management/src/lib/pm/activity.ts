import { compareStrings } from "@/lib/strings";
import { VcsAuthError, type RepoRef, type VcsClient } from "@/lib/vcs/types";

export interface ActivityPoint {
  date: string;
  count: number;
}

export type ActivityResult =
  | { kind: "ok"; points: ActivityPoint[]; total: number; truncated: boolean; from: string }
  | { kind: "error" };

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const WINDOW_DAYS = 30;

const kstDate = (ms: number) => new Date(ms + KST).toISOString().slice(0, 10);
// KST 자정(UTC 기준 ms)
const kstMidnight = (ms: number) => Math.floor((ms + KST) / DAY) * DAY - KST;

export function activitySince(now: Date): Date {
  return new Date(kstMidnight(now.getTime()) - (WINDOW_DAYS - 1) * DAY);
}

export function buildActivity(
  dates: string[],
  now: Date,
  truncated: boolean,
): Extract<ActivityResult, { kind: "ok" }> {
  const windowStart = kstDate(activitySince(now).getTime());
  const today = kstDate(now.getTime());
  const days = dates
    .map((d) => kstDate(Date.parse(d)))
    .filter((d) => d >= windowStart && d <= today)
    .sort(compareStrings);
  // 잘렸다면 받은 가장 오래된 커밋 이전은 알 수 없으므로 그 날부터만 그린다.
  const from = truncated && days.length > 0 ? days[0] : windowStart;
  const counts = new Map<string, number>();
  for (const d of days) counts.set(d, (counts.get(d) ?? 0) + 1);
  const points: ActivityPoint[] = [];
  for (let ms = Date.parse(`${from}T00:00:00Z`); ; ms += DAY) {
    const date = new Date(ms).toISOString().slice(0, 10);
    if (date > today) break;
    points.push({ date, count: counts.get(date) ?? 0 });
  }
  return { kind: "ok", points, total: points.reduce((n, p) => n + p.count, 0), truncated, from };
}

export async function loadActivity(
  vcs: VcsClient,
  ref: RepoRef,
  branch: string,
  now: Date = new Date(),
): Promise<ActivityResult> {
  try {
    const { dates, truncated } = await vcs.listCommitDates(ref, branch, "docs", activitySince(now));
    return buildActivity(dates, now, truncated);
  } catch (e) {
    if (e instanceof VcsAuthError) throw e;
    return { kind: "error" };
  }
}
