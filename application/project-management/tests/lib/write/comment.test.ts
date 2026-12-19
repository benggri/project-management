import { describe, expect, it, vi } from "vitest";
import { VcsAuthError, VcsForbiddenError } from "@/lib/vcs";
import { commentOnReview } from "@/lib/write/comment";
import { createFakeVcs, membersFile, type FakeVcs } from "./fake-vcs";

const setup = (roles = ["owner"]) => createFakeVcs({ files: { "docs/members.md": membersFile({ kim: roles }) } });
const run = async (f: FakeVcs, body: string) => commentOnReview(f.client, (await f.state())!, { changeRequestId: "1", body });

describe("commentOnReview", () => {
  it("posts a trimmed comment review", async () => {
    const f = setup();
    f.client.reviewChangeRequest = vi.fn(async () => {});
    expect(await run(f, "  좋아요  ")).toMatchObject({ ok: true, message: { key: "write.commentPosted" } });
    expect(f.client.reviewChangeRequest).toHaveBeenCalledWith(expect.anything(), "1", { verdict: "comment", body: "좋아요" });
  });

  it("refuses a blank comment and a viewer who may not comment", async () => {
    const f = setup();
    expect(await run(f, "   ")).toMatchObject({ ok: false, code: "invalid", message: { key: "write.commentRequired" } });
    const g = createFakeVcs({ files: { "docs/members.md": membersFile({ bob: ["owner"] }) } });
    expect(await run(g, "x")).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("maps a forbidden review to a comment-specific refusal and rethrows auth errors", async () => {
    const f = setup();
    f.client.reviewChangeRequest = async () => {
      throw new VcsForbiddenError("no");
    };
    expect(await run(f, "x")).toMatchObject({ ok: false, code: "forbidden", message: { key: "write.commentForbidden" } });
    f.client.reviewChangeRequest = async () => {
      throw new VcsAuthError("expired");
    };
    await expect(run(f, "x")).rejects.toBeInstanceOf(VcsAuthError);
  });
});
