import Link from "next/link";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/shared/ui";
import { withVcs } from "@/lib/with-vcs";

export async function RepoList() {
  const repos = await withVcs((vcs) => vcs.listRepositories());
  if (repos.length === 0) return <p className="text-sm text-muted-foreground">접근 가능한 저장소가 없습니다.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>저장소</TableHead>
          <TableHead>공개 여부</TableHead>
          <TableHead>권한</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {repos.map((r) => (
          <TableRow key={r.fullName}>
            <TableCell>
              <Link
                href={`/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {r.fullName}
              </Link>
            </TableCell>
            <TableCell>{r.private ? <Badge variant="secondary">비공개</Badge> : null}</TableCell>
            <TableCell>{r.permission}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
