// @vitest-environment jsdom
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { TraceExplorer } from "@/components/dashboard/trace-explorer";
import { msg } from "@/i18n/types";
import { EMPTY_FILTER, type TraceFilter, type TraceView } from "@/lib/pm/view";
import { byLabel, click, mount, open, q, qa, type as typeInto } from "@/tests/helpers/dom";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const view = (over: Partial<TraceView>): TraceView => ({
  key: "FR-001",
  id: "FR-001",
  title: "Login",
  path: "docs/requirements/functional/FR-001.md",
  kind: "fr",
  approved: true,
  review: null,
  badge: null,
  req: null,
  splitReq: null,
  breakdown: null,
  tasks: { done: 1, total: 2 },
  tests: { passed: 1, failed: 0, total: 1 },
  releases: [],
  retired: null,
  ...over,
});

const views: TraceView[] = [
  view({
    breakdown: { allowed: true, via: "user" },
    badge: "change-in-review",
    review: { id: "PR-7", url: "u" },
    releases: [
      { id: "REL-1", tag: "v1", tagState: "found" },
      { id: "REL-2", tag: null, tagState: null },
    ],
    retired: "superseded",
  }),
  view({
    key: "NFR-002",
    id: "NFR-002",
    title: "Speed",
    kind: "nfr",
    approved: false,
    badge: "approval-stale",
    req: "REQ-1",
    splitReq: "REQ-1",
    breakdown: { allowed: false, reason: msg("pm.permission.noRole") },
    tests: { passed: 0, failed: 2, total: 2 },
    releases: [{ id: "REL-3", tag: "v3", tagState: "missing" }],
  }),
  view({ key: "untitled", id: null, title: "", path: "docs/requirements/x.md", approved: false, tasks: { done: 0, total: 0 } }),
  view({ key: "noid", id: null, title: "Only title", path: "docs/requirements/y.md" }),
];

function Host({ split = null, items = views }: Readonly<{ split?: React.ComponentProps<typeof TraceExplorer>["split"]; items?: TraceView[] }>) {
  const [f, setF] = useState<TraceFilter>({ ...EMPTY_FILTER, includeRetired: true });
  return <TraceExplorer views={items} repoPath="o/r" filter={f} onFilterChange={setF} split={split} />;
}

const rowText = () => qa("tbody tr").map((r) => r.textContent ?? "");
const count = () => q("output").textContent;

describe("TraceExplorer rows", () => {
  it("renders requirement links, badges, releases and per-row actions", async () => {
    await mount(<Host split={{ allowed: true, via: "user" }} />);
    expect(count()).toBe("4 of 4");
    expect(q("a[href='/repos/o/r/requirements/FR-001/breakdown']").textContent).toBe("Break down");
    expect(q("a[href='/repos/o/r/reviews/PR-7']")).toBeTruthy();
    expect(q("a[href='/repos/o/r/requirements/REQ-1/split']").textContent).toBe("Split into FR/NFR");
    const rows = rowText().join("|");
    expect(rows).toContain("Only title");
    expect(rows).toContain("docs/requirements/x.md");
    expect(rows).toContain("REL-1 v1");
    expect(rows).toContain("+1");
    expect(rows).toContain("Replaced");
    // a denied breakdown stays focusable and explains itself
    const denied = qa("[role=link][aria-disabled=true]").find((e) => e.textContent === "Break down")!;
    expect(denied.tabIndex).toBe(0);
    expect(document.getElementById(denied.getAttribute("aria-describedby")!)!.textContent).toBe(
      "No role is assigned (add it to members.md)",
    );
  });

  it("shows a refused split as disabled text with the reason", async () => {
    await mount(<Host split={{ allowed: false, reason: msg("pm.permission.noRole") }} />);
    expect(q("span[aria-disabled=true]:not([role])").textContent).toBe("Split into FR/NFR");
    expect(q("span[aria-disabled=true]:not([role])").parentElement!.title).toBe("No role is assigned (add it to members.md)");
    expect(q("a[href$='/split']")).toBeNull();
  });
});

describe("TraceExplorer filtering", () => {
  it("filters by text, kind, approval and failed tests, then resets", async () => {
    await mount(<Host />);
    await typeInto(byLabel("Search requirements"), "speed");
    expect(count()).toBe("1 of 4");
    expect(qa("button").some((b) => b.textContent === "Reset filters")).toBe(true);
    await typeInto(byLabel("Search requirements"), "zzz");
    expect(q("h3").textContent).toBe("No requirements match");
    await click(qa("button").find((b) => b.textContent === "Reset filters")!);
    expect(count()).toBe("3 of 4");
  });

  it("filters by failed tests, retired and kind", async () => {
    await mount(<Host />);
    await click(byLabel("Failed tests only"));
    expect(count()).toBe("1 of 4");
    await click(byLabel("Failed tests only"));
    await click(byLabel("Include replaced and retired"));
    expect(count()).toBe("3 of 4");
    await click(byLabel("Include replaced and retired"));
    expect(count()).toBe("4 of 4");

    await open(byLabel("Type"));
    await click(document.querySelectorAll<HTMLElement>("[role=option]")[2]);
    expect(count()).toBe("1 of 4");
  });

  it("filters by approval", async () => {
    await mount(<Host />);
    await open(byLabel("Approval"));
    const options = [...document.querySelectorAll<HTMLElement>("[role=option]")];
    await click(options.find((o) => o.textContent === "Approved")!);
    expect(count()).toBe("2 of 4");
  });

  it("shows an empty state when there are no documents", async () => {
    await mount(<Host items={[]} />, "ko");
    expect(q("h3").textContent).toBe("FR/NFR 문서가 없습니다");
    expect(q("output")).toBeNull();
  });
});

describe("TraceExplorer column sorting", () => {
  it("sorts ascending then descending on every sortable header", async () => {
    await mount(<Host />);
    const names = qa("th button").map((b) => b.textContent).filter(Boolean);
    expect(names).toHaveLength(3);
    for (const name of names) {
      const button = () => qa("th button").find((b) => b.textContent === name)!;
      await click(button());
      const sorted = button().closest("th")!;
      if (sorted.getAttribute("aria-sort") !== "ascending") await click(button());
      expect(button().closest("th")!.getAttribute("aria-sort")).toBe("ascending");
      await click(button());
      expect(button().closest("th")!.getAttribute("aria-sort")).toBe("descending");
    }
  });
});
