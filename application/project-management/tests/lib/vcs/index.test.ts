import { afterEach, describe, expect, it, vi } from "vitest";

const envMock = vi.hoisted(() => ({
  provider: "github" as string,
}));

vi.mock("@/lib/env", () => ({
  env: () => ({ vcsProvider: envMock.provider, githubClientId: "id", githubClientSecret: "secret" }),
  authMode: () => "app",
  appConfig: () => ({ slug: "pm", appId: "1", privateKey: "k", clientId: "id", clientSecret: "s" }),
  appInstallUrl: () => "https://github.com/apps/pm/installations/new",
}));

import { createServiceVcsClient, createVcsClient, getOAuthProvider, installUrl, VcsServiceUnavailableError } from "@/lib/vcs";

afterEach(() => {
  envMock.provider = "github";
});

describe("vcs provider selection", () => {
  it("creates clients for the github provider and exposes the install url", () => {
    expect(getOAuthProvider()).toBeDefined();
    expect(createVcsClient({ accessToken: "t" } as never)).toBeDefined();
    expect(installUrl()).toBe("https://github.com/apps/pm/installations/new");
  });

  it("rejects any other provider", async () => {
    envMock.provider = "gitlab";
    expect(() => getOAuthProvider()).toThrow("Unsupported VCS_PROVIDER");
    expect(() => createVcsClient({ accessToken: "t" } as never)).toThrow("Unsupported VCS_PROVIDER");
    await expect(createServiceVcsClient({ owner: "o", name: "r" })).rejects.toBeInstanceOf(VcsServiceUnavailableError);
    await expect(createServiceVcsClient({ owner: "o", name: "r" })).rejects.toThrow("GitHub App configuration is invalid");
  });
});
