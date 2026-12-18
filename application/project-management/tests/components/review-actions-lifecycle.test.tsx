// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewActions } from "@/components/write/review-actions";

let root: Root | null = null;
let host: HTMLElement;

async function mount(lifecycle: boolean) {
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
    await mount(false);
    expect(labels()).not.toContain("변경 요청 닫기");
    await act(async () => root?.unmount());
    host.remove();
    await mount(true);
    expect(labels()).toContain("변경 요청 닫기");
  });
});
