// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewActions } from "@/components/write/review-actions";

let root: Root | null = null;
let host: HTMLElement;

async function mount(lifecycle?: "대체" | "폐기" | "되살리기") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ReviewActions
        owner="o"
        repo="r"
        changeRequestId="7"
        expectedHeadSha="sha"
        kind="FR"
        isEdit={false}
        decision={{ allowed: true, via: "user" }}
        action={vi.fn()}
        lifecycle={lifecycle}
      />,
    ),
  );
}
const labels = () => [...host.querySelectorAll("button")].map((b) => b.textContent);

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
});

describe("ReviewActions", () => {
  it("review actions show 변경 요청 닫기 only for lifecycle PRs", async () => {
    await mount();
    expect(labels()).not.toContain("변경 요청 닫기");
    await act(async () => root?.unmount());
    host.remove();
    await mount("대체");
    expect(labels()).toContain("변경 요청 닫기");
  });

  it("lifecycle PR decision buttons name the action", async () => {
    for (const verb of ["대체", "폐기", "되살리기"] as const) {
      await mount(verb);
      expect(labels()).toContain(`${verb} 승인`);
      expect(labels()).not.toContain("승인");
      await act(async () => root?.unmount());
      host.remove();
    }
  });
});
