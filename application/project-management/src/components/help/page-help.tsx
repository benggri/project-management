"use client";

import Link from "next/link";
import { useT } from "@/i18n/client";
import type { Msg } from "@/i18n/types";
import { helpHref, type HelpSectionId } from "@/lib/help/sections";

export function PageHelp({ section, page }: Readonly<{ section: HelpSectionId; page: Msg | string }>) {
  const { t, msg } = useT();
  return (
    <Link
      href={helpHref(section)}
      aria-label={t("common.helpPage", { page: msg(page) })}
      className="relative inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold text-muted-foreground after:absolute after:-inset-2.5 after:content-[''] hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span aria-hidden>?</span>
    </Link>
  );
}
