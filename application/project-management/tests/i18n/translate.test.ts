import { afterEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "@/i18n/translate";
import { msg, type MessageKey } from "@/i18n/types";

afterEach(() => vi.restoreAllMocks());

const ENTITIES = {
  requirement: ["REQ", "REQ"],
  "functional-requirement": ["FR", "FR"],
  "non-functional-requirement": ["NFR", "NFR"],
  epic: ["에픽", "Epic"],
  story: ["스토리", "Story"],
  task: ["작업", "Task"],
  "ops-task": ["운영 작업", "Ops task"],
  test: ["테스트", "Test"],
  bug: ["버그", "Bug"],
  release: ["릴리스", "Release"],
} as const;

describe("translator", () => {
  it("entity names match the table", () => {
    for (const [type, [ko, en]] of Object.entries(ENTITIES)) {
      expect(createTranslator("ko").t(`entity.${type}` as MessageKey)).toBe(ko);
      expect(createTranslator("en").t(`entity.${type}` as MessageKey)).toBe(en);
    }
  });

  it("t interpolates params and nested Msg", () => {
    const tr = createTranslator("en");
    const dict = tr as unknown as { t: (k: string, p?: Record<string, unknown>) => string };
    expect(tr.t("common.close")).toBe("Close");
    // 중첩 Msg: 매개변수가 다시 번역된다
    expect(tr.msg(msg("common.help"))).toBe("Help");
    expect(dict.t("common.close", { x: 1 })).toBe("Close");
  });

  it("missing param keeps placeholder and warns", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mod = await import("@/i18n/messages/ko");
    const original = mod.ko.common.close;
    (mod.ko.common as { close: string }).close = "닫기 {name}";
    try {
      expect(createTranslator("ko").t("common.close")).toBe("닫기 {name}");
      expect(warn).toHaveBeenCalled();
      expect(createTranslator("ko").t("common.close", { name: msg("entity.epic") })).toBe("닫기 에픽");
      expect(createTranslator("ko").t("common.close", { name: 3 })).toBe("닫기 3");
    } finally {
      (mod.ko.common as { close: string }).close = original;
    }
  });

  it("plural picks one/other for en and other for ko", async () => {
    const enMod = await import("@/i18n/messages/en");
    const koMod = await import("@/i18n/messages/ko");
    (enMod.en.common as Record<string, unknown>).items = { one: "{count} item", other: "{count} items" };
    (koMod.ko.common as Record<string, unknown>).items = { other: "{count}개" };
    try {
      const key = "common.items" as MessageKey;
      expect(createTranslator("en").t(key, { count: 1 })).toBe("1 item");
      expect(createTranslator("en").t(key, { count: 2 })).toBe("2 items");
      expect(createTranslator("ko").t(key, { count: 1 })).toBe("1개");
    } finally {
      delete (enMod.en.common as Record<string, unknown>).items;
      delete (koMod.ko.common as Record<string, unknown>).items;
    }
  });

  it("missing key falls back to ko, then to the key", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const enMod = await import("@/i18n/messages/en");
    const original = enMod.en.common.close;
    delete (enMod.en.common as Partial<Record<string, string>>).close;
    try {
      expect(createTranslator("en").t("common.close")).toBe("닫기");
    } finally {
      enMod.en.common.close = original;
    }
    expect(createTranslator("en").t("common.nope" as MessageKey)).toBe("common.nope");
    expect(warn).toHaveBeenCalled();
  });

  it("msg passes plain strings through", () => {
    expect(createTranslator("en").msg("already text")).toBe("already text");
  });
});
