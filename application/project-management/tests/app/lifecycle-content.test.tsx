import { beforeEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
vi.mock("@/i18n/server", () => ({ getLocale: async () => "ko" }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: unknown) => unknown) => fn({}) }));
vi.mock("@/lib/write/context", () => ({ loadRepoState: async () => ({}) }));
vi.mock("@/lib/write/lifecycle", () => ({ loadLifecycleForm: (...a: unknown[]) => load(...a) }));
vi.mock("@/app/repos/[owner]/[repo]/docs/[...path]/actions", () => ({ changeLifecycleAction: vi.fn() }));

import { LifecycleContent } from "@/app/repos/[owner]/[repo]/docs/[...path]/lifecycle-content";

const render = () => LifecycleContent({ owner: "o", repo: "r", segments: ["epics", "EPIC-001-a.md"] });

beforeEach(() => load.mockReset());

describe("LifecycleContent", () => {
  it("returns not found when no form data", async () => {
    load.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("returns not found for a type outside LIFECYCLE_TYPES", async () => {
    load.mockResolvedValue({ type: "epic" });
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders for a lifecycle type", async () => {
    load.mockResolvedValue({ type: "task" });
    await expect(render()).resolves.toBeTruthy();
  });
});
