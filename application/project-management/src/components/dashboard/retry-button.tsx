"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/shared/ui";

export function RetryButton() {
  const router = useRouter();
  return <Button onClick={() => router.refresh()}>다시 시도</Button>;
}
