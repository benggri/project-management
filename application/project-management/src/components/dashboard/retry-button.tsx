"use client";

import { useRouter } from "next/navigation";
import { useT } from "@/i18n/client";
import { Button } from "@/components/shared/ui";

export function RetryButton() {
  const { t } = useT();
  const router = useRouter();
  return <Button onClick={() => router.refresh()}>{t("shell.retry")}</Button>;
}
