import { describe, expect, it, vi } from "vitest";
import { tr, en } from "../helpers/i18n";

vi.mock("@/i18n/server", () => ({ getLocale: async () => "ko" }));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async () => ({ never: true }) }));

import { decideAction } from "@/app/repos/[owner]/[repo]/reviews/[id]/actions";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("reviews actions", () => {
  it("action validation message is a descriptor", async () => {
    const r = await decideAction(null, form({ verdict: "approve", changeRequestId: "x1" }));
    expect(r).toMatchObject({ ok: false, code: "invalid", message: { key: "write.invalidCrNumber" } });
    expect(tr(r)).toMatchObject({ message: "잘못된 변경 요청 번호입니다" });
    expect(tr(r, en)).toMatchObject({ message: expect.stringMatching(/^[\x20-\x7e]+$/) });
  });

  it("rejects an unknown verdict as a descriptor", async () => {
    const r = await decideAction(null, form({ verdict: "nope" }));
    expect(r).toMatchObject({ ok: false, message: { key: "write.unknownVerdict" } });
  });
});
