"use client";

import { useT } from "@/i18n/client";

export function SectionNav({ myWork, work, warnings, members }: Readonly<{
  myWork?: boolean;
  work: number;
  warnings: number;
  members: number | null;
}>) {
  const { t } = useT();
  const links = [
    ...(myWork ? [{ href: "#my-work", label: t("dashboard.sections.myWork") }] : []),
    { href: "#trace", label: t("dashboard.sections.trace") },
    { href: "#work", label: t("dashboard.sections.work"), count: work },
    { href: "#charts", label: t("dashboard.sections.charts") },
    { href: "#warnings", label: t("dashboard.sections.warnings"), count: warnings },
    { href: "#members", label: t("dashboard.sections.members"), count: members },
  ];
  // top-24 on mobile sits below the app header and the sticky repo-menu row (both h-12).
  return (
    <nav
      aria-label={t("dashboard.sections.nav")}
      className="sticky top-24 md:top-12 z-10 -mx-6 border-b bg-background/95 px-6 py-2 supports-backdrop-filter:backdrop-blur motion-reduce:bg-background"
    >
      <ul className="flex gap-2 overflow-x-auto text-sm whitespace-nowrap">
        {links.map((l) => (
          <li key={l.href}>
            <a href={l.href} className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {l.label}
              {l.count != null && (
                <>
                  {" "}
                  <span className="font-mono tabular-nums">{l.count}</span>
                </>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
