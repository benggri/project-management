"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { StateMessage } from "@/components/shared/state-message";
import { Button, buttonVariants } from "@/components/shared/ui";
import { useT } from "@/i18n/client";

export default function ReposError({ reset }: Readonly<{ error: Error & { digest?: string }; reset: () => void }>) {
  const { t } = useT();
  return (
    <main id="main" className="p-6">
      <StateMessage
        as="h1"
        icon={TriangleAlert}
        tone="danger"
        title={t("shell.repos.errorTitle")}
        description={t("shell.repos.errorDescription")}
        action={
          <div className="flex gap-2">
            <Button onClick={() => reset()}>{t("shell.retry")}</Button>
            <Link href="/repos" className={buttonVariants({ variant: "outline" })}>
              {t("shell.backToList")}
            </Link>
          </div>
        }
      />
    </main>
  );
}
