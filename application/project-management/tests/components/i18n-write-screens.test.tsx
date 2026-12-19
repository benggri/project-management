import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const router = { refresh: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  usePathname: () => "/repos/o/r/board",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));

import { I18nProvider } from "@/tests/helpers/provider";
import { WorkBoard } from "@/components/board/work-board";
import { BreakdownForm } from "@/components/write/breakdown-form";
import { BugForm } from "@/components/write/bug-form";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { NewRepoForm } from "@/components/write/new-repo-form";
import { ReleaseForm } from "@/components/write/release-form";
import { RequestForm } from "@/components/write/request-form";
import { ReviewActions } from "@/components/write/review-actions";
import { ReviewList } from "@/components/write/review-list";
import { ReviewThread } from "@/components/write/review-thread";
import { SplitForm } from "@/components/write/split-form";
import { TestForm } from "@/components/write/test-form";
import { LifecycleForm } from "@/components/write/lifecycle-form";
import { msg } from "@/i18n/types";
import type { BoardData } from "@/lib/write/board";
import type { LifecycleFormData } from "@/lib/write/lifecycle";

const HANGUL = /[\uac00-\ud7a3]/;
const ALLOW = { allowed: true, via: "user" } as const;
const action = vi.fn();
const render = (locale: "ko" | "en", node: React.ReactNode) => renderToStaticMarkup(<I18nProvider locale={locale}>{node}</I18nProvider>);
const en = (node: React.ReactNode) => render("en", node);

describe("forms render in english", () => {
  it("request registration and replacement-style fields", () => {
    const html = en(<RequestForm owner="o" repo="r" canProxy action={action} />);
    expect(html).not.toMatch(HANGUL);
    for (const text of ["Title", "Body", "Write on behalf of someone", "Submit request"]) expect(html).toContain(text);
    expect(html).toMatch(/<button[^>]*>Submit request<\/button>/);
    const ko = render("ko", <RequestForm owner="o" repo="r" canProxy action={action} />);
    for (const text of ["제목", "본문", "대리 작성", "요청 등록"]) expect(ko).toContain(text);
  });

  it("lifecycle form: replace, request replacement, retire and restore", () => {
    const data: LifecycleFormData = {
      path: "docs/TASK-001-a.md",
      id: "TASK-001",
      type: "task",
      title: "T",
      body: "B",
      baseBlobSha: "sha",
      reviewed: false,
      retired: false,
      supersededBy: null,
      decision: ALLOW,
      lock: null,
      candidates: [{ path: "docs/TASK-002-b.md", id: "TASK-002", title: "Other" }],
      referencing: [{ path: "docs/x.md", id: "X-1", title: "x", type: "fr" }],
    };
    const direct = en(<LifecycleForm owner="o" repo="r" data={data} action={action} />);
    for (const text of ["Method", "Replace with a new document", "Replace with an existing document", "Retire", "Title", "Body", "Cancel", "Referencing documents", "1 document refers to this one."]) expect(direct).toContain(text);
    expect(direct).toMatch(/<button[^>]*>Replace<\/button>/);
    const reviewed = en(<LifecycleForm owner="o" repo="r" data={{ ...data, reviewed: true }} action={action} />);
    expect(reviewed).toMatch(/<button[^>]*>Request replacement<\/button>/);
    expect(reviewed).toContain("Takes effect when an owner approves");
    const restore = en(<LifecycleForm owner="o" repo="r" data={{ ...data, retired: true, reviewed: true, supersededBy: null }} action={action} />);
    expect(restore).toContain("This document is retired");
    expect(restore).toMatch(/<button[^>]*>Request restore<\/button>/);
    for (const html of [direct, reviewed, restore]) expect(html).not.toMatch(HANGUL);
  });

  it("bug, test, release forms use the entity names", () => {
    const bug = en(<BugForm owner="o" repo="r" action={action} data={{ test: null, stories: [{ path: "s", label: "S" }], defaultStory: null, defaultBody: "", candidates: {}, decision: ALLOW }} />);
    const test = en(<TestForm owner="o" repo="r" action={action} data={{ start: null, requirements: [{ path: "p", id: "FR-1", title: "t", status: "approved" }], decision: ALLOW }} />);
    const release = en(<ReleaseForm owner="o" repo="r" action={action} data={{ today: "2026-01-01", requirements: [{ path: "p", id: "FR-1", title: "t" }], tasks: [{ path: "q", id: "TASK-1", title: "t", requirements: ["p"] }], decision: ALLOW }} />);
    for (const html of [bug, test, release]) expect(html).not.toMatch(HANGUL);
    expect(bug).toContain("Story");
    expect(test).toContain("Linked requirements");
    expect(release).toContain("Included requirements");
  });

  it("breakdown, split, new repo and editor", () => {
    const breakdown = en(
      <BreakdownForm
        owner="o"
        repo="r"
        action={action}
        data={{ start: { id: "FR-1", title: "t", path: "p" }, decision: ALLOW, requirementChoices: [], epics: [{ path: "e", id: "EPIC-1", title: "E" }], stories: [], candidates: { task: {}, ops: [] } }}
      />,
    );
    const split = en(<SplitForm owner="o" repo="r" reqId="REQ-1" action={action} />);
    const repo = en(<NewRepoForm owners={[{ kind: "user", login: "me", admin: true }, { kind: "org", login: "acme", admin: true }]} action={action as never} />);
    const editor = en(<MarkdownEditor name="body" value="" onChange={() => {}} label="Body" />);
    for (const html of [breakdown, split, repo, editor]) expect(html).not.toMatch(HANGUL);
    expect(repo).toContain("me (my account)");
    expect(editor).toContain("Preview");
  });
});

describe("board renders in english", () => {
  const card = { path: "p", id: "TASK-1", title: "A", type: "task", status: "todo", rawStatus: "todo", assignee: "me", layer: "frontend", storyPath: null, storyLabel: null, review: { id: "7", url: "https://x" }, lock: null } satisfies BoardData["cards"][number];
  const data: BoardData = { cards: [card], viewer: "me", roles: ["developer"], canEdit: ALLOW, canAssign: ALLOW, candidates: { task: {}, bug: {}, ops: [] }, stories: [] };

  it("title, filters, card and pending line", () => {
    const html = en(<WorkBoard owner="o" repo="r" data={data} action={vi.fn()} limit={{ max: 10, message: msg("pm.board.none") }} />);
    expect(html).toContain("Work board");
    for (const text of ["Type", "Layer", "Assignee", "No assignee", "To do", "In progress", "Testing", "Done"]) expect(html).toContain(text);
    expect(html).toContain("TASK-1 A, To do, assignee me");
    expect(html).toContain("FE · @me");
    expect(html).toContain("TASK-1 menu");
    expect(html).toContain("TASK-1 details");
    expect(html).toContain("Ops task");
    expect(html).toContain("0 pending changes");
    expect(html).toContain("assignee me");
    expect(html).toContain("Change in review #7");
    expect(html).not.toMatch(HANGUL);
  });
});

describe("review actions render in english", () => {
  const props: ComponentProps<typeof ReviewActions> = { owner: "o", repo: "r", changeRequestId: "3", expectedHeadSha: "abc", kind: "REQ", isEdit: false, decision: ALLOW, action };

  it("shows the lifecycle PR button text", () => {
    const html = en(<ReviewActions {...props} lifecycle="retire" />);
    expect(html).toContain("Approve retirement");
    expect(html).toContain("Reject…");
    expect(html).toContain("Close change request");
    expect(html).not.toMatch(HANGUL);
  });

  it("plain, edit and blocked variants", () => {
    expect(en(<ReviewActions {...props} />)).toContain("Accept");
    expect(en(<ReviewActions {...props} isEdit />)).toContain("Accept change");
    expect(en(<ReviewActions {...props} kind="NFR" />)).toContain("Approve");
    const blocked = en(<ReviewActions {...props} decision={{ allowed: false, reason: { key: "pm.board.sameStatus" } }} lifecycle="restore" />);
    expect(blocked).toContain("Approve restore");
  });

  it("thread and list", () => {
    const thread = en(
      <ReviewThread owner="o" repo="r" changeRequestId="3" decision={ALLOW} action={action} entries={[{ author: "a", body: "ok", at: "2026-01-01T00:00:00Z", verdict: "approve" }]} />,
    );
    expect(thread).toContain("Approved");
    expect(thread).toContain("Post comment");
    expect(en(<ReviewThread owner="o" repo="r" changeRequestId={null} decision={ALLOW} action={action} entries={[]} />)).toContain("No comments yet");
    expect(en(<ReviewList owner="o" repo="r" rows={[]} />)).toContain("No documents in review");
  });
});
