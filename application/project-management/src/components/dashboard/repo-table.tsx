"use client";

import { scrollShadowClass } from "@/components/shared/field-styles";
import { Globe, Lock, SearchX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { StateMessage } from "@/components/shared/state-message";
import {
  Badge,
  Button,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui";
import type { RepoSummary } from "@/lib/vcs";

export function RepoTable({ repos }: { repos: RepoSummary[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? repos.filter((r) => r.fullName.toLowerCase().includes(q)) : repos;

  if (repos.length === 0) {
    return (
      <StateMessage
        icon={SearchX}
        title="접근 가능한 저장소가 없습니다"
        description="로그인한 계정으로 접근할 수 있는 저장소가 없습니다."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          aria-label="저장소 검색"
          placeholder="저장소 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full sm:w-64"
        />
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {q ? `${repos.length}건 중 ${shown.length}건` : `${repos.length}개`}
        </span>
      </div>
      {shown.length === 0 ? (
        <StateMessage
          icon={SearchX}
          title="검색 결과가 없습니다"
          description="다른 검색어를 입력해 보세요."
          action={
            <Button variant="outline" onClick={() => setQuery("")}>
              검색 초기화
            </Button>
          }
        />
      ) : (
        <Table containerClassName={scrollShadowClass}>
          <TableHeader>
            <TableRow>
              <TableHead>저장소</TableHead>
              <TableHead>공개 여부</TableHead>
              <TableHead>권한</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => (
              <TableRow key={r.fullName}>
                <TableCell className="py-2.5">
                  <Link
                    href={`/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`}
                    className="font-semibold underline-offset-4 hover:underline"
                  >
                    {r.fullName}
                  </Link>
                </TableCell>
                <TableCell className="py-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    {r.private ? <Lock className="size-4" aria-hidden /> : <Globe className="size-4" aria-hidden />}
                    {r.private ? "비공개" : "공개"}
                  </span>
                </TableCell>
                <TableCell className="py-2.5">
                  <Badge variant="secondary">{r.permission}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
