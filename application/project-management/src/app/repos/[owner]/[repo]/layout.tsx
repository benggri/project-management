import { Suspense } from "react";
import { msg } from "@/i18n/types";
import { RepoSidebar } from "@/components/shell/repo-sidebar";
import { can } from "@/lib/pm/permissions";
import { loadRepoState, permissionContext } from "@/lib/write/context";
import { VcsAuthError } from "@/lib/vcs";
import { buildReviewRows } from "@/lib/write/review-rows";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

const noWrite = { allowed: false, reason: msg("pm.permission.noWrite") } as const;

async function SidebarData({ params }: Readonly<{ params: Promise<{ owner: string; repo: string }> }>) {
  const { owner, repo } = await params;
  const state = await withVcs(async (vcs) =>
    loadRepoState(vcs, owner, repo, await getLocale()).catch((e) => {
      if (e instanceof VcsAuthError) throw e;
      return null;
    }),
  );
  return (
    <RepoSidebar
      owner={owner}
      repo={repo}
      reviewCount={state ? buildReviewRows(state).length : null}
      canCreate={state ? can("request.create", permissionContext(state)) : noWrite}
      canRelease={state ? can("release.write", permissionContext(state)) : noWrite}
    />
  );
}

export default function RepoLayout({ children, params }: LayoutProps<"/repos/[owner]/[repo]">) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <Suspense
        fallback={
          <aside className="sticky top-12 hidden h-[calc(100dvh-3rem)] w-56 shrink-0 overflow-y-auto border-r bg-sidebar p-3 md:block" aria-hidden="true" />
        }
      >
        <SidebarData params={params} />
      </Suspense>
      <main id="main" className="min-w-0 flex-1 p-6">
        {children}
      </main>
    </div>
  );
}
