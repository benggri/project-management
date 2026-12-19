import { describe, expect, it } from "vitest";
import { changeDocStatus, editWorkDocument, loadDocEdit, updateAssignment } from "@/lib/write/doc-edit";
import { createFakeVcs, membersFile, type FakeVcs } from "./fake-vcs";

const STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao";
const T1 = `${STORY}/task/TASK-001-a.md`;
const OPS = `${STORY}/ops-task/OPS-001-app.md`;
const TEST = "docs/test/TEST-001-login.md";
const REL = "docs/release/RELEASE-2026-12-20.md";
const REL_NO_TAG = "docs/release/RELEASE-2026-12-21.md";
const task = (extra = "") => `---\ntype: task\ntitle: T\nx-pm-status: todo\n${extra}---\n\n본문\n`;
const label = (s: string | null) => s ?? "-";

const setup = (roles: Record<string, string[]> = { kim: ["manager", "owner"], dave: ["developer"] }, extra: Record<string, string> = {}) => {
  const f = createFakeVcs({
    files: {
      "docs/members.md": membersFile(roles),
      [`${STORY}/story.md`]: "---\ntype: story\ntitle: S\n---\n",
      "docs/development/epic/EPIC-001-auth/epic.md": "---\ntype: epic\ntitle: E\n---\n",
      [T1]: task("x-pm-layer: backend\n"),
      [OPS]: "---\ntype: ops-task\ntitle: O\nx-pm-status: todo\n---\n\n본문\n",
      [TEST]: "---\ntype: test\ntitle: L\nx-pm-status: draft\n---\n\n# L\n",
      [REL]: "---\ntype: release\ntitle: R\nx-pm-status: planned\nx-pm-tag: v1\n---\n\n# R\n",
      [REL_NO_TAG]: "---\ntype: release\ntitle: R2\nx-pm-status: planned\n---\n\n# R2\n",
      ...extra,
    },
  });
  f.client.listMembers = async () => ["kim", "dave"].map((login) => ({ login, avatarUrl: "", permission: "write" as const }));
  return f;
};
const st = async (f: FakeVcs) => (await f.state())!;

describe("changeDocStatus edges", () => {
  it("refuses a missing doc, an unrelated type and a non-writer", async () => {
    const f = setup();
    expect(await changeDocStatus(f.client, await st(f), { path: "docs/none.md", from: null, to: "x" }, label)).toMatchObject({ code: "invalid" });
    expect(await changeDocStatus(f.client, await st(f), { path: "docs/development/epic/EPIC-001-auth/epic.md", from: null, to: "x" }, label)).toMatchObject({ code: "invalid" });
    const g = setup({ kim: ["developer"] });
    expect(await changeDocStatus(g.client, await st(g), { path: TEST, from: "draft", to: "ready" }, label)).toMatchObject({ code: "forbidden" });
  });

  it("refuses a missing file, a retired doc and a stale status", async () => {
    const f = setup();
    const real = f.client.readFile.bind(f.client);
    f.client.readFile = async (ref, b, p) => (p === TEST ? null : real(ref, b, p));
    expect(await changeDocStatus(f.client, await st(f), { path: TEST, from: "draft", to: "ready" }, label)).toMatchObject({ code: "invalid" });
    const g = setup({ kim: ["manager", "owner"] }, { [TEST]: "---\ntype: test\ntitle: L\nstatus: deprecated\nx-pm-status: draft\n---\n" });
    expect(await changeDocStatus(g.client, await st(g), { path: TEST, from: "draft", to: "ready" }, label)).toMatchObject({ code: "invalid" });
    const h = setup();
    expect(await changeDocStatus(h.client, await st(h), { path: TEST, from: "ready", to: "draft" }, label)).toMatchObject({ code: "conflict" });
  });

  it("refuses a task status change on a retired task and shows a release without a tag", async () => {
    const f = setup({ kim: ["manager", "owner"] }, { [T1]: task("status: deprecated\n") });
    expect(await changeDocStatus(f.client, await st(f), { path: T1, from: "todo", to: "in-progress" }, label)).toMatchObject({ code: "invalid" });
    const g = setup();
    expect(await changeDocStatus(g.client, await st(g), { path: REL_NO_TAG, from: "planned", to: "released" }, label)).toMatchObject({ code: "invalid" });
  });
});

describe("updateAssignment edges", () => {
  const base = { assignee: { from: null, to: "dave" }, layer: { from: "backend", to: "backend" } };
  it("refuses a missing doc, a doc retired, and a locked or missing file", async () => {
    const f = setup();
    expect(await updateAssignment(f.client, await st(f), { path: "docs/none.md", ...base })).toMatchObject({ code: "invalid" });
    const g = setup({ kim: ["manager", "owner"], dave: ["developer"] }, { [T1]: task("x-pm-layer: backend\nstatus: deprecated\n") });
    expect(await updateAssignment(g.client, await st(g), { path: T1, ...base })).toMatchObject({ code: "invalid" });
    const h = setup();
    const real = h.client.readFile.bind(h.client);
    h.client.readFile = async (ref, b, p) => (p === T1 ? null : real(ref, b, p));
    expect(await updateAssignment(h.client, await st(h), { path: T1, ...base })).toMatchObject({ code: "invalid" });
  });

  it("assigns an ops task without a layer and clears the layer of a task", async () => {
    const f = setup();
    expect(
      await updateAssignment(f.client, await st(f), { path: OPS, assignee: { from: null, to: "dave" }, layer: { from: null, to: null } }),
    ).toMatchObject({ ok: true });
    expect(
      await updateAssignment(f.client, await st(f), { path: T1, assignee: { from: null, to: "dave" }, layer: { from: "backend", to: null } }),
    ).toMatchObject({ ok: true });
  });
});

describe("editWorkDocument edges", () => {
  it("refuses a missing doc and a missing or retired file", async () => {
    const f = setup();
    const input = { path: T1, baseBlobSha: "x", title: "T", body: "b" };
    expect(await editWorkDocument(f.client, await st(f), { ...input, path: "docs/none.md" })).toMatchObject({ code: "invalid" });
    const real = f.client.readFile.bind(f.client);
    f.client.readFile = async (ref, b, p) => (p === T1 ? null : real(ref, b, p));
    expect(await editWorkDocument(f.client, await st(f), input)).toMatchObject({ code: "invalid" });
  });
});

describe("loadDocEdit edges", () => {
  it("returns a legacy layer candidate list and an ops task without layers", async () => {
    const f = setup({ kim: ["manager", "owner"], dave: ["developer"] }, { [T1]: task("x-pm-layer: legacy\n") });
    const data = await loadDocEdit(f.client, await st(f), T1);
    expect(Object.keys(data!.assignment!.candidates)).toContain("legacy");
    const ops = await loadDocEdit(f.client, await st(f), OPS);
    expect(ops!.assignment).toMatchObject({ layers: false });
    expect(await loadDocEdit(f.client, await st(f), "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/task/none.md")).toBeNull();
  });

  it("has no tag info for a release without a tag and a missing file returns null", async () => {
    const f = setup();
    const data = await loadDocEdit(f.client, await st(f), REL_NO_TAG);
    expect(data!.status!.options.find((o) => o.value === "released")!.decision.allowed).toBe(false);
    const real = f.client.readFile.bind(f.client);
    f.client.readFile = async (ref, b, p) => (p === T1 ? null : real(ref, b, p));
    expect(await loadDocEdit(f.client, await st(f), T1)).toBeNull();
  });

  it("names an id-less document by its type and gives a title-less one an empty title", async () => {
    const PLAIN = "docs/test/plain.md";
    const f = setup(undefined, { [PLAIN]: "---\ntype: test\nx-pm-status: draft\n---\n\n본문\n" });
    const data = await loadDocEdit(f.client, await st(f), PLAIN);
    expect(data).toMatchObject({ id: "test", edit: { title: "", body: "\n본문\n" } });
  });

  it("titles a status change without a previous status with the none label", async () => {
    const PLAIN = "docs/test/plain.md";
    const f = setup(undefined, { [PLAIN]: "---\ntype: test\ntitle: P\n---\n\n# P\n" });
    const r = await changeDocStatus(f.client, await st(f), { path: PLAIN, from: null, to: "draft" }, label);
    expect(r.ok).toBe(true);
    const commit = f.callsOf("commitFiles")[0].args[2] as { message: string };
    expect(commit.message).toBe("pm: test 상태 없음 → draft");
  });
});
