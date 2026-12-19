// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

import { BreakdownForm } from "@/components/write/breakdown-form";
import { msg } from "@/i18n/types";
import type { BreakdownData } from "@/lib/write/breakdown";
import type { WriteResult } from "@/lib/write/result";
import { byLabel, click, host, mount, q, qa, submit, type } from "@/tests/helpers/dom";

const ok: WriteResult = { ok: true, message: msg("pm.board.sameStatus"), links: [{ label: "PR", url: "https://x/1" }] };
const bad: WriteResult = { ok: false, code: "invalid", message: msg("write.conflict"), links: [] };
type Action = (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;

const data: BreakdownData = {
  start: { id: "REQ-1", title: "One", path: "docs/r1.md" },
  decision: { allowed: true, via: "user" },
  requirementChoices: [
    { path: "docs/r1.md", id: "REQ-1", title: "One" },
    { path: "docs/r2.md", id: "REQ-2", title: "Two" },
  ],
  epics: [{ path: "docs/e1.md", id: "EPIC-1", title: "Epic" }],
  stories: [
    { path: "docs/s1.md", id: "STORY-1", title: "Story", epicPath: "docs/e1.md" },
    { path: "docs/s2.md", id: "STORY-2", title: "Loose", epicPath: null },
  ],
  candidates: { task: { frontend: ["amy"], "": ["zed"] }, ops: ["opsy"] },
};
const field = (label: string) => byLabel(label) as HTMLSelectElement & HTMLInputElement;
const sent = (a: ReturnType<typeof vi.fn<Action>>) => a.mock.calls[0][1];

describe("BreakdownForm", () => {
  it("adds and removes linked requirements, never the starting one", async () => {
    await mount(<BreakdownForm owner="o" repo="r" data={data} action={vi.fn()} />, "en");
    expect(qa("button[aria-label^='Remove']")).toHaveLength(0);
    await type(field("Add requirement"), "docs/r2.md");
    expect(qa("input[name=requirements]").map((i) => (i as HTMLInputElement).value)).toEqual(["docs/r1.md", "docs/r2.md"]);
    expect(field("Add requirement").disabled).toBe(true);
    await click(byLabel("Remove REQ-2"));
    expect(qa("input[name=requirements]")).toHaveLength(1);
    expect(field("Add requirement").disabled).toBe(false);
    await type(field("Add requirement"), "");
    expect(qa("input[name=requirements]")).toHaveLength(1);
  });

  it("creates new epic and story with task rows whose assignee choices follow type and layer", async () => {
    const action = vi.fn<Action>(async () => bad);
    await mount(<BreakdownForm owner="o" repo="r" data={data} action={action} />, "en");
    expect(field("Select epic").disabled).toBe(false);
    await type(field("Select epic"), "docs/e1.md");
    expect(field("Select epic").value).toBe("docs/e1.md");
    expect(field("Epic title").disabled).toBe(true);
    await click(field("Epic: new"));
    expect(field("Epic title").disabled).toBe(false);
    await type(field("Epic title"), "New epic");
    await click(field("Epic: existing"));
    await click(field("Epic: new"));
    await click(field("Story: new"));
    await type(field("Story title"), "New story");
    await click(field("Story: existing"));
    await click(field("Story: new"));

    await click(byText("Add task"));
    await click(byText("Add task"));
    const assignees = (n: number) => [...field(`Task ${n} assignee`).options].map((o) => o.value);
    expect(assignees(1)).toEqual(["", "zed"]);
    await type(field("Task 1 assignee"), "zed");
    await type(field("Task 1 layer"), "frontend");
    expect(assignees(1)).toEqual(["", "amy"]);
    expect(field("Task 1 assignee").value).toBe("");
    await type(field("Task 1 assignee"), "amy");
    await type(field("Task 1 title"), "Do it");
    await type(field("Task 2 type"), "ops-task");
    expect(qa("[aria-label='Task 2 layer']")).toHaveLength(0);
    expect(assignees(2)).toEqual(["", "opsy"]);
    await type(field("Task 2 assignee"), "opsy");
    await type(field("Task 2 type"), "task");
    expect(field("Task 2 assignee").value).toBe("");
    await type(field("Task 2 type"), "ops-task");
    await click(byLabel("Delete task 1"));
    expect(qa("[aria-label='Task 2 title']")).toHaveLength(0);
    expect(field("Task 1 type").value).toBe("ops-task");

    await submit(q("form"));
    const form = sent(action);
    expect(form.get("epicMode")).toBe("new");
    expect(form.get("epicTitle")).toBe("New epic");
    expect(form.get("storyMode")).toBe("new");
    expect(form.getAll("itemType")).toEqual(["ops-task"]);
    expect(q("[role=alert]")).not.toBeNull();
    expect(field("Story title").value).toBe("New story");
  });

  it("locks the epic to the chosen story's epic, or reports none", async () => {
    await mount(<BreakdownForm owner="o" repo="r" data={data} action={vi.fn()} />, "en");
    await type(field("Select story"), "docs/s1.md");
    expect(field("Epic: existing").disabled).toBe(true);
    expect(field("Select epic").value).toBe("docs/e1.md");
    expect(q<HTMLInputElement>("input[name=epicMode]").value).toBe("none");
    expect(host.textContent).toContain("Epic of the story: EPIC-1 Epic");
    await type(field("Select story"), "docs/s2.md");
    expect(host.textContent).toContain("Epic of the story: None");
    expect(field("Select epic").value).toBe("");
    await type(field("Select story"), "");
    expect(field("Epic: existing").disabled).toBe(false);
  });

  it("limits the number of task rows", async () => {
    await mount(<BreakdownForm owner="o" repo="r" data={data} action={vi.fn()} />, "ko");
    const add = () => qa<HTMLButtonElement>("button").find((b) => b.textContent?.includes("작업 추가"))!;
    for (let i = 0; i < 20; i++) await click(add());
    expect(qa("select[name=itemType]")).toHaveLength(20);
    expect(add().disabled).toBe(true);
  });

  it("disables every field while pending, then replaces the form with the result on success", async () => {
    let release!: (r: WriteResult) => void;
    const action = vi.fn<Action>(() => new Promise((r) => (release = r)));
    await mount(<BreakdownForm owner="o" repo="r" data={data} action={action} />, "en");
    await click(byText("Add task"));
    await submit(q("form"));
    expect(q("form").getAttribute("aria-busy")).toBe("true");
    expect(field("Task 1 title").disabled).toBe(true);
    expect(qa<HTMLFieldSetElement>("fieldset").every((f) => f.disabled)).toBe(true);
    expect(byText("Add task").disabled).toBe(true);
    await act(async () => release(ok));
    expect(q("form")).toBeNull();
    expect(q("[role=status]")).not.toBeNull();
    expect(q<HTMLAnchorElement>("a[href='https://x/1']")).not.toBeNull();
  });
});

function byText(text: string) {
  return qa<HTMLButtonElement>("button").find((b) => b.textContent?.includes(text))!;
}
