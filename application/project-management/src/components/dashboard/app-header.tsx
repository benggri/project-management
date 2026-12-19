import { LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { HeaderBreadcrumb } from "@/components/dashboard/header-breadcrumb";
import { Button } from "@/components/shared/ui";
import { HeaderMenuSlot } from "@/components/shell/header-menu-slot";
import { HelpLink } from "@/components/shell/help-link";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { getT } from "@/i18n/server";
import { getSession } from "@/lib/session";

export async function AppHeader() {
  const [session, { t }] = await Promise.all([getSession(), getT()]);
  return (
    <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b bg-background px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-x-3">
        <HeaderMenuSlot />
        <Link href="/repos" className="flex shrink-0 items-center gap-2 rounded-sm font-semibold break-keep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <LayoutDashboard aria-hidden="true" className="size-5" />
          <span className="sr-only sm:not-sr-only">{t("common.appTitle")}</span>
        </Link>
        <HeaderBreadcrumb />
      </div>
      <div className="flex shrink-0 items-center gap-3 text-sm">
        <HelpLink />
        <LocaleSwitcher />
        <ThemeToggle />
        {session.login ? <span className="hidden sm:inline">@{session.login}</span> : null}
        <form action="/api/auth/logout" method="post">
          <Button type="submit" variant="outline" size="sm">
            {t("common.logout")}
          </Button>
        </form>
      </div>
    </header>
  );
}
