import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VcsClient } from "@/lib/vcs";
import type { BreakdownInput } from "@/lib/pm/breakdown";
import type { Locale } from "@/i18n/types";
import { createBreakdown } from "@/lib/write/breakdown";
import { loadBugForm, createBug } from "@/lib/write/bugs";
import { editDocument } from "@/lib/write/edit";
import { changeLifecycle } from "@/lib/write/lifecycle";
import { editMembers } from "@/lib/write/members";
import { createRequest } from "@/lib/write/requests";
import { createTest, recordTestRun } from "@/lib/write/tests";
import { createFakeVcs, membersFile, type FakeVcs } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001-login.md";
const EPIC = "docs/development/epic/EPIC-001-auth/epic.md";
const STORY_DIR = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao";
const T1 = `${STORY_DIR}/task/TASK-001-old.md`;
const TEST_1 = "docs/test/TEST-001-login.md";
const KO_TABLE = "## 실행 이력\n\n| 일시 | 실행자 | 결과 | 메모 |\n|---|---|---|---|\n";
const EN_TABLE = "## Run history\n\n| Date | Run by | Result | Note |\n|---|---|---|---|\n";
const testDoc = (body: string) =>
  `---\ntype: test\ntitle: Login\nx-pm-status: ready\nx-pm-requirements:\n  - /requirements/functional/FR-001-login.md\n---\n\n${body}`;
const T1_BODY = "---\ntype: task\ntitle: Old\nx-pm-status: review\nx-pm-assignee: dave\n---\n\n# Old\n";
const NOW = new Date("2026-12-18T01:30:00Z");

const make = (extra: Record<string, string> = {}, viewer = "kim") => {
  const f = createFakeVcs({
    viewer,
    files: {
      "docs/members.md": membersFile({ kim: ["manager", "owner"], dave: ["developer"], bob: ["qa"], cli: ["client"] }),
      [FR]: "---\ntype: functional-requirement\ntitle: Login\nx-pm-status: approved\n---\n\nbody\n",
      [EPIC]: "---\ntype: epic\ntitle: Auth\n---\n\n# Auth\n",
      [`${STORY_DIR}/story.md`]: "---\ntype: story\ntitle: Kakao\n---\n\n# Kakao\n",
      [T1]: T1_BODY,
      ...extra,
    },
  });
  f.client.listMembers = async () => ["kim", "dave", "bob", "erin"].map((login) => ({ login, avatarUrl: "", permission: "write" as const }));
  return f;
};
const stateOf = async (f: FakeVcs, locale: Locale) => ({ ...(await f.state())!, locale });
const messages = (f: FakeVcs) => f.callsOf("commitFiles").map((c) => (c.args[2] as { message: string }).message);
const firstLine = (f: FakeVcs) => messages(f).map((m) => m.split("\n")[0]);

afterEach(() => vi.unstubAllEnvs());

describe("english user writes english commit, PR and template", () => {
  it("REQ registration: commit, Issue body and Issue title follow the writer", async () => {
    for (const [locale, commit, doc, by] of [
      ["en", "docs: REQ-001 Register request", "Document: ", "Requested by: Sales"],
      ["ko", "docs: REQ-001 요청 등록", "문서: ", "요청자: Sales"],
    ] as const) {
      const f = make();
      const r = await createRequest(f.client, await stateOf(f, locale), { title: "Login", body: "body", requestedBy: "Sales" });
      expect(r.ok).toBe(true);
      expect(firstLine(f)[0]).toBe(commit);
      const body = [...f.issues.values()][0].body;
      expect(body).toContain(`\n\n${doc}docs/requirements/REQ-001-login.md\n${by}`);
      expect([...f.prs.values()][0].title).toBe("[REQ-001] Login");
    }
  });

  it("task breakdown commit message", async () => {
    const input: BreakdownInput = {
      requirements: [FR],
      epic: { existing: EPIC },
      story: { title: "Google" },
      items: [{ type: "task", title: "Button", layer: "frontend", assignee: "dave" }],
    };
    const en = make();
    await createBreakdown(en.client, await stateOf(en, "en"), input, FR);
    expect(firstLine(en)[0]).toMatch(/^pm: EPIC-001 ▸ STORY-\d+ Add 1 task$/);
    const ko = make();
    await createBreakdown(ko.client, await stateOf(ko, "ko"), input, FR);
    expect(firstLine(ko)[0]).toMatch(/^pm: EPIC-001 ▸ STORY-\d+ 작업 1건 추가$/);
  });

  it("supersede, retire and restore", async () => {
    const sha = createHash("sha1").update(T1_BODY).digest("hex");
    const base = { path: T1, baseBlobSha: sha };
    const f = make();
    await changeLifecycle(f.client, await stateOf(f, "en"), { ...base, method: "new", title: "New", body: "b" } as never);
    expect(firstLine(f)[0]).toBe("pm: TASK-001 → TASK-002 Supersede");
    const g = make();
    await changeLifecycle(g.client, await stateOf(g, "en"), { ...base, method: "retire", reason: "obsolete" } as never);
    expect(messages(g)[0]).toBe("pm: TASK-001 Retire\n\nobsolete");
    const k = make();
    await changeLifecycle(k.client, await stateOf(k, "ko"), { ...base, method: "retire", reason: "" } as never);
    expect(firstLine(k)[0]).toBe("pm: TASK-001 폐기");
  });

  it("test creation and recording", async () => {
    const f = make();
    await createTest(f.client, await stateOf(f, "en"), { title: "Login test", requirements: [FR], body: "steps" });
    expect(firstLine(f)[0]).toBe("pm: Create TEST-001");
    const doc = f.file("main", "docs/test/TEST-001-login-test.md")!;
    expect(doc).toContain(EN_TABLE);
  });

  it("english writer appends to korean run table in korean", async () => {
    const f = make({ [TEST_1]: testDoc(`# Login\n\n${KO_TABLE}`) });
    const r = await recordTestRun(f.client, await stateOf(f, "en"), { path: TEST_1, passed: true, memo: "ok", now: NOW });
    expect(r.ok).toBe(true);
    const body = f.file("main", TEST_1)!;
    expect(body).toContain(`${KO_TABLE}| 2026-12-18 10:30 | kim | 통과 | ok |`);
    expect(body).not.toContain("Run history");
    expect(firstLine(f)[0]).toBe("pm: TEST-001 Record run result (Pass)");
  });

  it("english writer starts an english run table", async () => {
    const f = make({ [TEST_1]: testDoc("# Login\n") });
    await recordTestRun(f.client, await stateOf(f, "en"), { path: TEST_1, passed: false, memo: "", now: NOW });
    expect(f.file("main", TEST_1)).toContain(`${EN_TABLE}| 2026-12-18 10:30 | kim | Fail | |`);
    const ko = make({ [TEST_1]: testDoc("# Login\n") });
    await recordTestRun(ko.client, await stateOf(ko, "ko"), { path: TEST_1, passed: true, memo: "", now: NOW });
    expect(ko.file("main", TEST_1)).toContain(`${KO_TABLE}| 2026-12-18 10:30 | kim | 통과 | |`);
    expect(firstLine(ko)[0]).toBe("pm: TEST-001 실행 결과 기록(통과)");
  });

  it("bug note prefill reads both run table languages", async () => {
    const note = (table: string, row: string) => make({ [TEST_1]: testDoc(`# Login\n\n${table}${row}\n`) });
    const en = note(EN_TABLE, "| a | u | Fail | token expired |");
    expect((await loadBugForm(en.client, await stateOf(en, "en"), TEST_1)).defaultBody).toBe(
      "Related TEST: TEST-001\n\nLast run note: token expired",
    );
    const ko = note(KO_TABLE, "| a | u | 실패 | 토큰 만료 |");
    expect((await loadBugForm(ko.client, await stateOf(ko, "ko"), TEST_1)).defaultBody).toBe(
      "관련 TEST: TEST-001\n\n마지막 실행 메모: 토큰 만료",
    );
    const mixed = note(KO_TABLE, "| a | u | 실패 | 혼합 |");
    expect((await loadBugForm(mixed.client, await stateOf(mixed, "en"), TEST_1)).defaultBody).toBe(
      "Related TEST: TEST-001\n\nLast run note: 혼합",
    );
  });

  it("bug registration commit", async () => {
    const f = make();
    await createBug(f.client, await stateOf(f, "en"), {
      title: "Crash", story: `${STORY_DIR}/story.md`, layer: null, assignee: null, body: "", test: null,
    });
    expect(firstLine(f)[0]).toBe("pm: Register BUG-001");
  });

  it("members change PR", async () => {
    const f = make();
    const blob = (await f.client.readFile(f.ref, "main", "docs/members.md"))!.blobSha;
    const state = await stateOf(f, "en");
    const r = await editMembers(f.client, state, {
      baseBlobSha: blob,
      edits: [
        { op: "update", login: "dave", roles: ["developer"], layers: ["backend"] },
        { op: "add", login: "erin", roles: ["qa"], layers: [] },
        { op: "remove", login: "cli" },
      ] as never,
    });
    expect(r.ok).toBe(true);
    const pr = [...f.prs.values()][0];
    expect(pr.title).toBe("Change roles");
    expect(pr.body).toBe("- dave: roles developer · layers backend\n- erin: added roles qa\n- cli: removed");
    expect(firstLine(f)[0]).toBe("docs: Change roles");
  });

  it("delegated edit PR carries the english proxy line", async () => {
    vi.stubEnv("GITHUB_APP_ID", "123");
    const f = createFakeVcs({
      permission: "read",
      files: {
        "docs/members.md": membersFile({ kim: ["client"] }),
        "docs/requirements/REQ-001.md":
          "---\ntype: requirement\ntitle: Old\nx-pm-status: accepted\nx-pm-author: kim\nx-pm-issue: https://github.com/o/r/issues/7\n---\n\nbody\n",
      },
    });
    const state = await stateOf(f, "en");
    const blob = (await f.client.readFile(f.ref, "main", "docs/requirements/REQ-001.md"))!.blobSha;
    const r = await editDocument(f.client, state, { path: "docs/requirements/REQ-001.md", title: "New", body: "b2", baseBlobSha: blob } as never, {
      serviceClient: async () => f.client as VcsClient,
    });
    expect(r.ok).toBe(true);
    const pr = [...f.prs.values()][0];
    expect(pr.title).toBe("[REQ-001] Edit New");
    expect(pr.body.endsWith("\n\nAuthor: @kim (written via GitHub App)")).toBe(true);
    expect(firstLine(f)[0]).toBe("docs: REQ-001 Edit");
  });
});
