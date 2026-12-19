import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "@/i18n/translate";
import { retireContent } from "@/lib/pm/lifecycle";
import { createFakeVcs, membersFile, type FakeVcs } from "../lib/write/fake-vcs";
import { renderServer, routeParams } from "../helpers/server";

const h = vi.hoisted(() => ({ vcs: null as unknown }));

vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  usePathname: () => "/repos/o/r",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/i18n/server", async () => {
  const { createTranslator } = await import("@/i18n/translate");
  return { getLocale: async () => "ko", getT: async () => createTranslator("ko") };
});
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (f: (v: unknown) => unknown) => f(h.vcs) }));

import ReviewPage from "@/app/repos/[owner]/[repo]/reviews/[id]/page";

const ko = createTranslator("ko");
const REQ = "docs/requirements/REQ-001-login.md";
const FR = "docs/requirements/functional/FR-001-login.md";
const FR2 = "docs/requirements/functional/FR-002-new.md";
const NOT_FOUND = { digest: expect.stringContaining("404") };

const req = (extra = "", status = "in-review") =>
  `---\ntype: requirement\ntitle: 로그인\nx-pm-status: ${status}\nx-pm-author: alice\n${extra}---\n\n로그인 요구 본문\n`;
const fr = (extra = "") => `---\ntype: functional-requirement\ntitle: 로그인\nx-pm-status: approved\n${extra}---\n\n본문\n`;

function setup(roles: string[], viewer = "kim", files: Record<string, string> = {}) {
  const f = createFakeVcs({
    viewer,
    files: { "docs/members.md": membersFile({ [viewer]: roles }), [FR]: fr(), ...files },
  });
  f.client.listMembers = async () => [{ login: viewer, avatarUrl: "", permission: "write" as const }];
  h.vcs = f.client;
  return f;
}

async function openPr(f: FakeVcs, changes: Record<string, string>, labels = ["pm:request"], title = "[REQ-001] 로그인") {
  const head = (await f.client.getBranchHead(f.ref, "main"))!;
  const branch = `pm/b-${f.prs.size + 1}`;
  await f.client.createBranch(f.ref, branch, head);
  const files = await Promise.all(
    Object.entries(changes).map(async ([path, content]) => ({
      path,
      content,
      baseBlobSha: (await f.client.readFile(f.ref, branch, path))?.blobSha ?? null,
    })),
  );
  await f.client.commitFiles(f.ref, branch, { message: "m", files });
  return f.client.createChangeRequest(f.ref, { head: branch, base: "main", title, body: "", labels });
}

const render = (id: string) => renderServer(ReviewPage(routeParams({ owner: "o", repo: "r", id })));

beforeEach(() => {
  setup(["owner", "manager"]);
});

describe("review detail page", () => {
  it("shows an open request with its header, edit form and decision actions", async () => {
    const f = setup(["owner", "manager"]);
    const cr = await openPr(f, { [REQ]: req("x-pm-issue: https://github.com/o/r/issues/5\nx-pm-requested-by: bob\n") });
    f.prs.get(cr.id)!.reviews.push({ author: "bob", body: "검토 의견", at: "2026-12-17T00:00:00Z", verdict: "comment" });
    const html = await render(cr.id);
    expect(html).toContain("로그인 요구 본문");
    expect(html).toContain("Issue ↗");
    expect(html).toContain(ko.t("review.requestedBy", { login: "bob" }));
    expect(html).toContain(ko.t("detail.edit.open"));
    expect(html).toContain("검토 의견");
    expect(html).toContain(ko.t("review.author", { author: "alice" }));
  });

  it("ignores an issue link that is not http(s)", async () => {
    const f = setup(["owner"]);
    const cr = await openPr(f, { [REQ]: req("x-pm-issue: javascript:alert(1)\n") });
    expect(await render(cr.id)).not.toContain("Issue ↗");
  });

  it("explains why editing is refused for someone without the role", async () => {
    const f = setup(["developer"], "kim");
    const cr = await openPr(f, { [REQ]: req() });
    const html = await render(cr.id);
    expect(html).toContain(ko.t("review.edit"));
    expect(html).toContain("disabled");
  });

  it("lets the service write on behalf of the viewer with a notice", async () => {
    const f = setup(["manager"], "kim");
    const cr = await openPr(f, { [REQ]: req() });
    f.prs.get(cr.id)!.byService = true;
    f.prs.get(cr.id)!.body = "<!-- pm-author: alice -->";
    expect(await render(cr.id)).toContain(ko.t("review.edit"));
  });

  it("shows a merged requirement with its verdict and offers the split", async () => {
    const f = setup(["manager", "owner"]);
    const cr = await openPr(f, { [REQ]: req("", "accepted") });
    await f.client.mergeChangeRequest(f.ref, cr.id, { expectedHeadSha: cr.headSha, method: "merge" } as never);
    f.prs.get(cr.id)!.state = "merged";
    const html = await render(cr.id);
    expect(html).toContain(ko.t("review.mergedWithStatus", { status: ko.t("write.verdict.accept") }));
    expect(html).toContain("/requirements/REQ-001/split");
    expect(html).toContain(ko.t("shell.nav.dashboard"));
  });

  it("shows a merged change without a verdict and a closed one", async () => {
    const f = setup(["owner"]);
    const merged = await openPr(f, { [FR]: fr("x-custom: 1\n") }, ["pm:requirement"], "[FR-001] 로그인");
    await f.client.mergeChangeRequest(f.ref, merged.id, { expectedHeadSha: merged.headSha, method: "merge" } as never);
    expect(await render(merged.id)).toContain(ko.t("review.merged"));
    const closed = await openPr(f, { [FR]: fr("x-custom: 2\n") }, ["pm:requirement"]);
    f.prs.get(closed.id)!.state = "closed";
    expect(await render(closed.id)).toContain(ko.t("status.closed"));
  });

  it("refuses to act on a change request the app did not create", async () => {
    const f = setup(["owner"]);
    const cr = await openPr(f, { [REQ]: req() }, ["other"]);
    expect(await render(cr.id)).toContain(ko.msg({ key: "write.targetNotApp" }));
  });

  it("explains when a change request touches no document or several", async () => {
    const f = setup(["owner"]);
    const none = await openPr(f, { "README.md": "# hi\n" }, ["pm:request"]);
    expect(await render(none.id)).toContain(ko.msg({ key: "write.noDocForDecision" }));
    expect(await render(none.id)).toContain(ko.t("review.cannotShow"));
    const many = await openPr(f, { [REQ]: req(), [FR]: fr("x-custom: 3\n") }, ["pm:request"]);
    expect(await render(many.id)).toContain(ko.msg({ key: "write.multiDoc" }));
  });

  it("describes a retire request and locks editing", async () => {
    const f = setup(["owner", "manager"]);
    const cr = await openPr(f, { [FR]: retireContent(fr(), null) }, ["pm:requirement"], "[FR-001] 폐기");
    const html = await render(cr.id);
    expect(html).toContain(ko.t("pm.lifecycle.sentenceRetire", { old: "FR-001" }));
    expect(html).not.toContain(ko.t("detail.edit.open"));
  });

  it("describes a replacement and links both documents", async () => {
    const f = setup(["owner", "manager"]);
    const cr = await openPr(
      f,
      { [FR]: retireContent(fr(), "/requirements/functional/FR-002-new.md"), [FR2]: fr().replace("로그인", "신규") },
      ["pm:requirement"],
      "[FR-002] 대체",
    );
    const html = await render(cr.id);
    expect(html).toContain(ko.t("pm.lifecycle.sentenceSupersede", { old: "FR-001", new: "FR-002" }));
  });

  it("is not found for an unknown change request or repository", async () => {
    await expect(render("99")).rejects.toMatchObject(NOT_FOUND);
    const f = setup(["owner"]);
    f.client.getRepository = async () => null;
    await expect(render("1")).rejects.toMatchObject(NOT_FOUND);
  });
});
