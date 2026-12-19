// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

import { BugForm } from "@/components/write/bug-form";
import { ReleaseForm } from "@/components/write/release-form";
import { RequestForm } from "@/components/write/request-form";
import { TestForm } from "@/components/write/test-form";
import { msg } from "@/i18n/types";
import type { BugFormData } from "@/lib/write/bugs";
import type { ReleaseFormData } from "@/lib/write/releases";
import type { TestFormData } from "@/lib/write/tests";
import type { WriteResult } from "@/lib/write/result";
import { click, host, mount, q, qa, submit, type } from "@/tests/helpers/dom";

const ok: WriteResult = { ok: true, message: msg("pm.board.sameStatus"), links: [] };
const bad: WriteResult = { ok: false, code: "invalid", message: msg("write.conflict"), links: [] };
type Action = (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;

function pendingAction() {
  let release!: (r: WriteResult) => void;
  const action = vi.fn<Action>(() => new Promise<WriteResult>((r) => (release = r)));
  return { action, release: (r: WriteResult) => act(async () => release(r)) };
}
const sent = (action: ReturnType<typeof vi.fn<Action>>) => action.mock.calls[0][1];
const checkbox = (labelText: string) =>
  qa("label").find((l) => l.textContent?.includes(labelText))!.querySelector<HTMLElement>("[role=checkbox]")!;

describe("RequestForm", () => {
  it("keeps the typed text when the action fails and is busy while pending", async () => {
    const { action, release } = pendingAction();
    await mount(<RequestForm owner="o" repo="r" canProxy={false} action={action} />, "en");
    expect(qa("#request-requester")).toHaveLength(0);
    await type(q("#request-title"), "My request");
    await type(q("textarea[name=body]"), "details");
    await submit(q("form"));
    expect(sent(action).get("title")).toBe("My request");
    expect(q("button[type=submit]").getAttribute("aria-busy")).toBe("true");
    expect(q<HTMLButtonElement>("button[type=submit]").disabled).toBe(true);
    await release(bad);
    expect(q("[role=alert]")).not.toBeNull();
    expect(q<HTMLInputElement>("#request-title").value).toBe("My request");
    expect(q<HTMLTextAreaElement>("textarea[name=body]").value).toBe("details");
  });

  it("asks for the requester only when filing on someone's behalf", async () => {
    const action = vi.fn<Action>(async () => ok);
    await mount(<RequestForm owner="o" repo="r" canProxy action={action} />, "ko");
    expect(qa("#request-requester")).toHaveLength(0);
    await click(checkbox("대리"));
    expect(q<HTMLInputElement>("#request-requester").required).toBe(true);
    await click(checkbox("대리"));
    expect(checkbox("대리").getAttribute("aria-checked")).toBe("false");
    expect(qa("#request-requester")).toHaveLength(0);
    await click(checkbox("대리"));
    await type(q("#request-requester"), "client1");
    await type(q("#request-title"), "t");
    await submit(q("form"));
    expect(sent(action).get("requestedBy")).toBe("client1");
  });
});

describe("TestForm", () => {
  const data = {
    start: { path: "docs/r1.md", id: "REQ-1", title: "One" },
    requirements: [
      { path: "docs/r1.md", id: "REQ-1", title: "One", status: null },
      { path: "docs/r2.md", id: "REQ-2", title: "Two", status: null },
    ],
    decision: { allowed: true, via: "user" },
  } as unknown as TestFormData;

  it("preselects the start requirement and toggles links on and off", async () => {
    const action = vi.fn<Action>(async () => ok);
    await mount(<TestForm owner="o" repo="r" data={data} action={action} />);
    expect(checkbox("REQ-1").getAttribute("aria-checked")).toBe("true");
    await click(checkbox("REQ-2"));
    await click(checkbox("REQ-1"));
    await type(q("#test-title"), "T");
    await submit(q("form"));
    expect(sent(action).getAll("requirements")).toEqual(["docs/r2.md"]);
    expect(q("[role=status]")).not.toBeNull();
  });

  it("starts with nothing selected without a start requirement and shows failures", async () => {
    const { action, release } = pendingAction();
    await mount(<TestForm owner="o" repo="r" data={{ ...data, start: null }} action={action} />, "ko");
    expect(qa("input[name=requirements]")).toHaveLength(0);
    await submit(q("form"));
    expect(q("button[type=submit]").getAttribute("aria-busy")).toBe("true");
    await release(bad);
    expect(q("[role=alert]")).not.toBeNull();
  });
});

describe("BugForm", () => {
  const data = {
    test: { path: "docs/t.md", id: "TEST-1" },
    stories: [
      { path: "docs/s1.md", label: "STORY-1 One" },
      { path: "docs/s2.md", label: "STORY-2 Two" },
    ],
    defaultStory: "docs/s2.md",
    defaultBody: "## Steps",
    candidates: { frontend: ["amy"], "": ["zed"] },
    decision: { allowed: true, via: "user" },
  } as unknown as BugFormData;

  it("applies defaults, narrows assignees by layer, clears an assignee who is not on the layer", async () => {
    const action = vi.fn<Action>(async () => ok);
    await mount(<BugForm owner="o" repo="r" data={data} action={action} />, "en");
    expect(q<HTMLSelectElement>("#bug-story").value).toBe("docs/s2.md");
    await type(q("#bug-story"), "docs/s1.md");
    expect(q<HTMLSelectElement>("#bug-story").value).toBe("docs/s1.md");
    expect(q<HTMLTextAreaElement>("textarea[name=body]").value).toBe("## Steps");
    expect(q<HTMLInputElement>("input[name=test]").value).toBe("docs/t.md");
    const assignees = () => [...q<HTMLSelectElement>("#bug-assignee").options].map((o) => o.value);
    expect(assignees()).toEqual(["", "zed"]);
    await type(q("#bug-assignee"), "zed");
    await type(q("#bug-layer"), "frontend");
    expect(assignees()).toEqual(["", "amy"]);
    expect(q<HTMLSelectElement>("#bug-assignee").value).toBe("");
    await type(q("#bug-assignee"), "amy");
    await type(q("#bug-layer"), "bff");
    expect(q<HTMLSelectElement>("#bug-assignee").value).toBe("");
    await type(q("#bug-title"), "Broken");
    await submit(q("form"));
    expect(sent(action).get("title")).toBe("Broken");
  });

  it("works without a test, default story or matching candidates", async () => {
    const { action, release } = pendingAction();
    const bare = { ...data, test: null, defaultStory: null, candidates: {} };
    await mount(<BugForm owner="o" repo="r" data={bare} action={action} />, "ko");
    expect(qa("input[name=test]")).toHaveLength(0);
    expect(q<HTMLSelectElement>("#bug-story").value).toBe("");
    expect([...q<HTMLSelectElement>("#bug-assignee").options]).toHaveLength(1);
    await submit(q("form"));
    expect(q("button[type=submit]").getAttribute("aria-busy")).toBe("true");
    await release(bad);
    expect(q("[role=alert]")).not.toBeNull();
  });
});

describe("ReleaseForm", () => {
  const data = {
    today: "2026-12-19",
    requirements: [
      { path: "docs/r1.md", id: "REQ-1", title: "One" },
      { path: "docs/r2.md", id: "REQ-2", title: "Two" },
    ],
    tasks: [
      { path: "docs/t1.md", id: "TASK-1", title: "A", requirements: ["docs/r1.md"] },
      { path: "docs/t2.md", id: "TASK-2", title: "B", requirements: ["docs/r2.md"] },
    ],
    decision: { allowed: true, via: "user" },
  } as unknown as ReleaseFormData;

  it("defaults the date, auto-selects a requirement's tasks and respects a manual task un-check", async () => {
    const action = vi.fn<Action>(async () => ok);
    await mount(<ReleaseForm owner="o" repo="r" data={data} action={action} />, "en");
    expect(q<HTMLInputElement>("#release-date").value).toBe("2026-12-19");
    await click(checkbox("REQ-1"));
    expect(checkbox("TASK-1").getAttribute("aria-checked")).toBe("true");
    await click(checkbox("TASK-1"));
    await click(checkbox("REQ-1"));
    await click(checkbox("REQ-1"));
    expect(checkbox("TASK-1").getAttribute("aria-checked")).toBe("false");
    await click(checkbox("TASK-1"));
    await click(checkbox("REQ-2"));
    await type(q("#release-tag"), "v1");
    await type(q("#release-repo"), "o/other");
    await type(q("#release-title"), "Rel");
    await type(q("#release-date"), "2026-12-20");
    await submit(q("form"));
    const form = sent(action);
    expect(form.getAll("requirements")).toEqual(["docs/r1.md", "docs/r2.md"]);
    expect(form.getAll("tasks").sort()).toEqual(["docs/t1.md", "docs/t2.md"]);
    expect(form.get("targetRepo")).toBe("o/other");
    expect(form.get("date")).toBe("2026-12-20");
  });

  it("does not duplicate tasks that are already checked and is busy while pending", async () => {
    const { action, release } = pendingAction();
    await mount(<ReleaseForm owner="o" repo="r" data={data} action={action} />, "ko");
    await click(checkbox("TASK-1"));
    await click(checkbox("REQ-1"));
    expect(qa("input[name=tasks]")).toHaveLength(1);
    await submit(q("form"));
    expect(q("button[type=submit]").getAttribute("aria-busy")).toBe("true");
    await release(bad);
    expect(q("[role=alert]")).not.toBeNull();
    expect(host.textContent).toContain("REQ-1");
  });
});
