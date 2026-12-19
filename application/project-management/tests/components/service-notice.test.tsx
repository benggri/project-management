import { renderToReadableStream } from "react-dom/server";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Decision } from "@/lib/pm/permissions";

const NOTICE = "저장소 쓰기 권한이 없어 GitHub App이 대신 PR을 만듭니다. 작성자로 회원님이 기록됩니다.";
let decision: Decision = { allowed: true, via: "service" };
vi.mock("@/i18n/server", async () => ({ getLocale: async () => "ko", getT: async () => (await import("@/tests/helpers/i18n")).ko }));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: unknown) => unknown) => fn({}) }));
vi.mock("@/lib/pm/permissions", async (orig) => ({
  ...(await orig<typeof import("@/lib/pm/permissions")>()),
  can: () => decision,
}));
vi.mock("@/lib/write/context", async (orig) => ({
  ...(await orig<typeof import("@/lib/write/context")>()),
  loadRepoState: async () => ({}),
  permissionContext: () => ({}),
}));
vi.mock("@/app/repos/[owner]/[repo]/requests/new/actions", () => ({ createRequestAction: vi.fn() }));
vi.mock("@/components/write/request-form", () => ({ RequestForm: () => createElement("form") }));

import NewRequestPage from "@/app/repos/[owner]/[repo]/requests/new/page";

async function html(el: React.ReactElement) {
  const stream = await renderToReadableStream(el);
  await stream.allReady;
  return new Response(stream).text();
}
const page = () => NewRequestPage({ params: Promise.resolve({ owner: "o", repo: "r" }) } as never);

beforeEach(() => {
  decision = { allowed: true, via: "service" };
});

describe("new request page service notice", () => {
  it("shows the delegation notice above the form for service decisions", async () => {
    expect(await html(page())).toContain(NOTICE);
  });

  it("hides the notice for user decisions", async () => {
    decision = { allowed: true, via: "user" };
    expect(await html(page())).not.toContain("GitHub App이 대신");
  });
});

const crBase = {
  id: "5", url: "u", title: "t", body: "", state: "open", baseBranch: "main", headBranch: "pm/req-001-abcd", headSha: "s",
  author: "app[bot]", labels: ["pm:request"], changedPaths: ["docs/requirements/REQ-001.md"], addedPaths: ["docs/requirements/REQ-001.md"],
  fromFork: false, byService: true, mergeable: true, createdAt: "2026-12-17T00:00:00Z", updatedAt: "2026-12-17T00:00:00Z",
};
let cr: Record<string, unknown> = crBase;
const reviewVcs = {
  getChangeRequest: async () => cr,
  readFile: async () => ({ content: "---\ntype: requirement\ntitle: t\nx-pm-author: kim\n---\n\n본문\n", blobSha: "b" }),
  listReviews: async () => [],
};
vi.mock("@/components/write/doc-edit-form", () => ({ DocEditForm: () => createElement("form", null, "EDIT-FORM") }));
vi.mock("@/components/write/review-actions", () => ({ ReviewActions: () => null }));
vi.mock("@/components/write/review-thread", () => ({ ReviewThread: () => null }));
vi.mock("@/components/dashboard/local-time", () => ({ LocalTime: () => null }));
vi.mock("@/components/editor/markdown-view", () => ({ MarkdownView: () => null }));
vi.mock("@/app/repos/[owner]/[repo]/reviews/[id]/actions", () => ({ commentAction: vi.fn(), decideAction: vi.fn(), editAction: vi.fn() }));

describe("review page service author line and edit notice", () => {
  const renderReview = async () => {
    vi.doMock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: unknown) => unknown) => fn(reviewVcs) }));
    vi.resetModules();
    const { default: ReviewPage } = await import("@/app/repos/[owner]/[repo]/reviews/[id]/page");
    return html(ReviewPage({ params: Promise.resolve({ owner: "o", repo: "r", id: "5" }) } as never));
  };
  const stubState = () => ({
    ref: { owner: "o", name: "r" },
    repo: { defaultBranch: "main" },
    docs: [],
    changeRequests: [],
  });

  it("shows the bot-created line and the edit notice for a delegated author", async () => {
    vi.doMock("@/lib/write/context", async (orig) => ({
      ...(await orig<typeof import("@/lib/write/context")>()),
      loadRepoState: async () => stubState(),
      permissionContext: () => ({}),
    }));
    cr = { ...crBase, body: "Refs x\n\n작성자: @kim (GitHub App 대리 작성)" };
    const out = await renderReview();
    expect(out).toContain("kim이(가) GitHub App으로 대신 만든 변경 요청입니다");
    expect(out).toContain(NOTICE);
    expect(out).toContain("EDIT-FORM");
  });

  it("shows neither for a human-written PR with a forged line", async () => {
    cr = { ...crBase, byService: false, body: "작성자: @kim (GitHub App 대리 작성)" };
    const out = await renderReview();
    expect(out).not.toContain("대신 만든 변경 요청입니다");
  });
});
