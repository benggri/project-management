// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { WriteResultView } from "@/components/write/write-result";
import { I18nProvider } from "@/tests/helpers/provider";
import { msg } from "@/i18n/types";
import { CONFLICT_MESSAGE, type WriteResult } from "@/lib/write/result";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;

function mount(locale: "ko" | "en", result: WriteResult | null) {
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() =>
    root!.render(
      <I18nProvider locale={locale}>
        <WriteResultView result={result} onReload={() => undefined} />
      </I18nProvider>,
    ),
  );
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const conflict: WriteResult = {
  ok: false,
  code: "conflict",
  message: CONFLICT_MESSAGE,
  links: [
    { label: msg("write.branch"), url: "/repos/o/r" },
    { label: "PR #1", url: "https://github.com/o/r/pull/1" },
  ],
};

describe("WriteResultView", () => {
  it("write result renders in english", () => {
    const text = mount("en", conflict).textContent ?? "";
    expect(text).toContain("Someone else edited it first");
    expect(text).toContain("Reload");
    expect(text).toContain("Branch");
    expect(text).toContain("PR #1 ↗");
    expect(text).not.toMatch(/[가-힣]/);
  });

  it("renders the same descriptor in korean", () => {
    const text = mount("ko", conflict).textContent ?? "";
    expect(text).toContain("다른 사람이 먼저 수정했습니다");
    expect(text).toContain("다시 불러오기");
  });

  it("renders nothing without a result", () => {
    expect(mount("en", null).textContent).toBe("");
  });
});
