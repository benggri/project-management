import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/shared/ui";
import type { TraceRow } from "@/lib/pm/graph";

export function TraceTable({ rows }: { rows: TraceRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">FR/NFR 문서가 없습니다.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>요구사항</TableHead>
          <TableHead>승인</TableHead>
          <TableHead>상위 REQ</TableHead>
          <TableHead>Task</TableHead>
          <TableHead>TEST</TableHead>
          <TableHead>배포</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.requirement.path}>
            <TableCell>
              {r.requirement.id ?? r.requirement.path} {r.requirement.title}
            </TableCell>
            <TableCell>{r.approved ? "✅ 승인" : "⏳ 검토"}</TableCell>
            <TableCell>{r.req ? (r.req.id ?? r.req.path) : "-"}</TableCell>
            <TableCell>{r.tasks.total ? `${r.tasks.done}/${r.tasks.total}` : "-"}</TableCell>
            <TableCell>
              {r.tests.total ? `${r.tests.passed}/${r.tests.total}${r.tests.failed ? " ❌" : ""}` : "-"}
            </TableCell>
            <TableCell>
              {r.releases.length
                ? r.releases.map((rel, i) => (
                    <div key={`${rel.id}:${i}`}>
                      {rel.id}
                      {rel.tag ? ` (${rel.tag} ${rel.tagExists === null ? "?" : rel.tagExists ? "✔" : "✖"})` : ""}
                    </div>
                  ))
                : "-"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
