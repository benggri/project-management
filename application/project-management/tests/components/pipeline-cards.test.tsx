import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PipelineCards } from "@/components/dashboard/pipeline-cards";

const base = { req: 1, reqDraft: 0, reqRejected: 0, staleApproved: 0, fr: 0, nfr: 0, approved: 0, tasks: 0, testsPassed: 0, testsTotal: 0, released: 0 };

describe("PipelineCards", () => {
  it("omits the review note when no REQ is in review", () => {
    expect(renderToStaticMarkup(<PipelineCards summary={base} />)).not.toContain("검토 중");
    expect(renderToStaticMarkup(<PipelineCards summary={{ ...base, reqDraft: 2 }} />)).toContain("검토 중 2");
  });
});
