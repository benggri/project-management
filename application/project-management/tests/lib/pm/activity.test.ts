import { describe, expect, it, vi } from "vitest";
import { activitySince, buildActivity, loadActivity } from "@/lib/pm/activity";
import { VcsAuthError, type VcsClient } from "@/lib/vcs/types";

const now = new Date("2026-12-17T03:00:00Z");

describe("activitySince", () => {
  it("is KST 29 days ago 00:00", () => {
    expect(activitySince(now).toISOString()).toBe("2026-11-17T15:00:00.000Z");
  });
});

describe("buildActivity", () => {
  it("builds 30 zero-filled KST days", () => {
    const r = buildActivity([], now, false);
    expect(r.points).toHaveLength(30);
    expect(r.points[0]).toEqual({ date: "2026-11-18", count: 0 });
    expect(r.points[29].date).toBe("2026-12-17");
    expect(r.total).toBe(0);
    expect(r.from).toBe("2026-11-18");
  });

  it("buckets by KST date and ignores out-of-window commits", () => {
    const r = buildActivity(["2026-12-16T15:30:00Z", "2026-12-16T14:59:00Z", "2026-11-01T00:00:00Z"], now, false);
    expect(r.points.find((p) => p.date === "2026-12-17")!.count).toBe(1);
    expect(r.points.find((p) => p.date === "2026-12-16")!.count).toBe(1);
    expect(r.total).toBe(2);
  });

  it("starts at the oldest received commit when truncated", () => {
    const r = buildActivity(["2026-12-10T01:00:00Z", "2026-12-15T01:00:00Z"], now, true);
    expect(r.truncated).toBe(true);
    expect(r.from).toBe("2026-12-10");
    expect(r.points[0].date).toBe("2026-12-10");
    expect(r.points).toHaveLength(8);
    expect(r.total).toBe(2);
  });
});

describe("loadActivity", () => {
  const ref = { owner: "o", name: "r" };
  const fake = (listCommitDates: VcsClient["listCommitDates"]) => ({ listCommitDates }) as VcsClient;

  it("queries docs since the window start", async () => {
    const fn = vi.fn(async () => ({ dates: ["2026-12-17T01:00:00Z"], truncated: false }));
    const r = await loadActivity(fake(fn), ref, "main", now);
    expect(fn).toHaveBeenCalledWith(ref, "main", "docs", new Date("2026-11-17T15:00:00.000Z"));
    expect(r.kind === "ok" && r.total).toBe(1);
  });

  it("returns error on generic failure and rethrows auth errors", async () => {
    expect(await loadActivity(fake(async () => { throw new Error("x"); }), ref, "main", now)).toEqual({ kind: "error" });
    await expect(
      loadActivity(fake(async () => { throw new VcsAuthError(); }), ref, "main", now),
    ).rejects.toBeInstanceOf(VcsAuthError);
  });
});
