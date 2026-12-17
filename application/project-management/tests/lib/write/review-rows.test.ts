import { describe, expect, it } from "vitest";
import { buildReviewRows } from "@/lib/write/review-rows";
import { createFakeVcs, membersFile } from "./fake-vcs";

const FR_A = "---\ntype: functional-requirement\ntitle: A\nx-pm-status: in-review\n---\n\nbody\n";

describe("buildReviewRows", () => {
  it("lists one row per reviewed document with labels, and skips non-document change requests", async () => {
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["owner"] }) } });
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/a", head);
    await f.client.commitFiles(f.ref, "pm/a", {
      message: "m",
      files: [{ path: "docs/requirements/functional/FR-001.md", content: FR_A, baseBlobSha: null }],
    });
    await f.client.createChangeRequest(f.ref, { head: "pm/a", base: "main", title: "[FR-001] A", body: "", labels: ["pm:requirement"] });
    await f.client.createBranch(f.ref, "pm/direct", head);
    await f.client.commitFiles(f.ref, "pm/direct", {
      message: "m",
      files: [{ path: "docs/notes.md", content: "---\ntype: note\n---\n", baseBlobSha: null }],
    });
    await f.client.createChangeRequest(f.ref, { head: "pm/direct", base: "main", title: "direct", body: "", labels: ["pm:direct"] });
    await f.client.createBranch(f.ref, "pm/init-x", head);
    await f.client.commitFiles(f.ref, "pm/init-x", {
      message: "m",
      files: [{ path: "docs/init.md", content: "---\ntype: note\n---\n", baseBlobSha: null }],
    });
    await f.client.createChangeRequest(f.ref, { head: "pm/init-x", base: "main", title: "init", body: "", labels: ["pm:init"] });
    await f.client.createBranch(f.ref, "pm/members-x", head);
    await f.client.commitFiles(f.ref, "pm/members-x", {
      message: "m",
      files: [{ path: "docs/members-note.md", content: "---\ntype: note\n---\n", baseBlobSha: null }],
    });
    await f.client.createChangeRequest(f.ref, { head: "pm/members-x", base: "main", title: "members", body: "", labels: ["pm:members"] });
    const rows = buildReviewRows((await f.state())!);
    expect(rows.map((r) => [r.docId, r.labels])).toEqual([["FR-001", ["pm:requirement"]]]);
  });
});
