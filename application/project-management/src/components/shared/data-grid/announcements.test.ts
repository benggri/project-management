import { describe, expect, it } from "vitest";
import { en, ko } from "@/tests/helpers/i18n";
import { buildAnnouncements } from "./announcements";

const labels: Record<string, string> = { status: "상태", owner: "담당자" };
const a = buildAnnouncements((id) => labels[id] ?? id, ko);
// 테스트용 최소 이벤트 객체
const ev = (active: string, over?: string) => ({ active: { id: active }, over: over ? { id: over } : null }) as never;

describe("buildAnnouncements", () => {
  it("speaks labels, not ids", () => {
    const messages = [
      a.onDragStart?.(ev("status")),
      a.onDragOver?.(ev("status", "owner")),
      a.onDragEnd?.(ev("status", "owner")),
      a.onDragEnd?.(ev("status")),
      a.onDragCancel?.(ev("status")),
    ].map(String);
    for (const m of messages) {
      expect(m).toContain("상태");
      expect(m).not.toContain("status");
      expect(m).not.toContain("owner");
    }
    expect(messages[1]).toBe("상태 열이 담당자 열 위치로 이동했습니다.");
    expect(messages[0]).toBe("상태 열을 집었습니다.");
  });

  it("speaks english labels with the english translator", () => {
    const e = buildAnnouncements((id) => ({ status: "Status", owner: "Owner" })[id] ?? id, en);
    expect(String(e.onDragStart?.(ev("status")))).toBe("Picked up the Status column.");
    expect(String(e.onDragOver?.(ev("status", "owner")))).toBe(
      "The Status column moved to the position of the Owner column."
    );
    expect(String(e.onDragOver?.(ev("status")))).toBe("The Status column is outside the column area.");
    expect(String(e.onDragEnd?.(ev("status", "owner")))).toBe(
      "Dropped the Status column at the position of the Owner column."
    );
    expect(String(e.onDragCancel?.(ev("status")))).toBe("Cancelled moving the Status column.");
  });
});
