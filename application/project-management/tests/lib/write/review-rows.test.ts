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

  it("shows a lifecycle change request as one row with a lifecycle badge", async () => {
    const A = "docs/requirements/functional/FR-001.md";
    const B = "docs/requirements/functional/FR-002.md";
    const f = createFakeVcs({ files: { "docs/members.md": membersFile({ kim: ["owner"] }), [A]: FR_A } });
    const head = (await f.client.getBranchHead(f.ref, "main"))!;
    await f.client.createBranch(f.ref, "pm/x", head);
    const old = await f.client.readFile(f.ref, "main", A);
    await f.client.commitFiles(f.ref, "pm/x", {
      message: "m",
      files: [
        { path: B, content: FR_A.replace("title: A", "title: B"), baseBlobSha: null },
        { path: A, content: FR_A.replace("---\n\n", "status: deprecated\nsuperseded_by: /requirements/functional/FR-002.md\n---\n\n"), baseBlobSha: old!.blobSha },
      ],
    });
    await f.client.createChangeRequest(f.ref, { head: "pm/x", base: "main", title: "[FR-002] B (FR-001 대체)", body: "", labels: ["pm:requirement"] });
    const rows = buildReviewRows((await f.state())!);
    expect(rows.map((r) => [r.docId, r.badge])).toEqual([["FR-002", "supersede-in-review"]]);
  });
});
