import { describe, expect, it } from "vitest";
import { commitOrPropose } from "@/lib/write/direct";
import { createFakeVcs, membersFile } from "./fake-vcs";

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
    expect(r).toEqual({ ok: true, message: "브랜치 보호로 PR 경유 중", links: [{ label: "PR", url: pr.url }] });
    expect(pr.labels).toEqual(["pm:direct"]);
    expect(pr.title).toBe("제목");
    expect(f.file(pr.headBranch, "docs/a.md")).toBeDefined();
    expect(f.file("main", "docs/a.md")).toBeUndefined();
  });
});
