// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { DocEditForm } from "@/components/write/doc-edit-form";
import { SplitForm } from "@/components/write/split-form";
import { MembersEditor } from "@/components/write/members-editor";
import { LifecycleForm } from "@/components/write/lifecycle-form";
import { NewRepoForm } from "@/components/write/new-repo-form";
import { msg } from "@/i18n/types";
import type { LifecycleFormData } from "@/lib/write/lifecycle";
import type { WriteResult } from "@/lib/write/result";
import { click, mount, open, q, qa, rerender, submit, type } from "@/tests/helpers/dom";

type Action = (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
const conflict: WriteResult = { ok: false, code: "conflict", message: msg("write.conflict"), links: [] };
const bad: WriteResult = { ok: false, code: "invalid", message: msg("write.conflict"), links: [] };

describe("NewRepoForm", () => {
  const owners = [
    { login: "kim", kind: "user" as const, admin: true },
    { login: "acme", kind: "org" as const, admin: false },
  ];

  it("warns for an organization without admin rights and sends what was entered", async () => {
    const action = vi.fn<Action>(async () => bad);
    await mount(<NewRepoForm owners={owners} action={action} />);
    expect(q("form").textContent).not.toContain("organization settings may refuse");
    await open(q("#repo-owner"));
    await click([...document.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent === "acme")!);
    expect(q("form").textContent).toContain("organization settings may refuse");
    await type(q("#repo-name"), "demo");
    await type(q("#repo-description"), "a demo");
    await click(qa<HTMLInputElement>("input[type=radio]")[1]);
    await submit(q("form"));
    const form = action.mock.calls[0][1];
    expect([form.get("owner"), form.get("name"), form.get("description"), form.get("visibility")]).toEqual([
      "acme",
      "demo",
      "a demo",
      "public",
    ]);
    expect(q("[role=alert]")).not.toBeNull();
    expect(q<HTMLInputElement>("#repo-name").value).toBe("demo");
  });
});

describe("DocEditForm", () => {
  const props = { owner: "o", repo: "r", path: "docs/a.md", baseBlobSha: "s", initialTitle: "T", initialBody: "B" };

  it("opens with a custom label, and offers a reload after a conflict", async () => {
    const action = vi.fn<Action>(async () => conflict);
    await mount(<DocEditForm {...props} openLabel="Fix this doc" action={action} />);
    expect(q("button").textContent).toBe("Fix this doc");
    await click(q("button"));
    await submit(q("form"));
    await click(qa("button").find((b) => b.textContent === "Reload")!);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("LifecycleForm", () => {
  const data: LifecycleFormData = {
    path: "docs/development/TASK-001-a.md",
    id: "TASK-001",
    type: "task",
    title: "Title",
    body: "Body",
    baseBlobSha: "sha1",
    reviewed: false,
    retired: false,
    supersededBy: null,
    decision: { allowed: true, via: "user" },
    lock: null,
    candidates: [],
    referencing: [],
  };
  const action = vi.fn<Action>(async () => bad);

  it("asks for a reason when retiring and sends it", async () => {
    await mount(<LifecycleForm owner="o" repo="r" data={data} action={action} />);
    expect(q("#lifecycle-reason")).toBeNull();
    await click(qa("label").find((l) => l.textContent === "Retire")!.querySelector("input")!);
    await type(q("#lifecycle-reason"), "obsolete");
    await submit(q("form"));
    expect(action.mock.calls[0][1].get("reason")).toBe("obsolete");
  });

  it("shows the direct-branch notice instead of the form when the file has no base version", async () => {
    await mount(<LifecycleForm owner="o" repo="r" data={{ ...data, baseBlobSha: null }} action={action} />);
    expect(q("form")).toBeNull();
    expect(q("p").textContent).not.toBe("");
  });
});

describe("MembersEditor", () => {
  const data = (sha: string, logins: string[]) => ({
    baseBlobSha: sha,
    rows: logins.map((login) => ({
      login,
      roles: ["manager" as const],
      unknownRoles: [],
      layers: [],
      state: null,
      permission: null,
    })),
    addable: ["zed"],
    layerChoices: [],
    continuing: null,
  });

  it("rebuilds the table when fresh data arrives and hides a conflict after reloading", async () => {
    const action = vi.fn<Action>(async () => conflict);
    await mount(<MembersEditor owner="o" repo="r" data={data("s1", ["bob"])} action={action} />);
    await open(q("[aria-labelledby=members-add-label]"));
    await click([...document.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent === "zed")!);
    await click(qa("button").find((b) => b.textContent === "Add")!);
    expect(qa("tbody tr")).toHaveLength(2);
    await submit(q("form"));
    expect(q("[role=alert]")).not.toBeNull();
    await click(qa("button").find((b) => b.textContent === "Reload")!);
    expect(router.refresh).toHaveBeenCalled();
    expect(q("[role=alert]")).toBeNull();

    await rerender(<MembersEditor owner="o" repo="r" data={data("s2", ["bob", "amy", "cat"])} action={action} />);
    expect(qa("tbody tr")).toHaveLength(3);
  });
});

describe("SplitForm", () => {
  it("sends the chosen kind and body, and lists results that have no link", async () => {
    const action = vi.fn(async () => ({ results: [{ title: "Speed", result: { ...bad, ok: true as const, links: [] } }] }));
    await mount(<SplitForm owner="o" repo="r" reqId="REQ-1" action={action as never} />);
    await open(q("[aria-label='Item 1 type']"));
    await click([...document.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent === "NFR")!);
    await type(q("input[name=title]"), "Speed");
    await type(q("textarea[name=body]"), "under 1s");
    await submit(q("form"));
    const sent = (action.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect([sent.get("kind"), sent.get("title"), sent.get("body")]).toEqual(["NFR", "Speed", "under 1s"]);
    expect(q("ul[aria-label='Split results']").textContent).toContain("Speed");
  });
});
