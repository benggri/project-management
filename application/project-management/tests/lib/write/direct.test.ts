import { tr } from "../../helpers/i18n";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { commitOrPropose, directTarget, lockReason, readForWrite } from "@/lib/write/direct";
import { createFakeVcs, membersFile, type FakePr, type FakeVcs } from "./fake-vcs";

const files = { "docs/members.md": membersFile({ kim: ["owner"] }) };
const change = { path: "docs/a.md", content: "---\ntype: task\n---\n", baseBlobSha: null };

describe("commitOrPropose", () => {
  it("commits directly when allowed", async () => {
    const f = createFakeVcs({ files });
    const r = await commitOrPropose(f.client, (await f.state())!, { message: "m", files: [change], title: "t" });
    expect(r.ok).toBe(true);
    expect(f.file("main", "docs/a.md")).toBeDefined();
    expect(f.prs.size).toBe(0);
  });

  it("falls back to change request on protected", async () => {
    const f = createFakeVcs({ files, protectCommits: true });
    const r = await commitOrPropose(f.client, (await f.state())!, { message: "m", files: [change], title: "제목" });
    const pr = [...f.prs.values()][0];
    expect(tr(r)).toEqual({ ok: true, message: "브랜치 보호로 PR 경유 중", links: [{ label: "PR", url: pr.url }] });
    expect(pr.labels).toEqual(["pm:direct"]);
    expect(pr.title).toBe("제목");
    expect(f.file(pr.headBranch, "docs/a.md")).toBeDefined();
    expect(f.file("main", "docs/a.md")).toBeUndefined();
  });
});

let seedCounter = 0;

async function seedPr(f: FakeVcs, label: string, path: string, opts: Partial<FakePr> = {}) {
  const head = (await f.client.getBranchHead(f.ref, "main"))!;
  const branch = `pm/seed-${++seedCounter}`;
  await f.client.createBranch(f.ref, branch, head);
  await f.client.commitFiles(f.ref, branch, { message: "m", files: [{ path, content: "---\ntype: task\n---\nPR\n", baseBlobSha: f.file("main", path) === undefined ? null : sha(f.file("main", path)!) }] });
  const cr = await f.client.createChangeRequest(f.ref, { head: branch, base: "main", title: "t", body: "", labels: [label] });
  Object.assign(f.prs.get(cr.id)!, opts);
  return { id: cr.id, branch };
}
const sha = (s: string) => createHash("sha1").update(s).digest("hex");

describe("directTarget", () => {
  it("directTarget uses oldest open direct PR", async () => {
    const f = createFakeVcs({ files });
    const a = await seedPr(f, "pm:direct", "docs/a.md", { createdAt: "2026-12-17T00:00:09Z" });
    const b = await seedPr(f, "pm:direct", "docs/b.md", { createdAt: "2026-12-17T00:00:01Z" });
    const t = directTarget((await f.state())!);
    expect(t.changeRequest?.id).toBe(b.id);
    expect(t.branch).toBe(b.branch);
    expect(t.changeRequest?.id).not.toBe(a.id);
  });

  it("directTarget falls back to default branch", async () => {
    const f = createFakeVcs({ files });
    expect(directTarget((await f.state())!)).toEqual({ branch: "main", changeRequest: null, truncated: false });
  });

  it("directTarget ignores fork and other-base direct PRs", async () => {
    const f = createFakeVcs({ files });
    await seedPr(f, "pm:direct", "docs/a.md", { fromFork: true });
    await seedPr(f, "pm:direct", "docs/b.md", { baseBranch: "dev" });
    expect(directTarget((await f.state())!).changeRequest).toBeNull();
  });
});

describe("commitOrPropose on open direct PR", () => {
  it("commitOrPropose continues on oldest open direct PR", async () => {
    const f = createFakeVcs({ files });
    const a = await seedPr(f, "pm:direct", "docs/a.md");
    await seedPr(f, "pm:direct", "docs/b.md");
    const r = await commitOrPropose(f.client, (await f.state())!, { message: "m", files: [{ ...change, path: "docs/c.md" }], title: "t" });
    expect(tr(r)).toEqual({
      ok: true,
      message: `브랜치 보호로 PR #${a.id}에 이어서 반영했습니다`,
      links: [{ label: "PR", url: f.prs.get(a.id)!.url }],
    });
    expect(f.file(a.branch, "docs/c.md")).toBeDefined();
    expect(f.callsOf("createChangeRequest")).toHaveLength(2);
  });

  it("commitOrPropose refuses when target PR files truncated", async () => {
    const f = createFakeVcs({ files });
    const a = await seedPr(f, "pm:direct", "docs/a.md", { filesTruncated: true });
    const state = (await f.state())!;
    const headBefore = f.branches.get(a.branch)!.head;
    const commitsBefore = f.callsOf("commitFiles").length;
    const r = await commitOrPropose(f.client, state, { message: "m", files: [change], title: "t" });
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: `PR #${a.id}의 변경 파일이 너무 많습니다. GitHub에서 병합한 뒤 다시 시도하세요` });
    expect(f.callsOf("commitFiles")).toHaveLength(commitsBefore);
    expect(f.callsOf("createChangeRequest")).toHaveLength(1);
    expect(f.branches.get(a.branch)!.head).toBe(headBefore);
  });
});

describe("lockReason", () => {
  it("lockReason locks paths changed by non-target pm PRs", async () => {
    const f = createFakeVcs({ files });
    await seedPr(f, "pm:direct", "docs/t.md");
    const req = await seedPr(f, "pm:request", "docs/x.md");
    const newer = await seedPr(f, "pm:direct", "docs/y.md");
    const state = (await f.state())!;
    expect(tr(lockReason(state, "docs/x.md"))).toBe(`다른 변경 요청(PR #${req.id})에서 수정 중인 문서입니다`);
    expect(tr(lockReason(state, "docs/y.md"))).toBe(`다른 변경 요청(PR #${newer.id})에서 수정 중인 문서입니다`);
    expect(lockReason(state, "docs/t.md")).toBeNull();
    expect(lockReason(state, "docs/other.md")).toBeNull();
  });

  it("lockReason locks paths changed by fork pm PRs", async () => {
    const f = createFakeVcs({ files });
    const fork = await seedPr(f, "pm:request", "docs/x.md", { fromFork: true });
    expect(tr(lockReason((await f.state())!, "docs/x.md"))).toBe(`다른 변경 요청(PR #${fork.id})에서 수정 중인 문서입니다`);
  });

  it("lockReason ignores PRs without a pm label", async () => {
    const f = createFakeVcs({ files });
    await seedPr(f, "feature", "docs/x.md");
    expect(lockReason((await f.state())!, "docs/x.md")).toBeNull();
  });

  it("lockReason names the oldest locking PR", async () => {
    const f = createFakeVcs({ files });
    await seedPr(f, "pm:direct", "docs/t.md");
    await seedPr(f, "pm:request", "docs/x.md", { createdAt: "2026-12-17T00:00:50Z" });
    const older = await seedPr(f, "pm:requirement", "docs/x.md", { createdAt: "2026-12-17T00:00:05Z" });
    expect(tr(lockReason((await f.state())!, "docs/x.md"))).toBe(`다른 변경 요청(PR #${older.id})에서 수정 중인 문서입니다`);
  });
});

describe("readForWrite", () => {
  const body = (s: string) => `---\ntype: task\n---\n${s}\n`;
  const withDoc = { ...files, "docs/a.md": body("main") };

  it("readForWrite reads PR branch for files the PR touches", async () => {
    const f = createFakeVcs({ files: withDoc });
    const pr = await seedPr(f, "pm:direct", "docs/a.md");
    const r = await readForWrite(f.client, (await f.state())!, "docs/a.md");
    expect(r?.content).toBe(f.file(pr.branch, "docs/a.md"));
    expect(r?.baseBlobSha).toBe(sha(f.file(pr.branch, "docs/a.md")!));
  });

  it("readForWrite uses default branch content and PR branch blob for files the PR does not touch", async () => {
    const f = createFakeVcs({ files: withDoc });
    const pr = await seedPr(f, "pm:direct", "docs/other.md");
    const b = f.branches.get(pr.branch)!;
    b.files.set("docs/a.md", body("stale"));
    b.origin.set("docs/a.md", body("stale"));
    const r = await readForWrite(f.client, (await f.state())!, "docs/a.md");
    expect(r).toEqual({ content: body("main"), baseBlobSha: sha(body("stale")) });
  });

  it("readForWrite returns null for missing file", async () => {
    const f = createFakeVcs({ files });
    expect(await readForWrite(f.client, (await f.state())!, "docs/none.md")).toBeNull();
  });
});
