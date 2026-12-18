// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LifecycleForm } from "@/components/write/lifecycle-form";
import type { LifecycleFormData } from "@/lib/write/lifecycle";
import type { WriteResult } from "@/lib/write/result";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const base: LifecycleFormData = {
  path: "docs/development/TASK-001-a.md",
  id: "TASK-001",
  type: "task",
  title: "원래 제목",
  body: "원래 본문",
  baseBlobSha: "sha1",
  reviewed: false,
  retired: false,
  supersededBy: null,
  decision: { allowed: true, via: "user" },
  lock: null,
  candidates: [{ path: "docs/development/TASK-002-b.md", id: "TASK-002", title: "다른 일" }],
  referencing: [],
};

let root: Root | null = null;
let host: HTMLElement;
const ok: WriteResult = { ok: true, message: "", links: [] };

async function mount(data: LifecycleFormData, action = vi.fn(async () => ok)) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<LifecycleForm owner="o" repo="r" data={data} action={action} />));
  return action;
}
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === label);
const radio = (label: string) =>
  [...host.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
});

describe("LifecycleForm", () => {
  it("method radio switches fields; title and body prefilled", async () => {
    await mount(base);
    expect(host.querySelector("legend")?.textContent).toBe("방법");
    expect((host.querySelector("input[name=title]") as HTMLInputElement).value).toBe("원래 제목");
    expect((host.querySelector("textarea[name=body]") as HTMLTextAreaElement).value).toBe("원래 본문");
    await act(async () => radio("기존 문서로 대체").click());
    expect(host.querySelector("select[name=target]")).not.toBeNull();
    expect(host.querySelector("input[name=title]")).toBeNull();
    await act(async () => radio("폐기").click());
    expect(host.textContent).toContain("이유(선택)");
    expect(button("폐기하기")).toBeDefined();
  });

  it("existing method lists candidates and disables submit when none", async () => {
    await mount(base);
    await act(async () => radio("기존 문서로 대체").click());
    expect(host.querySelectorAll("select[name=target] option").length).toBe(2);
    await act(async () => root!.unmount());
    host.remove();
    await mount({ ...base, candidates: [] });
    await act(async () => radio("기존 문서로 대체").click());
    expect(host.textContent).toContain("고를 수 있는 같은 유형 문서가 없습니다");
    expect(button("대체하기")!.disabled).toBe(true);
  });

  it("reviewed type shows 대체 요청 and owner 안내", async () => {
    await mount({ ...base, reviewed: true, type: "functional-requirement" });
    expect(button("대체 요청")).toBeDefined();
    expect(host.textContent).toContain("owner가 승인하면 반영됩니다");
  });

  it("keeps input after failed submit", async () => {
    const fail: WriteResult = { ok: false, code: "invalid", message: "실패", links: [] };
    const action = await mount(base, vi.fn(async () => fail));
    const input = host.querySelector("input[name=title]") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, "고친 제목");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("대체하기")!.click());
    expect(action).toHaveBeenCalled();
    expect(host.textContent).toContain("실패");
    expect((host.querySelector("input[name=title]") as HTMLInputElement).value).toBe("고친 제목");
  });

  it("retired doc renders restore form with 대체 문서는 그대로 남습니다", async () => {
    await mount({
      ...base,
      retired: true,
      supersededBy: { path: "docs/development/TASK-002-b.md", id: "TASK-002", title: "다른 일", type: "task" },
    });
    expect(host.textContent).toContain("대체 문서는 그대로 남습니다");
    expect(button("되살리기")).toBeDefined();
    expect(host.querySelector("fieldset")).toBeNull();
  });
});
