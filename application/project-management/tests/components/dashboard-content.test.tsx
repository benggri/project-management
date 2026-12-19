import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/tests/helpers/provider";
import type { Permission, VcsClient } from "@/lib/vcs/types";

const state: { vcs: Partial<VcsClient> } = { vcs: {} };
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: VcsClient) => unknown) => fn(state.vcs as VcsClient) }));
vi.mock("@/i18n/server", async () => ({ getT: async () => (await import("@/tests/helpers/i18n")).en }));
vi.mock("@/lib/vcs", () => ({ installUrl: () => null }));
vi.mock("@/app/repos/[owner]/[repo]/actions", () => ({ initSkeletonAction: vi.fn() }));
vi.mock("@/components/dashboard/retry-button", () => ({ RetryButton: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import { DashboardContent } from "@/components/dashboard/dashboard-content";

const doc = (path: string, fm: string) => ({ path, content: `---\n${fm}\n---\n# ${path}\n` });
const REQ_DOCS = [
  doc("docs/index.md", "type: index"),
  doc("docs/members.md", "type: members\nx-pm-members:\n  - login: kim\n    roles: [manager, developer]"),
  doc("docs/requirements/REQ-001-a.md", "type: requirement\nx-pm-status: accepted"),
  doc("docs/requirements/functional/FR-001-a.md", "type: functional-requirement\nx-pm-status: approved"),
  doc("docs/development/TASK-001-a.md", "type: task\nx-pm-status: todo\nx-pm-assignee: kim"),
];

const initCr = {
  changeRequest: {
    id: "42",
    url: "https://git.test/pull/42",
    title: "init",
    body: "",
    state: "open" as const,
    baseBranch: "main",
    headBranch: "pm/init",
    headSha: "s",
    author: "kim",
    labels: ["pm:init"],
    changedPaths: [],
    addedPaths: [],
    fromFork: false,
    createdAt: "2026-01-01T00:00:00Z",
  },
  docs: [],
  filesTruncated: false,
};

function fake(
  permission: Permission,
  docs: { path: string; content: string }[],
  changeRequests: unknown[] = [],
): Partial<VcsClient> {
  return {
    getViewer: async () => ({ login: "kim", name: null, avatarUrl: "", commitEmail: "k@x.test" }),
    getRepository: async () => ({ owner: "o", name: "r", fullName: "o/r", private: true, defaultBranch: "main", permission }),
    listMembers: async () => [{ login: "kim", avatarUrl: "a", permission: "write" as const }],
    readDocs: async () => ({ commitSha: "abc1234", docs, truncated: false, changeRequests: changeRequests as never }),
    tagExists: async () => true,
    listCommitDates: async () => ({ dates: [], truncated: false }),
  };
}

// async server components (RepoMeta, ChartsSection, panels) need the streaming renderer
const render = async (locale: "ko" | "en" = "en") => {
  const stream = await renderToReadableStream(
    <I18nProvider locale={locale}>{await DashboardContent({ params: Promise.resolve({ owner: "o", repo: "r" }) })}</I18nProvider>,
  );
  await stream.allReady;
  return new Response(stream).text();
};

beforeEach(() => {
  state.vcs = fake("write", REQ_DOCS);
});

describe("DashboardContent", () => {
  it("offers to create the skeleton in an empty repository", async () => {
    state.vcs = fake("write", []);
    const html = await render();
    expect(html).toContain("The docs/ skeleton is missing");
    expect(html).toContain("o/r");
    expect(html).toContain("Back to repositories");
  });

  it("renders the full dashboard with the sections a manager can use", async () => {
    state.vcs = fake("admin", REQ_DOCS);
    const html = await render();
    expect(html).toContain('id="trace"');
    expect(html).toContain('id="work"');
    expect(html).toContain('id="charts"');
    expect(html).toContain("/repos/o/r/requirements/REQ-001/split");
    expect(html).toContain("My work");
    expect(html).toContain("TASK-001");
  });

  it("omits the split entry and my-work when there is nothing to show", async () => {
    state.vcs = fake("read", REQ_DOCS.filter((d) => !d.path.includes("REQ-001") && !d.path.includes("TASK")));
    const html = await render("ko");
    expect(html).not.toContain("/split");
    expect(html).not.toContain("내 작업</h2>");
  });
});

describe("DashboardContent with a pending skeleton request", () => {
  it("links to the open init request in the empty state and the dashboard alert", async () => {
    state.vcs = fake("write", [], [initCr]);
    expect(await render()).toContain("https://git.test/pull/42");
    state.vcs = fake("write", REQ_DOCS, [initCr]);
    expect(await render("ko")).toContain("https://git.test/pull/42");
  });
});
