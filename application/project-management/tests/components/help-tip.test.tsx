// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CircleHelp } from "lucide-react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { StateMessage } from "@/components/shared/state-message";
import { I18nProvider } from "@/tests/helpers/provider";
import { HELP_CONTENT } from "@/i18n/help";
import { HELP_SECTIONS, HELP_TIPS, type HelpTipId } from "@/lib/help/sections";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;

function mount(locale: "ko" | "en", node: React.ReactNode) {
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root!.render(<I18nProvider locale={locale}>{node}</I18nProvider>));
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const trigger = () => document.querySelector<HTMLButtonElement>("button[aria-label]")!;
const popup = () => document.querySelector("[data-slot=popover-content]");

describe("HelpTip", () => {
  it("opens on click, closes with Escape and restores focus", async () => {
    mount("en", <HelpTip tip="board" />);
    const button = trigger();
    expect(button.getAttribute("aria-label")).toBe("About work board");
    expect(popup()).toBeNull();
    act(() => button.focus());
    // Enter/Space are covered in e2e/help-tips.spec.ts; jsdom does not turn keys into clicks
    act(() => button.click());
    expect(popup()?.textContent).toContain(HELP_CONTENT.en.tips.board.text);
    const link = popup()!.querySelector("a")!;
    expect(link.textContent).toBe("Learn more");
    expect(link.getAttribute("href")).toBe("/help#screen-board");
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(popup()).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("closes on outside click", async () => {
    mount("ko", <HelpTip tip="board" />);
    act(() => trigger().click());
    expect(popup()).not.toBeNull();
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(popup()).toBeNull();
  });

  it("help tip does not open on hover", () => {
    mount("ko", <HelpTip tip="board" />);
    const button = trigger();
    expect(button.getAttribute("aria-label")).toBe("작업 보드 설명");
    act(() => {
      for (const type of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove"]) {
        button.dispatchEvent(new MouseEvent(type, { bubbles: true }));
      }
    });
    expect(popup()).toBeNull();
  });

  it("help tip link points to its section", () => {
    const ids = new Set(HELP_SECTIONS.map((s) => s.id));
    for (const [tip, section] of Object.entries(HELP_TIPS)) {
      expect(ids.has(section), tip).toBe(true);
    }
    mount("ko", <HelpTip tip="form-lifecycle" />);
    act(() => trigger().click());
    expect(popup()!.querySelector("a")!.getAttribute("href")).toBe("/help#screen-lifecycle");
    expect(popup()!.querySelector("a")!.textContent).toBe("자세히 보기");
  });
});

describe("PageHelp", () => {
  it("page help has localized accessible name", () => {
    const c = mount("ko", <PageHelp section="screen-board" page="보드" />);
    const a = c.querySelector("a")!;
    expect(a.getAttribute("aria-label")).toBe("도움말: 보드");
    expect(a.getAttribute("href")).toBe("/help#screen-board");
    act(() => root!.render(<I18nProvider locale="en"><PageHelp section="screen-board" page="Board" /></I18nProvider>));
    expect(c.querySelector("a")!.getAttribute("aria-label")).toBe("Help: Board");
  });
});

describe("StateMessage", () => {
  it("renders a page help beside an h1 state heading", () => {
    const c = mount("ko", <StateMessage as="h1" icon={CircleHelp} title="없음" description="x" headingExtra={<PageHelp section="screen-dashboard" page="대시보드" />} />);
    expect(c.querySelector("h1")!.textContent).toBe("없음");
    expect(c.querySelector("a")!.getAttribute("aria-label")).toBe("도움말: 대시보드");
  });
});

describe("tip coverage", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".tsx")) files.push(p);
    }
  };
  walk("src/components");
  walk("src/app");
  const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("every HelpTipId is used in src", () => {
    const text = files.map((f) => stripComments(readFileSync(f, "utf8"))).join("\n");
    const missing = (Object.keys(HELP_TIPS) as HelpTipId[]).filter((id) => !text.includes(`tip="${id}"`));
    expect(missing).toEqual([]);
  });

  it("each page file renders at most one PageHelp", () => {
    const pages = files.filter((f) => f.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(5);
    for (const f of pages) {
      const count = (stripComments(readFileSync(f, "utf8")).match(/<PageHelp\b/g) ?? []).length;
      expect(count, f).toBeLessThanOrEqual(1);
    }
  });
});
