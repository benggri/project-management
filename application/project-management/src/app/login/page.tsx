import { LayoutDashboard } from "lucide-react";
import { Suspense } from "react";
import { PageHelp } from "@/components/help/page-help";
import { HelpLink } from "@/components/shell/help-link";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
import { getT } from "@/i18n/server";
import {
  Alert,
  AlertDescription,
  buttonVariants,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/shared/ui";

const ERRORS = {
  state: "shell.login.errors.state",
  expired: "shell.login.errors.expired",
  auth: "shell.login.errors.auth",
} as const;

async function ErrorAlert({ searchParams }: Readonly<Pick<PageProps<"/login">, "searchParams">>) {
  const [{ error }, { t }] = await Promise.all([searchParams, getT()]);
  const known = typeof error === "string" && Object.hasOwn(ERRORS, error);
  const key = known ? ERRORS[error as keyof typeof ERRORS] : undefined;
  if (!key) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{t(key)}</AlertDescription>
    </Alert>
  );
}

export default async function LoginPage({ searchParams }: Readonly<PageProps<"/login">>) {
  const { t } = await getT();
  return (
    <main id="main" className="relative flex flex-1 items-center justify-center p-8">
      <div className="absolute right-4 top-4 flex items-center gap-3">
        <HelpLink />
        <LocaleSwitcher />
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <span className="mb-2 justify-self-center rounded-full bg-primary/10 p-3 text-primary">
            <LayoutDashboard className="size-6" aria-hidden />
          </span>
          <div className="flex items-center gap-2">
            <CardTitle className="text-lg">{t("common.appTitle")}</CardTitle>
            <PageHelp section="screen-login" page={t("shell.login.page")} />
          </div>
          <p className="text-sm text-muted-foreground">{t("shell.login.subtitle")}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Suspense>
            <ErrorAlert searchParams={searchParams} />
          </Suspense>
          <a href="/api/auth/login" className={buttonVariants()}>
            {t("shell.login.signIn")}
          </a>
          <p className="text-balance text-center text-xs text-muted-foreground">{t("shell.login.permissionNote")}</p>
        </CardContent>
      </Card>
    </main>
  );
}
