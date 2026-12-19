import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/repos/o/r",
  useRouter: () => ({ refresh: vi.fn() }),
  useParams: () => ({ owner: "o", repo: "r" }),
}));

import { I18nProvider } from "@/tests/helpers/provider";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { HeaderBreadcrumb } from "@/components/dashboard/header-breadcrumb";
import { RepoListSkeleton } from "@/components/dashboard/repo-list-skeleton";
import { RetryButton } from "@/components/dashboard/retry-button";
import { RepoTable } from "@/components/dashboard/repo-table";
import { ActivityLine } from "@/components/dashboard/charts/activity-line";
import { LayerBar } from "@/components/dashboard/charts/layer-bar";
import { StatusDonut } from "@/components/dashboard/charts/status-donut";

const HANGUL = /[\uac00-\ud7a3]/;
const render = (locale: "ko" | "en", node: React.ReactNode) =>
  renderToStaticMarkup(<I18nProvider locale={locale}>{node}</I18nProvider>);

describe("shell chrome and charts follow the locale", () => {
  const nodes = () => (
    <>
      <DashboardSkeleton />
      <RepoListSkeleton />
      <HeaderBreadcrumb />
      <RetryButton />
      <RepoTable repos={[{ owner: "o", name: "r", pushedAt: "2026-12-01T00:00:00Z" } as never]} />
      <ActivityLine result={{ kind: "ok", points: [{ date: "2026-12-01", count: 2 }] as never, total: 2, truncated: false, from: "2026-11-01" }} />
      <ActivityLine result={{ kind: "error" }} />
      <LayerBar data={[{ layer: "Frontend", counts: { todo: 1, done: 2 } }]} />
      <StatusDonut title="T" counts={[{ key: "todo", count: 1 }]} summary="S" />
    </>
  );
  it("renders no Korean in english", () => {
    expect(render("en", nodes())).not.toMatch(HANGUL);
  });
  it("renders Korean in ko", () => {
    expect(render("ko", nodes())).toMatch(HANGUL);
  });
});
