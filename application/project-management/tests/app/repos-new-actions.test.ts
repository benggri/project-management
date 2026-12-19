import { tr } from "../helpers/i18n";
import { msg } from "@/i18n/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreatableOwner } from "@/lib/vcs";
import type { WriteResult } from "@/lib/write/result";

const owners: CreatableOwner[] = [
  { login: "alice", kind: "user", admin: true },
  { login: "acme", kind: "org", admin: true },
];
const installations = vi.fn<() => Promise<unknown[] | null>>(async () => null);
const vcs = { listCreatableOwners: vi.fn(async () => owners), listInstallations: () => installations() };
const create = vi.fn<(...a: unknown[]) => Promise<WriteResult>>();
const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("@/i18n/server", () => ({ getLocale: async () => "ko" }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => redirect(u) }));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: unknown) => unknown) => fn(vcs) }));
vi.mock("@/lib/write/repos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/write/repos")>()),
  createRepositoryWithSkeleton: (...a: unknown[]) => create(...a),
}));
vi.mock("@/lib/write/revalidate", () => ({ revalidateRepoLayout: vi.fn(), wroteSomething: () => false }));

import { createRepositoryAction } from "@/app/repos/new/actions";

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

beforeEach(() => {
  create.mockReset();
  installations.mockReset();
  installations.mockResolvedValue(null);
  redirect.mockClear();
});

describe("createRepositoryAction", () => {
  it("rejects an unknown owner without creating anything", async () => {
    const r = await createRepositoryAction(null, form({ owner: "mallory", name: "x" }));
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "소유자를 찾을 수 없습니다" });
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects owner without installation in app mode with REPO_OWNER_NOT_FOUND_MESSAGE", async () => {
    installations.mockResolvedValue([{ id: "1", account: "ALICE", accountKind: "user", allRepositories: true, settingsUrl: "u" }]);
    const r = await createRepositoryAction(null, form({ owner: "acme", name: "x" }));
    expect(tr(r)).toMatchObject({ ok: false, code: "invalid", message: "소유자를 찾을 수 없습니다" });
    expect(create).not.toHaveBeenCalled();
  });

  it("passes the matching CreatableOwner and the form values", async () => {
    create.mockResolvedValue({ ok: false, code: "invalid", message: msg("pm.passthrough", { text: "m" }), links: [] });
    await createRepositoryAction(null, form({ owner: "acme", name: "n", description: "d", visibility: "public" }));
    expect(create).toHaveBeenCalledWith(
      vcs,
      { owner: owners[1], name: "n", description: "d", private: false },
      { installations: null, locale: "ko" },
    );
  });

  it("defaults to private unless visibility is public", async () => {
    create.mockResolvedValue({ ok: false, code: "invalid", message: msg("pm.passthrough", { text: "m" }), links: [] });
    await createRepositoryAction(null, form({ owner: "alice", name: "n" }));
    expect(create).toHaveBeenCalledWith(vcs, expect.objectContaining({ owner: owners[0], private: true }), {
      installations: null,
      locale: "ko",
    });
  });

  it("redirects on success", async () => {
    create.mockResolvedValue({ ok: true, message: msg("pm.passthrough", { text: "ok" }), links: [], redirectTo: "/repos/alice/n" });
    await expect(createRepositoryAction(null, form({ owner: "alice", name: "n" }))).rejects.toThrow(
      "NEXT_REDIRECT:/repos/alice/n",
    );
  });

  it("returns a partial result without redirecting", async () => {
    const partial: WriteResult = { ok: false, code: "partial", message: msg("pm.passthrough", { text: "p" }), links: [] };
    create.mockResolvedValue(partial);
    expect(await createRepositoryAction(null, form({ owner: "alice", name: "n" }))).toBe(partial);
    expect(redirect).not.toHaveBeenCalled();
  });
});
