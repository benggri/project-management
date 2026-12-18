import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { hasProgress, PipelineCards } from "@/components/dashboard/pipeline-cards";

const base = { req: 1, reqDraft: 0, reqRejected: 0, staleApproved: 0, fr: 0, nfr: 0, approved: 0, tasks: 0, testsPassed: 0, testsTotal: 0, released: 0 };

describe("PipelineCards", () => {
  it("omits the review note when no REQ is in review", () => {
    expect(renderToStaticMarkup(<PipelineCards summary={base} />)).not.toContain("검토 중");
    expect(renderToStaticMarkup(<PipelineCards summary={{ ...base, reqDraft: 2 }} />)).toContain("검토 중 2");
  });

  it("treats a value as progress only when a non-denominator number is non-zero", () => {
    for (const v of ["FR 0 · NFR 0", "0/2", "0/0 통과", "해당 없음", "0"]) expect(hasProgress(v)).toBe(false);
    for (const v of ["1", "FR 1 · NFR 0", "1/2", "0/1 통과 · 1"]) expect(hasProgress(v)).toBe(true);
  });

  it("fills the 테스트 node whenever tests exist, even if none pass", () => {
    const fills = (testsTotal: number) =>
      renderToStaticMarkup(<PipelineCards summary={{ ...base, testsTotal }} />).split("<li").filter((li) => li.includes("테스트") && li.includes("bg-primary")).length;
    expect(fills(2)).toBe(1);
    expect(fills(0)).toBe(0);
  });
});
