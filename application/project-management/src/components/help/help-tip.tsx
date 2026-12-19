"use client";

import Link from "next/link";
import { CircleHelp } from "lucide-react";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@/components/shared/ui";
import { useLocale, useT } from "@/i18n/client";
import { HELP_TIPS_CONTENT } from "@/i18n/help/tips";
import { HELP_TIPS, helpHref, type HelpTipId } from "@/lib/help/sections";

export function HelpTip({ tip }: Readonly<{ tip: HelpTipId }>) {
  const { t } = useT();
  const { name, text } = HELP_TIPS_CONTENT[useLocale()][tip];
  return (
    <Popover>
      <PopoverTrigger
        aria-label={t("common.helpTip", { name })}
        className="relative inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground after:absolute after:-inset-3 after:content-[''] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <CircleHelp className="size-4" aria-hidden />
      </PopoverTrigger>
      <PopoverContent>
        <PopoverTitle>{name}</PopoverTitle>
        <PopoverDescription>{text}</PopoverDescription>
        <Link
          href={helpHref(HELP_TIPS[tip])}
          className="mt-2 inline-block rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {t("common.learnMore")}
        </Link>
      </PopoverContent>
    </Popover>
  );
}
