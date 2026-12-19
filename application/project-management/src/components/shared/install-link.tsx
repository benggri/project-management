"use client";

import { buttonVariants } from "@/components/shared/ui";
import { useT } from "@/i18n/client";

export function InstallLink({
  href,
  button = false,
  label,
}: Readonly<{
  href: string;
  button?: boolean;
  label?: string;
}>) {
  const { t } = useT();
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={button ? buttonVariants({ variant: "outline" }) : "underline underline-offset-4"}
    >
      {label ?? t("shell.install.install")} ↗
    </a>
  );
}
