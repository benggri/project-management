import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const MESSAGES = /^src\/i18n\/messages\//;

// 비어 있어야 한다: 소스는 pm.passthrough 없이 Msg를 그대로 전달한다. 키 자체는 컴포넌트 테스트 픽스처가 쓰므로 남겨 둔다.
const PASSTHROUGH_PENDING: string[] = [];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

const users = walk(SRC)
  .map((f) => relative(process.cwd(), f))
  .filter((f) => !MESSAGES.test(f))
  .filter((f) => readFileSync(join(process.cwd(), f), "utf8").includes("pm.passthrough"))
  .sort();

describe("pm.passthrough stopgap", () => {
  it("is used only by files listed in PASSTHROUGH_PENDING", () => {
    expect(users.filter((f) => !PASSTHROUGH_PENDING.includes(f))).toEqual([]);
  });

  it("PASSTHROUGH_PENDING lists only files that still use it", () => {
    expect(PASSTHROUGH_PENDING.filter((f) => !users.includes(f))).toEqual([]);
  });
});
