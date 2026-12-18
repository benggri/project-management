import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const MESSAGES = /^src\/i18n\/messages\//;

// pm.passthrough를 아직 쓰는 파일. Task 6이 lib/write 사용처를 없애고, Task 8이 목록을 비운다.
const PASSTHROUGH_PENDING: string[] = [
  "src/components/board/work-board.tsx",
  "src/components/detail/doc-edit-panel.tsx",
  "src/components/detail/release-status.tsx",
  "src/lib/pm/board.ts",
  "src/lib/write/doc-edit.ts",
];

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
