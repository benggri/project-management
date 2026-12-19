import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "@/i18n/translate";
import { createFakeVcs, membersFile } from "../lib/write/fake-vcs";
import { renderServer, routeParams } from "../helpers/server";

const h = vi.hoisted(() => ({ vcs: null as unknown }));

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
vi.mock("@/i18n/server", async () => {
  const { createTranslator } = await import("@/i18n/translate");
  return { getLocale: async () => "ko", getT: async () => createTranslator("ko") };
});
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (f: (v: unknown) => unknown) => f(h.vcs) }));

import DocDetailPage from "@/app/repos/[owner]/[repo]/docs/[...path]/page";

const ko = createTranslator("ko");
const STORY_DIR = "docs/development/epic/EPIC-001-a/story/STORY-001-s";
const TASK = `${STORY_DIR}/task/TASK-001-a.md`;
const FR = "docs/requirements/functional/FR-001-login.md";
const REQ = "docs/requirements/REQ-001-login.md";
const TEST = "docs/test/TEST-001-login.md";
const NOT_FOUND = { digest: expect.stringContaining("404") };

const task = (extra = "") => `---\ntype: task\ntitle: 작업\nx-pm-status: todo\n${extra}---\n\n# 작업\n`;
const fr = (extra = "") =>
  `---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\n${extra}---\n\n본문\n`;

const setup = (roles: string[] | null, extra: Record<string, string> = {}, permission: "read" | "write" | "admin" = "admin") => {
  const f = createFakeVcs({
    permission,
    files: {
      ...(roles ? { "docs/members.md": membersFile({ kim: roles }) } : {}),
      [FR]: fr("x-pm-issue: https://github.com/o/r/issues/7\n"),
      [REQ]: "---\ntype: requirement\ntitle: 요청\nx-pm-status: accepted\nx-pm-author: alice\n---\n\n요청\n",
      [TEST]: "---\ntype: test\ntitle: 로그인\nx-pm-status: ready\n---\n\n# 로그인\n",
      "docs/development/epic/EPIC-001-a/epic.md": "---\ntype: epic\ntitle: E\n---\n\n# E\n",
      [`${STORY_DIR}/story.md`]: "---\ntype: story\ntitle: S\n---\n\n# S\n",
      [TASK]: task(),
      ...extra,
    },
  });
  f.client.listMembers = async () => [{ login: "kim", avatarUrl: "", permission: "write" as const }];
  h.vcs = f.client;
  return f;
};

const segs = (path: string) => path.replace(/^docs\//, "").split("/");
const render = (path: string | string[]) =>
  renderServer(DocDetailPage(routeParams({ owner: "o", repo: "r", path: Array.isArray(path) ? path : segs(path) })));

beforeEach(() => {
  setup(["owner", "manager", "qa"]);
});

describe("doc detail page", () => {
  it("shows a work document with edit and lifecycle entries for a manager", async () => {
    const html = await render(TASK);
    expect(html).toContain("작업");
    expect(html).toContain(ko.t("detail.actions.lifecycle"));
  });

  it("offers breakdown and a test for a requirement, and the conversation of its issue", async () => {
    const f = setup(["manager"]);
    await f.client.createConversation(f.ref, { title: "FR", body: "b", labels: [] });
    await f.client.commentConversation(f.ref, "1", "댓글 하나");
    const html = await render(FR);
    expect(html).toContain(ko.t("detail.actions.breakdown"));
    expect(html).toContain(ko.t("detail.actions.writeTest"));
    expect(html).toContain("/tests/new?requirement=");
  });

  it("falls back to the reason when the viewer lacks the role", async () => {
    setup(["developer"]);
    const html = await render(FR);
    expect(html).toContain("disabled");
    expect(html).toContain(ko.t("detail.actions.breakdown"));
  });

  it("explains why a work document cannot be edited", async () => {
    setup(["qa"]);
    expect(await render(TASK)).toContain(ko.msg({ key: "pm.permission.needRole", params: { role: "manager" } }));
  });

  it("shows the test record form and a bug entry for a ready test", async () => {
    setup(["qa"]);
    const html = await render(TEST);
    expect(html).toContain(ko.t("write.test.createBug"));
  });

  it("asks for a ready test before recording a run", async () => {
    setup(["qa"], { [TEST]: "---\ntype: test\ntitle: 로그인\nx-pm-status: draft\n---\n\n# 로그인\n" });
    expect(await render(TEST)).toContain(ko.msg({ key: "pm.testRun.needReady" }));
  });

  it("offers restore for a retired document and hides the rest", async () => {
    setup(["manager"], { [TASK]: task("status: deprecated\n") });
    const html = await render(TASK);
    expect(html).toContain(ko.t("detail.actions.restore"));
    expect(html).not.toContain(ko.t("detail.actions.lifecycle"));
  });

  it("does not offer lifecycle for types that have none or while members are unknown", async () => {
    setup(["manager"]);
    expect(await render("docs/development/epic/EPIC-001-a/epic.md")).not.toContain(ko.t("detail.actions.lifecycle"));
    setup(null);
    expect(await render(TASK)).not.toContain(ko.t("detail.actions.lifecycle"));
  });

  it("points to the review screen for a document still under review and notes a pending lifecycle change", async () => {
    const f = setup(["owner", "manager"]);
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/new", head);
    await f.client.commitFiles(f.ref, "pm/new", {
      message: "m",
      files: [{ path: "docs/requirements/REQ-002-new.md", content: "---\ntype: requirement\ntitle: 신규\nx-pm-author: alice\nx-pm-issue: https://github.com/o/r/issues/7\n---\n\n본문\n", baseBlobSha: null }],
    });
    await f.client.createChangeRequest(f.ref, { head: "pm/new", base: "main", title: "[REQ-002] 신규", body: "", labels: ["pm:request"] });
    const html = await render("requirements/REQ-002-new.md");
    expect(html).toContain(ko.t("detail.conversation.leaveInReview"));
    expect(html).toContain("/repos/o/r/reviews/1");
  });

  it("renders the lifecycle form under <doc>/lifecycle", async () => {
    const html = await render([...segs(TASK), "lifecycle"]);
    expect(html).toContain("TASK-001");
    expect(html).toContain(ko.t("forms.lifecycle.methodRetire"));
    expect(html).toContain(ko.t("forms.lifecycle.methodNew"));
  });

  it("is not found for bad paths, a missing document or repository", async () => {
    await expect(render([".."])).rejects.toMatchObject(NOT_FOUND);
    await expect(render("requirements/none.md")).rejects.toMatchObject(NOT_FOUND);
    const f = setup(["manager"]);
    f.client.getRepository = async () => null;
    await expect(render(TASK)).rejects.toMatchObject(NOT_FOUND);
  });
});
