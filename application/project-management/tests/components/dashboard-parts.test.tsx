// @vitest-environment jsdom
import { act } from "react";
import { renderToReadableStream } from "react-dom/server";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { AttentionCards } from "@/components/dashboard/attention-cards";
import { DashboardSections } from "@/components/dashboard/dashboard-sections";
import { DirectBanner } from "@/components/dashboard/direct-banner";
import { HeaderBreadcrumb } from "@/components/dashboard/header-breadcrumb";
import { MembersPanel } from "@/components/dashboard/members-panel";
import { MyWork } from "@/components/dashboard/my-work";
import { RepoTable } from "@/components/dashboard/repo-table";
import { RetryButton } from "@/components/dashboard/retry-button";
import { SectionNav } from "@/components/dashboard/section-nav";
import { SkeletonOffer } from "@/components/dashboard/skeleton-offer";
import { UnsplitReqs } from "@/components/dashboard/unsplit-reqs";
import { WarningsPanel } from "@/components/dashboard/warnings-panel";
import { I18nProvider } from "@/tests/helpers/provider";
import { msg } from "@/i18n/types";
import type { MyWorkList } from "@/lib/pm/my-work";
import type { ReconciledMember } from "@/lib/pm/members";
import type { WriteResult } from "@/lib/write/result";
import type { ChangeRequest, RepoSummary } from "@/lib/vcs";
import { byLabel, click, mount, q, qa, type as typeInto } from "@/tests/helpers/dom";

const nav = vi.hoisted(() => ({ params: {} as Record<string, string>, refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams: () => nav.params, useRouter: () => ({ refresh: nav.refresh }) }));
vi.mock("next/link", async () => (await import("@/tests/helpers/dom")).linkMock);
vi.mock("@/i18n/server", async () => ({ getT: async () => (await import("@/tests/helpers/i18n")).en }));

const cr = (id: string) => ({ id, url: `https://x/pr/${id}`, title: `Change ${id}`, author: "bob" }) as ChangeRequest;
const text = (el: Element | null) => el?.textContent ?? "";

async function html(node: React.ReactNode) {
  const stream = await renderToReadableStream(<I18nProvider locale="en">{node}</I18nProvider>);
  await stream.allReady;
  return new Response(stream).text();
}

describe("small dashboard widgets", () => {
  it("lists direct-commit change requests, and nothing when there are none", async () => {
    await mount(<DirectBanner direct={[cr("4"), cr("5")]} />);
    expect(qa("li a").map((a) => a.getAttribute("href"))).toEqual(["https://x/pr/4", "https://x/pr/5"]);
    expect(q("[role=status]").textContent).toContain("2");
    await mount(<DirectBanner direct={[]} />);
    expect(q("[role=status]")).toBeNull();
  });

  it("shows the breadcrumb only inside a repository, decoding the path", async () => {
    nav.params = {};
    await mount(<HeaderBreadcrumb />);
    expect(q("nav")).toBeNull();
    nav.params = { owner: "my%20org", repo: "r" };
    await mount(<HeaderBreadcrumb />);
    expect(q("[aria-current=page]").textContent).toBe("my org/r");
    expect(q("a").getAttribute("href")).toBe("/repos");
  });

  it("lists section links, adding my work and counts only when present", async () => {
    await mount(<SectionNav myWork work={3} warnings={0} members={null} />);
    const links = qa("a").map((a) => a.textContent);
    expect(links).toEqual(["My work", "Traceability", "Work 3", "Charts", "Warnings 0", "Members"]);
    await mount(<SectionNav work={0} warnings={1} members={2} />);
    expect(qa("a").map((a) => a.getAttribute("href"))).not.toContain("#my-work");
  });

  it("refreshes the route from the retry button", async () => {
    await mount(<RetryButton />);
    await click(q("button"));
    expect(nav.refresh).toHaveBeenCalledOnce();
  });

  it("offers a refused split as a disabled button with the reason", async () => {
    await mount(
      <UnsplitReqs
        items={[{ id: "REQ-1", title: "First" }]}
        repoPath="o/r"
        split={{ allowed: false, reason: msg("pm.permission.noRole") }}
      />,
    );
    const button = q<HTMLButtonElement>("button[aria-describedby]");
    expect(button.disabled).toBe(true);
    expect(document.getElementById(button.getAttribute("aria-describedby")!)!.textContent).toContain("No role");
    await mount(<UnsplitReqs items={[]} repoPath="o/r" split={{ allowed: true, via: "user" }} />);
    expect(q("section")).toBeNull();
  });
});

describe("attention cards and section filter", () => {
  const attention = { pendingApproval: 2, failedTests: 0, warnings: 1 } as never;

  it("applies the matching filter from each card and links warnings to the section", async () => {
    const onApply = vi.fn();
    await mount(<AttentionCards attention={attention} onApply={onApply} />);
    const cards = qa("button, a[href='#warnings']");
    await click(cards[0]);
    await click(cards[1]);
    expect(onApply.mock.calls).toEqual([[{ approval: "pending" }], [{ failedOnly: true }]]);
    expect(text(cards[2])).toContain("Warnings");
  });

  it("scrolls to the trace table and narrows it when an attention card is used", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    onTestFinished(() => void delete (Element.prototype as Partial<Element>).scrollIntoView);
    const views = [
      {
        key: "a",
        id: "FR-1",
        title: "A",
        path: "p/a.md",
        kind: "fr",
        approved: false,
        review: null,
        badge: null,
        req: null,
        splitReq: null,
        breakdown: null,
        tasks: { done: 0, total: 0 },
        tests: { passed: 0, failed: 0, total: 0 },
        releases: [],
        retired: null,
      },
      {
        key: "b",
        id: "FR-2",
        title: "B",
        path: "p/b.md",
        kind: "fr",
        approved: true,
        review: null,
        badge: null,
        req: null,
        splitReq: null,
        breakdown: null,
        tasks: { done: 0, total: 0 },
        tests: { passed: 0, failed: 0, total: 0 },
        releases: [],
        retired: null,
      },
    ];
    await mount(
      <DashboardSections
        views={views as never}
        repoPath="o/r"
        attention={attention}
        workCount={0}
        memberCount={null}
        charts={<p>c</p>}
        work={<p>w</p>}
      />,
    );
    expect(q("output").textContent).toBe("2 of 2");
    await click(qa("button").find((b) => b.textContent?.includes("Awaiting approval"))!);
    expect(q("output").textContent).toBe("1 of 2");
    expect(scroll).toHaveBeenCalledOnce();
    expect(q("#my-work")).toBeNull();
  });
});

describe("MyWork", () => {
  const item = (over: object) => ({
    path: "docs/T.md",
    id: "T-1",
    title: "Do it",
    status: "todo",
    href: "doc" as const,
    ...over,
  });
  const lists: MyWorkList[] = [
    {
      role: "developer",
      title: msg("pm.board.unassigned"),
      items: [item({})],
      more: 0,
      moreHref: "board-me",
      rest: [],
    },
    {
      role: "owner",
      title: msg("pm.board.unassigned"),
      items: [item({ href: "review", reviewId: "9", status: null, meta: msg("pm.permission.noRole") })],
      more: 2,
      moreHref: "reviews",
      rest: [],
    },
    { role: "client", title: msg("pm.board.unassigned"), items: [], more: 1, moreHref: "trace", rest: [] },
  ];

  it("links documents and reviews, tolerating a missing status, and links the overflow", async () => {
    await mount(<MyWork lists={lists} repoPath="o/r" />);
    expect(qa("a").map((a) => a.getAttribute("href"))).toEqual([
      "/repos/o/r/docs/T.md",
      "/repos/o/r/reviews/9",
      "/repos/o/r/reviews",
      "#trace",
    ]);
    expect(text(q("section[aria-label] ul li:nth-child(1)"))).toContain("To do");
    expect(qa("section[aria-label]")[2].textContent).toContain("Nothing to do");
  });
});

describe("RepoTable", () => {
  const repo = (name: string, priv: boolean): RepoSummary => ({
    owner: "o",
    name,
    fullName: `o/${name}`,
    private: priv,
    defaultBranch: "main",
    permission: "write",
  });

  it("searches, reports counts, resets and distinguishes private from public", async () => {
    await mount(<RepoTable repos={[repo("alpha", true), repo("beta", false)]} />);
    expect(qa("tbody tr").map((r) => r.textContent)).toEqual(["o/alphaPrivatewrite", "o/betaPublicwrite"]);
    expect(q("[aria-live]").textContent).toBe("2 repositories");
    await typeInto(byLabel("Search repositories"), "alp");
    expect(qa("tbody tr")).toHaveLength(1);
    expect(q("[aria-live]").textContent).toBe("1 of 2");
    await typeInto(byLabel("Search repositories"), "zzz");
    expect(q("tbody")).toBeNull();
    await click(qa("button").find((b) => b.textContent === "Clear search")!);
    expect(qa("tbody tr")).toHaveLength(2);
  });

  it("explains an empty account", async () => {
    await mount(<RepoTable repos={[]} />);
    expect(q("input")).toBeNull();
    expect(q("table")).toBeNull();
  });
});

describe("SkeletonOffer", () => {
  it("submits the create form, locking the button while pending", async () => {
    let finish!: (r: WriteResult) => void;
    const action = vi.fn(() => new Promise<WriteResult>((res) => (finish = res)));
    await mount(
      <SkeletonOffer
        owner="o"
        repo="r"
        init={[]}
        offer
        decision={{ allowed: true, via: "user" }}
        action={action}
        variant="alert"
      />,
    );
    const form = q<HTMLFormElement>("form");
    const { submit } = await import("@/tests/helpers/dom");
    await submit(form);
    expect(action).toHaveBeenCalled();
    expect(q("button").getAttribute("aria-busy")).toBe("true");
    expect(q<HTMLButtonElement>("button").disabled).toBe(true);
    await act(async () =>
      finish({ ok: true, message: msg("pm.board.sameStatus"), links: [{ label: "PR", url: "https://x/9" }] }),
    );
    expect(q("a[href='https://x/9']")).not.toBeNull();
    expect(q("button").getAttribute("aria-busy")).toBe("false");
    expect(q<HTMLButtonElement>("button").disabled).toBe(false);
  });

  it("links pending init PRs instead of offering a second one", async () => {
    await mount(
      <SkeletonOffer
        owner="o"
        repo="r"
        init={[{ id: "3", url: "https://x/pr/3" }]}
        offer
        decision={{ allowed: true, via: "user" }}
        action={vi.fn()}
        variant="empty"
      />,
    );
    expect(q("a").getAttribute("href")).toBe("https://x/pr/3");
    expect(q("form")).toBeNull();
  });
});

describe("server panels", () => {
  const member = (login: string, over: Partial<ReconciledMember>): ReconciledMember => ({
    login,
    roles: [],
    layers: [],
    permission: "read",
    state: "active",
    avatarUrl: null,
    ...over,
  });

  it("lists members with fallbacks, and counts each state", async () => {
    const out = await html(
      await MembersPanel({
        owner: "o",
        repo: "r",
        members: [
          member("kim", {
            roles: ["manager", "developer"],
            layers: ["frontend", "backend"],
            avatarUrl: "https://x/a.png",
          }),
          member("lee", { state: "role-required" }),
          member("park", { state: "no-access" }),
        ],
        editDecision: { allowed: false, reason: msg("pm.permission.noRole") },
        pendingMembers: [],
      }),
    );
    expect(out).toContain("frontend, backend");
    expect(out).toContain("manager");
    expect(out).toContain("disabled");
    expect(out).toContain("3 members");
    expect(out.match(/>-</g)).toHaveLength(4);
  });

  it("reports truncation and an empty warning list distinctly from a list of warnings", async () => {
    const base = { repoPath: "o/r", knownPaths: new Set(["docs/a.md"]) };
    const none = await html(await WarningsPanel({ ...base, warnings: [], truncated: false }));
    expect(none).toContain("No warnings");
    const trunc = await html(await WarningsPanel({ ...base, warnings: [], truncated: true }));
    expect(trunc).toContain("too large");
    expect(trunc).not.toContain("No warnings");
    const some = await html(
      await WarningsPanel({
        ...base,
        warnings: [
          { path: "docs/a.md", message: msg("pm.permission.noRole") },
          { path: "docs/gone.md", message: msg("pm.permission.noRole") },
        ],
        truncated: false,
      }),
    );
    expect(some).toContain("2 warnings");
    expect(some).toContain('href="/repos/o/r/docs/a.md"');
    expect(some).not.toContain('href="/repos/o/r/docs/gone.md"');
  });
});
