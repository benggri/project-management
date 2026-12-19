import { Suspense } from "react";
import { MsgText } from "@/i18n/msg-text";
import { msg } from "@/i18n/types";
import { RequestForm } from "@/components/write/request-form";
import { DisabledReason } from "@/components/write/disabled-reason";
import { Button, Skeleton } from "@/components/shared/ui";
import { can } from "@/lib/pm/permissions";
import { SERVICE_NOTICE } from "@/lib/write/result";
import { loadRepoState, permissionContext } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";
import { createRequestAction } from "./actions";
import { getLocale } from "@/i18n/server";

async function NewRequestContent({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  const state = await withVcs(async (vcs) => loadRepoState(vcs, owner, repo, await getLocale()));
  const ctx = state ? permissionContext(state) : null;
  const decision = ctx
    ? can("request.create", ctx)
    : ({ allowed: false, reason: msg("pm.permission.noWrite") } as const);
  return (
    <>
      <h1 className="mb-4 text-title font-semibold">새 요청</h1>
      {decision.allowed && ctx ? (
        <>
          {decision.via === "service" ? (
            <p className="mb-3 text-sm text-muted-foreground">
              <MsgText msg={SERVICE_NOTICE} />
            </p>
          ) : null}
          <RequestForm owner={owner} repo={repo} canProxy={can("request.proxy", ctx).allowed} action={createRequestAction} />
        </>
      ) : (
        <DisabledReason decision={decision}>
          <Button type="button">요청 등록</Button>
        </DisabledReason>
      )}
    </>
  );
}

export default function NewRequestPage({ params }: PageProps<"/repos/[owner]/[repo]/requests/new">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <NewRequestContent params={params} />
    </Suspense>
  );
}
