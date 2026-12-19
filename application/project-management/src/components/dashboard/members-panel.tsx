import { HelpTip } from "@/components/help/help-tip";
import { scrollShadowClass } from "@/components/shared/field-styles";
import { MsgText } from "@/i18n/msg-text";
import { getT } from "@/i18n/server";
import type { Translator } from "@/i18n/translate";
import Link from "next/link";
import { Users } from "lucide-react";
import { MEMBER_LABEL } from "@/components/dashboard/status-labels";
import { StateMessage } from "@/components/shared/state-message";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  buttonVariants,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui";
import type { ReconciledMember } from "@/lib/pm/members";
import type { Decision } from "@/lib/pm/permissions";
import type { ChangeRequest } from "@/lib/vcs";
import { DisabledReason } from "@/components/write/disabled-reason";

function MembersHeader({
  owner,
  repo,
  editDecision,
  pendingMembers,
  t,
}: Readonly<{
  owner: string;
  repo: string;
  editDecision: Decision;
  pendingMembers: ChangeRequest[];
  t: Translator["t"];
}>) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="members-heading" className="text-section font-semibold">
            {t("dashboard.sections.members")}
          </h2>
          <HelpTip tip="members" />
        </div>
        <DisabledReason decision={editDecision}>
          {editDecision.allowed ? (
            // Button render=Link는 role=button이 되므로, 링크 의미를 유지하려고 버튼 스타일을 입힌 Link를 쓴다.
            <Link
              href={`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/members/edit`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {t("dashboard.members.editRoles")}
            </Link>
          ) : (
            <Button variant="outline" size="sm" type="button">
              {t("dashboard.members.editRoles")}
            </Button>
          )}
        </DisabledReason>
      </div>
      {pendingMembers[0] ? (
        <p className="text-sm">
          <a href={pendingMembers[0].url} target="_blank" rel="noreferrer" className="underline">
            {t("dashboard.members.pendingPr", { id: pendingMembers[0].id, author: pendingMembers[0].author })} ↗
          </a>
        </p>
      ) : null}
      {pendingMembers.length > 1 ? (
        <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
          <span>{t("dashboard.members.otherPending")}</span>
          {pendingMembers.slice(1).map((c) => (
            <a key={c.id} href={c.url} target="_blank" rel="noreferrer" className="underline">
              #{c.id} ↗
            </a>
          ))}
        </p>
      ) : null}
    </>
  );
}

export async function MembersPanel({
  owner,
  repo,
  members,
  editDecision,
  pendingMembers,
}: Readonly<{
  owner: string;
  repo: string;
  members: ReconciledMember[] | null;
  editDecision: Decision;
  pendingMembers: ChangeRequest[];
}>) {
  const { t } = await getT();
  const header =
    <MembersHeader owner={owner} repo={repo} editDecision={editDecision} pendingMembers={pendingMembers} t={t} />;
  if (members === null) {
    return (
      <section id="members" aria-labelledby="members-heading" className="flex scroll-mt-36 md:scroll-mt-24 flex-col gap-3">
        {header}
        <StateMessage
          as="h3"
          icon={Users}
          title={t("dashboard.members.unavailableTitle")}
          description={t("dashboard.members.unavailableDescription")}
        />
      </section>
    );
  }
  const count = (s: ReconciledMember["state"]) => members.filter((m) => m.state === s).length;
  const parts = [
    t("dashboard.members.total", { count: members.length }),
    ...(
      [
        ["badge.memberActive", count("active")],
        ["badge.memberRoleRequired", count("role-required")],
        ["badge.memberNoAccess", count("no-access")],
      ] as const
    )
      .filter(([, n]) => n !== 0)
      .map(([key, n]) => `${t(key)} ${n}`),
  ];
  return (
    <section id="members" aria-labelledby="members-heading" className="flex scroll-mt-36 md:scroll-mt-24 flex-col gap-3">
      {header}
      <p className="text-sm text-muted-foreground">{parts.join(" · ")}</p>
      <div>
        <Table containerClassName={scrollShadowClass}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("dashboard.members.colMember")}</TableHead>
              <TableHead>{t("dashboard.members.colRole")}</TableHead>
              <TableHead>{t("dashboard.members.colLayer")}</TableHead>
              <TableHead>{t("dashboard.members.colPermission")}</TableHead>
              <TableHead>{t("dashboard.members.colStatus")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => {
              const s = MEMBER_LABEL[m.state];
              return (
                <TableRow key={m.login}>
                  <TableCell className="py-2.5">
                    <span className="flex items-center gap-2">
                      <Avatar size="sm">
                        {m.avatarUrl ? <AvatarImage src={m.avatarUrl} alt="" /> : null}
                        <AvatarFallback>{m.login.slice(0, 1).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      {m.login}
                    </span>
                  </TableCell>
                  <TableCell className="py-2.5">
                    {m.roles.length ? (
                      <span className="flex flex-wrap gap-1">
                        {m.roles.map((r) => (
                          <Badge key={r} variant="secondary">
                            {r}
                          </Badge>
                        ))}
                      </span>
                    ) : (
                      "-"
                    )}
                  </TableCell>
                  <TableCell className="py-2.5">{m.layers.length ? m.layers.join(", ") : "-"}</TableCell>
                  <TableCell className="py-2.5">{m.permission}</TableCell>
                  <TableCell className="py-2.5">
                    <StatusBadge tone={s.tone} icon={s.icon}>
                      <MsgText msg={s.label} />
                    </StatusBadge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
