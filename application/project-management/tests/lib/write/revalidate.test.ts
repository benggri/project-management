import { msg } from "@/i18n/types";
import { describe, expect, it, vi } from "vitest";

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));

import type { WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";

describe("revalidateRepoLayout", () => {
  it("invalidates the shared repo layout route (dynamic segments need the route file path)", () => {
    revalidateRepoLayout();
    expect(revalidatePath).toHaveBeenCalledWith("/repos/[owner]/[repo]", "layout");
  });
});

describe("wroteSomething", () => {
  it("is true for ok results and for failures that may follow a write, false for pre-write refusals", () => {
    const fail = (code: "protected" | "partial" | "merge-conflict" | "invalid" | "forbidden" | "conflict") =>
      ({ ok: false, code, message: msg("pm.passthrough", { text: "m" }), links: [] }) satisfies WriteResult;
    expect(wroteSomething({ ok: true, message: msg("pm.passthrough", { text: "m" }), links: [] })).toBe(true);
    expect(wroteSomething(fail("protected"))).toBe(true);
    expect(wroteSomething(fail("partial"))).toBe(true);
    expect(wroteSomething(fail("merge-conflict"))).toBe(true);
    expect(wroteSomething(fail("invalid"))).toBe(false);
    expect(wroteSomething(fail("forbidden"))).toBe(false);
    expect(wroteSomething(fail("conflict"))).toBe(false);
  });
});
