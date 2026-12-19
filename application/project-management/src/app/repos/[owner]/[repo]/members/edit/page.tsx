import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MsgText } from "@/i18n/msg-text";
import { msg } from "@/i18n/types";
import { Lock } from "lucide-react";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { MembersEditor } from "@/components/write/members-editor";
import { StateMessage } from "@/components/shared/state-message";
import { Alert, AlertDescription, buttonVariants, Skeleton } from "@/components/shared/ui";
import { can } from "@/lib/pm/permissions";
import { loadRepoState, permissionContext } from "@/lib/write/context";
import { loadMembersEditor } from "@/lib/write/members";
import { withVcs } from "@/lib/with-vcs";
import { editMembersAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

async function MembersEditContent({ params }: Readonly<{ params: Promise<{ owner: string; repo: string }> }>) {
  const [{ owner, repo }, { t }] = await Promise.all([params, getT()]);
  const loaded = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    if (!state) return null;
    const decision = can("members.edit", permissionContext(state));
    return { decision, data: decision.allowed ? await loadMembersEditor(vcs, state) : null };
  });
  if (!loaded) notFound();
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const back = (
    <Link href={base} className={buttonVariants({ variant: "outline" })}>
      {t("forms.members.back")}
    </Link>
  );
  const { decision, data } = loaded;
  if (!decision.allowed) {
    return (
      <StateMessage
        as="h2"
        icon={Lock}
        title={t("forms.members.cannotEdit")}
        description={<MsgText msg={decision.reason} />}
        action={back}
      />
    );
  }
  if (!data) {
    return (
      <StateMessage
        as="h2"
        icon={Lock}
        title={t("write.members.needFile")}
        description={t("forms.members.initFirst")}
        action={back}
      />
    );
  }
  return (
    <>
      {data.continuing ? (
        <Alert>
          <AlertDescription>
            <a href={data.continuing.url} target="_blank" rel="noreferrer" className="underline">
              {t("forms.members.continuing", { id: data.continuing.id, author: data.continuing.author })}
            </a>
          </AlertDescription>
        </Alert>
      ) : null}
      <MembersEditor owner={owner} repo={repo} data={data} action={editMembersAction} />
    </>
  );
}

export default function MembersEditPage({ params }: Readonly<PageProps<"/repos/[owner]/[repo]/members/edit">>) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h1 className="text-title font-semibold">
          <MsgText msg={msg("forms.members.heading")} />
        </h1>
        <PageHelp section="screen-members" page={msg("forms.members.heading")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="form-members" />
        </span>
      </div>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <MembersEditContent params={params} />
      </Suspense>
    </section>
  );
}
