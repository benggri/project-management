// @vitest-environment jsdom
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkBoard } from "@/components/board/work-board";
import { msg } from "@/i18n/types";
import type { BoardData, BoardSaveResult } from "@/lib/write/board";
import type { WriteResult } from "@/lib/write/result";
import { byLabel, byText, click, mount, open, q, qa, submit, type as typeInto, ALLOW } from "@/tests/helpers/dom";

const nav = vi.hoisted(() => ({
  params: new URLSearchParams(),
  router: { refresh: vi.fn(), replace: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/repos/o/r/board",
  useRouter: () => nav.router,
  useSearchParams: () => nav.params,
}));
vi.mock("next/link", async () => (await import("@/tests/helpers/dom")).linkMock);

const msgNoStatus = "Cannot move to the no-status column";
const DENY = { allowed: false, reason: msg("pm.permission.noRole") } as const;
const ok: WriteResult = { ok: true, message: msg("pm.board.sameStatus"), links: [{ label: "PR", url: "https://x/1" }] };
const fail = (code: string): WriteResult =>
  ({ ok: false, code, message: msg("pm.board.none"), links: [] }) as WriteResult;

type Card = BoardData["cards"][number];
const card = (id: string, over: Partial<Card> = {}): Card => ({
  path: `docs/${id}.md`,
  id,
  title: `Title ${id}`,
  type: "task",
  status: "todo",
  rawStatus: "todo",
  assignee: "me",
  layer: "frontend",
  storyPath: null,
  storyLabel: null,
  review: null,
  lock: null,
  ...over,
});

const baseData: BoardData = {
  cards: [card("TASK-1"), card("TASK-2", { assignee: "dave", layer: null })],
  viewer: "me",
  roles: ["developer"],
  canEdit: ALLOW,
  canAssign: ALLOW,
  candidates: { task: { frontend: ["me", "dave"], "": ["zed"] }, bug: { backend: ["bea"] }, ops: ["ops-1"] },
  stories: [{ path: "docs/story.md", label: "S-1" }],
};

type Action = (prev: BoardSaveResult | null, form: FormData) => Promise<BoardSaveResult>;
const okAction = () => vi.fn<Action>(async () => ({ result: ok, stale: [], rejected: [] }));
const board = (data: BoardData = baseData, action: Action = okAction(), max = 10) => (
  <WorkBoard owner="o" repo="r" data={data} action={action} limit={{ max, message: msg("pm.board.none") }} />
);
const press = (id: string, key: string) =>
  act(
    async () =>
      void q(`#card-${id}`).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
  );
const announcement = () => q("[aria-live=polite]").textContent;
const pendingText = () => q("form p").textContent;
const menuItems = () => [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];
const menuItem = (label: string) => menuItems().find((m) => m.textContent?.startsWith(label))!;

beforeEach(() => {
  nav.params = new URLSearchParams();
  nav.router.refresh.mockClear();
  nav.router.replace.mockClear();
});

describe("WorkBoard filters from the URL", () => {
  it("defaults developers to their own cards and everyone else to all", async () => {
    await mount(board());
    expect(qa("#card-TASK-1, #card-TASK-2").map((c) => c.id)).toEqual(["card-TASK-1"]);
    await mount(board({ ...baseData, roles: ["manager"] }));
    expect(qa("#card-TASK-1, #card-TASK-2")).toHaveLength(2);
  });

  it("narrows by story, layer and named or missing assignees", async () => {
    const data = {
      ...baseData,
      cards: [
        card("TASK-1", { storyPath: "docs/story.md" }),
        card("TASK-2", { assignee: null, layer: "backend" }),
        card("TASK-3", { assignee: "Dave" }),
      ],
    };
    nav.params = new URLSearchParams("assignee=all&story=docs/story.md");
    await mount(board(data));
    expect(qa("[id^=card-]").map((c) => c.id)).toEqual(["card-TASK-1"]);
    nav.params = new URLSearchParams("assignee=all&layer=backend");
    await mount(board(data));
    expect(qa("[id^=card-]").map((c) => c.id)).toEqual(["card-TASK-2"]);
    nav.params = new URLSearchParams("assignee=none");
    await mount(board(data));
    expect(qa("[id^=card-]").map((c) => c.id)).toEqual(["card-TASK-2"]);
    nav.params = new URLSearchParams("assignee=dave");
    await mount(board(data));
    expect(qa("[id^=card-]").map((c) => c.id)).toEqual(["card-TASK-3"]);
  });

  it("shows bugs with their own columns, and ignores the layer filter for ops tasks", async () => {
    const data = {
      ...baseData,
      cards: [
        card("BUG-1", { type: "bug", status: "open", rawStatus: "open", layer: "backend" }),
        card("OPS-1", { type: "ops-task", layer: null }),
      ],
    };
    nav.params = new URLSearchParams("type=bug&assignee=all");
    await mount(board(data));
    expect(qa("h2").map((h) => h.textContent)).toEqual(["Open 1", "In progress 0", "Testing 0", "Closed 0"]);
    nav.params = new URLSearchParams("type=ops-task&layer=backend&assignee=all");
    await mount(board(data));
    expect(qa("#card-OPS-1")).toHaveLength(1);
    expect(q<HTMLSelectElement>("select:disabled")).toBeTruthy();
    nav.params = new URLSearchParams("type=bogus&assignee=all");
    await mount(board(data));
    expect(qa("#card-OPS-1")).toHaveLength(0);
  });

  it("keeps successive filter changes from overwriting each other and drops layer for ops tasks", async () => {
    nav.params = new URLSearchParams("assignee=all&layer=frontend");
    await mount(board());
    const [type, story, layer, assignee] = qa<HTMLSelectElement>("select");
    await typeInto(story, "docs/story.md");
    await typeInto(layer, "backend");
    expect(nav.router.replace.mock.calls.at(-1)![0]).toContain("story=docs%2Fstory.md");
    expect(nav.router.replace.mock.calls.at(-1)![0]).toContain("layer=backend");
    await typeInto(assignee, "dave");
    await typeInto(type, "ops-task");
    const last = new URLSearchParams(nav.router.replace.mock.calls.at(-1)![0].slice(1));
    expect(last.get("type")).toBe("ops-task");
    expect(last.has("layer")).toBe(false);
    expect(last.get("assignee")).toBe("dave");
  });

  it("lists other assignees sorted, never the viewer", async () => {
    await mount(
      board({
        ...baseData,
        cards: [card("A", { assignee: "zoe" }), card("B", { assignee: "amy" }), card("C", { assignee: "me" })],
      }),
    );
    const options = qa<HTMLOptionElement>("select")[3].querySelectorAll("option");
    expect([...options].map((o) => o.value)).toEqual(["all", "me", "none", "amy", "zoe"]);
  });
});

describe("WorkBoard cards", () => {
  const data: BoardData = {
    ...baseData,
    roles: ["manager"],
    cards: [
      card("TASK-1", { review: { id: "7", url: "https://x/pr/7" }, assignee: null, layer: null }),
      card("TASK-2", { lock: msg("pm.board.noStatusColumn"), status: "in-progress", rawStatus: "in-progress" }),
      card("TASK-3", { status: null, rawStatus: null }),
      card("TASK-4", { status: "review", rawStatus: "review" }),
    ],
  };

  it("labels each card for assistive tech and shows review links, locks and a none column", async () => {
    await mount(board(data));
    expect(q("#card-TASK-1").getAttribute("aria-label")).toBe("TASK-1 Title TASK-1, To do, assignee none");
    expect(q("a[href='https://x/pr/7']")).toBeTruthy();
    expect(q("#card-TASK-1").textContent).toContain("Unassigned");
    expect(q("#card-TASK-2").getAttribute("aria-disabled")).toBe("true");
    expect(q("#card-TASK-2").getAttribute("aria-describedby")).toBe("card-reason-TASK-2");
    expect(qa("h2").map((h) => h.textContent)[0]).toBe("No status 1");
    expect(q("a[aria-label='TASK-1 details']").getAttribute("href")).toContain("docs/TASK-1.md");
  });

  it("blocks locked cards from the keyboard and replaces their menu with an explained disabled button", async () => {
    await mount(board(data));
    await press("TASK-2", "ArrowRight");
    expect(pendingText()).toBe("0 pending changes");
    const menu = byLabel("TASK-2 menu");
    expect(menu.getAttribute("aria-disabled")).toBe("true");
    await open(menu);
    expect(document.querySelector("[role=menu]")).toBeNull();
  });

  it("ignores keys other than the arrows", async () => {
    await mount(board(data));
    await press("TASK-1", "Enter");
    expect(pendingText()).toBe("0 pending changes");
  });

  it("explains why a card cannot move toward the no-status column or off the board edge", async () => {
    await mount(board(data));
    await press("TASK-3", "ArrowLeft");
    expect(announcement()).toBe("TASK-3: No column to move to");
    await press("TASK-1", "ArrowLeft");
    expect(announcement()).toBe("TASK-1: " + msgNoStatus);
    await press("TASK-4", "ArrowRight");
    expect(pendingText()).toBe("1 pending change");
    await press("TASK-4", "ArrowRight");
    expect(pendingText()).toBe("1 pending change");
    await press("TASK-4", "ArrowRight");
    expect(announcement()).toBe("TASK-4: Only qa can move it to done");
  });

  it("explains a refused neighbour move with the rule that blocks it", async () => {
    await mount(
      board({
        ...baseData,
        roles: ["developer"],
        cards: [card("TASK-1", { status: "testing", rawStatus: "testing" })],
      }),
    );
    await press("TASK-1", "ArrowRight");
    expect(announcement()).toBe("TASK-1: Only qa can move it to done");
    expect(pendingText()).toBe("0 pending changes");
  });

  it("returns to the saved state when a move is undone, dropping the pending change", async () => {
    await mount(board());
    await press("TASK-1", "ArrowRight");
    expect(pendingText()).toBe("1 pending change");
    await press("TASK-1", "ArrowLeft");
    expect(pendingText()).toBe("0 pending changes");
    expect(qa("li span").some((s) => s.textContent === "Not saved")).toBe(false);
  });
});

describe("WorkBoard card menu", () => {
  const assigneeChoices = async (id: string) => {
    await open(byLabel(`${id} menu`));
    await open(menuItem("Change assignee"));
    return menuItems()
      .slice(2)
      .map((m) => [m.textContent, m.hasAttribute("data-disabled")]);
  };

  it("offers only the candidates for the card's layer, the current assignee disabled", async () => {
    await mount(board());
    expect(await assigneeChoices("TASK-1")).toEqual([
      ["Unassigned", false],
      ["meAlready the current assignee", true],
      ["dave", false],
    ]);
  });

  it("shows why assigning is refused", async () => {
    await mount(board({ ...baseData, canAssign: DENY }));
    await open(byLabel("TASK-1 menu"));
    await open(menuItem("Change assignee"));
    const disabled = menuItems().filter((m) => m.hasAttribute("data-disabled"));
    expect(disabled.length).toBeGreaterThan(0);
    expect(disabled[0].textContent).toContain("No role");
  });

  it("uses the layer-less candidates, the ops list and bug candidates by card type", async () => {
    const data: BoardData = {
      ...baseData,
      roles: ["manager"],
      cards: [
        card("TASK-9", { layer: "infra" }),
        card("BUG-1", { type: "bug", status: "open", rawStatus: "open", layer: "backend", assignee: null }),
        card("OPS-1", { type: "ops-task", layer: null, assignee: null }),
      ],
    };
    const names = async (id: string, type: string) => {
      nav.params = new URLSearchParams(`assignee=all&type=${type}`);
      await mount(board(data));
      return (await assigneeChoices(id)).map(([t]) => t);
    };
    expect(await names("TASK-9", "task")).toEqual(["Unassigned", "zed"]);
    expect(await names("BUG-1", "bug")).toEqual(["UnassignedAlready the current assignee", "bea"]);
    expect(await names("OPS-1", "ops-task")).toEqual(["UnassignedAlready the current assignee", "ops-1"]);
  });

  it("unassigns a card and refuses re-picking the current assignee", async () => {
    await mount(board());
    await open(byLabel("TASK-1 menu"));
    await open(menuItem("Change assignee"));
    expect(
      menuItem("me").hasAttribute("data-disabled") || menuItem("me").getAttribute("aria-disabled") === "true",
    ).toBe(true);
    await click(menuItem("Unassigned"));
    expect(pendingText()).toBe("1 pending change");
    await open(byLabel("TASK-1 menu"));
    await open(menuItem("Change assignee"));
    await click(menuItem("me"));
    expect(pendingText()).toBe("0 pending changes");
  });

  it("is disabled while saving", async () => {
    let finish!: (r: BoardSaveResult) => void;
    const action = vi.fn<Action>(() => new Promise((res) => (finish = res)));
    await mount(board(baseData, action));
    await press("TASK-1", "ArrowRight");
    await submit(q("form"));
    expect(q("div[aria-busy]").getAttribute("aria-busy")).toBe("true");
    expect(byLabel("TASK-1 menu").hasAttribute("disabled")).toBe(true);
    expect(q<HTMLButtonElement>("button[type=submit]").disabled).toBe(true);
    await act(async () => finish({ result: ok, stale: [], rejected: [] }));
    expect(q("div[aria-busy]").getAttribute("aria-busy")).toBe("false");
  });
});

describe("WorkBoard saving", () => {
  it("shows the result links after a successful save and clears the pending count", async () => {
    await mount(board());
    await press("TASK-1", "ArrowRight");
    await submit(q("form"));
    expect(pendingText()).toBe("0 pending changes");
    expect(q("a[href='https://x/1']")).toBeTruthy();
    expect(nav.router.refresh).toHaveBeenCalled();
    await press("TASK-1", "ArrowRight");
    await click(byText("button", "Cancel"));
    expect(q("a[href='https://x/1']")).toBeNull();
  });

  it("shows the plain message when the save is rejected without per-item reasons", async () => {
    const action = vi.fn<Action>(async () => ({ result: fail("forbidden"), stale: [], rejected: [] }));
    await mount(board(baseData, action));
    await press("TASK-1", "ArrowRight");
    await submit(q("form"));
    expect(q("[role=alert]").textContent).toBe("none");
    expect(qa("[role=alert] li")).toHaveLength(0);
    expect(nav.router.refresh).not.toHaveBeenCalled();
    expect(pendingText()).toBe("1 pending change");
  });

  it("explains a conflict without per-card notes using the overall message", async () => {
    const action = vi.fn<Action>(async () => ({ result: fail("conflict"), stale: [], rejected: [] }));
    await mount(board(baseData, action));
    await press("TASK-1", "ArrowRight");
    await submit(q("form"));
    expect(q("[role=status]").textContent).toBe("none");
    expect(qa("[role=status] li")).toHaveLength(0);
  });

  it("re-checks the remaining pending changes against the refreshed cards after a conflict", async () => {
    const stale = [{ path: "docs/TASK-2.md", message: msg("pm.board.sameStatus") }];
    const action = vi.fn<Action>(async () => ({ result: fail("conflict"), stale, rejected: [] }));
    const data = { ...baseData, roles: ["manager" as const], cards: [card("TASK-1"), card("TASK-2")] };
    nav.params = new URLSearchParams("assignee=all");
    await mount(board(data, action));
    await press("TASK-1", "ArrowRight");
    await press("TASK-2", "ArrowRight");
    expect(pendingText()).toBe("2 pending changes");
    await submit(q("form"));
    expect(qa("[role=status] li")).toHaveLength(1);
    expect(pendingText()).toBe("1 pending change");
  });

  it("warns before leaving the page while changes are unsaved", async () => {
    await mount(board());
    const leave = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(leave()).toBe(false);
    await press("TASK-1", "ArrowRight");
    expect(leave()).toBe(true);
    await click(byText("button", "Cancel"));
    expect(leave()).toBe(false);
  });
});

describe("WorkBoard dragging", () => {
  it("moves a card by dragging it onto another column", async () => {
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const col = this.closest("section");
      const i = col ? [...col.parentElement!.children].indexOf(col) : 0;
      const box =
        this.tagName === "SECTION"
          ? { left: i * 200, width: 200, top: 0, height: 400 }
          : { left: i * 200, width: 200, top: 10, height: 40 };
      return {
        ...box,
        x: box.left,
        y: box.top,
        right: box.left + box.width,
        bottom: box.top + box.height,
        toJSON() {},
      } as DOMRect;
    });
    await mount(board());
    const handle = q("#card-TASK-1");
    const pointer = (target: EventTarget, type: string, x: number, y: number) =>
      act(
        async () =>
          void target.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: y,
              button: 0,
              isPrimary: true,
              pointerId: 1,
            }),
          ),
      );
    await pointer(handle, "pointerdown", 10, 20);
    await pointer(document, "pointermove", 100, 20);
    await pointer(document, "pointermove", 220, 20);
    expect(q("[aria-hidden=true].shadow-lg")).toBeTruthy();
    await pointer(document, "pointerup", 220, 20);
    rect.mockRestore();
    expect(pendingText()).toBe("1 pending change");
    expect(announcement()).toBe("TASK-1 → In progress. Not saved yet.");
  });
});
