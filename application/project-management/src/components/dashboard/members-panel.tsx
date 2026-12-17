import { Users } from "lucide-react";
import { MEMBER_LABEL } from "@/components/dashboard/status-labels";
import { StateMessage } from "@/components/shared/state-message";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui";
import type { ReconciledMember } from "@/lib/pm/members";

export function MembersPanel({ members }: { members: ReconciledMember[] | null }) {
  if (members === null) {
    return (
      <section id="members" aria-labelledby="members-heading" className="flex scroll-mt-14 flex-col gap-3">
        <h2 id="members-heading" className="text-lg font-semibold">
          멤버
        </h2>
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
    <section id="members" aria-labelledby="members-heading" className="flex scroll-mt-14 flex-col gap-3">
      <h2 id="members-heading" className="text-lg font-semibold">
        멤버
      </h2>
      <p className="text-sm text-muted-foreground">{parts.join(" · ")}</p>
      <div className="overflow-x-auto">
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
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <Avatar size="sm">
                        {m.avatarUrl ? <AvatarImage src={m.avatarUrl} alt="" /> : null}
                        <AvatarFallback>{m.login.slice(0, 1).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      {m.login}
                    </span>
                  </TableCell>
                  <TableCell>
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
                  <TableCell>{m.layers.length ? m.layers.join(", ") : "-"}</TableCell>
                  <TableCell>{m.permission}</TableCell>
                  <TableCell>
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
