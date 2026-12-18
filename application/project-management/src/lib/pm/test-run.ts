import { msg, type Msg } from "@/i18n/types";
import { kstIso } from "@/lib/pm/okf-write";
import { can, type Decision, type PermissionContext } from "@/lib/pm/permissions";
import { STATUSES } from "@/lib/pm/okf";

export const RUN_HEADING = "## 실행 이력";
export const MAX_MEMO = 500;
export const RUN_TABLE_PROBLEM: Msg = msg("pm.testRun.tableProblem");

const HEADER = ["일시", "실행자", "결과", "메모"];
const HEADING_RE = /^##[ \t]+실행 이력[ \t]*$/;
const SEPARATOR_RE = /^\|[ \t:|-]*-[ \t:|-]*$/;

export const emptyRunTable = (): string => `${RUN_HEADING}\n\n| 일시 | 실행자 | 결과 | 메모 |\n|---|---|---|---|\n`;

export function formatRunRow(r: { at: Date; login: string; passed: boolean; memo: string }): string | { error: Msg } {
  const memo = r.memo.trim().replace(/\r\n|\n|\r/g, " ");
  if ([...memo].length > MAX_MEMO) return { error: msg("pm.testRun.memoTooLong", { max: MAX_MEMO }) };
  const at = kstIso(r.at).slice(0, 16).replace("T", " ");
  const cell = memo.replace(/[\\|]/g, "\\$&");
  return `| ${at} | ${r.login} | ${r.passed ? "통과" : "실패"} | ${cell}${cell ? " " : ""}|`;
}

const cells = (line: string): string[] => {
  const t = line.trim();
  const inner = t.slice(1, t.endsWith("|") && !t.endsWith("\\|") ? -1 : undefined);
  return inner.split(/(?<!\\)\|/).map((c) => c.trim());
};

type Located = { lines: string[]; last: number; sep: number } | "none" | "broken";

function locate(body: string): Located {
  const lines = body.split(/(?<=\n)/);
  const bare = (i: number) => lines[i].replace(/\r?\n$/, "");
  const h = lines.findIndex((_, i) => HEADING_RE.test(bare(i)));
  if (h < 0) return "none";
  let i = h + 1;
  while (i < lines.length && bare(i).trim() === "") i++;
  if (i >= lines.length || !bare(i).startsWith("|")) return "broken";
  if (i + 1 >= lines.length || !SEPARATOR_RE.test(bare(i + 1).trim())) return "broken";
  if (cells(bare(i)).join("|") !== HEADER.join("|")) return "broken";
  let last = i + 1;
  while (last + 1 < lines.length && bare(last + 1).startsWith("|")) last++;
  return { lines, last, sep: i + 1 };
}

export function appendRunRow(body: string, row: string): string | { error: Msg } {
  const loc = locate(body);
  if (loc === "broken") return { error: RUN_TABLE_PROBLEM };
  if (loc === "none") {
    const eol = body.includes("\r\n") ? "\r\n" : "\n";
    const section = (emptyRunTable() + row + "\n").replace(/\n/g, eol);
    const head = body.replace(/\s+$/, "");
    return head ? head + eol + eol + section : section;
  }
  const { lines, last } = loc;
  const eol = /\r\n$/.test(lines[last]) ? "\r\n" : "\n";
  const out = [...lines];
  if (!/\n$/.test(out[last])) out[last] += eol;
  out.splice(last + 1, 0, row + (last + 1 < lines.length || /\n$/.test(lines[last]) ? eol : ""));
  return out.join("");
}

export function lastRunMemo(body: string): string | null {
  const loc = locate(body);
  if (loc === "none" || loc === "broken" || loc.last === loc.sep) return null;
  const line = loc.lines[loc.last].replace(/\r?\n$/, "");
  const c = cells(line);
  if (c.length !== 4) return null;
  return c[3].replace(/\\([\\|])/g, "$1");
}

export function testStatusDecision(ctx: PermissionContext, from: string | null, to: string): Decision {
  const perm = can("test.write", ctx);
  if (!perm.allowed) return perm;
  if (!STATUSES.test.includes(to)) return { allowed: false, reason: msg("pm.transition.unknownStatus") };
  if (from === to) return { allowed: false, reason: msg("pm.transition.sameStatus") };
  const manual = (s: string | null) => s === null || s === "draft" || s === "ready";
  if (!manual(from) || !manual(to)) return { allowed: false, reason: msg("pm.testRun.cannotChangeFrom") };
  return { allowed: true, via: "user" };
}
