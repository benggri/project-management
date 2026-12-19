import { describe, expect, it } from "vitest";
import { stripTrailing, compareStrings } from "@/lib/strings";
import { slugify } from "@/lib/pm/ids";
import { appendRunRow, emptyRunTable } from "@/lib/pm/test-run";
import { parseDocument } from "@/lib/pm/okf";
import { releaseTarget } from "@/lib/pm/graph";
import { branchName } from "@/lib/write/context";

// 정규식을 손으로 짠 반복문으로 바꾼 코드(Sonar S5852 백트래킹 경고 해소)와, 베이스라인 버그/취약점 수정이 동작을 지키는지 고정한다.
const fast = (fn: () => void) => {
  const t = performance.now();
  fn();
  // 이차 시간 백트래킹이면 수 초 이상 걸리므로, 부하로 느려져도 오탐하지 않을 여유를 둔다.
  expect(performance.now() - t).toBeLessThan(2000);
};

describe("stripTrailing", () => {
  it("removes only trailing chars", () => {
    expect(stripTrailing("https://a.b///", "/")).toBe("https://a.b");
    expect(stripTrailing("/a/b", "/")).toBe("/a/b");
    expect(stripTrailing("///", "/")).toBe("");
    expect(stripTrailing("", "/")).toBe("");
    expect(stripTrailing("a-/-", "-/")).toBe("a");
  });
  it("is linear on long runs", () => {
    fast(() => expect(stripTrailing("a" + "/".repeat(200_000) + "b", "/")).toHaveLength(200_002));
    fast(() => expect(stripTrailing("/".repeat(200_000), "/")).toBe(""));
  });
});

describe("compareStrings", () => {
  it("orders by code unit like the default sort, independent of locale", () => {
    expect(["b", "B", "a", "_", "Z", "é"].sort(compareStrings)).toEqual(["B", "Z", "_", "a", "b", "é"]);
    expect(compareStrings("a", "a")).toBe(0);
  });
});

describe("slugify / trimDashes", () => {
  it("trims dashes at both ends and after the 40-char cut", () => {
    expect(slugify("--Hello, World!--")).toBe("hello-world");
    expect(slugify("!!!")).toBe("");
    expect(slugify(`${"a".repeat(39)} b`)).toBe("a".repeat(39));
    expect(slugify("가나다")).toBe("");
  });
  it("collapses long dash runs without blowing up", () => {
    expect(slugify(`${"-".repeat(100_000)}x${"-".repeat(100_000)}y${"-".repeat(100_000)}`)).toBe("x-y");
    fast(() => expect(slugify("-".repeat(500_000))).toBe(""));
    fast(() => expect(slugify("a-".repeat(250_000))).toHaveLength(39));
  });
});

describe("separator row detection (via appendRunRow)", () => {
  const header = emptyRunTable().split("\n")[2];
  const row = "| 2026-01-01 00:00 | u | 통과 | |";
  const body = (sep: string) => `## 실행 이력\n\n${header}\n${sep}\n`;
  it("accepts dashes with alignment colons and spaces", () => {
    for (const sep of ["|---|---|---|---|", "| :--- | ---: | :-: | - |", "|\t-\t|-|-|-"]) {
      expect(appendRunRow(body(sep), row)).toBe(`${body(sep)}${row}\n`);
    }
  });
  it("rejects rows with no dash or with other characters", () => {
    for (const sep of ["|   |   |", "| : | : |", "| a-b | --- |", "--- | --- |", "|---|x"]) {
      expect(appendRunRow(body(sep), row)).toHaveProperty("error");
    }
  });
  it("is linear on long separator lines", () => {
    fast(() => expect(appendRunRow(body(`|${" ".repeat(200_000)}x`), row)).toHaveProperty("error"));
    fast(() => expect(appendRunRow(body(`|${"-|".repeat(100_000)}`), row)).not.toHaveProperty("error"));
  });
});

describe("okf first heading", () => {
  const title = (content: string) => parseDocument({ path: "docs/x/BUG-001.md", content })?.title;
  const fm = "---\ntype: bug\n---\n";
  it("takes the first level-1 heading, trimmed", () => {
    expect(title(`${fm}intro\n#   Spaced title  \n# Second\n`)).toBe("Spaced title");
    expect(title(`${fm}# CRLF title\r\nbody\r\n`)).toBe("CRLF title");
  });
  it("ignores deeper headings and empty ones", () => {
    expect(title(`${fm}## Not me\n#NoSpace\n# \nbody\n`)).toBeNull();
  });
  it("is linear on long heading-less input", () => {
    fast(() => expect(title(`${fm}${"# ".repeat(100_000)}`)).toBeDefined());
    fast(() => expect(title(`${fm}${"#".repeat(300_000)}`)).toBeNull());
  });
});

describe("branchName (baseline S2245 vulnerability: Math.random)", () => {
  it("uses a lowercase id and a 4-char [a-z0-9] suffix that varies", () => {
    const names = new Set(Array.from({ length: 50 }, () => branchName("REQ-001")));
    for (const n of names) expect(n).toMatch(/^pm\/req-001-[a-z0-9]{4}$/);
    expect(names.size).toBeGreaterThan(40);
  });
});

describe("releaseTarget repo warning value", () => {
  const warn = (v: unknown) => {
    const d = { path: "docs/x/REL-001.md", fields: { "x-pm-repo": v } } as unknown as Parameters<typeof releaseTarget>[0];
    return JSON.stringify(releaseTarget(d, "o/r").warning);
  };
  it("shows scalars as before and structured values readably (not [object Object])", () => {
    expect(warn("bad")).toContain("bad");
    expect(warn(42)).toContain("42");
    expect(warn({ a: 1 })).toContain('{\\"a\\":1}');
    expect(warn({ a: 1 })).not.toContain("[object Object]");
  });
});
