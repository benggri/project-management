import { tr } from "../helpers/i18n";
import { msg } from "@/i18n/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WriteResult } from "@/lib/write/result";

const vcs = {};
const edit = vi.fn<(...a: unknown[]) => Promise<WriteResult>>();

vi.mock("@/i18n/server", () => ({ getLocale: async () => "ko" }));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: unknown) => unknown) => fn(vcs) }));
vi.mock("@/lib/write/context", () => ({ loadRepoState: async () => ({ state: true }) }));
vi.mock("@/lib/write/members", () => ({ editMembers: (...a: unknown[]) => edit(...a) }));
vi.mock("@/lib/write/revalidate", () => ({ revalidateRepoLayout: vi.fn(), wroteSomething: () => false }));

import { editMembersAction } from "@/app/repos/[owner]/[repo]/members/edit/actions";

const form = (edits: unknown) => {
  const f = new FormData();
  f.set("owner", "acme");
  f.set("repo", "write");
  f.set("baseBlobSha", "abc");
  f.set("edits", typeof edits === "string" ? edits : JSON.stringify(edits));
  return f;
};

beforeEach(() => edit.mockReset());

describe("editMembersAction", () => {
  it.each([
    ["not json", "{"],
    ["not an array", { op: "remove", login: "a" }],
    ["unknown op", [{ op: "rename", login: "a" }]],
    ["unknown role", [{ op: "add", login: "a", roles: ["admin"], layers: [] }]],
    ["non-string layer", [{ op: "update", login: "a", roles: ["qa"], layers: [1] }]],
    ["missing login", [{ op: "remove" }]],
  ])("rejects %s without writing", async (_n, edits) => {
    const r = await editMembersAction(null, form(edits));
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "잘못된 요청입니다" });
    expect(edit).not.toHaveBeenCalled();
  });

  it("passes valid edits and the base blob sha through", async () => {
    edit.mockResolvedValue({ ok: true, message: msg("pm.passthrough", { text: "m" }), links: [] });
    const edits = [
      { op: "update", login: "a", roles: ["developer"], layers: ["bff"] },
      { op: "remove", login: "b" },
    ];
    await editMembersAction(null, form(edits));
    expect(edit).toHaveBeenCalledWith(vcs, { state: true }, { baseBlobSha: "abc", edits });
  });
});
