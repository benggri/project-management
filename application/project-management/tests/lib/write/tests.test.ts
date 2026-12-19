import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import { VcsConflictError } from "@/lib/vcs";
import { RUN_TABLE_PROBLEM } from "@/lib/pm/test-run";
import { bugFromTestHref, createTest, loadTestForm, recordTestRun } from "@/lib/write/tests";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR = "docs/requirements/functional/FR-001-login.md";
const NFR = "docs/requirements/non-functional/NFR-001-speed.md";
const TEST_1 = "docs/test/TEST-001-login.md";
const TABLE = "## 실행 이력\n\n| 일시 | 실행자 | 결과 | 메모 |\n|---|---|---|---|\n";
const testDoc = (status: string, body = `# 로그인\n\n${TABLE}`) =>
  `---\ntype: test\ntitle: 로그인\nx-pm-status: ${status}\n` +
  `x-pm-requirements:\n  - /requirements/functional/FR-001-login.md\n---\n\n${body}`;
const NOW = new Date("2026-12-18T01:30:00Z");

const setup = (opts: { viewer?: string; extra?: Record<string, string> } = {}) =>
  createFakeVcs({
    viewer: opts.viewer ?? "bob",
    files: {
      "docs/members.md": membersFile({ bob: ["qa"], kim: ["manager"], dave: ["developer"] }),
      [FR]: "---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: draft\n---\n\n본문\n",
      [NFR]: "---\ntype: non-functional-requirement\ntitle: 속도\n---\n\n본문\n",
      "docs/development/epic/EPIC-001-a/epic.md": "---\ntype: epic\ntitle: E\n---\n\n# E\n",
      [TEST_1]: testDoc("ready"),
      ...opts.extra,
    },
  });

describe("loadTestForm", () => {
  it("lists every FR/NFR by id and resolves the start", async () => {
    const f = setup();
    const data = await loadTestForm(f.client, (await f.state())!, FR);
    expect(data.requirements.map((r) => r.id)).toEqual(["FR-001", "NFR-001"]);
    expect(data.start).toEqual({ path: FR, id: "FR-001", title: "로그인" });
    expect(data.decision).toEqual({ allowed: true, via: "user" });
    expect((await loadTestForm(f.client, (await f.state())!, "docs/x.md")).start).toBeNull();
  });
});

describe("createTest", () => {
  it("createTest writes draft with empty run table", async () => {
    const f = setup();
    const r = await createTest(
      f.client,
      (await f.state())!,
      { title: "카카오 로그인 실패 처리", requirements: [FR, FR], body: "절차 설명" },
    );
    expect(tr(r)).toEqual({
      ok: true,
      message: "TEST-002을(를) 만들었습니다",
      links: [{ label: "TEST-002", url: "/repos/o/r/docs/test/TEST-002.md" }],
    });
    expect(f.file("main", "docs/test/TEST-002.md")).toBe(
      "---\ntype: test\ntitle: 카카오 로그인 실패 처리\nx-pm-status: draft\n" +
        "x-pm-requirements:\n  - /requirements/functional/FR-001-login.md\n---\n\n" +
        `# 카카오 로그인 실패 처리\n\n절차 설명\n\n${TABLE}`,
    );
  });

  it("omits the body paragraph when the body is empty", async () => {
    const f = setup();
    await createTest(f.client, (await f.state())!, { title: "빈 본문 테스트 ab", requirements: [NFR], body: "  \n" });
    const path = "docs/test/TEST-002-ab.md";
    expect(f.file("main", path)).toContain(`---\n\n# 빈 본문 테스트 ab\n\n${TABLE}`);
  });

  it("numbers after existing TEST-001", async () => {
    const f = setup();
    const r = await createTest(f.client, (await f.state())!, { title: "Login fail", requirements: [FR], body: "" });
    expect(r.ok && r.links[0]).toEqual({ label: "TEST-002", url: "/repos/o/r/docs/test/TEST-002-login-fail.md" });
    expect(f.file("main", "docs/test/TEST-002-login-fail.md")).toBeDefined();
  });

  it("retries on path conflict", async () => {
    const f = setup();
    const real = f.client.commitFiles;
    let first = true;
    f.client.commitFiles = async (...a) => {
      if (first) {
        first = false;
        throw new VcsConflictError("exists");
      }
      return real(...a);
    };
    const r = await createTest(f.client, (await f.state())!, { title: "Login fail", requirements: [FR], body: "" });
    expect(r.ok).toBe(true);
    expect(f.file("main", "docs/test/TEST-003-login-fail.md")).toBeDefined();
  });

  it("rejects non-requirement link and empty selection", async () => {
    const f = setup();
    const state = (await f.state())!;
    expect(tr(await createTest(f.client, state, { title: "x", requirements: [TEST_1], body: "" }))).toMatchObject({
      ok: false,
      code: "invalid",
      message: "잘못된 요청입니다",
    });
    expect(await createTest(f.client, state, { title: "x", requirements: ["docs/none.md"], body: "" })).toMatchObject(
      { ok: false },
    );
    expect(tr(await createTest(f.client, state, { title: "x", requirements: [], body: "" }))).toMatchObject({
      ok: false,
      message: "연결 요구사항을 1개 이상 고르세요",
    });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });

  it("rejects bad title and developer", async () => {
    const f = setup();
    expect(
      tr(await createTest(f.client, (await f.state())!, { title: "  ", requirements: [FR], body: "" })),
    ).toMatchObject({
      ok: false,
      message: "제목은 1~100자로 입력하세요",
    });
    const d = setup({ viewer: "dave" });
    expect(await createTest(d.client, (await d.state())!, { title: "x", requirements: [FR], body: "" })).toMatchObject({
      ok: false,
      code: "forbidden",
    });
  });
});

describe("recordTestRun", () => {
  const run = (f: ReturnType<typeof setup>, over: Partial<Parameters<typeof recordTestRun>[2]> = {}) =>
    f.state().then(
      (s) => recordTestRun(f.client, s!, { path: TEST_1, passed: false, memo: "토큰 만료", now: NOW, ...over }),
    );

  it("recordTestRun appends row and sets failed", async () => {
    const f = setup();
    const r = await run(f);
    expect(tr(r)).toEqual({
      ok: true,
      message: "실행 결과를 기록했습니다(실패)",
      links: [{ label: "버그 만들기", url: bugFromTestHref("o", "r", TEST_1) }],
    });
    expect(f.file("main", TEST_1)).toBe(
      testDoc("failed", `# 로그인\n\n${TABLE}| 2026-12-18 10:30 | bob | 실패 | 토큰 만료 |\n`),
    );
    const commits = f.calls.filter((c) => c.method === "commitFiles");
    expect(commits).toHaveLength(1);
    expect((commits[0].args[2] as { message: string }).message).toBe("pm: TEST-001 실행 결과 기록(실패)");
  });

  it("refuses when the test is missing on an outdated pm:direct branch", async () => {
    const f = setup();
    const s0 = (await f.state())!;
    const head = (await f.client.getBranchHead(s0.ref, "main"))!;
    await f.client.createBranch(s0.ref, "pm/old", head);
    await f.client.commitFiles(
      s0.ref,
      "pm/old",
      { message: "m", files: [{ path: "docs/x.md", content: "x", baseBlobSha: null }] },
    );
    await f.client.createChangeRequest(
      s0.ref,
      { head: "pm/old", base: "main", title: "t", body: "", labels: ["pm:direct"] },
    );
    const NEW = "docs/test/TEST-009-new.md";
    await f.client.commitFiles(
      s0.ref,
      "main",
      { message: "m", files: [{ path: NEW, content: testDoc("ready"), baseBlobSha: null }] },
    );
    const before = f.callsOf("commitFiles").length;
    const r = await run(f, { path: NEW });
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: expect.stringContaining("pm:direct") });
    expect(f.callsOf("commitFiles")).toHaveLength(before);
  });

  it("records a pass without a bug link", async () => {
    const f = setup({ extra: { [TEST_1]: testDoc("failed") } });
    const r = await run(f, { passed: true, memo: "" });
    expect(tr(r)).toEqual({ ok: true, message: "실행 결과를 기록했습니다(통과)", links: [] });
    expect(f.file("main", TEST_1)).toContain("x-pm-status: passed");
    expect(f.file("main", TEST_1)).toContain("| 2026-12-18 10:30 | bob | 통과 |");
  });

  it("refuses draft and missing result", async () => {
    const f = setup({ extra: { [TEST_1]: testDoc("draft") } });
    expect(tr(await run(f))).toMatchObject({ ok: false, code: "invalid", message: "준비(ready) 상태로 바꾼 뒤 기록하세요" });
    const g = setup();
    expect(tr(await run(g, { passed: null }))).toMatchObject({ ok: false, message: "결과를 고르세요" });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });

  it("refuses broken table and commits nothing", async () => {
    const broken = "# 로그인\n\n## 실행 이력\n\n| 일시 | 결과 | 실행자 |\n| --- | --- | --- |\n| 2026-12-16 | pass | frank |\n";
    const f = setup({ extra: { [TEST_1]: testDoc("ready", broken) } });
    expect(tr(await run(f, { passed: true }))).toMatchObject({
      ok: false,
      code: "invalid",
      message: '실행 이력 표를 읽을 수 없습니다. 문서의 "## 실행 이력" 표를 확인하세요',
    });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
    expect(f.file("main", TEST_1)).toBe(testDoc("ready", broken));
  });

  it("refuses a reordered header and commits nothing", async () => {
    const reordered = "# 로그인\n\n## 실행 이력\n\n| 일시 | 결과 | 실행자 | 메모 |\n|---|---|---|---|\n";
    const f = setup({ extra: { [TEST_1]: testDoc("ready", reordered) } });
    expect(tr(await run(f, { passed: true }))).toMatchObject({
      ok: false,
      code: "invalid",
      message: tr(RUN_TABLE_PROBLEM),
    });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });

  it("appends a new section and leaves a level-3 heading untouched", async () => {
    const hand = "# 로그인\n\n### 실행 이력\n\n손으로 쓴 메모\n";
    const f = setup({ extra: { [TEST_1]: testDoc("ready", hand) } });
    expect((await run(f, { passed: true, memo: "" })).ok).toBe(true);
    expect(f.file("main", TEST_1)).toBe(
      testDoc("passed", `${hand}\n${TABLE}| 2026-12-18 10:30 | bob | 통과 | |\n`),
    );
  });

  it("inserts at the end of the table and keeps the paragraph below byte for byte", async () => {
    const tail = "\n표 아래 단락  \n둘째 줄\n";
    const before = `# 로그인\n\n${TABLE}| 2026-12-17 09:00 | kim | 실패 | 이전 |\n`;
    const f = setup({ extra: { [TEST_1]: testDoc("failed", before + tail) } });
    expect((await run(f, { passed: true, memo: "" })).ok).toBe(true);
    expect(f.file("main", TEST_1)).toBe(testDoc("passed", `${before}| 2026-12-18 10:30 | bob | 통과 | |\n${tail}`));
  });

  it("refuses too long memo, developer and non-test documents", async () => {
    const f = setup();
    expect(tr(await run(f, { memo: "가".repeat(501) }))).toMatchObject({ ok: false, message: "메모는 500자 이하로 입력하세요" });
    expect(await run(f, { path: FR })).toMatchObject({ ok: false, code: "invalid" });
    const d = setup({ viewer: "dave" });
    expect(await run(d)).toMatchObject({ ok: false, code: "forbidden" });
  });
});

describe("retired requirements", () => {
  const retiredFr = `---\ntype: functional-requirement\ntitle: 로그인\nstatus: deprecated\n---\n\n본문\n`;
  it("loadTestForm omits retired requirements; createTest rejects retired requirement", async () => {
    const f = setup({ extra: { [FR]: retiredFr } });
    const state = (await f.state())!;
    const data = await loadTestForm(f.client, state, FR);
    expect(data.requirements.map((r) => r.id)).toEqual(["NFR-001"]);
    expect(data.start).toBeNull();
    const r = await createTest(f.client, state, { title: "폐기 요구 테스트", requirements: [FR], body: "x" });
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "잘못된 요청입니다" });
    expect(f.calls.filter((c) => c.method === "commitFiles")).toHaveLength(0);
  });
});

describe("recordTestRun on a retired test", () => {
  it("refuses without committing", async () => {
    const f = setup(
      { extra: { [TEST_1]: testDoc("ready").replace("x-pm-status: ready", "x-pm-status: ready\nstatus: deprecated") } },
    );
    const r = await recordTestRun(f.client, (await f.state())!, { path: TEST_1, passed: true, memo: "", now: NOW });
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "이미 대체·폐기된 문서입니다" });
    expect(f.callsOf("commitFiles")).toHaveLength(0);
  });
});
