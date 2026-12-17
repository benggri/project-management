import { describe, expect, it } from "vitest";
import { VcsForbiddenError } from "@/lib/vcs";
import { createFakeVcs } from "@/tests/lib/write/fake-vcs";

const input = { owner: { login: "kim", kind: "user" as const, admin: true }, name: "n", description: "", private: false };

describe("fake vcs created repositories", () => {
  it("starts with README.md and reads its own state", async () => {
    const fake = createFakeVcs();
    const repo = await fake.client.createRepository(input);
    expect(await fake.client.readFile(repo, "main", "README.md")).toMatchObject({ content: "# n\n" });
    expect(await fake.client.getRepository(repo)).toEqual(repo);
    const head = await fake.client.getBranchHead(repo, "main");
    await fake.client.commitFiles(repo, "main", {
      message: "m",
      files: [{ path: "docs/a.md", content: "x", baseBlobSha: null }],
      expectedHeadSha: head!,
    });
    expect((await fake.client.readFile(repo, "main", "docs/a.md"))?.content).toBe("x");
    expect(await fake.client.readFile(fake.ref, "main", "README.md")).toBeNull();
  });

  it("failNext applies to createRepository", async () => {
    const fake = createFakeVcs();
    fake.failNext("createRepository", new VcsForbiddenError("no"));
    await expect(fake.client.createRepository(input)).rejects.toBeInstanceOf(VcsForbiddenError);
    expect(fake.createdRepos).toHaveLength(0);
  });
});
