import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LifecycleBanner } from "@/components/detail/lifecycle-banner";

const ref = (id: string, title: string) => ({ path: `docs/requirements/functional/${id}-x.md`, id, title, type: "functional-requirement" });
const base = { retired: false, supersededBy: null, latest: null, replaces: [] };

describe("LifecycleBanner", () => {
  it("banner shows 대체됨 → ID 제목 link and 최신 only for chains", () => {
    const direct = renderToStaticMarkup(
      <LifecycleBanner
        lifecycle={{ ...base, retired: true, supersededBy: ref("FR-002", "새 제목"), latest: ref("FR-002", "새 제목") }}
        pending={null}
        repoPath="o/r"
        reviewHref={null}
      />,
    );
    expect(direct).toContain("대체됨 →");
    expect(direct).toContain('href="/repos/o/r/docs/requirements/functional/FR-002-x.md"');
    expect(direct).toContain("새 제목");
    expect(direct).not.toContain("최신:");
    const chain = renderToStaticMarkup(
      <LifecycleBanner
        lifecycle={{ ...base, retired: true, supersededBy: ref("FR-002", "b"), latest: ref("FR-003", "c") }}
        pending={null}
        repoPath="o/r"
        reviewHref={null}
      />,
    );
    expect(chain).toContain("최신:");
    expect(chain).toContain("FR-003");
  });
  it("retired without target shows 폐기됨", () => {
    const html = renderToStaticMarkup(
      <LifecycleBanner lifecycle={{ ...base, retired: true }} pending={null} repoPath="o/r" reviewHref={null} />,
    );
    expect(html).toContain("폐기됨");
    expect(html).not.toContain("대체됨");
  });
  it("pending direct shows 대체 반영 대기 (PR #n)", () => {
    const html = renderToStaticMarkup(
      <LifecycleBanner
        lifecycle={base}
        pending={{ changeRequestId: "7", url: "https://x/7", verb: "supersede", direct: true }}
        repoPath="o/r"
        reviewHref="/repos/o/r/reviews/7"
      />,
    );
    expect(html).toContain("대체 반영 대기 (PR #7)");
  });
  it("pending review shows 검토 중 and nothing renders when idle", () => {
    const html = renderToStaticMarkup(
      <LifecycleBanner
        lifecycle={base}
        pending={{ changeRequestId: "8", url: "https://x/8", verb: "retire", direct: false }}
        repoPath="o/r"
        reviewHref="/repos/o/r/reviews/8"
      />,
    );
    expect(html).toContain("폐기 검토 중 (PR #8)");
    expect(html).toContain('href="/repos/o/r/reviews/8"');
    expect(renderToStaticMarkup(<LifecycleBanner lifecycle={base} pending={null} repoPath="o/r" reviewHref={null} />)).toBe("");
  });
});

describe("LifecycleBanner combined", () => {
  it("retired doc with pending restore shows both lines", () => {
    const html = renderToStaticMarkup(
      <LifecycleBanner
        lifecycle={{ ...base, retired: true }}
        pending={{ changeRequestId: "9", url: "https://x/9", verb: "restore", direct: false }}
        repoPath="o/r"
        reviewHref="/repos/o/r/reviews/9"
      />,
    );
    expect(html).toContain("폐기됨");
    expect(html).toContain("되살리기 검토 중 (PR #9)");
  });
  it("falls back to paths for documents without an id and shows a pending change without a review link", () => {
    const noId = (path: string) => ({ path, id: null, title: "제목", type: "task" });
    const html = renderToStaticMarkup(
      <LifecycleBanner
        lifecycle={{ ...base, retired: true, supersededBy: noId("docs/a.md"), latest: noId("docs/b.md") }}
        pending={{ changeRequestId: "5", url: "https://x/5", verb: "restore", direct: false }}
        repoPath="o/r"
        reviewHref={null}
      />,
    );
    expect(html).toContain("docs/a.md");
    expect(html).toContain("docs/b.md");
    expect(html).toContain("되살리기 검토 중 (PR #5)");
    expect(html).not.toContain('href="/repos/o/r/reviews');
  });
});
