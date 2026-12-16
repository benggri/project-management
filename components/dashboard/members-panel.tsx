import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui";
import type { MemberState, ReconciledMember } from "@/lib/pm/members";

const STATE: Record<MemberState, { label: string; variant: "default" | "secondary" | "destructive" }> = {
  active: { label: "active", variant: "default" },
  "no-access": { label: "접근 불가", variant: "destructive" },
  "role-required": { label: "역할 지정 필요", variant: "secondary" },
};

export function MembersPanel({ members }: { members: ReconciledMember[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">멤버</h2>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>login</TableHead>
            <TableHead>역할</TableHead>
            <TableHead>권한</TableHead>
            <TableHead>상태</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((m) => (
            <TableRow key={m.login}>
              <TableCell>{m.login}</TableCell>
              <TableCell>{m.roles.join(", ")}</TableCell>
              <TableCell>{m.permission}</TableCell>
              <TableCell>
                <Badge variant={STATE[m.state].variant}>{STATE[m.state].label}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
