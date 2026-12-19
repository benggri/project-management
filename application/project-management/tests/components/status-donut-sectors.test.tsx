// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

// jsdom은 크기가 0이라 ResponsiveContainer가 그리지 않는다. 고정 크기로 바꿔 실제 Sector를 그린다.
vi.mock("recharts", async (orig) => {
  const mod = await orig<typeof import("recharts")>();
  return {
    ...mod,
    ResponsiveContainer: ({ children }: { children: React.ReactElement }) =>
      <div style={{ width: 300, height: 300 }}>{React.cloneElement(children, { width: 300, height: 300 } as object)}</div>,
  };
});

import { StatusDonut } from "@/components/dashboard/charts/status-donut";

let host: HTMLElement | null = null;
afterEach(() => host?.remove());

describe("StatusDonut sectors", () => {
  it("dims only the fill; the dashed outline stays at full strength", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    await act(async () =>
      createRoot(host!).render(
        <StatusDonut title="t" summary="s" counts={[{ key: "todo", count: 2 }, { key: "done", count: 1 }, { key: "testing", count: 1 }]} />,
      ),
    );
    const sectors = [...host.querySelectorAll("path.recharts-sector")];
    expect(sectors.length).toBeGreaterThan(0);
    for (const s of sectors) {
      expect(s.hasAttribute("opacity")).toBe(false);
      expect(s.getAttribute("stroke")).toBe("var(--foreground)");
    }
    expect(sectors.some((s) => s.getAttribute("fill-opacity") === "0.6")).toBe(true);
    expect(sectors.some((s) => s.getAttribute("fill-opacity") === "1")).toBe(true);
  });
});
