"use client";

import { Alert, AlertDescription, AlertTitle, Button } from "@/components/shared/ui";

export default function ReposError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="flex flex-col items-start gap-4 p-6">
      <Alert variant="destructive">
        <AlertTitle>데이터를 불러오지 못했습니다</AlertTitle>
        <AlertDescription>
          일시적인 오류이거나 GitHub API 호출 한도에 도달했을 수 있습니다. 잠시 후 다시 시도하세요.
        </AlertDescription>
      </Alert>
      <Button onClick={() => reset()}>다시 시도</Button>
    </main>
  );
}
