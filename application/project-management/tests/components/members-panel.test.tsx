import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n/server", async () => ({ getT: async () => (await import("@/tests/helpers/i18n")).ko }));
import { MembersPanel } from "@/components/dashboard/members-panel";
import type { ChangeRequest } from "@/lib/vcs";

const cr = (id: string, author: string) => ({ id, url: `https://example.test/pr/${id}`, author }) as ChangeRequest;
const render = async (pending: ChangeRequest[]) =>
  renderToStaticMarkup(
    await MembersPanel({ owner: "o", repo: "r", members: null, editDecision: { allowed: true, via: "user" }, pendingMembers: pending }),
  );

describe("MembersPanel pending pm:members PRs", () => {
  it("shows the oldest as the target and lists the rest as plain links", async () => {
    const html = await render([cr("3", "bob"), cr("5", "amy"), cr("7", "zed")]);
    expect(html).toContain("역할 변경 PR #3 대기 중(작성자 bob) ↗");
    expect(html).not.toContain("PR #5 대기 중");
    expect(html).not.toContain("PR #7 대기 중");
    expect(html).toContain("#5 ↗");
    expect(html).toContain("#7 ↗");
  });

  it("shows nothing extra for a single PR", async () => {
    const html = await render([cr("3", "bob")]);
    expect(html).toContain("역할 변경 PR #3 대기 중(작성자 bob) ↗");
    expect(html).not.toContain("다른 대기 중 PR");
  });
});
