import { describe, expect, it } from "vitest";
import { nextPath } from "@/lib/vcs/github/shared";

// 정규식 대신 문자열 스캔으로 바꾼 Link 헤더 파서(Sonar S5852 백트래킹 경고 해소)가 동작을 지키는지 고정한다.
const fast = (fn: () => void) => {
  const t = performance.now();
  fn();
  expect(performance.now() - t).toBeLessThan(500);
};

describe("Link header next page (github/shared)", () => {
  const api = "https://api.github.com";
  it("finds rel=next anywhere in the header", () => {
    const link = `<${api}/user/repos?page=1>; rel="prev", <${api}/user/repos?page=3>; rel="next", <${api}/user/repos?page=9>; rel="last"`;
    expect(nextPath(link)).toBe("/user/repos?page=3");
    expect(nextPath(`<${api}/x?page=2>;rel="next"`)).toBe("/x?page=2");
  });
  it("returns null without a next link, for foreign origins, or for bad input", () => {
    expect(nextPath(null)).toBeNull();
    expect(nextPath(`<${api}/x?page=1>; rel="prev"`)).toBeNull();
    expect(nextPath(`<https://evil.example/x?page=2>; rel="next"`)).toBeNull();
    expect(nextPath(`<not a url>; rel="next"`)).toBeNull();
  });
  it("is linear on hostile headers", () => {
    fast(() => expect(nextPath("<".repeat(200_000))).toBeNull());
    fast(() => expect(nextPath(`<a${" ".repeat(200_000)}`)).toBeNull());
    fast(() => expect(nextPath(`<${api}/x>${" ".repeat(200_000)}x`)).toBeNull());
  });
});

