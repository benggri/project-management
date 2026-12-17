import { Suspense } from "react";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/shared/ui";

const ERRORS: Record<string, string> = {
  state: "로그인 요청이 만료되었거나 위조되었습니다. 다시 시도하세요.",
  expired: "로그인이 만료되었습니다. 다시 로그인하세요.",
  auth: "GitHub 인증에 실패했습니다. 다시 시도하세요.",
};

async function ErrorAlert({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { error } = await searchParams;
  const message = typeof error === "string" ? ERRORS[error] : undefined;
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main id="main" className="flex flex-1 items-center justify-center p-8">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>프로젝트 관리 대시보드</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Suspense>
            <ErrorAlert searchParams={searchParams} />
          </Suspense>
          <Button nativeButton={false} render={<a href="/api/auth/login" />}>
            GitHub로 로그인
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
