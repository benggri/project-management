import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreatableOwner } from "@/lib/vcs";
import type { WriteResult } from "@/lib/write/result";

const owners: CreatableOwner[] = [
  { login: "alice", kind: "user", admin: true },
  { login: "acme", kind: "org", admin: true },
];
const vcs = { listCreatableOwners: vi.fn(async () => owners) };
const create = vi.fn<(...a: unknown[]) => Promise<WriteResult>>();
const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({ redirect: (u: string) => redirect(u) }));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: unknown) => unknown) => fn(vcs) }));
vi.mock("@/lib/write/repos", () => ({ createRepositoryWithSkeleton: (...a: unknown[]) => create(...a) }));
vi.mock("@/lib/write/revalidate", () => ({ revalidateRepoLayout: vi.fn(), wroteSomething: () => false }));

import { createRepositoryAction } from "@/app/repos/new/actions";

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

beforeEach(() => {
  create.mockReset();
  redirect.mockClear();
});

describe("createRepositoryAction", () => {
  it("rejects an unknown owner without creating anything", async () => {
    const r = await createRepositoryAction(null, form({ owner: "mallory", name: "x" }));
    expect(r).toMatchObject({ ok: false, code: "invalid", message: "소유자를 찾을 수 없습니다" });
    expect(create).not.toHaveBeenCalled();
  });

  it("passes the matching CreatableOwner and the form values", async () => {
    create.mockResolvedValue({ ok: false, code: "invalid", message: "m", links: [] });
    await createRepositoryAction(null, form({ owner: "acme", name: "n", description: "d", visibility: "public" }));
    expect(create).toHaveBeenCalledWith(vcs, { owner: owners[1], name: "n", description: "d", private: false });
  });

  it("defaults to private unless visibility is public", async () => {
    create.mockResolvedValue({ ok: false, code: "invalid", message: "m", links: [] });
    await createRepositoryAction(null, form({ owner: "alice", name: "n" }));
    expect(create).toHaveBeenCalledWith(vcs, expect.objectContaining({ owner: owners[0], private: true }));
  });

  it("redirects on success", async () => {
    create.mockResolvedValue({ ok: true, message: "ok", links: [], redirectTo: "/repos/alice/n" });
    await expect(createRepositoryAction(null, form({ owner: "alice", name: "n" }))).rejects.toThrow(
      "NEXT_REDIRECT:/repos/alice/n",
    );
  });

  it("returns a partial result without redirecting", async () => {
    const partial: WriteResult = { ok: false, code: "partial", message: "p", links: [] };
    create.mockResolvedValue(partial);
    expect(await createRepositoryAction(null, form({ owner: "alice", name: "n" }))).toBe(partial);
    expect(redirect).not.toHaveBeenCalled();
  });
});
