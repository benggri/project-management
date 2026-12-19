import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "@/i18n/translate";
import { createFakeVcs, membersFile } from "../lib/write/fake-vcs";
import { renderServer, routeParams } from "../helpers/server";

const h = vi.hoisted(() => ({ vcs: null as unknown, session: { tokens: null as unknown } }));

vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  usePathname: () => "/repos/o/r",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "geist" }), Geist_Mono: () => ({ variable: "geist-mono" }) }));
vi.mock("@/i18n/server", async () => {
  const { createTranslator } = await import("@/i18n/translate");
  return { getLocale: async () => "ko", getT: async () => createTranslator("ko") };
});
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (f: (v: unknown) => unknown) => f(h.vcs) }));
vi.mock("@/lib/session", () => ({ getSession: async () => h.session }));
vi.mock("@/components/dashboard/app-header", () => ({ AppHeader: () => <header>app-header</header> }));
vi.mock("@/components/dashboard/repo-list", () => ({ RepoList: () => <ul>repo-list</ul> }));
vi.mock("@/components/dashboard/dashboard-content", () => ({
  DashboardContent: async ({ params }: { params: Promise<{ owner: string; repo: string }> }) => {
    const { owner, repo } = await params;
    return <div>{`dashboard-content ${owner}/${repo}`}</div>;
  },
}));
const INSTALL_URL = "https://github.com/apps/pm/installations/new";
vi.mock("@/lib/env", async (orig) => ({
  ...(await orig<typeof import("@/lib/env")>()),
  appInstallUrl: () => INSTALL_URL,
}));
vi.mock("@/components/theme/theme-provider", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => <div data-theme>{children}</div> }));

import RootLayout, { generateMetadata } from "@/app/layout";
import Home from "@/app/page";
import ReposError from "@/app/repos/error";
import ReposLayout from "@/app/repos/layout";
import ReposPage from "@/app/repos/page";
import NewRepoPage from "@/app/repos/new/page";
import RepoLayout from "@/app/repos/[owner]/[repo]/layout";
import RepoDashboardPage from "@/app/repos/[owner]/[repo]/page";
import BoardPage from "@/app/repos/[owner]/[repo]/board/page";
import ReviewsPage from "@/app/repos/[owner]/[repo]/reviews/page";
import NewBugPage from "@/app/repos/[owner]/[repo]/bugs/new/page";
import NewReleasePage from "@/app/repos/[owner]/[repo]/releases/new/page";
import NewRequestPage from "@/app/repos/[owner]/[repo]/requests/new/page";
import NewTestPage from "@/app/repos/[owner]/[repo]/tests/new/page";
import MembersEditPage from "@/app/repos/[owner]/[repo]/members/edit/page";
import BreakdownPage from "@/app/repos/[owner]/[repo]/requirements/[id]/breakdown/page";
import SplitPage from "@/app/repos/[owner]/[repo]/requirements/[id]/split/page";
import DocNotFound from "@/app/repos/[owner]/[repo]/docs/[...path]/not-found";
import { VcsAuthError } from "@/lib/vcs";

const ko = createTranslator("ko");
const P = { owner: "o", repo: "r" };
const FR = "docs/requirements/functional/FR-001-login.md";
const REQ = "docs/requirements/REQ-001-login.md";
const TEST = "docs/test/TEST-001-login.md";
const STORY_DIR = "docs/development/epic/EPIC-001-a/story/STORY-001-s";
const frDoc = "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\n---\n\n본문\n";
const reqDoc = (status: string) =>
  `---\ntype: requirement\ntitle: 로그인\nx-pm-status: ${status}\nx-pm-author: alice\n---\n\n로그인 요구\n`;

const setup = (roles: string[] | null, extra: Record<string, string> = {}, opts: { permission?: "read" | "write" | "admin" } = {}) => {
  const f = createFakeVcs({
    permission: opts.permission,
    files: {
      ...(roles ? { "docs/members.md": membersFile({ kim: roles }) } : {}),
      [FR]: frDoc,
      [REQ]: reqDoc("accepted"),
      [TEST]: "---\ntype: test\ntitle: 로그인\nx-pm-status: ready\nx-pm-requirements:\n  - /requirements/functional/FR-001-login.md\n---\n\n# 로그인\n",
      "docs/development/epic/EPIC-001-a/epic.md": "---\ntype: epic\ntitle: E\n---\n\n# E\n",
      [`${STORY_DIR}/story.md`]: "---\ntype: story\ntitle: S\n---\n\n# S\n",
      [`${STORY_DIR}/task/TASK-001-a.md`]: "---\ntype: task\ntitle: T\nx-pm-status: todo\n---\n\n# T\n",
      ...extra,
    },
  });
  f.client.listMembers = async () => ["kim"].map((login) => ({ login, avatarUrl: "", permission: "write" as const }));
  h.vcs = f.client;
  return f;
};
const missingRepo = () => {
  const f = setup(["manager"]);
  f.client.getRepository = async () => null;
};
const NOT_FOUND = { digest: expect.stringContaining("404") };
const page = (el: Promise<React.ReactNode> | React.ReactNode) => Promise.resolve(el).then((n) => renderServer(n));

beforeEach(() => {
  h.session = { tokens: null };
  setup(["owner", "manager", "qa"]);
});

describe("app shell pages", () => {
  it("localizes the root layout and metadata", async () => {
    const meta = await generateMetadata();
    expect(meta.description).toBe(ko.t("common.appDescription"));
    const html = await renderServer(<RootLayout params={Promise.resolve({})}>{<p>child</p>}</RootLayout>);
    expect(html).toContain("child");
    expect(html).toContain(ko.t("common.skipToMain"));
    expect(html).toContain("geist-mono");
  });

  it.each([
    [null, "/login"],
    [{ access: "x" }, "/repos"],
  ])("redirects the root according to the session (%j)", async (tokens, target) => {
    h.session = { tokens };
    await expect(renderServer(<Home />)).rejects.toMatchObject({ digest: expect.stringContaining(target) });
  });

  it("shows the repository list page with a link to create one", async () => {
    const html = await page(ReposPage());
    expect(html).toContain(ko.t("shell.repos.title"));
    expect(html).toContain('href="/repos/new"');
    expect(html).toContain("repo-list");
    const layout = await page(ReposLayout({ children: <p>inner</p> } as never));
    expect(layout).toContain("app-header");
    expect(layout.indexOf("app-header")).toBeLessThan(layout.indexOf("inner"));
  });

  it("renders the repos error screen and retries", async () => {
    const reset = vi.fn();
    const html = await renderServer(<ReposError error={new Error("x")} reset={reset} />);
    expect(html).toContain(ko.t("shell.repos.errorTitle"));
    expect(html).toContain(ko.t("shell.retry"));
    expect(html).toContain('href="/repos"');
  });

  it("renders the dashboard page and the not-found screen", async () => {
    expect(await page(RepoDashboardPage(routeParams(P)))).toContain("dashboard-content o/r");
    expect(await page(DocNotFound())).toContain(ko.t("shell.docNotFound.title"));
  });

  it("shows the install link only when some owners are hidden from the app", async () => {
    const f = setup(["owner"]);
    f.client.listCreatableOwners = async () => [
      { login: "kim", kind: "user", admin: true },
      { login: "acme", kind: "org", admin: true },
    ];
    f.client.listInstallations = async () => [{ account: "kim", allRepositories: true }] as never;
    const hidden = await page(NewRepoPage());
    expect(hidden).toContain(ko.t("shell.repos.newRepo"));
    expect(hidden).toContain(ko.t("forms.repo.installFirst"));
    expect(hidden).toContain(`href="${INSTALL_URL}"`);

    f.client.listInstallations = async () => [{ account: "kim", allRepositories: true }, { account: "acme", allRepositories: true }] as never;
    const shown = await page(NewRepoPage());
    expect(shown).not.toContain(INSTALL_URL);
    expect(shown).not.toContain(ko.t("forms.repo.installFirst"));
    expect(shown).toContain(ko.t("forms.repo.mine", { login: "kim" }));
  });
});

describe("repository layout", () => {
  const render = () => page(RepoLayout({ params: Promise.resolve(P), children: <p>body</p> }));

  it("shows the sidebar with the review count", async () => {
    const html = await render();
    expect(html).toContain('<main id="main" class="min-w-0 flex-1 p-6"><p>body</p></main>');
    expect(html).toContain(ko.t("shell.nav.dashboard"));
    expect(html).toContain('href="/repos/o/r"');
  });

  it("falls back to a sidebar without counts when the repository cannot be loaded", async () => {
    missingRepo();
    expect(await render()).toContain(ko.t("shell.nav.dashboard"));
  });

  it("falls back for other load errors but redirects for an expired session", async () => {
    const f = setup(["manager"]);
    f.client.readDocs = async () => {
      throw new Error("boom");
    };
    expect(await render()).toContain(ko.t("shell.nav.dashboard"));
    f.client.readDocs = async () => {
      throw new VcsAuthError("expired");
    };
    await expect(render()).rejects.toBeInstanceOf(VcsAuthError);
  });
});

describe("board page", () => {
  it("renders the board", async () => {
    expect(await page(BoardPage(routeParams(P)))).toContain("TASK-001");
  });

  it("is not found without the repository", async () => {
    missingRepo();
    await expect(page(BoardPage(routeParams(P)))).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("reviews page", () => {
  it("renders the heading and an empty list", async () => {
    expect(await page(ReviewsPage(routeParams(P)))).toContain(ko.t("review.heading"));
  });

  it("is not found without the repository", async () => {
    missingRepo();
    await expect(page(ReviewsPage(routeParams(P)))).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("create form pages", () => {
  const heading = (key: Parameters<typeof ko.t>[0]) => ko.t(key);

  it("shows the bug form to someone allowed to report, and the reason otherwise", async () => {
    expect(await page(NewBugPage(routeParams(P)))).toContain(heading("forms.bug.heading"));
    setup(["developer"]);
    const html = await page(NewBugPage(routeParams(P)));
    expect(html).toContain(heading("forms.create"));
    expect(html).toContain("disabled");
  });

  it("accepts a test path to start the bug from", async () => {
    const el = await NewBugPage({ params: Promise.resolve(P), searchParams: Promise.resolve({ test: TEST }) } as never);
    expect(await renderServer(el)).toContain(heading("forms.bug.heading"));
  });

  it("explains a missing repository on the bug form", async () => {
    missingRepo();
    expect(await page(NewBugPage(routeParams(P)))).toContain(ko.msg({ key: "pm.permission.noWrite" }));
  });

  it("shows the release form, the reason, and a missing repository", async () => {
    expect(await page(NewReleasePage(routeParams(P)))).toContain(heading("forms.release.heading"));
    setup(["developer"]);
    expect(await page(NewReleasePage(routeParams(P)))).toContain("disabled");
    missingRepo();
    expect(await page(NewReleasePage(routeParams(P)))).toContain(ko.msg({ key: "pm.permission.noWrite" }));
  });

  it("shows the test form, the reason, and a missing repository", async () => {
    setup(["qa"]);
    const el = await NewTestPage({ params: Promise.resolve(P), searchParams: Promise.resolve({ requirement: FR }) } as never);
    expect(await renderServer(el)).toContain(heading("forms.test.heading"));
    setup(["developer"]);
    expect(await page(NewTestPage(routeParams(P)))).toContain("disabled");
    missingRepo();
    expect(await page(NewTestPage(routeParams(P)))).toContain(ko.msg({ key: "pm.permission.noWrite" }));
  });

  it("shows the request form, a proxy option for managers, and the reason otherwise", async () => {
    expect(await page(NewRequestPage(routeParams(P)))).toContain(heading("forms.request.heading"));
    setup(null, {}, { permission: "read" });
    const html = await page(NewRequestPage(routeParams(P)));
    expect(html).toContain(heading("forms.request.submit"));
    expect(html).toContain("disabled");
    missingRepo();
    expect(await page(NewRequestPage(routeParams(P)))).toContain(ko.msg({ key: "pm.permission.noWrite" }));
  });
});

describe("members edit page", () => {
  it("shows the editor", async () => {
    expect(await page(MembersEditPage(routeParams(P)))).toContain(ko.msg({ key: "forms.members.heading" }));
  });

  it("explains when the viewer cannot edit", async () => {
    setup(["developer"]);
    expect(await page(MembersEditPage(routeParams(P)))).toContain(ko.t("forms.members.cannotEdit"));
  });

  it("explains that a members file is needed when there is none", async () => {
    setup(null, {}, { permission: "admin" });
    expect(await page(MembersEditPage(routeParams(P)))).toContain(ko.t("forms.members.cannotEdit"));
  });

  it("asks to initialise members first when the file cannot be read", async () => {
    const f = setup(["owner"]);
    f.client.readFile = async () => null;
    expect(await page(MembersEditPage(routeParams(P)))).toContain(ko.t("forms.members.initFirst"));
  });

  it("links to the members change that is already open", async () => {
    const f = setup(["owner"]);
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/members", head);
    await f.client.createChangeRequest(f.ref, { head: "pm/members", base: "main", title: "m", body: "", labels: ["pm:members"] });
    const html = await page(MembersEditPage(routeParams(P)));
    expect(html).toContain("https://github.com/o/r/pull/1");
  });

  it("is not found without the repository", async () => {
    missingRepo();
    await expect(page(MembersEditPage(routeParams(P)))).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("requirement pages", () => {
  const withId = { ...P, id: "FR-001" };

  it("shows the breakdown form or the reason", async () => {
    expect(await page(BreakdownPage(routeParams(withId)))).toContain("FR-001");
    setup(["developer"]);
    expect(await page(BreakdownPage(routeParams(withId)))).toContain("disabled");
  });

  it("breakdown is not found for an unknown requirement or repository", async () => {
    await expect(page(BreakdownPage(routeParams({ ...P, id: "FR-404" })))).rejects.toMatchObject(NOT_FOUND);
    missingRepo();
    await expect(page(BreakdownPage(routeParams(withId)))).rejects.toMatchObject(NOT_FOUND);
  });

  it("shows the split form for an accepted requirement", async () => {
    expect(await page(SplitPage(routeParams({ ...P, id: "REQ-001" })))).toContain(ko.t("forms.split.heading", { id: "REQ-001" }));
  });

  it("explains that only accepted requirements can be split, and why a viewer cannot", async () => {
    setup(["manager"], { [REQ]: reqDoc("in-review") });
    expect(await page(SplitPage(routeParams({ ...P, id: "REQ-001" })))).toContain(ko.t("write.split.notAccepted"));
    setup(["developer"]);
    expect(await page(SplitPage(routeParams({ ...P, id: "REQ-001" })))).toContain(ko.t("forms.createPr"));
  });

  it("split is not found for an unknown requirement or repository", async () => {
    await expect(page(SplitPage(routeParams({ ...P, id: "REQ-9" })))).rejects.toMatchObject(NOT_FOUND);
    missingRepo();
    await expect(page(SplitPage(routeParams({ ...P, id: "REQ-001" })))).rejects.toMatchObject(NOT_FOUND);
  });
});
