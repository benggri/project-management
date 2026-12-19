// @vitest-environment jsdom
import React, { act } from "react";
import { describe, expect, it, vi } from "vitest";

const setTheme = vi.fn();
let currentTheme: string | undefined;
vi.mock("next-themes", () => ({
  ThemeProvider: ({ children, ...props }: { children: React.ReactNode }) => (
    <div data-testid="next-themes" data-props={JSON.stringify(props)}>
      {children}
    </div>
  ),
  useTheme: () => ({ theme: currentTheme, setTheme }),
}));

import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { ConversationThread } from "@/components/detail/conversation-thread";
import { ReleaseStatus } from "@/components/detail/release-status";
import { TestRecordForm } from "@/components/detail/test-record-form";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { msg } from "@/i18n/types";
import type { WriteResult } from "@/lib/write/result";
import type { DocEditData } from "@/lib/write/doc-edit";
import { byText, click, host, mount, open, q, qa, submit, type } from "@/tests/helpers/dom";

const ok: WriteResult = { ok: true, message: msg("pm.board.sameStatus"), links: [] };
const fail: WriteResult = { ok: false, code: "forbidden", message: msg("write.conflict"), links: [] };
const ALLOW = { allowed: true, via: "user" } as const;
const DENY = { allowed: false, reason: msg("pm.permission.notEditableHere") } as const;

function deferred() {
  let resolve!: (r: WriteResult) => void;
  const promise = new Promise<WriteResult>((r) => (resolve = r));
  return { promise, resolve };
}

describe("ThemeProvider / ThemeToggle", () => {
  it("wraps children in a class-based system theme provider", async () => {
    await mount(<ThemeProvider><p>inside</p></ThemeProvider>);
    const props = JSON.parse(q("[data-testid=next-themes]").dataset.props!);
    expect(props).toMatchObject({ attribute: "class", defaultTheme: "system", enableSystem: true });
    expect(host.textContent).toBe("inside");
  });

  it.each([
    ["ko", "테마 전환"],
    ["en", "Toggle theme"],
  ] as const)("lets the user pick a theme (%s)", async (locale, label) => {
    currentTheme = undefined;
    await mount(<ThemeToggle />, locale);
    const trigger = q(`button[aria-label="${label}"]`);
    await open(trigger);
    const items = [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")];
    expect(items).toHaveLength(3);
    expect(items.find((i) => i.getAttribute("aria-checked") === "true")?.textContent).toMatch(locale === "ko" ? /시스템/ : /System/);
    await click(items[1]);
    expect(setTheme.mock.calls.at(-1)![0]).toBe("dark");
  });

  it("marks the current theme as checked", async () => {
    currentTheme = "light";
    await mount(<ThemeToggle />);
    await open(q("button[aria-label='Toggle theme']"));
    const checked = [...document.querySelectorAll("[role=menuitemradio][aria-checked=true]")];
    expect(checked.map((c) => c.textContent?.trim())).toEqual(["Light"]);
  });
});

describe("MarkdownEditor", () => {
  function Harness({ initial = "" }: { initial?: string }) {
    const [value, setValue] = React.useState(initial);
    return <MarkdownEditor name="body" label="Body" value={value} onChange={setValue} initialValue={initial} maxLength={50} />;
  }
  it("previews markdown, shows the empty hint and warns before leaving with unsaved text", async () => {
    await mount(<Harness />);
    const ta = q<HTMLTextAreaElement>("textarea[name=body]");
    expect(ta.maxLength).toBe(50);
    expect(ta.id).toBe(q("label").getAttribute("for"));
    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    await open(byText("button", "Preview"));
    expect(host.textContent).toContain("Nothing to preview");

    await open(byText("button", "Write"));
    await type(q("textarea"), "# Title\n\n**bold**");
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    await open(byText("button", "Preview"));
    expect(q("h1,h2").textContent).toBe("Title");
    expect(q("strong").textContent).toBe("bold");
    // the written text stays mounted in the form
    expect(q<HTMLTextAreaElement>("textarea[name=body]").value).toContain("bold");
  });
});

describe("ConversationThread", () => {
  const entries = [
    { author: "amy", body: "# Hello", at: "2026-01-02T03:04:00Z" },
    { author: "amy", body: "# Hello", at: "2026-01-02T03:04:00Z" },
  ];
  const props = { owner: "o", repo: "r", path: "p.md", loadFailed: false, decision: ALLOW } as const;

  it("lists comments (duplicates included) with demoted headings and posts a new one, clearing the box", async () => {
    const action = vi.fn(async () => ok);
    await mount(<ConversationThread {...props} entries={entries} action={action} />);
    expect(qa("ul[aria-label] > li")).toHaveLength(2);
    expect(qa("li h2")).toHaveLength(2);
    expect(qa("li h1")).toHaveLength(0);
    expect(host.textContent).toContain("amy");
    await type(q("textarea"), "my comment");
    await submit(q("form"));
    expect(action).toHaveBeenCalledOnce();
    expect(q<HTMLTextAreaElement>("textarea").value).toBe("");
    expect(q("[role=status]")).not.toBeNull();
  });

  it("keeps the text when the write fails and is busy while pending", async () => {
    const d = deferred();
    const action = vi.fn(() => d.promise);
    await mount(<ConversationThread {...props} entries={[]} action={action} />, "ko");
    expect(host.textContent).toContain("댓글이 없습니다");
    await type(q("textarea"), "keep me");
    await submit(q("form"));
    const button = q<HTMLButtonElement>("button[type=submit]");
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.disabled).toBe(true);
    await act(async () => d.resolve(fail));
    expect(q("[role=alert]")).not.toBeNull();
    expect(q<HTMLTextAreaElement>("textarea").value).toBe("keep me");
    expect(q("button[type=submit]").getAttribute("aria-busy")).toBe("false");
  });

  it("shows a load failure instead of the empty message", async () => {
    await mount(<ConversationThread {...props} entries={[]} loadFailed action={vi.fn()} />);
    expect(q("p.text-destructive")).not.toBeNull();
    expect(host.textContent).not.toContain("No comments");
  });

  it("explains why commenting is disabled", async () => {
    await mount(<ConversationThread {...props} entries={[]} decision={DENY} action={vi.fn()} />);
    expect(q("form")).toBeNull();
    const button = q<HTMLButtonElement>("button");
    expect(button.disabled).toBe(true);
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).not.toBe("");
  });
});

describe("ReleaseStatus", () => {
  const data = (current: string | null): DocEditData =>
    ({
      path: "releases/r1.md",
      lock: null,
      status: { current, options: [{ value: "planned", decision: DENY }, { value: "released", decision: ALLOW }] },
    }) as unknown as DocEditData;
  const base = { owner: "o", repo: "r", locked: false };

  it("offers only the transition away from the current status and posts it", async () => {
    const action = vi.fn(async () => ok);
    await mount(<ReleaseStatus {...base} data={data("planned")} action={action} />);
    const forms = qa<HTMLFormElement>("form");
    expect(forms).toHaveLength(1);
    expect(q<HTMLInputElement>("input[name=to]").value).toBe("released");
    expect(q<HTMLInputElement>("input[name=from]").value).toBe("planned");
    await submit(forms[0]);
    expect(action).toHaveBeenCalledOnce();
    expect(q("[role=status]")).not.toBeNull();
  });

  it("shows both directions for an unknown status and disables the denied one with a reason", async () => {
    await mount(<ReleaseStatus {...base} data={data(null)} action={vi.fn()} />, "ko");
    expect(qa("form")).toHaveLength(2);
    expect(q<HTMLInputElement>("input[name=from]").value).toBe("");
    const disabled = qa<HTMLButtonElement>("button").filter((b) => b.disabled);
    expect(disabled).toHaveLength(1);
    expect(disabled[0].getAttribute("aria-describedby")).toBeTruthy();
  });

  it("leaves a transition enabled when the server sent no decision for it", async () => {
    const partial = { ...data(null), status: { current: null, options: [{ value: "released", decision: DENY }] } } as unknown as DocEditData;
    await mount(<ReleaseStatus {...base} data={partial} action={vi.fn()} />);
    const buttons = qa<HTMLButtonElement>("form button");
    expect(buttons.map((b) => b.disabled).sort()).toEqual([false, true]);
  });

  it("locks every button with the lock reason", async () => {
    const locked = { ...data("planned"), lock: msg("pm.permission.notEditableHere") } as unknown as DocEditData;
    await mount(<ReleaseStatus {...base} locked data={locked} action={vi.fn()} />);
    expect(qa<HTMLButtonElement>("form button").every((b) => b.disabled)).toBe(true);
  });

  it("is busy while the action runs", async () => {
    const d = deferred();
    await mount(<ReleaseStatus {...base} data={data("planned")} action={() => d.promise} />);
    await submit(q("form"));
    expect(q("form button").getAttribute("aria-busy")).toBe("true");
    await act(async () => d.resolve(fail));
    expect(q("[role=alert]")).not.toBeNull();
  });
});

describe("TestRecordForm", () => {
  const props = { owner: "o", repo: "r", path: "t.md" };
  it("records a result and memo, busy while pending", async () => {
    const d = deferred();
    const action = vi.fn<(prev: WriteResult | null, form: FormData) => Promise<WriteResult>>(() => d.promise);
    await mount(<TestRecordForm {...props} decision={ALLOW} action={action} />);
    const radios = qa<HTMLInputElement>("input[type=radio]");
    await click(radios[1]);
    expect(radios[1].checked).toBe(true);
    await type(q("#test-memo"), "note");
    await submit(q("form"));
    const data = action.mock.calls[0][1];
    expect(data.get("result")).toBe("fail");
    expect(data.get("memo")).toBe("note");
    expect(q("button[type=submit]").getAttribute("aria-busy")).toBe("true");
    expect(q<HTMLFieldSetElement>("fieldset").disabled).toBe(true);
    await act(async () => d.resolve(ok));
    expect(q("[role=status]")).not.toBeNull();
  });

  it("disables the whole form with a reason when not allowed", async () => {
    await mount(<TestRecordForm {...props} decision={DENY} action={vi.fn()} />, "ko");
    expect(q<HTMLFieldSetElement>("fieldset").disabled).toBe(true);
    expect(q<HTMLInputElement>("#test-memo").disabled).toBe(true);
    const button = q<HTMLButtonElement>("button[type=submit]");
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-describedby")).toBeTruthy();
  });
});
