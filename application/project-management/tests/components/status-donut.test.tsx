// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const pieData: unknown[][] = [];
vi.mock("recharts", async (orig) => {
  const mod = await orig<typeof import("recharts")>();
  return {
    ...mod,
    Pie: (props: { data: unknown[] }) => {
      pieData.push(props.data);
      return null;
    },
  };
});

import { StatusDonut } from "@/components/dashboard/charts/status-donut";

let host: HTMLElement | null = null;
afterEach(() => host?.remove());

describe("StatusDonut", () => {
  it("passes translated string labels to recharts (names render in the tooltip)", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    await act(async () =>
      createRoot(host!).render(
        <StatusDonut title="t" summary="s" counts={[{ key: "todo", count: 2 }, { key: "done", count: 1 }]} />,
      ),
    );
    const data = pieData.at(-1) as { label: unknown }[];
    expect(data.map((d) => d.label)).toEqual(["할 일", "완료"]);
  });
});
