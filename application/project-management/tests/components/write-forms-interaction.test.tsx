// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20_000 });
const router = { refresh: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  usePathname: () => "/repos/o/r/board",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));

import { I18nProvider } from "@/tests/helpers/provider";
import { WorkBoard } from "@/components/board/work-board";
import { MembersEditor } from "@/components/write/members-editor";
import { SplitForm } from "@/components/write/split-form";
import { msg } from "@/i18n/types";
import type { BoardData } from "@/lib/write/board";
import type { MembersEditorData } from "@/lib/write/members";
import type { WriteResult } from "@/lib/write/result";

const ALLOW = { allowed: true, via: "user" } as const;
const ok: WriteResult = { ok: true, message: msg("pm.board.sameStatus"), links: [{ label: "PR", url: "https://x/1" }] };

// The grid virtualizer reads the scroll box size; jsdom reports 0, which would render no rows.
Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 800 });
Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 1200 });
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let root: Root | null = null;
let host: HTMLElement;
async function mount(node: React.ReactNode, locale: "ko" | "en" = "en") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<I18nProvider locale={locale}>{node}</I18nProvider>));
}
const byText = (sel: string, text: string) => [...host.querySelectorAll<HTMLElement>(sel)].find((e) => e.textContent?.trim() === text)!;
const byLabel = (label: string) => host.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const submit = (form: HTMLFormElement) => act(async () => void form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
const open = (el: Element) =>
  act(async () => {
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
  });
const click = (el: Element) => act(async () => (el as HTMLElement).click());

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
});

describe("MembersEditor", () => {
  const data: MembersEditorData = {
    baseBlobSha: "sha",
    rows: [
      { login: "bob", roles: ["developer"], unknownRoles: ["ghost"], layers: ["frontend"], state: "active", permission: "write" },
      { login: "amy", roles: ["manager"], unknownRoles: [], layers: [], state: null, permission: null },
    ],
    addable: ["cat"],
    layerChoices: ["frontend", "bff"],
    continuing: null,
  };
  const edits = () => JSON.parse((host.querySelector("input[name=edits]") as HTMLInputElement).value);

  it("shows english labels and tracks role, layer, delete and undo edits", async () => {
    await mount(<MembersEditor owner="o" repo="r" data={data} action={vi.fn(async () => ok)} />);
    for (const text of ["Member", "Layer: frontend", "Unknown roles: ghost", "Create PR", "Cancel", "Add a collaborator who is not listed"]) expect(host.textContent).toContain(text);
    expect(edits()).toEqual([]);
    await click(byLabel("qa role for amy"));
    expect(host.textContent).toContain("Changed");
    await click(byLabel("bff layer for bob"));
    await click(byLabel("qa role for bob"));
    expect(edits()).toHaveLength(2);
    await click(byLabel("Delete amy"));
    expect(host.textContent).toContain("To be deleted");
    expect(edits().some((e: { op: string }) => e.op === "remove")).toBe(true);
    await click(byLabel("Undo amy"));
    expect(host.textContent).not.toContain("To be deleted");
  });

  it("adds a collaborator from the list and removes the unsaved row again", async () => {
    await mount(<MembersEditor owner="o" repo="r" data={data} action={vi.fn(async () => ok)} />);
    await open(host.querySelector("[role=combobox]")!);
    await click([...document.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent === "cat")!);
    await click(byText("button", "Add"));
    expect(host.textContent).toContain("cat");
    await click(byLabel("Delete cat"));
    expect(host.textContent).not.toContain("cat");
  });

  it("submits through the action and offers a reload on conflict", async () => {
    const conflict: WriteResult = { ok: false, code: "conflict", message: msg("pm.board.sameStatus"), links: [] };
    const action = vi.fn(async () => conflict);
    await mount(<MembersEditor owner="o" repo="r" data={data} action={action} />, "ko");
    expect(host.textContent).toContain("PR 만들기");
    await click(byLabel("amy의 qa 역할"));
    const form = host.querySelector("form")!;
    await submit(form);
    expect(action).toHaveBeenCalled();
  });
});

describe("SplitForm", () => {
  it("adds, edits and removes items, then lists per-item results", async () => {
    const action = vi.fn(async () => ({
      results: [
        { title: "A", result: ok },
        { title: "B", result: { ok: false, code: "invalid", message: msg("pm.board.sameStatus"), links: [] } as WriteResult },
      ],
    }));
    await mount(<SplitForm owner="o" repo="r" reqId="REQ-1" action={action} />);
    expect(host.textContent).toContain("Item 1");
    await click(byText("button", "Add item"));
    expect(host.textContent).toContain("Item 2");
    const titles = host.querySelectorAll<HTMLInputElement>("input[name=title]");
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      for (const [i, el] of [...titles].entries()) {
        set.call(el, i === 0 ? "A" : "B");
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await click(byText("button", "Delete"));
    expect(host.textContent).not.toContain("Item 2");
    await click(byText("button", "Add item"));
    await submit(host.querySelector("form")!);
    expect(action).toHaveBeenCalled();
    expect(host.querySelector("ul[aria-label='Split results']")).not.toBeNull();
  });

  it("shows the review-list link once every item is created", async () => {
    const action = vi.fn(async () => ({ results: [{ title: "A", result: ok }] }));
    await mount(<SplitForm owner="o" repo="r" reqId="REQ-1" action={action} />);
    await submit(host.querySelector("form")!);
    expect(host.querySelector("a[href='/repos/o/r/reviews']")?.textContent).toBe("review list");
  });

  it("shows a top-level error", async () => {
    const action = vi.fn(async () => ({ error: { ok: false, code: "invalid", message: msg("pm.board.sameStatus"), links: [] } as WriteResult }));
    await mount(<SplitForm owner="o" repo="r" reqId="REQ-1" action={action as never} />);
    await submit(host.querySelector("form")!);
    expect(host.querySelector("[role=alert]")).not.toBeNull();
  });
});

describe("WorkBoard", () => {
  const card = (id: string, status: string, assignee: string | null): BoardData["cards"][number] => ({
    path: `docs/${id}.md`, id, title: id, type: "task", status, rawStatus: status, assignee, layer: "frontend", storyPath: null, storyLabel: null, review: null, lock: null,
  });
  const data: BoardData = {
    cards: [card("TASK-1", "todo", "me"), card("TASK-2", "todo", "me")],
    viewer: "me",
    roles: ["developer"],
    canEdit: ALLOW,
    canAssign: ALLOW,
    candidates: { task: { frontend: ["me", "dave"] }, bug: {}, ops: [] },
    stories: [],
  };
  const board = (action = vi.fn(async () => ({ result: ok, stale: [], rejected: [] }))) => (
    <WorkBoard owner="o" repo="r" data={data} action={action} limit={{ max: 10, message: msg("pm.board.none") }} />
  );

  it("keyboard move creates a pending change, announces it, and can be cancelled or saved", async () => {
    const action = vi.fn(async () => ({ result: ok, stale: [], rejected: [] }));
    await mount(board(action));
    const card1 = () => host.querySelector<HTMLElement>("#card-TASK-1")!;
    await act(async () => card1().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(host.textContent).toContain("1 pending change");
    expect(host.textContent).toContain("Not saved");
    expect(host.querySelector("[aria-live]")?.textContent).toBe("TASK-1 → In progress. Not saved yet.");
    await click(byText("button", "Cancel"));
    expect(host.textContent).toContain("0 pending changes");
    await act(async () => card1().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    await submit(host.querySelector("form")!);
    expect(action).toHaveBeenCalled();
  });

  it("renders korean headings and changes the type filter via the router", async () => {
    await mount(board(), "ko");
    expect(host.textContent).toContain("작업 보드");
    expect(host.textContent).toContain("변경 대기 0건");
    const select = host.querySelector<HTMLSelectElement>("select")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "bug");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(router.replace).toHaveBeenCalled();
  });

  const press = (id: string, key: string) => act(async () => void host.querySelector<HTMLElement>(`#card-${id}`)!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));

  it("announces why a card cannot move further left", async () => {
    await mount(board());
    await press("TASK-1", "ArrowLeft");
    expect(host.querySelector("[aria-live]")?.textContent).toMatch(/^TASK-1: /);
    expect(host.textContent).toContain("0 pending changes");
  });

  it("drops stale changes and lists the conflict notes", async () => {
    const stale = [{ path: "docs/TASK-1.md", message: msg("pm.board.sameStatus") }];
    const action = vi.fn(async () => ({ result: { ok: false, code: "conflict", message: msg("pm.board.none"), links: [] } as WriteResult, stale, rejected: [] }));
    await mount(board(action as never));
    await press("TASK-1", "ArrowRight");
    await submit(host.querySelector("form")!);
    expect(host.querySelector("[role=status] li")).not.toBeNull();
    expect(host.textContent).toContain("0 pending changes");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("shows rejected items for a failed save and no refresh for invalid", async () => {
    router.refresh.mockClear();
    const rejected = [{ path: "docs/TASK-1.md", message: msg("pm.board.sameStatus") }];
    const action = vi.fn(async () => ({ result: { ok: false, code: "invalid", message: msg("pm.board.none"), links: [] } as WriteResult, stale: [], rejected }));
    await mount(board(action as never));
    await press("TASK-1", "ArrowRight");
    await submit(host.querySelector("form")!);
    expect(host.querySelectorAll("[role=alert] li")).toHaveLength(1);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("shows the limit message when the pending limit is reached", async () => {
    await mount(<WorkBoard owner="o" repo="r" data={data} action={vi.fn() as never} limit={{ max: 1, message: msg("pm.board.none") }} />);
    await press("TASK-1", "ArrowRight");
    await press("TASK-2", "ArrowRight");
    expect(host.querySelector("[role=alert]")).not.toBeNull();
  });

  it("hides the save controls and ignores moves when read-only", async () => {
    const reason = msg("pm.board.none");
    await mount(<WorkBoard owner="o" repo="r" data={{ ...data, canEdit: { allowed: false, reason } }} action={vi.fn() as never} limit={{ max: 10, message: reason }} />);
    expect(byText("button", "Save")).toBeUndefined();
    await press("TASK-1", "ArrowRight");
    expect(host.textContent).toContain("0 pending changes");
  });

  it("moves and assigns through the card menu", async () => {
    await mount(board());
    await open(byLabel("TASK-1 menu"));
    const move = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];
    await open(move.find((m) => m.textContent === "Change status")!);
    const statuses = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];
    await click(statuses.find((m) => m.textContent?.startsWith("In progress"))!);
    expect(host.textContent).toContain("1 pending change");
    await open(byLabel("TASK-2 menu"));
    await open([...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((m) => m.textContent === "Change assignee")!);
    await click([...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((m) => m.textContent?.includes("dave"))!);
    expect(host.textContent).toContain("2 pending changes");
  });
});
