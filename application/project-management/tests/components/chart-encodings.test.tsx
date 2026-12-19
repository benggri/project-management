import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SeriesLegend } from "@/components/dashboard/charts/chart-card";
import { encodingOf, hasEncoding, seriesOf } from "@/components/dashboard/charts/series";
import { STATUS_LABEL } from "@/components/dashboard/status-labels";

const GROUPS = [
  ["draft", "in-review", "approved", "changes-requested"],
  ["todo", "in-progress", "review", "testing", "done", "none"],
  ["open", "closed"],
  ["ready", "passed", "failed"],
  ["accepted", "rejected"],
  ["planned", "released", "none"],
];

describe("chart series encodings", () => {
  it("each chart series has a non-color encoding", () => {
    for (const keys of GROUPS) {
      const seen = new Set(keys.map((k) => JSON.stringify(encodingOf(k))));
      expect(seen.size).toBe(keys.length);
    }
    for (const key of Object.keys(STATUS_LABEL)) {
      const e = seriesOf(key);
      expect(e.marker).toBeTruthy();
      expect(typeof e.dash).toBe("string");
    }
  });

  it("every status key has an explicit encoding", () => {
    for (const key of Object.keys(STATUS_LABEL)) expect(hasEncoding(key), key).toBe(true);
    const covered = new Set(GROUPS.flat());
    for (const key of Object.keys(STATUS_LABEL)) expect(covered.has(key), key).toBe(true);
  });

  it("legend shows the same shape and dash", () => {
    const items = ["todo", "review", "done"].map((k) => ({ ...seriesOf(k), value: 1 }));
    // 항목마다 따로 그려 순서와 무관하게 해당 swatch만 확인한다.
    for (const s of items) {
      const html = renderToStaticMarkup(<SeriesLegend items={[s]} />);
      expect(html).toContain(`data-marker="${s.marker}"`);
      if (s.dash) expect(html).toContain(`stroke-dasharray="${s.dash}"`);
    }
    // todo는 실선: 해당 swatch에는 점선 속성이 없다.
    const todoHtml = renderToStaticMarkup(<SeriesLegend items={[items[0]]} />);
    expect(todoHtml).toContain("<svg");
    expect(todoHtml).not.toContain("stroke-dasharray");
  });
});
