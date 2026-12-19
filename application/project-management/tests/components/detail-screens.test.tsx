// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { DocDetailView } from "@/components/detail/doc-detail";
import { DocEditPanel } from "@/components/detail/doc-edit-panel";
import { msg } from "@/i18n/types";
import type { DocDetail, DocRef } from "@/lib/pm/detail";
import type { DocEditData } from "@/lib/write/doc-edit";
import type { WriteResult } from "@/lib/write/result";
import { byText, click, host, mount, q, qa, submit, type, ok, ALLOW } from "@/tests/helpers/dom";

const ref = (path: string, id: string | null, title: string): DocRef => ({ path, id, title, type: "task" });
const conflict: WriteResult = { ok: false, code: "conflict", message: msg("write.conflict"), links: [] };
const deny = (key: "pm.permission.notEditableHere" | "pm.lifecycle.notAllowed" = "pm.permission.notEditableHere") =>
  ({ allowed: false, reason: msg(key) }) as const;

function detail(over: Partial<DocDetail> = {}, doc: Partial<DocDetail["doc"]> = {}): DocDetail {
  return {
    doc: {
      path: "docs/tasks/TASK-001-a.md",
      id: "TASK-001",
      type: "task",
      title: "Build it",
      status: "todo",
      fields: { "x-pm-assignee": "amy", "x-pm-layer": "frontend", nested: { a: 1 } },
      body: "# Heading\n\ntext",
      warnings: [],
      ...doc,
    },
    ancestors: [],
    computedStatus: null,
    outgoing: [],
    incoming: [],
    children: [],
    external: [],
    warnings: [],
    lifecycle: { retired: false, supersededBy: null, latest: null, replaces: [] },
    ...over,
  };
}

describe("DocDetailView", () => {
  it("renders an empty document with placeholders for every empty section", async () => {
    await mount(<DocDetailView detail={detail()} repoPath="o/r" actions={<button>act</button>} />, "en");
    expect(q("h1").textContent).toBe("TASK-001 Build it");
    expect(host.textContent).toContain("amy");
    expect(qa("article h2").map((h) => h.textContent)).toContain("Heading");
    expect(qa("article h1")).toHaveLength(1);
    expect(host.textContent).toContain("a: 1");
    expect(host.textContent).toContain("No linked documents");
    expect(host.textContent).toContain("No linked issues or PRs");
    expect(host.textContent).toContain("No warnings");
    expect(host.textContent).toContain("act");
    expect(q("nav")).toBeNull();
  });

  it("shows breadcrumb, links in all directions, broken links, external refs, review and warnings", async () => {
    const d = detail(
      {
        ancestors: [ref("docs/epics/EPIC-1.md", "EPIC-1", "Epic"), ref("docs/epics/x.md", "EPIC-2", "EPIC-2")],
        computedStatus: "done",
        outgoing: [
          {
            field: "x-pm-tests",
            links: [
              { raw: "/tests/a.md", target: ref("docs/tests/a.md", "TEST-1", "A test") },
              { raw: "/tests/missing.md", target: null },
              { raw: "/x.md", target: ref("docs/x.md", null, "Untitled") },
            ],
          },
          { field: "custom-field", links: [] },
        ],
        incoming: [{ field: "x-pm-tasks", sources: [ref("docs/s.md", "STORY-1", "Story")] }],
        children: [ref("docs/c.md", "TASK-2", "Child")],
        external: [{ label: "x-pm-issue", url: "https://example.com/i/1" }],
        warnings: [msg("write.conflict")],
        lifecycle: {
          retired: false,
          supersededBy: null,
          latest: null,
          replaces: [ref("docs/old.md", "TASK-0", "Old")],
        },
      },
      { review: { changeRequestId: "7", url: "https://example.com/pr/7" } as never, id: null, title: null },
    );
    await mount(<DocDetailView detail={d} repoPath="o/r" />, "en");
    expect(q("nav").textContent).toContain("EPIC-1 Epic");
    expect(q("h1").textContent).toBe("docs/tasks/TASK-001-a.md");
    expect(host.textContent).toContain("(x-pm-tests)");
    expect(host.textContent).toContain("(custom-field)");
    expect(host.textContent).toContain("/tests/missing.md");
    expect(q<HTMLAnchorElement>("a[href='/repos/o/r/docs/tests/a.md']").classList.contains("font-mono")).toBe(true);
    expect(q<HTMLAnchorElement>("a[href='/repos/o/r/docs/x.md']").textContent).toBe("Untitled");
    expect(host.textContent).toContain("Child");
    expect(host.textContent).toContain("Old");
    expect(q<HTMLAnchorElement>("a[href='https://example.com/i/1']").rel).toContain("noreferrer");
    expect(qa<HTMLAnchorElement>("a").filter((a) => a.href === "https://example.com/pr/7")).toHaveLength(2);
    expect(host.textContent).not.toContain("No warnings");
    expect(host.textContent).not.toContain("No linked documents");
  });

  it("renders unknown status and layer values verbatim and the Korean chrome", async () => {
    await mount(
      <DocDetailView detail={detail({}, { status: "weird", fields: { "x-pm-layer": "mystery" } })} repoPath="o/r" />,
      "ko",
    );
    expect(host.textContent).toContain("weird");
    expect(host.textContent).toContain("mystery");
    expect(host.textContent).toContain("연결된 문서가 없습니다");
  });
});

describe("DocDetailView headings and status", () => {
  it("titles an untitled-id document by its title, and shows only the id when the title repeats it", async () => {
    await mount(<DocDetailView detail={detail({}, { id: null, title: "Just a title" })} repoPath="o/r" />, "en");
    expect(q("h1").textContent).toBe("Just a title");
    await mount(<DocDetailView detail={detail({}, { title: "TASK-001" })} repoPath="o/r" />, "en");
    expect(q("h1").textContent).toBe("TASK-001");
    await mount(<DocDetailView detail={detail({}, { title: null })} repoPath="o/r" />, "en");
    expect(q("h1").textContent).toBe("TASK-001");
  });

  it("shows no status badge for a document without a status", async () => {
    await mount(<DocDetailView detail={detail({}, { status: null })} repoPath="o/r" />, "en");
    expect(host.textContent).not.toContain("To do");
  });
});

describe("DocEditPanel", () => {
  const base = (over: Partial<DocEditData> = {}): DocEditData => ({
    path: "docs/tasks/TASK-001-a.md",
    type: "task",
    id: "TASK-001",
    status: null,
    assignment: null,
    edit: { decision: ALLOW, baseBlobSha: "sha", title: "T", body: "B" },
    lock: null,
    ...over,
  });
  type Action = (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
  const actions = () => ({
    statusAction: vi.fn<Action>(async () => ok),
    assignmentAction: vi.fn<Action>(async () => ok),
    editAction: vi.fn<Action>(async () => ok),
  });

  it("explains the refusal instead of a panel when nothing can be changed", async () => {
    const data = base({
      status: {
        current: "todo",
        options: [
          { value: "todo", decision: deny() },
          { value: "done", decision: deny() },
        ],
      },
      edit: { decision: deny("pm.lifecycle.notAllowed"), baseBlobSha: "sha", title: "", body: "" },
    });
    await mount(<DocEditPanel owner="o" repo="r" data={data} {...actions()} />, "en");
    expect(q("section")).toBeNull();
    expect(q("p").textContent).toBe(host.textContent);
    expect(host.textContent).toBe("This document cannot be edited here");
  });

  it("falls back to the title/body refusal when neither status nor assignment is limited", async () => {
    const data = base({ edit: { decision: deny("pm.lifecycle.notAllowed"), baseBlobSha: "sha", title: "", body: "" } });
    await mount(<DocEditPanel owner="o" repo="r" data={data} {...actions()} />);
    expect(q("p").textContent).toBe(host.textContent);
    expect(host.textContent).toBe("This document cannot be replaced or retired");
  });

  it("shows an unrecognised status value as written", async () => {
    const data = base({
      status: {
        current: "weird",
        options: [
          { value: "weird", decision: ALLOW },
          { value: "odd", decision: ALLOW },
        ],
      },
    });
    await mount(<DocEditPanel owner="o" repo="r" data={data} {...actions()} />);
    expect([...q<HTMLSelectElement>("#edit-status").options].map((o) => o.textContent)).toEqual(["weird", "odd"]);
  });

  it("falls back to the assignment refusal reason when no status is limited", async () => {
    const withAssign = base({
      assignment: { assignee: null, layer: null, candidates: {}, layers: false, decision: deny() },
      edit: { decision: deny("pm.lifecycle.notAllowed"), baseBlobSha: null, title: "", body: "" },
    });
    await mount(<DocEditPanel owner="o" repo="r" data={withAssign} {...actions()} />);
    expect(q("section")).toBeNull();
    expect(q("p").textContent).toBe("This document cannot be edited here");
  });

  it("saves a status change from the select and keeps the choice while busy", async () => {
    const a = actions();
    let release!: (r: WriteResult) => void;
    a.statusAction = vi.fn<Action>(() => new Promise<WriteResult>((r) => (release = r)));
    const data = base({
      status: {
        current: "todo",
        options: [
          { value: "todo", decision: ALLOW },
          { value: "in-progress", decision: ALLOW },
          { value: "done", decision: deny() },
        ],
      },
    });
    await mount(<DocEditPanel owner="o" repo="r" data={data} {...a} />, "en");
    const select = q<HTMLSelectElement>("#edit-status");
    expect(select.querySelector<HTMLOptionElement>("option[value=done]")!.disabled).toBe(true);
    expect(q("ul[aria-label]").textContent).toContain(":");
    await type(select, "in-progress");
    await submit(select.closest("form")!);
    expect(q("form button[type=submit]").getAttribute("aria-busy")).toBe("true");
    expect(select.disabled).toBe(true);
    await act(async () => release(ok));
    expect(q("[role=status]")).not.toBeNull();
  });

  it("blocks saving an unselectable status and offers a placeholder for an unset one", async () => {
    const data = base({ status: { current: null, options: [{ value: "todo", decision: ALLOW }] } });
    await mount(<DocEditPanel owner="o" repo="r" data={data} {...actions()} />);
    expect(q<HTMLOptionElement>("#edit-status option[value='']").disabled).toBe(true);
    expect(byText("button", "Save status").hasAttribute("disabled")).toBe(true);
    await type(q("#edit-status"), "todo");
    expect(byText("button", "Save status").hasAttribute("disabled")).toBe(false);
  });

  it("hands release documents to the release buttons", async () => {
    const data = base({
      type: "release",
      status: { current: "planned", options: [{ value: "released", decision: ALLOW }] },
    });
    await mount(<DocEditPanel owner="o" repo="r" data={data} {...actions()} />);
    expect(qa("#edit-status")).toHaveLength(0);
    expect(q<HTMLInputElement>("input[name=to]").value).toBe("released");
  });

  describe("assignment", () => {
    const assignment = (over: Partial<NonNullable<DocEditData["assignment"]>> = {}) => ({
      assignee: "bob",
      layer: "legacy",
      candidates: { frontend: ["amy"], legacy: ["bob"], "": ["zed"] },
      layers: true,
      decision: ALLOW,
      ...over,
    });

    it("clears an assignee who is not on the chosen layer and submits only when changed", async () => {
      const a = actions();
      await mount(<DocEditPanel owner="o" repo="r" data={base({ assignment: assignment() })} {...a} />, "en");
      const save = byText("button", "Save assignment");
      expect(save.hasAttribute("disabled")).toBe(true);
      expect([...q<HTMLSelectElement>("#edit-layer").options].map((o) => o.value)).toContain("legacy");
      await type(q("#edit-layer"), "frontend");
      expect(q<HTMLSelectElement>("#edit-assignee").value).toBe("");
      expect(save.hasAttribute("disabled")).toBe(false);
      await type(q("#edit-assignee"), "amy");
      await submit(q<HTMLSelectElement>("#edit-assignee").closest("form")!);
      expect(a.assignmentAction).toHaveBeenCalledOnce();
    });

    it("keeps the assignee when they are also on the new layer", async () => {
      await mount(
        <DocEditPanel
          owner="o"
          repo="r"
          data={base({ assignment: assignment({ candidates: { frontend: ["bob"] } }) })}
          {...actions()}
        />,
      );
      await type(q("#edit-layer"), "frontend");
      expect(q<HTMLSelectElement>("#edit-assignee").value).toBe("bob");
    });

    it("without layer choice sends the fixed layer and offers the global pool", async () => {
      await mount(
        <DocEditPanel
          owner="o"
          repo="r"
          data={base({ assignment: assignment({ layers: false, layer: null, assignee: null }) })}
          {...actions()}
        />,
      );
      expect(qa("#edit-layer")).toHaveLength(0);
      expect(q<HTMLInputElement>("input[name=toLayer]").value).toBe("");
      expect([...q<HTMLSelectElement>("#edit-assignee").options].map((o) => o.value)).toEqual(["", "zed"]);
    });

    it("explains why it cannot be saved when denied", async () => {
      await mount(
        <DocEditPanel
          owner="o"
          repo="r"
          data={base({ assignment: assignment({ decision: deny() }) })}
          {...actions()}
        />,
      );
      expect(q<HTMLSelectElement>("#edit-assignee").disabled).toBe(true);
      const save = byText("button", "Save assignment");
      expect(document.getElementById(save.getAttribute("aria-describedby")!)?.textContent).toBe(
        "This document cannot be edited here",
      );
    });

    it("is silent about the reason when the panel is locked", async () => {
      const data = base({ lock: msg("pm.permission.notEditableHere"), assignment: assignment({ decision: deny() }) });
      await mount(<DocEditPanel owner="o" repo="r" data={data} {...actions()} />);
      expect(q<HTMLSelectElement>("#edit-assignee").disabled).toBe(true);
      expect(byText("button", "Save assignment").hasAttribute("aria-describedby")).toBe(false);
    });
  });

  it("shows a lock note and a disabled title/body button, and disables forms", async () => {
    const data = base({
      lock: msg("pm.permission.notEditableHere"),
      status: { current: "todo", options: [{ value: "done", decision: ALLOW }] },
      assignment: { assignee: null, layer: null, candidates: {}, layers: false, decision: ALLOW },
    });
    await mount(<DocEditPanel owner="o" repo="r" data={data} {...actions()} />, "ko");
    expect(q<HTMLSelectElement>("#edit-status").disabled).toBe(true);
    expect(q<HTMLSelectElement>("#edit-assignee").disabled).toBe(true);
    expect(byText<HTMLButtonElement>("button", "제목·본문 수정").disabled).toBe(true);
    expect(qa("section > p")).toHaveLength(1);
  });

  it("explains a missing base blob and a denied edit on the title/body button", async () => {
    const unsupported = base({
      assignment: { assignee: null, layer: null, candidates: {}, layers: false, decision: ALLOW },
      edit: { decision: ALLOW, baseBlobSha: null, title: "", body: "" },
    });
    await mount(<DocEditPanel owner="o" repo="r" data={unsupported} {...actions()} />, "en");
    const button = byText<HTMLButtonElement>("button", "Edit title and body");
    expect(button.disabled).toBe(true);
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toBe(
      "This document is not on the branch of the change request being continued (pm:direct), so it can't be edited. " +
        "Handle that change request, then try again",
    );
  });

  describe("title/body edit", () => {
    it("opens an editor, saves, keeps input on conflict and reloads", async () => {
      const a = actions();
      a.editAction = vi.fn<Action>(async () => conflict);
      await mount(<DocEditPanel owner="o" repo="r" data={base()} {...a} />, "en");
      await click(byText("button", "Edit title and body"));
      await type(q("#edit-title"), "New title");
      await submit(q("form"));
      expect(a.editAction).toHaveBeenCalledOnce();
      expect(q<HTMLInputElement>("#edit-title").value).toBe("New title");
      expect(q("[role=alert]")).not.toBeNull();
      await click(byText("button", "Cancel"));
      expect(qa("form")).toHaveLength(0);
    });
  });
});
