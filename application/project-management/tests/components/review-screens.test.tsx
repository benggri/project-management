// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

import { ReviewActions } from "@/components/write/review-actions";
import { ReviewList } from "@/components/write/review-list";
import { ReviewThread, type ThreadEntry } from "@/components/write/review-thread";
import { msg } from "@/i18n/types";
import type { ReviewRow } from "@/lib/pm/review";
import type { WriteResult } from "@/lib/write/result";
import { byText, click, host, mount, open, q, qa, submit, type } from "@/tests/helpers/dom";

const ok: WriteResult = { ok: true, message: msg("pm.board.sameStatus"), links: [] };
const bad: WriteResult = { ok: false, code: "conflict", message: msg("write.conflict"), links: [] };
const ALLOW = { allowed: true, via: "user" } as const;
const DENY = { allowed: false, reason: msg("pm.permission.notEditableHere") } as const;
type Action = (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
const dialog = () => document.querySelector<HTMLElement>("[role=dialog]")!;
const dq = <T extends Element = HTMLElement>(sel: string) => dialog().querySelector<T>(sel)!;

describe("ReviewList", () => {
  const row = (id: string, over: Partial<ReviewRow> = {}): ReviewRow => ({
    changeRequestId: id,
    docId: `REQ-${id}`,
    title: `Title ${id}`,
    kind: "REQ",
    badge: "in-review",
    labels: [],
    author: "amy",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T03:04:00Z",
    ...over,
  });

  it("shows an empty state", async () => {
    await mount(<ReviewList owner="o" repo="r" rows={[]} />, "en");
    expect(q("h2").textContent).toBe("No documents in review");
    expect(qa("[role=grid],table")).toHaveLength(0);
  });

  it("lists reviews with links, badges and label fallback, sortable by document", async () => {
    const rows = [row("2", { labels: ["a", "b"], badge: "changes-requested" }), row("1", { docId: "REQ-0001" })];
    await mount(<ReviewList owner="o" repo="r" rows={rows} />, "ko");
    const links = qa<HTMLAnchorElement>("a[href*='/reviews/']");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/repos/o/r/reviews/1", "/repos/o/r/reviews/2"]);
    expect(host.textContent).toContain("a, b");
    expect(host.textContent).toContain("-");
    expect(host.textContent).toContain("amy");
    expect(qa("time")).toHaveLength(2);
    const sortButton = byText("button", "문서") ?? qa("button").find((b) => b.textContent?.includes("문서"))!;
    await click(sortButton);
    expect(qa<HTMLAnchorElement>("a[href*='/reviews/']").map((a) => a.getAttribute("href"))).toEqual(["/repos/o/r/reviews/2", "/repos/o/r/reviews/1"]);
  });
});

describe("ReviewThread", () => {
  const entries: ThreadEntry[] = [
    { author: "amy", body: "ok", at: "2026-01-02T03:04:00Z", verdict: "approve" },
    { author: "bob", body: "fix", at: "2026-01-02T03:05:00Z", verdict: "request-changes" },
    { author: "bob", body: "plain", at: "2026-01-02T03:06:00Z", verdict: "comment" },
    { author: "bob", body: "plain", at: "2026-01-02T03:06:00Z", verdict: "comment" },
  ];
  const props = { owner: "o", repo: "r", changeRequestId: "7", decision: ALLOW } as const;

  it("lists verdicts and posts a comment that is cleared on success", async () => {
    const action = vi.fn<Action>(async () => ok);
    await mount(<ReviewThread {...props} entries={entries} action={action} />, "en");
    expect(qa("ul[aria-label] > li")).toHaveLength(4);
    expect(qa("li")[0].textContent).toContain("Approved");
    expect(qa("li")[1].textContent).toContain("Changes requested");
    expect(qa("li")[2].textContent).not.toMatch(/Approved|Changes requested/);
    const submitButton = () => q<HTMLButtonElement>("button[type=submit]");
    expect(submitButton().disabled).toBe(true);
    await type(q("textarea"), "   ");
    expect(submitButton().disabled).toBe(true);
    await type(q("textarea"), "looks good");
    expect(submitButton().disabled).toBe(false);
    await submit(q("form"));
    expect(action).toHaveBeenCalledOnce();
    expect(q<HTMLTextAreaElement>("textarea").value).toBe("");
    expect(q("[role=status]")).not.toBeNull();
  });

  it("keeps the text on failure and is busy while pending", async () => {
    let release!: (r: WriteResult) => void;
    const action = vi.fn<Action>(() => new Promise((r) => (release = r)));
    await mount(<ReviewThread {...props} entries={[]} action={action} />, "ko");
    expect(host.textContent).toContain("의견이 없습니다");
    await type(q("textarea"), "wait");
    await submit(q("form"));
    expect(q("button[type=submit]").getAttribute("aria-busy")).toBe("true");
    await act(async () => release(bad));
    expect(q("[role=alert]")).not.toBeNull();
    expect(q<HTMLTextAreaElement>("textarea").value).toBe("wait");
  });

  it("explains why commenting is disabled and hides the form without a change request", async () => {
    await mount(<ReviewThread {...props} decision={DENY} entries={[]} action={vi.fn()} />);
    expect(q("form")).toBeNull();
    const button = q<HTMLButtonElement>("section button:not([aria-label])");
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-describedby")).toBeTruthy();
  });

  it("renders neither form nor disabled button without a change request", async () => {
    await mount(<ReviewThread {...props} changeRequestId={null} entries={entries} action={vi.fn()} />);
    expect(q("form")).toBeNull();
    expect(qa("section button:not([aria-label])")).toHaveLength(0);
  });
});

describe("ReviewActions", () => {
  const props = { owner: "o", repo: "r", changeRequestId: "7", expectedHeadSha: "sha", kind: "FR", isEdit: false, decision: ALLOW } as const;

  it("shows only the result when the review is already decided", async () => {
    await mount(<ReviewActions {...props} done action={vi.fn()} />);
    expect(host.textContent).toBe("");
  });

  it.each([
    ["REQ", false, "Accept", "Reject…"],
    ["FR", false, "Approve", "Reject…"],
    ["NFR", true, "Accept change", "Reject change…"],
  ] as const)("labels the decision for %s (isEdit=%s)", async (kind, isEdit, positive, negative) => {
    await mount(<ReviewActions {...props} kind={kind} isEdit={isEdit} action={vi.fn()} />, "en");
    const labels = qa("button").map((b) => b.textContent);
    expect(labels).toContain(positive);
    expect(labels).toContain(negative);
  });

  it("approves with the positive verdict (REQ → accept, FR → approve)", async () => {
    const action = vi.fn<Action>(async () => ok);
    await mount(<ReviewActions {...props} kind="REQ" action={action} />);
    await submit(q("form"));
    expect(action.mock.calls[0][1].get("verdict")).toBe("accept");
    expect(action.mock.calls[0][1].get("expectedHeadSha")).toBe("sha");
    expect(q("[role=status]")).not.toBeNull();
  });

  it("requires a comment to reject, sends request-changes and closes the dialog on success", async () => {
    const action = vi.fn<Action>(async () => ok);
    await mount(<ReviewActions {...props} action={action} />, "en");
    await open(byText("button", "Reject…"));
    const reject = () => dq<HTMLButtonElement>("button[type=submit]");
    expect(reject().disabled).toBe(true);
    await type(dq("textarea"), "needs work");
    expect(reject().disabled).toBe(false);
    await submit(dq("form"));
    expect(action.mock.calls[0][1].get("verdict")).toBe("request-changes");
    expect(action.mock.calls[0][1].get("comment")).toBe("needs work");
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("keeps the dialog and the comment when rejecting fails, showing the error inside", async () => {
    await mount(<ReviewActions {...props} kind="REQ" action={vi.fn(async () => bad)} />, "en");
    await open(byText("button", "Reject…"));
    await type(dq("textarea"), "no");
    await submit(dq("form"));
    expect(dq("[role=alert]")).not.toBeNull();
    expect(dq<HTMLTextAreaElement>("textarea").value).toBe("no");
    expect(qa("[role=alert]").filter((a) => !dialog().contains(a))).toHaveLength(0);
    await click([...dialog().querySelectorAll("button")].find((b) => b.textContent === "Cancel")!);
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(q("[role=alert]")).not.toBeNull();
  });

  it("is busy while the decision is pending", async () => {
    let release!: (r: WriteResult) => void;
    await mount(<ReviewActions {...props} action={() => new Promise((r) => (release = r))} />, "en");
    await submit(q("form"));
    expect(q("form button[type=submit]").getAttribute("aria-busy")).toBe("true");
    expect(byText<HTMLButtonElement>("button", "Reject…").disabled).toBe(true);
    await act(async () => release(ok));
  });

  it("closes a lifecycle change request with a comment", async () => {
    const action = vi.fn<Action>(async () => ok);
    await mount(<ReviewActions {...props} lifecycle="retire" action={action} />, "en");
    await open(byText("button", "Close change request"));
    await type(dq("textarea"), "obsolete");
    await submit(dq("form"));
    expect(action.mock.calls[0][1].get("verdict")).toBe("close");
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("shows why a denied reviewer cannot decide, including the close button for lifecycle PRs", async () => {
    await mount(<ReviewActions {...props} decision={DENY} lifecycle="supersede" action={vi.fn()} />, "ko");
    const buttons = qa<HTMLButtonElement>("button");
    expect(buttons).toHaveLength(3);
    expect(buttons.every((b) => b.disabled && b.getAttribute("aria-describedby"))).toBe(true);
  });

  it("denied non-lifecycle shows two buttons", async () => {
    await mount(<ReviewActions {...props} decision={DENY} action={vi.fn()} />, "en");
    expect(qa("button")).toHaveLength(2);
  });
});
