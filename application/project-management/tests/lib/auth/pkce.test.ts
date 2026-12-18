import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createPkce } from "@/lib/auth/pkce";

describe("createPkce", () => {
  it("challenge equals base64url(sha256(verifier))", () => {
    const { verifier, challenge } = createPkce();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
    expect(createPkce().verifier).not.toBe(verifier);
  });
});
