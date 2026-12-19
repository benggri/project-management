import { describe, expect, it } from "vitest";
import { createBreakdown, loadBreakdown } from "@/lib/write/breakdown";
import { createBug, loadBugForm } from "@/lib/write/bugs";
import { createFakeVcs, membersFile, type FakeVcs } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001-login.md";
const EPIC = "docs/development/epic/EPIC-001-auth/epic.md";
const STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/story.md";
const ODD_STORY = "docs/development/story/odd/story.md";
const ODD_EPIC = "docs/development/epic/odd/epic.md";
const TEST = "docs/test/TEST-001-x.md";
const frDoc = "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\n---\n\n본문\n";

const setup = (extra: Record<string, string> = {}) => {
  const f = createFakeVcs({
    files: {
      "docs/members.md": membersFile({ kim: ["manager"], dave: ["developer"] }),
      [FR]: frDoc,
      [EPIC]: "---\ntype: epic\ntitle: Auth\n---\n",
      [STORY]: "---\ntype: story\ntitle: Kakao\n---\n",
      [ODD_STORY]: "---\ntype: story\n---\n",
      [ODD_EPIC]: "---\ntype: epic\n---\n",
      ...extra,
    },
  });
  f.client.listMembers = async () => ["kim", "dave"].map((login) => ({ login, avatarUrl: "", permission: "write" as const }));
  return f;
};
const st = async (f: FakeVcs) => (await f.state())!;

describe("loadBreakdown with documents that lack ids and titles", () => {
  it("falls back to paths and keeps the story without an epic parentless", async () => {
    const f = setup();
    const data = await loadBreakdown(f.client, await st(f), "FR-001");
    expect(data!.epics.map((e) => e.id)).toContain(ODD_EPIC);
    expect(data!.stories.find((s) => s.path === ODD_STORY)).toMatchObject({ id: ODD_STORY, title: ODD_STORY, epicPath: null });
  });
});

describe("createBreakdown reference handling", () => {
  const items = [{ type: "task" as const, title: "A", layer: "frontend", assignee: "dave" }];
  it("summarizes a breakdown into an existing story and refuses wrong references and bad items", async () => {
    const f = setup();
    const r = await createBreakdown(f.client, await st(f), { requirements: [FR], epic: null, story: { existing: STORY }, items } as never, FR);
    expect(r).toMatchObject({ ok: true });
    expect((f.callsOf("commitFiles").at(-1)!.args[2] as { message: string }).message).toContain("EPIC-001 ▸ STORY-001");

    const g = setup();
    expect(await createBreakdown(g.client, await st(g), { requirements: [FR], epic: { existing: STORY }, story: { title: "S" }, items } as never, FR)).toMatchObject({ code: "invalid" });
    expect(await createBreakdown(g.client, await st(g), { requirements: [FR], epic: null, story: { existing: EPIC }, items } as never, FR)).toMatchObject({ code: "invalid" });
    expect(await createBreakdown(g.client, await st(g), { requirements: [FR], epic: { existing: EPIC }, story: { title: "S" }, items: [{ type: "bug", title: "x" }] } as never, FR)).toMatchObject({ code: "invalid" });
    expect(await createBreakdown(g.client, await st(g), { requirements: [FR], epic: { existing: EPIC }, story: { title: "S" }, items: [{ ...items[0], layer: "nope" }] } as never, FR)).toMatchObject({ code: "invalid" });
  });

  it("creates only docs (no tasks) and clears an empty assignee", async () => {
    const f = setup();
    const r = await createBreakdown(f.client, await st(f), { requirements: [FR], epic: { title: "E2" }, story: { title: "S2" }, items: [] } as never, FR);
    expect(r).toMatchObject({ ok: true });
    const g = setup();
    expect(await createBreakdown(g.client, await st(g), { requirements: [FR], epic: { existing: EPIC }, story: { title: "S" }, items: [{ ...items[0], assignee: "" }] } as never, FR)).toMatchObject({ ok: true });
  });
});

describe("bug form edges", () => {
  it("labels id-less stories by path and ignores retired or unknown tests", async () => {
    const f = setup({ [TEST]: "---\ntype: test\ntitle: x\nstatus: deprecated\n---\n\n# x\n" });
    const data = await loadBugForm(f.client, await st(f), TEST);
    expect(data.test).toBeNull();
    expect(data.stories.map((s) => s.label)).toContain(ODD_STORY);
  });

  it("builds default body with a last-run memo and the test path when it has no id", async () => {
    const table = "## 실행 이력\n\n| 일시 | 실행자 | 결과 | 메모 |\n|---|---|---|---|\n| 2026-01-01 | kim | 실패 | 깨짐 |\n";
    const f = setup({ "docs/test/plain.md": `---\ntype: test\ntitle: P\nx-pm-status: failed\n---\n\n# P\n\n${table}` });
    const data = await loadBugForm(f.client, await st(f), "docs/test/plain.md");
    expect(data.test).toEqual({ path: "docs/test/plain.md", id: "docs/test/plain.md" });
    expect(data.defaultBody).toContain("docs/test/plain.md");
  });

  it("refuses bug creation for non-story, a retired test and an unknown test", async () => {
    const f = setup({ [TEST]: "---\ntype: test\ntitle: x\nstatus: deprecated\n---\n" });
    const base = { title: "B", story: STORY, layer: null, assignee: null, body: "", test: null };
    expect(await createBug(f.client, await st(f), { ...base, story: EPIC })).toMatchObject({ code: "invalid" });
    expect(await createBug(f.client, await st(f), { ...base, test: TEST })).toMatchObject({ code: "invalid" });
    expect(await createBug(f.client, await st(f), { ...base, test: "docs/none.md" })).toMatchObject({ code: "invalid" });
    expect(await createBug(f.client, await st(f), { ...base, title: "" })).toMatchObject({ code: "invalid" });
  });

  it("refuses when the story file is missing at the write branch", async () => {
    const f = setup();
    const real = f.client.readFile.bind(f.client);
    f.client.readFile = async (ref, b, p) => (p === STORY ? null : real(ref, b, p));
    expect(await createBug(f.client, await st(f), { title: "B", story: STORY, layer: null, assignee: null, body: "x", test: null })).toMatchObject({ code: "invalid" });
  });
});
