import { describe, expect, it } from "vitest";
import { RUN_HISTORY, parseProxyAuthor, proxyAuthorLine, runTableLocale } from "@/lib/pm/markers";
import { lastRunMemo } from "@/lib/pm/test-run";

const KO = `${RUN_HISTORY.ko.heading}\n\n${RUN_HISTORY.ko.header}\n|---|---|---|---|\n`;
const EN = `${RUN_HISTORY.en.heading}\n\n${RUN_HISTORY.en.header}\n|---|---|---|---|\n`;

describe("runTableLocale", () => {
  it("reads the language from the table header of the first run history", () => {
    expect(runTableLocale(`# T\n\n${KO}`)).toBe("ko");
    expect(runTableLocale(`# T\n\n${EN}`)).toBe("en");
    expect(runTableLocale(`${EN}\n${KO}`)).toBe("en");
  });

  it("is null without a table or with an unknown header", () => {
    expect(runTableLocale("# T\n\n본문\n")).toBeNull();
    expect(runTableLocale("## Run history\n\n문단\n")).toBeNull();
    expect(runTableLocale("## Run history\n")).toBeNull();
    expect(runTableLocale("## Run history\n\n| a | b | c | d |\n|---|---|---|---|\n")).toBeNull();
  });
});

describe("parses mixed run tables", () => {
  const rows = ["통과", "실패", "Pass", "Fail"].map((r, i) => `| 2026-12-18 1${i}:00 | u | ${r} | memo ${i} |\n`).join("");

  it("accepts an English heading over a Korean header and reads every result word", () => {
    const body = `## Run history\n\n${RUN_HISTORY.ko.header}\n|---|---|---|---|\n${rows}`;
    expect(runTableLocale(body)).toBe("ko");
    expect(lastRunMemo(body)).toBe("memo 3");
  });

  it("gets the last failure note from both formats", () => {
    expect(lastRunMemo(`${KO}| a | u | 실패 | ko note |\n`)).toBe("ko note");
    expect(lastRunMemo(`${EN}| a | u | Fail | en note |\n`)).toBe("en note");
  });
});

describe("proxy author line", () => {
  it("builds the line per locale", () => {
    expect(proxyAuthorLine("ko", "kim")).toBe("작성자: @kim (GitHub App 대리 작성)");
    expect(proxyAuthorLine("en", "kim")).toBe("Author: @kim (written via GitHub App)");
  });

  it("english line follows the last-paragraph rule", () => {
    const line = proxyAuthorLine("en", "kim[bot]");
    expect(parseProxyAuthor(`Refs x\n\n${line}`)).toBe("kim[bot]");
    expect(parseProxyAuthor(`Refs x\n\n${line}\n`)).toBe("kim[bot]");
    expect(parseProxyAuthor(`${line}\n\nRefs x`)).toBeNull();
    expect(parseProxyAuthor(`Refs x\n\n${line} `)).toBeNull();
    expect(parseProxyAuthor(`Refs x\n\nauthor: @kim (written via GitHub App)`)).toBeNull();
    expect(parseProxyAuthor(`Refs x\n\nRefs y\n${line}`)).toBeNull();
    expect(parseProxyAuthor(`Refs x\n\n${proxyAuthorLine("ko", "evil")}\n${line}`)).toBeNull();
  });

  it("korean lines still pass", () => {
    expect(parseProxyAuthor(`Refs x\n\n${proxyAuthorLine("ko", "kim")}`)).toBe("kim");
    expect(parseProxyAuthor("없음")).toBeNull();
  });
});
