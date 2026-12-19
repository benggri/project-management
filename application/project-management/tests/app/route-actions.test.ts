import { beforeEach, describe, expect, it, vi } from "vitest";
import { msg } from "@/i18n/types";
import type { WriteResult } from "@/lib/write/result";

const h = vi.hoisted(() => ({
  state: { docs: [] as unknown[] } as unknown,
  revalidate: vi.fn(),
  can: vi.fn(),
  fns: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
const fn = (name: string) => (h.fns[name] ??= vi.fn());
const { wrap } = vi.hoisted(() => ({
  wrap:
    (name: string) =>
    (...a: unknown[]) =>
      ((h.fns[name] ??= vi.fn()) as unknown as (...args: unknown[]) => unknown)(...a),
}));

class Redirect extends Error {
  constructor(readonly url: string) {
    super(`redirect:${url}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));
vi.mock("@/i18n/server", () => ({ getLocale: async () => "ko" }));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (f: (v: unknown) => unknown) => f({ vcs: true }) }));
vi.mock("@/lib/write/context", () => ({
  loadRepoState: async () => h.state,
  permissionContext: () => ({}),
}));
vi.mock("@/lib/pm/permissions", () => ({ can: (...a: unknown[]) => h.can(...a) }));
vi.mock("@/lib/write/revalidate", () => ({
  revalidateRepoLayout: () => h.revalidate(),
  wroteSomething: (r: WriteResult) => r.ok || r.code === "partial",
}));
vi.mock("@/lib/write/skeleton", () => ({ initSkeleton: wrap("initSkeleton") }));
vi.mock("@/lib/write/bugs", () => ({ createBug: wrap("createBug") }));
vi.mock("@/lib/write/releases", () => ({ createRelease: wrap("createRelease") }));
vi.mock("@/lib/write/requests", () => ({ createRequest: wrap("createRequest") }));
vi.mock("@/lib/write/tests", () => ({ createTest: wrap("createTest"), recordTestRun: wrap("recordTestRun") }));
vi.mock("@/lib/write/breakdown", () => ({ createBreakdown: wrap("createBreakdown"), loadBreakdown: wrap("loadBreakdown") }));
vi.mock("@/lib/write/split", () => ({ splitRequirement: wrap("splitRequirement") }));
vi.mock("@/lib/write/board", () => ({ saveBoard: wrap("saveBoard") }));
vi.mock("@/lib/write/doc-edit", () => ({
  changeDocStatus: wrap("changeDocStatus"),
  editWorkDocument: wrap("editWorkDocument"),
  updateAssignment: wrap("updateAssignment"),
}));
vi.mock("@/lib/write/lifecycle", () => ({ changeLifecycle: wrap("changeLifecycle") }));
vi.mock("@/lib/write/conversation", () => ({ commentOnConversation: wrap("commentOnConversation") }));
vi.mock("@/lib/write/comment", () => ({ commentOnReview: wrap("commentOnReview") }));
vi.mock("@/lib/write/decide", () => ({ decide: wrap("decide") }));
vi.mock("@/lib/write/edit", () => ({ editDocument: wrap("editDocument") }));

import { initSkeletonAction } from "@/app/repos/[owner]/[repo]/actions";
import { saveBoardAction } from "@/app/repos/[owner]/[repo]/board/actions";
import { createBugAction } from "@/app/repos/[owner]/[repo]/bugs/new/actions";
import { createReleaseAction } from "@/app/repos/[owner]/[repo]/releases/new/actions";
import { createRequestAction } from "@/app/repos/[owner]/[repo]/requests/new/actions";
import { createTestAction } from "@/app/repos/[owner]/[repo]/tests/new/actions";
import { breakdownAction } from "@/app/repos/[owner]/[repo]/requirements/[id]/breakdown/actions";
import { splitAction } from "@/app/repos/[owner]/[repo]/requirements/[id]/split/actions";
import {
  changeLifecycleAction,
  changeStatusAction,
  commentConversationAction,
  editWorkDocumentAction,
  recordTestRunAction,
  updateAssignmentAction,
} from "@/app/repos/[owner]/[repo]/docs/[...path]/actions";
import { commentAction, decideAction, editAction } from "@/app/repos/[owner]/[repo]/reviews/[id]/actions";

const OK: WriteResult = { ok: true, message: msg("write.commentPosted"), links: [] };
const REDIRECTING: WriteResult = { ok: true, message: msg("write.commentPosted"), links: [], redirectTo: "/next" };
const BAD: WriteResult = { ok: false, code: "invalid", message: msg("write.invalidCrNumber"), links: [] };
const NOT_FOUND = { ok: false, code: "invalid", message: { key: "write.repoNotFound" } };

const form = (fields: Record<string, string | string[]>) => {
  const f = new FormData();
  f.set("owner", "o");
  f.set("repo", "r");
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
};

const STATE = { docs: [] as unknown[], tag: "state" };

beforeEach(() => {
  for (const f of Object.values(h.fns)) f.mockReset();
  h.revalidate.mockReset();
  h.can.mockReset().mockReturnValue({ allowed: true });
  h.state = STATE;
  STATE.docs = [];
});

type Action = (prev: null, f: FormData) => Promise<unknown>;

describe("repository-not-found handling", () => {
  it.each<[string, Action, Record<string, string>]>([
    ["init skeleton", initSkeletonAction, {}],
    ["create bug", createBugAction, {}],
    ["create release", createReleaseAction, {}],
    ["create request", createRequestAction, {}],
    ["create test", createTestAction, {}],
    ["breakdown", breakdownAction, { startId: "FR-1", epicMode: "none", storyMode: "none" }],
    ["comment conversation", commentConversationAction, {}],
    ["change status", changeStatusAction, {}],
    ["update assignment", updateAssignmentAction, {}],
    ["edit work document", editWorkDocumentAction, {}],
    ["record test run", recordTestRunAction, {}],
    ["change lifecycle", changeLifecycleAction, {}],
    ["decide", decideAction as Action, { verdict: "approve" }],
    ["comment", commentAction, {}],
    ["edit", editAction, {}],
  ])("%s reports a missing repository without writing", async (_n, action, fields) => {
    h.state = null;
    expect(await action(null, form(fields))).toMatchObject(NOT_FOUND);
    expect(h.revalidate).not.toHaveBeenCalled();
    expect(Object.values(h.fns).every((f) => f.mock.calls.length === 0)).toBe(true);
  });
});

describe("simple create actions", () => {
  it("initSkeletonAction revalidates and redirects when asked to", async () => {
    fn("initSkeleton").mockResolvedValueOnce(OK).mockResolvedValueOnce(REDIRECTING).mockResolvedValueOnce(BAD);
    expect(await initSkeletonAction(null, form({}))).toBe(OK);
    expect(h.revalidate).toHaveBeenCalledTimes(1);
    await expect(initSkeletonAction(null, form({}))).rejects.toMatchObject({ url: "/next" });
    expect(await initSkeletonAction(null, form({}))).toBe(BAD);
    expect(h.revalidate).toHaveBeenCalledTimes(2);
  });

  it("createBugAction maps blank optional fields to null", async () => {
    fn("createBug").mockResolvedValue(OK);
    expect(await createBugAction(null, form({ title: "t", story: "s", body: "b" }))).toBe(OK);
    expect(fn("createBug")).toHaveBeenCalledWith({ vcs: true }, STATE, {
      title: "t", story: "s", layer: null, assignee: null, body: "b", test: null,
    });
    await createBugAction(null, form({ title: "t", story: "s", body: "b", layer: "bff", assignee: "a", test: "T-1" }));
    expect(fn("createBug").mock.calls[1][2]).toMatchObject({ layer: "bff", assignee: "a", test: "T-1" });
    expect(h.revalidate).toHaveBeenCalledTimes(2);
  });

  it("createBugAction does not revalidate when the write was invalid", async () => {
    fn("createBug").mockResolvedValue(BAD);
    expect(await createBugAction(null, form({}))).toBe(BAD);
    expect(h.revalidate).not.toHaveBeenCalled();
  });

  it("createReleaseAction passes lists and the target repo", async () => {
    fn("createRelease").mockResolvedValue(OK);
    const f = form({ date: "2026-01-01", title: "t", tag: "v1", targetRepo: "o/x", requirements: ["FR-1", "FR-2"], tasks: ["T-1"], body: "b" });
    f.append("tasks", new File(["x"], "x.txt"));
    expect(await createReleaseAction(null, f)).toBe(OK);
    expect(fn("createRelease").mock.calls[0][2]).toEqual({
      date: "2026-01-01", title: "t", tag: "v1", repo: "o/x", requirements: ["FR-1", "FR-2"], tasks: ["T-1"], body: "b",
    });
  });

  it("createTestAction passes string requirements only", async () => {
    fn("createTest").mockResolvedValue(OK);
    const f = form({ title: "t", body: "b", requirements: ["FR-1"] });
    f.append("requirements", new File(["x"], "x.txt"));
    expect(await createTestAction(null, f)).toBe(OK);
    expect(fn("createTest").mock.calls[0][2]).toEqual({ title: "t", body: "b", requirements: ["FR-1"] });
  });

  it("createRequestAction checks permission, supports proxy requests and redirects", async () => {
    h.can.mockReturnValueOnce({ allowed: false, reason: msg("pm.permission.notOwnRequest") });
    expect(await createRequestAction(null, form({}))).toMatchObject({ ok: false, code: "forbidden" });
    expect(fn("createRequest")).not.toHaveBeenCalled();

    fn("createRequest").mockResolvedValueOnce(OK).mockResolvedValueOnce(REDIRECTING);
    expect(await createRequestAction(null, form({ title: "t", body: "b" }))).toBe(OK);
    expect(fn("createRequest").mock.calls[0][2]).toEqual({ title: "t", body: "b", requestedBy: undefined });
    await expect(createRequestAction(null, form({ title: "t", body: "b", proxy: "on", requestedBy: "kim" }))).rejects.toMatchObject({ url: "/next" });
    expect(fn("createRequest").mock.calls[1][2]).toMatchObject({ requestedBy: "kim" });
  });
});

describe("saveBoardAction", () => {
  it.each([["not json", "{"], ["not an array", '{"a":1}']])("rejects changes that are %s", async (_n, changes) => {
    const r = await saveBoardAction(null, form({ changes }));
    expect(r).toMatchObject({ result: { ok: false, code: "invalid", message: { key: "write.invalidRequest" } }, stale: [], rejected: [] });
    expect(fn("saveBoard")).not.toHaveBeenCalled();
  });

  it("reports a missing repository", async () => {
    h.state = null;
    expect(await saveBoardAction(null, form({ changes: "[]" }))).toMatchObject({ result: NOT_FOUND });
  });

  it("saves and revalidates, labelling statuses for messages", async () => {
    fn("saveBoard").mockResolvedValue({ result: OK, stale: [], rejected: [] });
    const out = await saveBoardAction(null, form({ changes: "[]" }));
    expect(out.result).toBe(OK);
    const label = fn("saveBoard").mock.calls[0][3] as (s: string | null) => unknown;
    expect(label("done")).toEqual({ key: "status.done" });
    expect(label(null)).toEqual({ key: "status.none" });
    expect(label("zzz")).toBe("zzz");
    expect(h.revalidate).toHaveBeenCalledTimes(1);

    fn("saveBoard").mockResolvedValue({ result: BAD, stale: [], rejected: [] });
    await saveBoardAction(null, form({ changes: "[]" }));
    expect(h.revalidate).toHaveBeenCalledTimes(1);
  });
});

describe("breakdownAction", () => {
  const items = { itemType: ["task", "ops-task"], itemTitle: ["a", "b"], itemLayer: ["bff", "bff"], itemAssignee: ["kim", ""] };
  const base = { epicMode: "none", storyMode: "none", startId: "FR-1", requirements: ["FR-1"] };

  it.each<[string, Record<string, string | string[]>]>([
    ["mismatched rows", { ...base, ...items, itemTitle: ["a"] }],
    ["unknown item type", { ...base, ...items, itemType: ["task", "bug"] }],
    ["unknown mode", { ...base, ...items, epicMode: "weird" }],
  ])("rejects %s", async (_n, fields) => {
    expect(await breakdownAction(null, form(fields))).toMatchObject({ ok: false, message: { key: "write.requestFormat" } });
  });

  it("reports a missing start document", async () => {
    fn("loadBreakdown").mockResolvedValue(null);
    expect(await breakdownAction(null, form({ ...base, ...items }))).toMatchObject({ message: { key: "write.split.sourceNotFound" } });
  });

  it("builds the input from rows and epic/story targets", async () => {
    fn("loadBreakdown").mockResolvedValue({ start: { path: "docs/fr-1.md" } });
    fn("createBreakdown").mockResolvedValue(OK);
    const done = await breakdownAction(
      null,
      form({ ...base, ...items, epicMode: "new", epicTitle: "E", storyMode: "existing", storyPath: "docs/s.md" }),
    );
    expect(fn("createBreakdown").mock.calls[0].slice(2)).toEqual([
      {
        requirements: ["FR-1"],
        epic: { title: "E" },
        story: { existing: "docs/s.md" },
        items: [
          { type: "task", title: "a", layer: "bff", assignee: "kim" },
          { type: "ops-task", title: "b", layer: null, assignee: null },
        ],
      },
      "docs/fr-1.md",
    ]);
    expect(done).toBe(OK);
    expect(h.revalidate).toHaveBeenCalledTimes(1);

    fn("createBreakdown").mockResolvedValue(BAD);
    expect(await breakdownAction(null, form({ ...base, ...items, epicMode: "existing", epicPath: "", storyMode: "none" }))).toBe(BAD);
    expect(fn("createBreakdown").mock.calls[1][2]).toMatchObject({ epic: null, story: null });
    expect(h.revalidate).toHaveBeenCalledTimes(1);
  });
});

describe("splitAction", () => {
  const rows = { kind: ["FR", "NFR"], title: ["a", "b"], body: ["x", "y"] };

  it.each<[string, Record<string, string[]>]>([
    ["mismatched rows", { ...rows, body: ["x"] }],
    ["an unknown kind", { ...rows, kind: ["FR", "XX"] }],
  ])("rejects %s", async (_n, fields) => {
    expect(await splitAction(null, form(fields))).toMatchObject({ error: { ok: false, message: { key: "write.requestFormat" } } });
  });

  it("reports a missing repository, a denied permission and a missing requirement", async () => {
    h.state = null;
    expect(await splitAction(null, form({ ...rows }))).toMatchObject({ error: NOT_FOUND });
    h.state = STATE;
    h.can.mockReturnValueOnce({ allowed: false, reason: msg("pm.permission.notOwnRequest") });
    expect(await splitAction(null, form({ ...rows }))).toMatchObject({ error: { code: "forbidden" } });
    expect(await splitAction(null, form({ ...rows, reqId: "REQ-9" }))).toMatchObject({
      error: { message: { key: "write.split.sourceNotFound" } },
    });
  });

  it("returns the split error or per-item results", async () => {
    STATE.docs = [{ type: "requirement", id: "REQ-1", path: "docs/req-1.md" }];
    fn("splitRequirement").mockResolvedValueOnce({ error: BAD, results: [] });
    expect(await splitAction(null, form({ ...rows, reqId: "REQ-1" }))).toEqual({ error: BAD });
    expect(h.revalidate).not.toHaveBeenCalled();

    fn("splitRequirement").mockResolvedValueOnce({
      results: [{ item: { title: "a" }, result: OK }, { item: { title: "b" }, result: BAD }],
    });
    expect(await splitAction(null, form({ ...rows, reqId: "REQ-1" }))).toEqual({
      results: [{ title: "a", result: OK }, { title: "b", result: BAD }],
    });
    expect(fn("splitRequirement").mock.calls[1][2]).toMatchObject({ reqPath: "docs/req-1.md" });
    expect(h.revalidate).toHaveBeenCalledTimes(1);

    fn("splitRequirement").mockResolvedValueOnce({ results: [{ item: { title: "b" }, result: BAD }] });
    await splitAction(null, form({ ...rows, reqId: "REQ-1" }));
    expect(h.revalidate).toHaveBeenCalledTimes(1);
  });
});

describe("document actions", () => {
  it("commentConversationAction passes the path and body", async () => {
    fn("commentOnConversation").mockResolvedValue(OK);
    expect(await commentConversationAction(null, form({ path: "p", body: "b" }))).toBe(OK);
    expect(fn("commentOnConversation").mock.calls[0][2]).toEqual({ path: "p", body: "b" });
    expect(h.revalidate).toHaveBeenCalledTimes(1);
  });

  it("changeStatusAction turns a blank origin into null and labels statuses", async () => {
    fn("changeDocStatus").mockResolvedValue(OK);
    expect(await changeStatusAction(null, form({ path: "p", from: "", to: "done" }))).toBe(OK);
    const label = fn("changeDocStatus").mock.calls[0][3] as (s: string | null) => unknown;
    expect(label(null)).toEqual({ key: "status.none" });
    expect(label("done")).toEqual({ key: "status.done" });
    expect(label("zzz-unknown")).toBe("zzz-unknown");
    expect(fn("changeDocStatus").mock.calls[0][2]).toEqual({ path: "p", from: null, to: "done" });
    await changeStatusAction(null, form({ path: "p", from: "draft", to: "done" }));
    expect(fn("changeDocStatus").mock.calls[1][2]).toMatchObject({ from: "draft" });
  });

  it("updateAssignmentAction maps blanks to null", async () => {
    fn("updateAssignment").mockResolvedValue(OK);
    const r = await updateAssignmentAction(null, form({ path: "p", fromAssignee: "", toAssignee: "kim", fromLayer: "bff", toLayer: "" }));
    expect(fn("updateAssignment").mock.calls[0][2]).toEqual({
      path: "p", assignee: { from: null, to: "kim" }, layer: { from: "bff", to: null },
    });
    expect(r).toBe(OK);
  });

  it("editWorkDocumentAction passes the edit", async () => {
    fn("editWorkDocument").mockResolvedValue(OK);
    expect(await editWorkDocumentAction(null, form({ path: "p", baseBlobSha: "s", title: "t", body: "b" }))).toBe(OK);
    expect(fn("editWorkDocument").mock.calls[0][2]).toEqual({ path: "p", baseBlobSha: "s", title: "t", body: "b" });
  });

  it.each([["pass", true], ["fail", false], ["", null]])("recordTestRunAction maps %j to %j", async (choice, passed) => {
    fn("recordTestRun").mockResolvedValue(OK);
    expect(await recordTestRunAction(null, form({ path: "p", result: choice, memo: "m" }))).toBe(OK);
    expect(fn("recordTestRun").mock.calls[0][2]).toEqual({ path: "p", passed, memo: "m" });
  });

  it("changeLifecycleAction passes optional fields and redirects on success", async () => {
    fn("changeLifecycle").mockResolvedValueOnce(OK).mockResolvedValueOnce(REDIRECTING);
    expect(await changeLifecycleAction(null, form({ path: "p", baseBlobSha: "s", method: "retire" }))).toBe(OK);
    expect(fn("changeLifecycle").mock.calls[0][2]).toEqual({
      path: "p", baseBlobSha: "s", method: "retire", title: undefined, body: undefined, target: undefined, reason: undefined,
    });
    await expect(
      changeLifecycleAction(null, form({ path: "p", baseBlobSha: "s", method: "replace", title: "t", body: "b", target: "x", reason: "r" })),
    ).rejects.toMatchObject({ url: "/next" });
    expect(fn("changeLifecycle").mock.calls[1][2]).toMatchObject({ title: "t", body: "b", target: "x", reason: "r" });
  });
});

describe("review actions", () => {
  it("decideAction passes the verdict through", async () => {
    fn("decide").mockResolvedValue(OK);
    expect(await decideAction(null, form({ verdict: "approve", changeRequestId: "12", expectedHeadSha: "h", comment: "c" }))).toBe(OK);
    expect(fn("decide").mock.calls[0][2]).toEqual({ changeRequestId: "12", expectedHeadSha: "h", verdict: "approve", comment: "c" });
    expect(h.revalidate).toHaveBeenCalledTimes(1);
  });

  it("commentAction passes the change request and body", async () => {
    fn("commentOnReview").mockResolvedValue(BAD);
    expect(await commentAction(null, form({ changeRequestId: "12", body: "b" }))).toBe(BAD);
    expect(fn("commentOnReview").mock.calls[0][2]).toEqual({ changeRequestId: "12", body: "b" });
    expect(h.revalidate).not.toHaveBeenCalled();
  });

  it("editAction omits a blank change request and redirects on success", async () => {
    fn("editDocument").mockResolvedValueOnce(OK).mockResolvedValueOnce(REDIRECTING);
    expect(await editAction(null, form({ path: "p", baseBlobSha: "s", title: "t", body: "b" }))).toBe(OK);
    expect(fn("editDocument").mock.calls[0][2]).toMatchObject({ changeRequestId: undefined });
    await expect(editAction(null, form({ path: "p", changeRequestId: "7" }))).rejects.toMatchObject({ url: "/next" });
    expect(fn("editDocument").mock.calls[1][2]).toMatchObject({ changeRequestId: "7" });
  });
});
