import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import {
  appendRunRow,
  emptyRunTable,
  formatRunRow,
  lastRunMemo,
  RUN_TABLE_PROBLEM,
  testStatusDecision,
} from "@/lib/pm/test-run";

const at = new Date("2026-12-18T02:00:00Z");
const ctx = (roles: ("qa" | "manager" | "developer")[]) => ({ roles, permission: "write" as const, membersKnown: true });
const row = "| 2026-12-18 11:00 | frank | 통과 | |";

describe("formatRunRow", () => {
  it("formats and escapes", () => {
    expect(formatRunRow({ at, login: "frank", passed: false, memo: " a|b\nc " })).toBe(
      "| 2026-12-18 11:00 | frank | 실패 | a\\|b c |",
    );
    expect(formatRunRow({ at, login: "frank", passed: true, memo: "" })).toBe(row);
  });
  it("limits memo to 500 chars", () => {
    expect(tr(formatRunRow({ at, login: "f", passed: true, memo: "가".repeat(501) }))).toEqual({
      error: "메모는 500자 이하로 입력하세요",
    });
    expect(typeof formatRunRow({ at, login: "f", passed: true, memo: "가".repeat(500) })).toBe("string");
  });
});

describe("appendRunRow", () => {
  const table = emptyRunTable();
  it("creates the section at the end", () => {
    expect(appendRunRow("# T\n\nbody\n\n\n", row)).toBe(`# T\n\nbody\n\n${table}${row}\n`);
  });
  it("inserts after the last row and keeps text after table byte-for-byte", () => {
    const body = `# T\n\n##   실행 이력  \n\n\n${table.split("\n").slice(2).join("\n")}| x | y | 통과 | a\\|b |\n\n뒤 단락  \n`;
    expect(appendRunRow(body, row)).toBe(body.replace("a\\|b |\n", `a\\|b |\n${row}\n`));
  });
  it("rejects 3-column table", () => {
    expect(appendRunRow("## 실행 이력\n\n| a | b | c |\n|---|---|---|\n", row)).toEqual({ error: RUN_TABLE_PROBLEM });
  });
  it("rejects reordered or renamed header columns", () => {
    expect(appendRunRow("## 실행 이력\n\n| 일시 | 결과 | 실행자 | 메모 |\n|---|---|---|---|\n", row)).toEqual({ error: RUN_TABLE_PROBLEM });
    expect(appendRunRow("## 실행 이력\n\n| a | b | c | d |\n|---|---|---|---|\n", row)).toEqual({ error: RUN_TABLE_PROBLEM });
  });
  it("rejects paragraph without table", () => {
    expect(appendRunRow("## 실행 이력\n\n문단\n", row)).toEqual({ error: RUN_TABLE_PROBLEM });
  });
  it("ignores level-3 heading", () => {
    const body = "### 실행 이력\n\n문단\n";
    expect(appendRunRow(body, row)).toBe(`${body}\n${table}${row}\n`);
  });
  it("counts columns ignoring escaped pipes and preserves CRLF", () => {
    const body = "## 실행 이력\r\n\r\n| 일시 | 실행자 | 결과 | 메모 |\r\n|---|---|---|---|\r\n| a | b | 통과 | x\\|y |\r\n";
    expect(appendRunRow(body, row)).toBe(`${body}${row}\r\n`);
  });
});

describe("run table language", () => {
  const koBody = `# T\n\n${emptyRunTable("ko")}${row}\n`;

  it("appendRunRow keeps an existing korean run table korean for an english writer", () => {
    const enRow = formatRunRow({ at, login: "frank", passed: true, memo: "", locale: "ko" });
    expect(enRow).toBe(row);
    expect(appendRunRow(koBody, enRow as string, "en")).toBe(`${koBody}${row}\n`);
  });

  it("english writer starts an english run table", () => {
    const enRow = formatRunRow({ at, login: "frank", passed: true, memo: "", locale: "en" }) as string;
    expect(enRow).toBe("| 2026-12-18 11:00 | frank | Pass | |");
    const out = appendRunRow("# T\n", enRow, "en") as string;
    expect(out).toBe(`# T\n\n## Run history\n\n| Date | Run by | Result | Note |\n|---|---|---|---|\n${enRow}\n`);
    expect(formatRunRow({ at, login: "f", passed: false, memo: "", locale: "en" })).toContain("| Fail |");
  });

  it("appends to an english table whose header is english", () => {
    const body = emptyRunTable("en");
    expect(appendRunRow(body, "| a | b | Pass | |", "ko")).toBe(`${body}| a | b | Pass | |\n`);
  });
});

describe("memo round-trip and empty body", () => {
  it("round-trips backslashes and pipes", () => {
    for (const memo of ["end\\", "a\\|b", "\\\\", "x|y"]) {
      const r = formatRunRow({ at, login: "f", passed: true, memo }) as string;
      expect(lastRunMemo(`${emptyRunTable()}${r}\n`)).toBe(memo);
    }
  });
  it("starts with the heading on an empty body", () => {
    expect(appendRunRow("", row)).toBe(`${emptyRunTable()}${row}\n`);
    expect(appendRunRow("\n\n", row)).toBe(`${emptyRunTable()}${row}\n`);
  });
});

describe("lastRunMemo", () => {
  it("unescapes the last memo", () => {
    expect(lastRunMemo(`${emptyRunTable()}| a | b | 실패 | a\\|b |\n`)).toBe("a|b");
  });
  it("returns null without rows or with a broken table", () => {
    expect(lastRunMemo(emptyRunTable())).toBeNull();
    expect(lastRunMemo("## 실행 이력\n\n문단\n")).toBeNull();
    expect(lastRunMemo("nothing")).toBeNull();
  });
});

describe("testStatusDecision", () => {
  it("allows draft <-> ready for qa/manager", () => {
    expect(testStatusDecision(ctx(["qa"]), "draft", "ready")).toEqual({ allowed: true, via: "user" });
    expect(testStatusDecision(ctx(["manager"]), "ready", "draft")).toEqual({ allowed: true, via: "user" });
  });
  it("rejects result states and same state", () => {
    const no = { allowed: false, reason: "이 상태에서는 바꿀 수 없습니다" };
    expect(tr(testStatusDecision(ctx(["qa"]), "passed", "ready"))).toEqual(no);
    expect(tr(testStatusDecision(ctx(["qa"]), "draft", "passed"))).toEqual(no);
    expect(tr(testStatusDecision(ctx(["qa"]), "ready", "ready"))).toEqual({ allowed: false, reason: "같은 상태입니다" });
  });
  it("checks permission first", () => {
    expect(tr(testStatusDecision(ctx(["developer"]), "draft", "ready"))).toEqual({
      allowed: false,
      reason: "다음 역할 중 하나가 필요합니다: qa, manager",
    });
  });
});
