import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { locale: "en" as "ko" | "en" };
vi.mock("@/i18n/server", async () => {
  const { createTranslator } = await import("@/i18n/translate");
  return { getLocale: async () => state.locale, getT: async () => createTranslator(state.locale) };
});
vi.mock("@/lib/with-vcs", () => ({ withVcs: async () => ({ kind: "no-access" }) }));
vi.mock("@/lib/vcs", () => ({ installUrl: () => "https://github.com/apps/x/installations/new" }));
vi.mock("@/app/repos/[owner]/[repo]/actions", () => ({ initSkeletonAction: vi.fn() }));
vi.mock("@/components/dashboard/retry-button", () => ({ RetryButton: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/repos/o/r", useRouter: () => ({ refresh: vi.fn() }) }));

import { I18nProvider } from "@/tests/helpers/provider";
import ReposError from "@/app/repos/error";
import DocNotFound from "@/app/repos/[owner]/[repo]/docs/[...path]/not-found";
import LoginPage from "@/app/login/page";
import { AttentionCards } from "@/components/dashboard/attention-cards";
import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { DirectBanner } from "@/components/dashboard/direct-banner";
import { PipelineCards } from "@/components/dashboard/pipeline-cards";
import { SectionNav } from "@/components/dashboard/section-nav";
import { UnsplitReqs } from "@/components/dashboard/unsplit-reqs";
import { WarningsPanel } from "@/components/dashboard/warnings-panel";
import { RepoSidebar } from "@/components/shell/repo-sidebar";
import { ProgressMeter } from "@/components/shared/progress-meter";
import { msg } from "@/i18n/types";

const base = { req: 1, reqDraft: 2, reqRejected: 1, staleApproved: 0, fr: 3, nfr: 1, approved: 2, tasks: 4, testsPassed: 0, testsTotal: 0, released: 1 };
const inEn = (node: React.ReactNode) => renderToStaticMarkup(<I18nProvider locale={state.locale}>{node}</I18nProvider>);

beforeEach(() => {
  state.locale = "en";
});

describe("error and not-found render in english", () => {
  it("renders the repos error screen", () => {
    const html = inEn(<ReposError error={new Error("x")} reset={() => {}} />);
    expect(html).toContain("Couldn&#x27;t load this page");
    expect(html).toContain("Try again");
    expect(html).toContain("Back to repositories");
    expect(html).not.toMatch(/[\uac00-\ud7a3]/);
  });

  it("renders the missing document screen and follows the locale", async () => {
    expect(renderToStaticMarkup(await DocNotFound())).toContain("Document not found");
    state.locale = "ko";
    expect(renderToStaticMarkup(await DocNotFound())).toContain("문서를 찾을 수 없습니다");
  });

  it("renders the access screens", async () => {
    const html = inEn(await DashboardContent({ params: Promise.resolve({ owner: "o", repo: "r" }) }));
    expect(html).toContain("No access");
    expect(html).toContain("The GitHub App may not be installed on it.");
    expect(html).toContain("Install the App ↗");
  });

  it("renders the login page", async () => {
    const page = async (error?: string) => {
      const { prelude } = await prerender(await LoginPage({ searchParams: Promise.resolve({ error }) } as never));
      return new Response(prelude).text();
    };
    const html = await page();
    expect(html).toContain("Sign in with GitHub");
    expect(html).toContain("Project management dashboard");
    expect(html).not.toContain("Your sign-in has expired");
    expect(await page("expired")).toContain("Your sign-in has expired. Please sign in again.");
    expect(await page("bogus")).not.toContain("role=\"alert\"");
  });
});

describe("dashboard sections render in english", () => {
  it("pipeline, attention and section nav", () => {
    const html = inEn(
      <>
        <PipelineCards summary={base} />
        <AttentionCards attention={{ pendingApproval: 1, failedTests: 2, warnings: 3 }} onApply={() => {}} />
        <SectionNav myWork work={2} warnings={1} members={null} />
      </>,
    );
    for (const text of ["Progress stages", "Top-level requirements", "In review 2", "Rejected 1", "Task", "Test", "N/A", "Awaiting approval", "Failed tests", "My work", "Traceability", "Members"]) {
      expect(html).toContain(text);
    }
    expect(html).not.toMatch(/[\uac00-\ud7a3]/);
  });

  it("warnings, unsplit, direct banner and meter", async () => {
    const html = inEn(
      <>
        <UnsplitReqs items={[{ id: "REQ-1", title: "t" }]} repoPath="o/r" split={{ allowed: true, via: "user" }} />
        <DirectBanner direct={[{ id: "7", url: "u", title: "x" } as never]} />
        <ProgressMeter value={0} max={0} label="l" />
      </>,
    );
    expect(html).toContain("REQ-1");
    expect(html).toContain("awaiting split");
    expect(html).toContain("Split into FR/NFR");
    expect(html).toContain("1 awaiting merge");
    expect(html).toContain("N/A");
    const warn = renderToStaticMarkup(
      await WarningsPanel({ warnings: [{ path: "p", message: msg("pm.board.sameStatus") }], truncated: true, repoPath: "o/r", knownPaths: new Set() }),
    );
    expect(warn).toContain("1 warning");
    expect(warn).toContain("was too large");
  });

  it("sidebar", () => {
    const allowed = { allowed: true, via: "user" } as const;
    const denied = { allowed: false, reason: msg("pm.permission.noWrite") } as const;
    const html = inEn(<RepoSidebar owner="o" repo="r" reviewCount={2} canCreate={allowed} canRelease={denied} />);
    for (const text of ["Repository menu", "Dashboard", "Work board", "In review", "New request", "New release", "Repositories"]) {
      expect(html).toContain(text);
    }
  });
});
