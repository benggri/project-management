import Link from "next/link";
import { PageHelp } from "@/components/help/page-help";
import { Suspense } from "react";
import { RepoList } from "@/components/dashboard/repo-list";
import { RepoListSkeleton } from "@/components/dashboard/repo-list-skeleton";
import { buttonVariants } from "@/components/shared/ui";
import { getT } from "@/i18n/server";

export default async function ReposPage() {
  const { t } = await getT();
  return (
    <>
      <main id="main" className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <h1 className="text-title font-semibold">{t("shell.repos.title")}</h1>
              <PageHelp section="screen-repos" page={t("shell.repos.title")} />
            </div>
            <p className="text-sm text-muted-foreground">{t("shell.repos.subtitle")}</p>
          </div>
          {/* Button render=Link는 role=button이 되므로, 링크 의미를 유지하려고 버튼 스타일을 입힌 Link를 쓴다. */}
          <Link href="/repos/new" prefetch={false} className={buttonVariants({ size: "sm" })}>
            {t("shell.repos.newRepo")}
          </Link>
        </div>
        <Suspense fallback={<RepoListSkeleton />}>
          <RepoList />
        </Suspense>
      </main>
    </>
  );
}
