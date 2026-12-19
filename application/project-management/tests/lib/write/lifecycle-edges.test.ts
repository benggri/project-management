import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { changeLifecycle, loadLifecycleForm } from "@/lib/write/lifecycle";
import { retireContent } from "@/lib/pm/lifecycle";
import { createFakeVcs, membersFile, type FakeVcs } from "./fake-vcs";

const sha = (s: string) => createHash("sha1").update(s).digest("hex");
const FR = "docs/requirements/functional/FR-001-login.md";
const FR2 = "docs/requirements/functional/FR-002-other.md";
const REQ = "docs/requirements/request/REQ-001-login.md";
const FR_BODY = "---\ntype: functional-requirement\ntitle: L\nx-pm-status: approved\nx-pm-issue: owner/repo#7\n---\n\n# L\n";
const FR2_BODY = "---\ntype: functional-requirement\ntitle: O\nx-pm-status: approved\n---\n\n# O\n";
const RETIRED_FR = retireContent(FR_BODY, null);
const T = "docs/development/epic/EPIC-001-a/story/STORY-001-b/task/TASK-001-t.md";
const TASK = "---\ntype: task\ntitle: T\nx-pm-status: todo\n---\n\n# T\n";

const setup = (files: Record<string, string>) =>
  createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["manager", "owner"] }), ...files } });

const call = async (f: FakeVcs, path: string, body: string, extra: Record<string, unknown>) =>
  changeLifecycle(f.client, (await f.state())!, { path, baseBlobSha: sha(body), method: "retire", ...extra } as never);

describe("changeLifecycle edge cases", () => {
  it("refuses restoring a doc that is not retired, and retiring one that is", async () => {
    const f = setup({ [FR]: FR_BODY });
    expect(await call(f, FR, FR_BODY, { method: "restore" })).toMatchObject({ ok: false, code: "invalid" });
    const g = setup({ [FR]: RETIRED_FR });
    expect(await call(g, FR, RETIRED_FR, { method: "retire" })).toMatchObject({ ok: false, code: "invalid" });
  });

  it("refuses when the base file is missing on the default branch or unparsable", async () => {
    const f = setup({ [FR]: FR_BODY });
    const real = f.client.readFile.bind(f.client);
    f.client.readFile = async (ref, branch, path) => (path === FR ? null : real(ref, branch, path));
    expect(await call(f, FR, FR_BODY, {})).toMatchObject({ ok: false, code: "invalid" });
    const g = setup({ [FR]: FR_BODY });
    const real2 = g.client.readFile.bind(g.client);
    g.client.readFile = async (ref, branch, path) => {
      const file = await real2(ref, branch, path);
      return path === FR && file ? { ...file, content: "no front matter" } : file;
    };
    expect(await call(g, FR, FR_BODY, {})).toMatchObject({ ok: false, code: "invalid" });
  });

  it("refuses a replacement with no title and a target that vanished", async () => {
    const f = setup({ [FR]: FR_BODY, [FR2]: FR2_BODY });
    expect(await call(f, FR, FR_BODY, { method: "new", body: "x" })).toMatchObject({ ok: false, code: "invalid" });
    expect(await call(f, FR, FR_BODY, { method: "existing" })).toMatchObject({ ok: false, code: "invalid" });
    const real = f.client.readFile.bind(f.client);
    f.client.readFile = async (ref, branch, path) => (path === FR2 ? null : real(ref, branch, path));
    expect(await call(f, FR, FR_BODY, { method: "existing", target: FR2 })).toMatchObject({ ok: false, code: "invalid" });
  });

  it("opens a PR to supersede with an existing target, restore, and a reason-less retire", async () => {
    const f = setup({ [FR]: FR_BODY, [FR2]: FR2_BODY });
    const r = await call(f, FR, FR_BODY, { method: "existing", target: FR2 });
    expect(r).toMatchObject({ ok: true });
    expect([...f.prs.values()][0].body).toContain("Refs owner/repo#7");

    const g = setup({ [FR]: RETIRED_FR });
    expect(await call(g, FR, RETIRED_FR, { method: "restore" })).toMatchObject({ ok: true });
    const h = setup({ [FR]: FR_BODY });
    expect(await call(h, FR, FR_BODY, {})).toMatchObject({ ok: true });
  });

  it("refuses when the default branch has no head", async () => {
    const f = setup({ [FR]: FR_BODY });
    f.client.getBranchHead = async () => null;
    expect(await call(f, FR, FR_BODY, {})).toMatchObject({ ok: false, code: "invalid" });
  });

  it("commits a direct retire without a reason and a direct restore", async () => {
    const f = setup({ [T]: TASK });
    expect(await call(f, T, TASK, {})).toMatchObject({ ok: true });
    const retired = f.file("main", T)!;
    const r = await call(f, T, retired, { method: "restore" });
    expect(r).toMatchObject({ ok: true });
  });
});

describe("loadLifecycleForm edge cases", () => {
  it("returns an unknown path as null and shows the replacement of a retired doc", async () => {
    const link = "/requirements/functional/FR-002-other.md";
    const f = setup({ [FR]: retireContent(FR_BODY, link), [FR2]: FR2_BODY, [REQ]: "---\ntype: requirement\ntitle: R\n---\n" });
    const state = (await f.state())!;
    expect(await loadLifecycleForm(f.client, state, "docs/none.md")).toBeNull();
    const data = await loadLifecycleForm(f.client, state, FR);
    expect(data).toMatchObject({ retired: true, supersededBy: { id: "FR-002" } });
  });

  it("falls back to the snapshot when the file cannot be read", async () => {
    const f = setup({ [FR]: FR_BODY });
    const state = (await f.state())!;
    f.client.readFile = async () => null;
    expect(await loadLifecycleForm(f.client, state, FR)).toMatchObject({ baseBlobSha: null, title: "L" });
  });
});
