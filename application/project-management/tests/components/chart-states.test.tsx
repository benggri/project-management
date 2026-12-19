// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ActivityLine } from "@/components/dashboard/charts/activity-line";
import { LayerBar } from "@/components/dashboard/charts/layer-bar";
import { seriesOf } from "@/components/dashboard/charts/series";
import { StatusDonut } from "@/components/dashboard/charts/status-donut";
import { click, mount, q, qa } from "@/tests/helpers/dom";

describe("chart states", () => {
  it("tells the user the activity chart failed to load without drawing a table toggle", async () => {
    await mount(<ActivityLine result={{ kind: "error" } as never} />);
    expect(host_text()).toContain("Couldn't load the change trend");
    expect(qa("button").some((b) => b.textContent === "View as table")).toBe(false);
  });

  it("notes a truncated commit history and toggles the data table", async () => {
    const points = [{ date: "2026-12-01", count: 2 }];
    await mount(<ActivityLine result={{ kind: "ok", points, total: 2, truncated: true, from: "2026-11-20" } as never} />);
    expect(host_text()).toContain("shown from 2026-11-20");
    const toggle = qa("button").find((b) => b.textContent === "View as table")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(qa("tbody td").map((c) => c.textContent)).toEqual(["2026-12-01", "2"]);
    await click(toggle);
    expect(q("table")).toBeNull();
  });

  it("shows an empty message when there is nothing to chart", async () => {
    await mount(<StatusDonut title="Tasks" summary="s" counts={[{ key: "todo", count: 0 }]} />);
    expect(host_text()).toContain("No data to show");
    await mount(<LayerBar data={[]} />);
    expect(host_text()).toContain("No data to show");
  });

  it("labels layers, falling back to the raw name for unknown layers, in the table", async () => {
    await mount(
      <LayerBar
        data={[
          { layer: "frontend", counts: { todo: 1, done: 2 } },
          { layer: "mystery", counts: { todo: 3 } },
        ]}
      />,
    );
    await click(qa("button").find((b) => b.textContent === "View as table")!);
    expect(qa("tbody tr").map((r) => r.firstElementChild!.textContent)).toEqual(["Frontend", "mystery"]);
  });

  it("dims testing and unlabelled series and gives unknown statuses the neutral encoding", () => {
    expect(seriesOf("testing").opacity).toBe(0.6);
    expect(seriesOf("done").opacity).toBe(1);
    expect(seriesOf("???").marker).toBe(seriesOf("none").marker);
  });
});

function host_text() {
  return document.body.textContent ?? "";
}
