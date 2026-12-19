import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { VcsAuthError, VcsForbiddenError } from "@/lib/vcs";
import { commentOnConversation, loadConversation } from "@/lib/write/conversation";
import { editDocument } from "@/lib/write/edit";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001.md";
const REQ = "docs/requirements/REQ-001.md";
const TASK = "docs/development/task/TASK-001.md";
const NOISSUE = "docs/requirements/functional/FR-002.md";
const doc = (type: string, issue: boolean) =>
  `---\ntype: ${type}\ntitle: 로그인\nx-pm-status: approved\n${issue ? "x-pm-issue: https://github.com/o/r/issues/7\n" : ""}---\n\n본문\n`;

const setup = (roles = ["client"]) => {
  const f = createFakeVcs({
    files: {
      "docs/members.md": membersFile({ kim: roles }),
      [FR]: doc("functional-requirement", true),
      [REQ]: doc("requirement", true),
      [TASK]: doc("task", true),
      [NOISSUE]: doc("functional-requirement", false),
    },
  });
  f.issues.set("7", { id: "7", url: "https://github.com/o/r/issues/7", state: "open", title: "t", body: "", labels: [], comments: [] });
  return f;
};

describe("commentOnConversation", () => {
  it("posts a trimmed comment to the document issue", async () => {
    const f = setup();
    const r = await commentOnConversation(f.client, (await f.state())!, { path: FR, body: "  확인 부탁  " });
    expect(tr(r)).toMatchObject({ ok: true, message: "의견을 남겼습니다" });
    expect(f.callsOf("commentConversation")[0].args).toEqual([f.ref, "7", "확인 부탁"]);
  });

  it("allows a requirement document", async () => {
    const f = setup();
    const r = await commentOnConversation(f.client, (await f.state())!, { path: REQ, body: "x" });
    expect(r.ok).toBe(true);
  });

  it("rejects an empty body", async () => {
    const f = setup();
    const r = await commentOnConversation(f.client, (await f.state())!, { path: FR, body: "  " });
    expect(tr(r)).toMatchObject({ ok: false, message: "의견을 입력하세요" });
    expect(f.callsOf("commentConversation")).toHaveLength(0);
  });

  it("rejects a stakeholder", async () => {
    const f = setup(["stakeholder"]);
    const r = await commentOnConversation(f.client, (await f.state())!, { path: FR, body: "x" });
    expect(r.ok).toBe(false);
    expect(f.callsOf("commentConversation")).toHaveLength(0);
  });

  it("maps 403 to a message", async () => {
    const f = setup();
    f.failNext("commentConversation", new VcsForbiddenError("no"));
    const r = await commentOnConversation(f.client, (await f.state())!, { path: FR, body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, message: "권한이 없어 의견을 남길 수 없습니다" });
  });

  it("rejects a document with an open change request", async () => {
    const f = setup(["manager"]);
    const blob = (await f.client.readFile(f.ref, "main", FR))!.blobSha;
    await editDocument(f.client, (await f.state())!, { path: FR, baseBlobSha: blob, body: "새 본문", title: "t" });
    const r = await commentOnConversation(f.client, (await f.state())!, { path: FR, body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, message: "잘못된 요청입니다" });
    expect(f.callsOf("commentConversation")).toHaveLength(0);
  });

  it.each([NOISSUE, TASK, "docs/none.md"])("rejects %s", async (path) => {
    const f = setup();
    const r = await commentOnConversation(f.client, (await f.state())!, { path, body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, message: "잘못된 요청입니다" });
  });
});

describe("loadConversation", () => {
  it("returns comments", async () => {
    const f = setup();
    f.issues.get("7")!.comments.push("안녕");
    const r = await loadConversation(f.client, f.ref, "7");
    expect(r.failed).toBe(false);
    expect(r.entries.map((e) => e.body)).toEqual(["안녕"]);
  });

  it.each([new VcsForbiddenError("no"), new Error("500")])("falls back to empty on %s", async (err) => {
    const f = setup();
    f.failNext("listConversationComments", err);
    expect(await loadConversation(f.client, f.ref, "7")).toEqual({ entries: [], failed: true });
  });

  it("rethrows auth errors", async () => {
    const f = setup();
    f.failNext("listConversationComments", new VcsAuthError("expired"));
    await expect(loadConversation(f.client, f.ref, "7")).rejects.toThrow("expired");
  });
});
