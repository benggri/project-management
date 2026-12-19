import { msg, type Locale, type Msg } from "@/i18n/types";
import { HEADING_RE, RUN_HISTORY, headerLocale, splitCells } from "@/lib/pm/markers";
import { kstIso } from "@/lib/pm/okf-write";
import { can, type Decision, type PermissionContext } from "@/lib/pm/permissions";
import { STATUSES } from "@/lib/pm/okf";

export const MAX_MEMO = 500;
export const RUN_TABLE_PROBLEM: Msg = msg("pm.testRun.tableProblem");

const isSeparatorRow = (line: string): boolean =>
  line.startsWith("|") && line.includes("-") && !/[^ \t:|-]/.test(line.slice(1));

export const emptyRunTable = (locale: Locale = "ko"): string =>
  `${RUN_HISTORY[locale].heading}\n\n${RUN_HISTORY[locale].header}\n|---|---|---|---|\n`;

export function formatRunRow(r: {
  at: Date;
  login: string;
  passed: boolean;
  memo: string;
  locale?: Locale;
}): string | { error: Msg } {
  const memo = r.memo.trim().replace(/\r\n|\n|\r/g, " ");
  if ([...memo].length > MAX_MEMO) return { error: msg("pm.testRun.memoTooLong", { max: String(MAX_MEMO) }) };
  const at = kstIso(r.at).slice(0, 16).replace("T", " ");
  const cell = memo.replace(/[\\|]/g, String.raw`\$&`);
  const words = RUN_HISTORY[r.locale ?? "ko"];
  return `| ${at} | ${r.login} | ${r.passed ? words.pass : words.fail} | ${cell}${cell ? " " : ""}|`;
}

type Located = { lines: string[]; last: number; sep: number } | "none" | "broken";

function locate(body: string): Located {
  const lines = body.split(/(?<=\n)/);
  const bare = (i: number) => lines[i].replace(/\r?\n$/, "");
  const h = lines.findIndex((_, i) => HEADING_RE.test(bare(i)));
  if (h < 0) return "none";
  let i = h + 1;
  while (i < lines.length && bare(i).trim() === "") i++;
  if (i >= lines.length || !bare(i).startsWith("|")) return "broken";
  if (i + 1 >= lines.length || !isSeparatorRow(bare(i + 1).trim())) return "broken";
  if (headerLocale(splitCells(bare(i))) === null) return "broken";
  let last = i + 1;
  while (last + 1 < lines.length && bare(last + 1).startsWith("|")) last++;
  return { lines, last, sep: i + 1 };
}

// locale은 실행 이력이 아직 없을 때 새로 쓰는 표의 언어다.
export function appendRunRow(body: string, row: string, locale: Locale = "ko"): string | { error: Msg } {
  const loc = locate(body);
  if (loc === "broken") return { error: RUN_TABLE_PROBLEM };
  if (loc === "none") {
    const eol = body.includes("\r\n") ? "\r\n" : "\n";
    const section = (emptyRunTable(locale) + row + "\n").replace(/\n/g, eol);
    const head = body.trimEnd();
    return head ? head + eol + eol + section : section;
  }
  const { lines, last } = loc;
  const eol = lines[last].endsWith("\r\n") ? "\r\n" : "\n";
  const out = [...lines];
  if (!out[last].endsWith("\n")) out[last] += eol;
  out.splice(last + 1, 0, row + (last + 1 < lines.length || lines[last].endsWith("\n") ? eol : ""));
  return out.join("");
}

export function lastRunMemo(body: string): string | null {
  const loc = locate(body);
  if (loc === "none" || loc === "broken" || loc.last === loc.sep) return null;
  const line = loc.lines[loc.last].replace(/\r?\n$/, "");
  const c = splitCells(line);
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
