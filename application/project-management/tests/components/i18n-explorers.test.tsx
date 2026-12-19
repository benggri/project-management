import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n/server", async () => {
  const { createTranslator } = await import("@/i18n/translate");
  return { getT: async () => createTranslator((globalThis as { __loc?: "ko" | "en" }).__loc ?? "en") };
});
vi.mock("@/app/repos/[owner]/[repo]/actions", () => ({ initSkeletonAction: vi.fn() }));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async () => ({ kind: "error" }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: vi.fn() }) }));

import { I18nProvider } from "@/i18n/client";
import { AttentionCards } from "@/components/dashboard/attention-cards";
import { ChartsSection } from "@/components/dashboard/charts/charts-section";
import { RepoTable } from "@/components/dashboard/repo-table";
import { UnsplitReqs } from "@/components/dashboard/unsplit-reqs";
import { MembersPanel } from "@/components/dashboard/members-panel";
import { MyWork } from "@/components/dashboard/my-work";
import { RepoMeta } from "@/components/dashboard/repo-meta";
import { SkeletonOffer } from "@/components/dashboard/skeleton-offer";
import { TraceExplorer } from "@/components/dashboard/trace-explorer";
import { WorkExplorer } from "@/components/dashboard/work-explorer";
import { msg } from "@/i18n/types";
import { EMPTY_FILTER, type TraceView } from "@/lib/pm/view";
import type { WorkItemView, WorkType } from "@/lib/pm/work";

const HANGUL = /[\uac00-\ud7a3]/;
type L = "ko" | "en";
const render = (locale: L, node: React.ReactNode) =>
  renderToStaticMarkup(<I18nProvider locale={locale}>{node}</I18nProvider>);
const setLocale = (l: L) => {
  (globalThis as { __loc?: L }).__loc = l;
};
const allowed = { allowed: true } as never;

const work = (type: WorkType): WorkItemView => ({
  key: type,
  id: `${type}-1`,
  title: "x",
  path: `docs/${type}.md`,
  type,
  status: "todo",
  assignee: null,
  layer: null,
  epic: null,
  story: null,
  requirementCount: 0,
  retired: null,
});
const trace = (kind: TraceView["kind"]): TraceView => ({
  key: kind,
  id: `${kind}-1`,
  title: "t",
  path: "docs/r.md",
  kind,
  approved: true,
  review: null,
  badge: null,
  req: null,
  splitReq: null,
  breakdown: null,
  tasks: { done: 1, total: 2 },
  tests: { passed: 1, failed: 0, total: 1 },
  releases: [],
  retired: null,
});

describe("explorers use the entity names", () => {
  const items = (["epic", "story", "task", "ops-task", "bug"] as const).map(work);
  it("work explorer: en", () => {
    const html = render("en", <WorkExplorer items={items} repoPath="o/r" />);
    expect(html).toContain("Ops task");
    expect(html).not.toMatch(HANGUL);
  });
  it("work explorer: ko", () => {
    expect(render("ko", <WorkExplorer items={items} repoPath="o/r" />)).toContain("운영 작업");
  });
  it("trace explorer: en and ko", () => {
    const views = [trace("fr"), trace("nfr")];
    const el = <TraceExplorer views={views} repoPath="o/r" filter={EMPTY_FILTER} onFilterChange={() => {}} />;
    expect(render("en", el)).not.toMatch(HANGUL);
    expect(render("ko", el)).toMatch(HANGUL);
  });
});

describe("other dashboard pieces render in english", () => {
  const member = (login: string, state: string) => ({ login, state, roles: ["dev"], layers: [], avatarUrl: null, permission: "write" }) as never;
  it("members panel", async () => {
    setLocale("en");
    const props = { owner: "o", repo: "r", editDecision: allowed, pendingMembers: [] };
    const members = [member("a", "active"), member("b", "no-access"), member("c", "role-required")];
    const html = render("en", await MembersPanel({ ...props, members }));
    expect(html).toContain("3 members");
    expect(html).not.toMatch(HANGUL);
    expect(renderToStaticMarkup(await MembersPanel({ ...props, members: null }))).not.toMatch(HANGUL);
    expect(renderToStaticMarkup(await MembersPanel({ ...props, members: [member("a", "active")] }))).toContain("1 member");
  });
  it("repo meta", async () => {
    setLocale("en");
    const html = renderToStaticMarkup(
      await RepoMeta({ fullName: "o/r", isPrivate: true, defaultBranch: "main", commitSha: "abcdef123", fetchedAt: "2026-12-01T00:00:00Z" }),
    );
    expect(html).toContain("abcdef1");
    expect(html).not.toMatch(HANGUL);
  });
  it("skeleton offer", () => {
    const base = { owner: "o", repo: "r", decision: allowed, action: vi.fn() };
    for (const variant of ["empty", "alert"] as const) {
      expect(render("en", <SkeletonOffer {...base} init={[]} offer variant={variant} />)).not.toMatch(HANGUL);
      expect(render("en", <SkeletonOffer {...base} init={[{ id: "#1", url: "https://x" }]} offer={false} variant={variant} />)).not.toMatch(HANGUL);
    }
    expect(render("en", <SkeletonOffer {...base} init={[]} offer={false} variant="alert" />)).toBe("");
  });
  it("my work", () => {
    const list = {
      role: "developer",
      title: msg("pm.passthrough", { text: "Mine" }),
      items: [{ path: "docs/TASK-001.md", id: "TASK-001", title: "a", status: "todo", href: "doc" }],
      more: 1,
      moreHref: "board-me",
      rest: [],
    } as never;
    const html = render("en", <MyWork lists={[list]} repoPath="o/r" />);
    expect(html).toContain("1 more");
    expect(html).not.toMatch(HANGUL);
    expect(render("en", <MyWork lists={[]} repoPath="o/r" />)).not.toMatch(HANGUL);
  });
});

describe("charts, repo table and unsplit list in english", () => {
  const donut = (key: string, count: number) => [{ key, count }];
  const charts = {
    requirementStatus: donut("approved", 1),
    taskStatus: donut("done", 1),
    testStatus: donut("passed", 1),
    tasksByLayer: [{ layer: "Frontend", counts: { done: 1 } }],
  } as never;
  it("uses singular and plural summaries", async () => {
    setLocale("en");
    const { prelude } = await prerender(
      <I18nProvider locale="en">{await ChartsSection({ charts, owner: "o", repo: "r", branch: "main" })}</I18nProvider>,
    );
    const html = await new Response(prelude).text();
    expect(html).toContain("1 of 1 requirement approved");
    expect(html).toContain("1 of 1 task done");
    expect(html).toContain("1 of 1 test passed");
    expect(html).toContain("1 layer · 1 task");
    expect(html).not.toMatch(HANGUL);
  });
  it("repo table and unsplit list", () => {
    const repo = { owner: "o", name: "r", fullName: "o/r", isPrivate: false, permission: "admin" } as never;
    const html = render("en", <RepoTable repos={[repo]} />);
    expect(html).toContain("1 repository");
    expect(html).not.toMatch(HANGUL);
    expect(render("en", <RepoTable repos={[]} />)).not.toMatch(HANGUL);
    const unsplit = <UnsplitReqs items={[{ id: "FR-1", title: "t" }]} repoPath="o/r" split={allowed} />;
    expect(render("en", unsplit)).not.toMatch(HANGUL);
    expect(render("en", <UnsplitReqs items={[{ id: "FR-1", title: "t" }]} repoPath="o/r" split={{ allowed: false, reason: msg("pm.passthrough", { text: "no" }) } as never} />)).not.toMatch(HANGUL);
    expect(render("en", <AttentionCards attention={{ pendingApproval: 1, failedTests: 2, warnings: 3 } as never} onApply={() => {}} />)).not.toMatch(HANGUL);
  });
});
