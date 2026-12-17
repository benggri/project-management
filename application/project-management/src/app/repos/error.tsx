"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { StateMessage } from "@/components/shared/state-message";
import { Button, buttonVariants } from "@/components/shared/ui";

export default function ReposError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="p-6">
      <StateMessage
        as="h1"
        icon={TriangleAlert}
        tone="danger"
        title="화면을 불러오지 못했습니다"
        description="일시적인 오류이거나 GitHub API 호출 한도에 도달했을 수 있습니다. 잠시 후 다시 시도하세요."
        action={
          <div className="flex gap-2">
            <Button onClick={() => reset()}>다시 시도</Button>
            <Link href="/repos" className={buttonVariants({ variant: "outline" })}>
              저장소 목록으로
            </Link>
          </div>
        }
      />
    </main>
  );
}
