import { describe, expect, it } from "vitest";
import { VcsConflictError } from "@/lib/vcs";
import { loadTestForm, recordTestRun } from "@/lib/write/tests";
import { createRelease, loadReleaseForm } from "@/lib/write/releases";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/login.md";
const TEST = "docs/test/TEST-001-login.md";
const TABLE = "## 실행 이력\n\n| 일시 | 실행자 | 결과 | 메모 |\n|---|---|---|---|\n";
const testDoc = (status: string, body = `# 로그인\n\n${TABLE}`, extra = "") =>
  `---\ntype: test\ntitle: 로그인\nx-pm-status: ${status}${extra}\nx-pm-requirements:\n  - /requirements/functional/login.md\n---\n\n${body}`;
const mk = (files: Record<string, string> = {}) =>
  createFakeVcs({
    viewer: "bob",
    files: {
      "docs/members.md": membersFile({ bob: ["qa", "manager"] }),
      [FR]: "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\n---\n\n본문\n",
      [TEST]: testDoc("ready"),
      ...files,
    },
  });
const run = { path: TEST, passed: true, memo: "", now: new Date("2026-12-18T01:30:00Z") };

describe("forms with documents lacking ids", () => {
  it("falls back to the path for the list label", async () => {
    const f = mk();
    const s = (await f.state())!;
    expect((await loadTestForm(f.client, s, null)).requirements[0].id).toBe(FR);
    expect((await loadReleaseForm(f.client, s)).requirements[0]).toMatchObject({ id: FR, title: "로그인" });
  });
});

describe("recordTestRun refusals", () => {
  it("refuses unreadable, retired, broken-table and wrong-status tests", async () => {
    const f = mk({
      "docs/test/TEST-002-old.md": testDoc("ready", undefined, "\nstatus: deprecated"),
      "docs/test/TEST-003-broken.md": testDoc("ready", "## 실행 이력\n\n| 일시 | 실행자 |\n"),
      "docs/test/TEST-004-draft.md": testDoc("draft"),
    });
    const s = (await f.state())!;
    const real = f.client.readFile;
    f.client.readFile = async (r, b, p) => (p === TEST ? null : real(r, b, p));
    expect(await recordTestRun(f.client, s, run)).toMatchObject({ code: "invalid" });
    f.client.readFile = real;
    for (const p of ["docs/test/TEST-002-old.md", "docs/test/TEST-003-broken.md", "docs/test/TEST-004-draft.md"]) {
      expect([p, (await recordTestRun(f.client, s, { ...run, path: p })).ok]).toEqual([p, false]);
    }
    expect(await recordTestRun(f.client, s, { ...run, passed: null })).toMatchObject({ code: "invalid" });
  });

  it("reports a moved file as 'changed first' and passes other failures through", async () => {
    const f = mk();
    f.failNext("commitFiles", new VcsConflictError("moved"));
    expect(await recordTestRun(f.client, (await f.state())!, run)).toMatchObject({ ok: false, code: "conflict", links: [] });
    const g = mk();
    g.client.commitFiles = async () => {
      throw new VcsConflictError("moved");
    };
    expect(await recordTestRun(g.client, (await g.state())!, run)).toMatchObject({ ok: false, code: "conflict" });
  });
});

describe("recordTestRun on tests without id or status", () => {
  it("refuses a test with no status and records a run for an id-less test using the current time", async () => {
    const PLAIN = "docs/test/plain.md";
    const f = mk({
      [PLAIN]: `---\ntype: test\ntitle: P\nx-pm-status: ready\n---\n\n${TABLE}`,
      "docs/test/nostatus.md": `---\ntype: test\ntitle: N\n---\n\n${TABLE}`,
    });
    const s = (await f.state())!;
    expect(await recordTestRun(f.client, s, { ...run, path: "docs/test/nostatus.md" })).toMatchObject({ ok: false, code: "invalid" });
    const r = await recordTestRun(f.client, s, { path: PLAIN, passed: false, memo: "깨짐" });
    expect(r).toMatchObject({ ok: true });
    expect(f.file("main", PLAIN)).toMatch(/\| bob \| .*깨짐 \|/);
    expect(f.file("main", PLAIN)).toContain("x-pm-status: failed");
  });
});

describe("createRelease refusals", () => {
  const input = { date: "2026-12-20", title: "1.1.0", tag: "v1.1.0", repo: "", requirements: [FR], tasks: [] as string[], body: "내용" };
  it("rejects an oversized body and missing requirements", async () => {
    const f = mk();
    const s = (await f.state())!;
    expect(await createRelease(f.client, s, { ...input, body: "x".repeat(2_000_000) })).toMatchObject({ code: "invalid" });
    expect(await createRelease(f.client, s, { ...input, requirements: [] })).toMatchObject({ code: "invalid" });
    expect(await createRelease(f.client, s, { ...input, tasks: [TEST] })).toMatchObject({ code: "invalid" });
  });
});
