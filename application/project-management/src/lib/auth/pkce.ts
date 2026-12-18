import { createHash, randomBytes } from "node:crypto";

// 서버 전용. verifier는 43자 base64url(32바이트), challenge는 S256.
export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}
