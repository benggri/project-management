import { LayoutDashboard } from "lucide-react";
import { Suspense } from "react";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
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
    <main id="main" className="relative flex flex-1 items-center justify-center p-8">
      <LocaleSwitcher className="absolute right-4 top-4" />
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <span className="mb-2 justify-self-center rounded-full bg-primary/10 p-3 text-primary">
            <LayoutDashboard className="size-6" aria-hidden />
          </span>
          <CardTitle className="text-lg">프로젝트 관리 대시보드</CardTitle>
          <p className="text-sm text-muted-foreground">
            저장소의 docs/ 문서로 요구사항부터 배포까지 진행 상황을 확인합니다.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Suspense>
            <ErrorAlert searchParams={searchParams} />
          </Suspense>
          <Button nativeButton={false} render={<a href="/api/auth/login" />}>
            GitHub로 로그인
          </Button>
          <p className="text-balance text-center text-xs text-muted-foreground">요청·검토를 PR로 남기기 위해 저장소 읽기·쓰기 권한을 요청합니다.</p>
        </CardContent>
      </Card>
    </main>
  );
}
