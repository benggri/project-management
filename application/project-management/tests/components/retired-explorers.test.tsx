// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RetiredBadge } from "@/components/dashboard/retired-badge";
import { TraceExplorer } from "@/components/dashboard/trace-explorer";
import { WorkExplorer } from "@/components/dashboard/work-explorer";
import { EMPTY_FILTER, type TraceFilter, type TraceView } from "@/lib/pm/view";
import type { WorkItemView } from "@/lib/pm/work";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const trace = (id: string, retired: TraceView["retired"]): TraceView => ({
  key: id,
  id,
  title: `제목 ${id}`,
  path: `docs/requirements/functional/${id}.md`,
  kind: "fr",
  approved: true,
  review: null,
  badge: null,
  req: null,
  splitReq: null,
  breakdown: null,
  tasks: { done: 0, total: 0 },
  tests: { passed: 0, failed: 0, total: 0 },
  releases: [],
  retired,
});
const work = (id: string, retired: WorkItemView["retired"]): WorkItemView => ({
  key: id,
  id,
  title: `일 ${id}`,
  path: `docs/development/${id}.md`,
  type: "task",
  status: "todo",
  assignee: null,
  layer: null,
  epic: null,
  story: null,
  requirementCount: 0,
  retired,
});

let root: Root | null = null;
let host: HTMLElement;
async function mount(el: React.ReactElement) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(el));
}
const toggle = async () => {
  const box = host.querySelector('[aria-label="대체·폐기 포함"]') as HTMLElement;
  await act(async () => box.click());
};

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
});

function TraceHost() {
  const [f, setF] = useState<TraceFilter>(EMPTY_FILTER);
  const views = [trace("FR-001", "superseded"), trace("FR-002", null), trace("FR-003", "retired")];
  return <TraceExplorer views={views} repoPath="o/r" filter={f} onFilterChange={setF} />;
}

// 그리드는 jsdom에서 행을 그리지 않아 건수로 필터를, 배지는 컴포넌트로 확인한다.
const count = () => host.querySelector('[role="status"]')?.textContent;

describe("retired rows", () => {
  it("trace and work explorers hide retired rows until 대체·폐기 포함 checked, then show badge", async () => {
    await mount(<TraceHost />);
    expect(count()).toBe("3건 중 1건");
    await toggle();
    expect(count()).toBe("3건 중 3건");
    await act(async () => root?.unmount());
    host.remove();
    const items = [work("TASK-1", "superseded"), work("TASK-2", null), work("TASK-3", "retired")];
    await mount(<WorkExplorer items={items} repoPath="o/r" />);
    expect(count()).toBe("3건 중 1건");
    await toggle();
    expect(count()).toBe("3건 중 3건");
    await act(async () => root?.unmount());
    host.remove();
    await mount(
      <>
        <RetiredBadge retired="superseded" />
        <RetiredBadge retired="retired" />
      </>,
    );
    expect(host.textContent).toContain("대체됨");
    expect(host.textContent).toContain("폐기됨");
  });

  it("include-retired checkbox counts as an active filter", async () => {
    const reset = () => [...host.querySelectorAll("button")].some((b) => b.textContent === "필터 초기화");
    await mount(<TraceHost />);
    expect(reset()).toBe(false);
    await toggle();
    expect(reset()).toBe(true);
    await act(async () => root?.unmount());
    host.remove();
    await mount(<WorkExplorer items={[work("TASK-1", null)]} repoPath="o/r" />);
    expect(reset()).toBe(false);
    await toggle();
    expect(reset()).toBe(true);
  });
});
