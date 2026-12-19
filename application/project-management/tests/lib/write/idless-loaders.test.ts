import { describe, expect, it } from "vitest";
import { loadTestForm } from "@/lib/write/tests";
import { loadReleaseForm } from "@/lib/write/releases";
import { loadBoard } from "@/lib/write/board";
import { loadLifecycleForm } from "@/lib/write/lifecycle";
import { createFakeVcs, membersFile, type FakeVcs } from "./fake-vcs";

const PLAIN_REQ = "docs/requirements/functional/plain.md";
const PLAIN_TASK = "docs/development/epic/plain/story/plain/task/plain.md";
const PLAIN_STORY = "docs/development/epic/plain/story/plain/story.md";
const PLAIN_EPIC = "docs/development/epic/plain/epic.md";
const OTHER_REQ = "docs/requirements/functional/other.md";

const setup = () => {
  const f = createFakeVcs({
    files: {
      "docs/members.md": membersFile({ kim: ["manager", "owner"] }),
      [PLAIN_REQ]: "---\ntype: functional-requirement\nx-pm-status: approved\n---\n",
      [OTHER_REQ]: "---\ntype: functional-requirement\nx-pm-status: approved\n---\n",
      [PLAIN_EPIC]: "---\ntype: epic\n---\n",
      [PLAIN_STORY]: "---\ntype: story\n---\n",
      [PLAIN_TASK]: "---\ntype: task\nx-pm-status: todo\nx-pm-requirements: [/requirements/functional/plain.md]\n---\n",
    },
  });
  f.client.listMembers = async () => [{ login: "kim", avatarUrl: "", permission: "write" as const }];
  return f;
};
const st = async (f: FakeVcs) => (await f.state())!;

describe("loaders label documents without ids or titles by their path", () => {
  it("test form lists requirements by path", async () => {
    const f = setup();
    const data = await loadTestForm(f.client, await st(f), PLAIN_REQ);
    expect(data.requirements.map((r) => r.id)).toEqual([OTHER_REQ, PLAIN_REQ]);
    expect(data.requirements[0].title).toBe(OTHER_REQ);
  });

  it("release form lists requirements and tasks by path", async () => {
    const f = setup();
    const data = await loadReleaseForm(f.client, await st(f));
    expect(data.requirements.map((r) => r.title)).toEqual([OTHER_REQ, PLAIN_REQ]);
    expect(data.tasks).toMatchObject([{ id: PLAIN_TASK, title: PLAIN_TASK, requirements: [PLAIN_REQ] }]);
  });

  it("board labels stories by path", async () => {
    const f = setup();
    const data = await loadBoard(f.client, await st(f));
    expect(data.stories).toEqual([{ path: PLAIN_STORY, label: `${PLAIN_EPIC} ▸ ${PLAIN_STORY}` }]);
  });

  it("lifecycle form names an id-less document and its replacement candidates by path", async () => {
    const f = setup();
    const data = await loadLifecycleForm(f.client, await st(f), PLAIN_REQ);
    expect(data).toMatchObject({ id: PLAIN_REQ, title: "", referencing: [{ path: PLAIN_TASK, title: PLAIN_TASK }] });
    expect(data!.candidates).toEqual([{ path: OTHER_REQ, id: OTHER_REQ, title: OTHER_REQ }]);
  });
});
