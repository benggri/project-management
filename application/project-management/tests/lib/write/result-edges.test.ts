import { describe, expect, it, vi } from "vitest";
import { FrontMatterError } from "@/lib/pm/okf-write";
import { VcsForbiddenError, VcsNotFoundError, VcsServiceUnavailableError, VcsAuthError } from "@/lib/vcs";
import { msg } from "@/i18n/types";
import { serviceClientOrNull, toWriteError } from "@/lib/write/result";

describe("toWriteError mapping", () => {
  it("maps service, permission, front matter and not-found errors; rethrows unknown ones", () => {
    expect(toWriteError(new VcsServiceUnavailableError("s"))).toMatchObject({ ok: false, code: "forbidden" });
    expect(toWriteError(new VcsForbiddenError("f"))).toMatchObject({ code: "forbidden" });
    expect(toWriteError(new FrontMatterError(msg("pm.frontMatter.positionNotFound")))).toMatchObject({ code: "invalid" });
    expect(toWriteError(new VcsNotFoundError("n"))).toMatchObject({ code: "invalid" });
    expect(toWriteError(new VcsAuthError("a"), [], true)).toMatchObject({ code: "forbidden" });
    expect(() => toWriteError(new Error("x"))).toThrow("x");
  });
});

describe("serviceClientOrNull", () => {
  it("returns null and logs only a label when the service client fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const ref = { owner: "o", name: "r" };
    expect(await serviceClientOrNull(ref, { serviceClient: async () => Promise.reject(new VcsServiceUnavailableError("down")) })).toBeNull();
    expect(await serviceClientOrNull(ref, { serviceClient: async () => Promise.reject(new TypeError("t")) })).toBeNull();
    expect(await serviceClientOrNull(ref, { serviceClient: async () => Promise.reject("str") })).toBeNull();
    expect(log.mock.calls.map((c) => c[1])).toEqual(["down", "TypeError", "error"]);
    log.mockRestore();
  });
});
