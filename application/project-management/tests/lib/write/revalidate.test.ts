import { describe, expect, it, vi } from "vitest";

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));

import { revalidateRepoLayout } from "@/lib/write/revalidate";

describe("revalidateRepoLayout", () => {
  it("invalidates the shared repo layout route (dynamic segments need the route file path)", () => {
    revalidateRepoLayout();
    expect(revalidatePath).toHaveBeenCalledWith("/repos/[owner]/[repo]", "layout");
  });
});
