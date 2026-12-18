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
}: {
  owner: string;
  repo: string;
  editDecision: Decision;
  pendingMembers: ChangeRequest[];
}) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="members-heading" className="text-section font-semibold">
          멤버
        </h2>
        <DisabledReason decision={editDecision}>
          {editDecision.allowed ? (
            // Button render=Link는 role=button이 되므로, 링크 의미를 유지하려고 버튼 스타일을 입힌 Link를 쓴다.
            <Link
              href={`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/members/edit`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              역할 편집
            </Link>
          ) : (
            <Button variant="outline" size="sm" type="button">
              역할 편집
            </Button>
          )}
        </DisabledReason>
      </div>
      {pendingMembers[0] ? (
        <p className="text-sm">
          <a href={pendingMembers[0].url} target="_blank" rel="noreferrer" className="underline">
            역할 변경 PR #{pendingMembers[0].id} 대기 중(작성자 {pendingMembers[0].author}) ↗
          </a>
        </p>
      ) : null}
      {pendingMembers.length > 1 ? (
        <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
          <span>다른 대기 중 PR</span>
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

export function MembersPanel({
  owner,
  repo,
  members,
  editDecision,
  pendingMembers,
}: {
  owner: string;
  repo: string;
  members: ReconciledMember[] | null;
  editDecision: Decision;
  pendingMembers: ChangeRequest[];
}) {
  const header = <MembersHeader owner={owner} repo={repo} editDecision={editDecision} pendingMembers={pendingMembers} />;
  if (members === null) {
    return (
      <section id="members" aria-labelledby="members-heading" className="flex scroll-mt-36 md:scroll-mt-24 flex-col gap-3">
        {header}
        <StateMessage as="h3" icon={Users} title="멤버 정보를 불러올 수 없습니다" description="권한이 없거나 조회에 실패했습니다." />
      </section>
    );
  }
  const count = (s: ReconciledMember["state"]) => members.filter((m) => m.state === s).length;
  const parts = [
    `${members.length}명`,
    ...[
      ["활성", count("active")],
      ["역할 지정 필요", count("role-required")],
      ["접근 불가", count("no-access")],
    ]
      .filter(([, n]) => n !== 0)
      .map(([l, n]) => `${l} ${n}`),
  ];
  return (
    <section id="members" aria-labelledby="members-heading" className="flex scroll-mt-36 md:scroll-mt-24 flex-col gap-3">
      {header}
      <p className="text-sm text-muted-foreground">{parts.join(" · ")}</p>
      <div
        className="overflow-x-auto"
        style={{
          background:
            "linear-gradient(to right, var(--background) 30%, transparent) left / 2rem 100% no-repeat local, linear-gradient(to left, var(--background) 30%, transparent) right / 2rem 100% no-repeat local, linear-gradient(to right, oklch(0 0 0 / 15%), transparent) left / 0.75rem 100% no-repeat scroll, linear-gradient(to left, oklch(0 0 0 / 15%), transparent) right / 0.75rem 100% no-repeat scroll",
        }}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>멤버</TableHead>
              <TableHead>역할</TableHead>
              <TableHead>레이어</TableHead>
              <TableHead>권한</TableHead>
              <TableHead>상태</TableHead>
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
                      {s.label}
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
