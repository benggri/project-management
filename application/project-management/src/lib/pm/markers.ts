import { stripTrailing } from "@/lib/strings";
import type { Locale } from "@/i18n/types";

// 다른 문서·PR을 읽는 쪽이 문자열 그대로 알아봐야 하는 표식. 번역 사전이 아니라 두 언어를 함께 다루므로 한글을 허용한다.
export const RUN_HISTORY: Record<Locale, { heading: string; header: string; pass: string; fail: string }> = {
  ko: { heading: "## 실행 이력", header: "| 일시 | 실행자 | 결과 | 메모 |", pass: "통과", fail: "실패" },
  en: { heading: "## Run history", header: "| Date | Run by | Result | Note |", pass: "Pass", fail: "Fail" },
};

// 되살리기 PR 제목(content.restorePr)의 두 언어 표식. 제목 번역을 바꾸면 함께 고친다.
export const RESTORE_TITLE_RE = /^\[[^\]]+\] (?:되살리기|Restore)$/;

export const LOCALES_IN_ORDER: readonly Locale[] = ["ko", "en"];

export const HEADING_RE = /^##[ \t]+(?:실행 이력|Run history)[ \t]*$/;

export const headerCells = (locale: Locale): string[] =>
  RUN_HISTORY[locale].header
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim());

export const splitCells = (line: string): string[] => {
  const t = line.trim();
  const inner = t.slice(1, t.endsWith("|") && !t.endsWith(String.raw`\|`) ? -1 : undefined);
  return inner.split(/(?<!\\)\|/).map((c) => c.trim());
};

export function headerLocale(cells: string[]): Locale | null {
  const joined = cells.join("|");
  return LOCALES_IN_ORDER.find((l) => headerCells(l).join("|") === joined) ?? null;
}

const PROXY_LINE: Record<Locale, (login: string) => string> = {
  ko: (login) => `작성자: @${login} (GitHub App 대리 작성)`,
  en: (login) => `Author: @${login} (written via GitHub App)`,
};

export const proxyAuthorLine = (locale: Locale, login: string): string => PROXY_LINE[locale](login);

const PROXY_RES = [
  /^작성자: @([A-Za-z0-9][A-Za-z0-9-]*(?:\[bot\])?) \(GitHub App 대리 작성\)$/,
  /^Author: @([A-Za-z0-9][A-Za-z0-9-]*(?:\[bot\])?) \(written via GitHub App\)$/,
];

// 끝의 줄바꿈만 허용한다. 뒤따르는 공백이 있으면 정확 일치가 깨져 대리 작성 줄로 인정하지 않는 것이 의도다.
// 앱은 대리 작성 줄을 항상 본문 맨 끝 단락에 붙인다. 앞쪽 내용으로 위조할 수 없게 마지막 단락만 본다.
export function parseProxyAuthor(body: string): string | null {
  const last = stripTrailing(body, "\r\n").split(/\r?\n\r?\n/).at(-1) ?? "";
  for (const re of PROXY_RES) {
    const login = re.exec(last)?.[1];
    if (login) return login;
  }
  return null;
}

// 첫 실행 이력 제목 아래 표 머리가 어느 언어인지. 표가 없거나 머리가 알 수 없으면 null.
export function runTableLocale(body: string): Locale | null {
  const lines = body.split(/\r?\n/);
  const h = lines.findIndex((l) => HEADING_RE.test(l));
  if (h < 0) return null;
  const header = lines.slice(h + 1).find((l) => l.trim() !== "");
  return header?.startsWith("|") ? headerLocale(splitCells(header)) : null;
}
