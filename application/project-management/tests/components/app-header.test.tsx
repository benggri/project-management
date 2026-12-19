import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/tests/helpers/provider";

const session = vi.hoisted(() => ({ login: null as string | null }));
vi.mock("@/lib/session", () => ({ getSession: async () => session }));
vi.mock("@/i18n/server", async () => ({ getT: async () => (await import("@/tests/helpers/i18n")).en }));
vi.mock("@/components/dashboard/header-breadcrumb", () => ({ HeaderBreadcrumb: () => null }));
vi.mock("@/components/shell/header-menu-slot", () => ({ HeaderMenuSlot: () => null }));
vi.mock("@/components/shell/help-link", () => ({ HelpLink: () => null }));
vi.mock("@/components/shell/locale-switcher", () => ({ LocaleSwitcher: () => null }));
vi.mock("@/components/theme/theme-toggle", () => ({ ThemeToggle: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

import { AppHeader } from "@/components/dashboard/app-header";

const render = async () => {
  const stream = await renderToReadableStream(<I18nProvider locale="en">{await AppHeader()}</I18nProvider>);
  await stream.allReady;
  return new Response(stream).text();
};

beforeEach(() => {
  session.login = null;
});

describe("AppHeader", () => {
  it("shows the signed-in login next to the logout form", async () => {
    session.login = "kim";
    const html = await render();
    expect(html).toContain("@<!-- -->kim");
    expect(html).toContain('action="/api/auth/logout"');
  });

  it("omits the login label for an anonymous session but keeps logout", async () => {
    const html = await render();
    expect(html).not.toContain("@");
    expect(html).toContain("Log out");
  });
});
