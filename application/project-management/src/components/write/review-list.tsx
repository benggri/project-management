"use client";

import { MsgText } from "@/i18n/msg-text";
import Link from "next/link";
import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import type { SortingState } from "@tanstack/react-table";
import { REVIEW_BADGE_LABEL } from "@/components/dashboard/status-labels";
import { LocalTime } from "@/components/dashboard/local-time";
import { DataGrid, type DataGridColumnDef } from "@/components/shared/data-grid/data-grid";
import { StateMessage } from "@/components/shared/state-message";
import { StatusBadge } from "@/components/shared/status-badge";
import type { ReviewRow } from "@/lib/write/review-rows";

const makeColumns = (base: string): DataGridColumnDef<ReviewRow>[] => [
  {
    id: "document",
    size: 320,
    meta: { label: "문서" },
    header: "문서",
    accessorFn: (r) => r.docId,
    sortDescFirst: false,
    cell: ({ row: { original: r } }) => (
      <Link href={`${base}/reviews/${encodeURIComponent(r.changeRequestId)}`} className="underline">
        <span className="font-mono text-[13px] font-medium tabular-nums">{r.docId}</span> {r.title}
      </Link>
    ),
  },
  {
    id: "kind",
    size: 90,
    meta: { label: "유형" },
    header: "유형",
    enableSorting: false,
    accessorFn: (r) => r.kind,
    cell: ({ row: { original: r } }) => r.kind,
  },
  {
    id: "status",
    size: 200,
    meta: { label: "상태" },
    header: "상태",
    enableSorting: false,
    accessorFn: (r) => r.badge,
    cell: ({ row: { original: r } }) => {
      const l = REVIEW_BADGE_LABEL[r.badge];
      return (
        <StatusBadge tone={l.tone} icon={l.icon}>
          <MsgText msg={l.label} />
        </StatusBadge>
      );
    },
  },
  {
    id: "labels",
    size: 160,
    meta: { label: "라벨" },
    header: "라벨",
    enableSorting: false,
    accessorFn: (r) => r.labels.join(", "),
    cell: ({ row: { original: r } }) => r.labels.join(", ") || "-",
  },
  {
    id: "author",
    size: 140,
    meta: { label: "작성자" },
    header: "작성자",
    enableSorting: false,
    accessorFn: (r) => r.author,
    cell: ({ row: { original: r } }) => r.author,
  },
  {
    id: "updated",
    size: 140,
    meta: { label: "마지막 갱신" },
    header: "마지막 갱신",
    enableSorting: false,
    accessorFn: (r) => r.updatedAt,
    cell: ({ row: { original: r } }) => <LocalTime iso={r.updatedAt} />,
  },
];

export function ReviewList({ owner, repo, rows }: { owner: string; repo: string; rows: ReviewRow[] }) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "document", desc: false }]);
  if (rows.length === 0) {
    return <StateMessage as="h2" icon={ClipboardCheck} title="검토 중인 문서가 없습니다" description="새 요청이 등록되면 여기에 표시됩니다." />;
  }
  return (
    <DataGrid
      gridId="reviews"
      label="검토 목록"
      data={rows}
      columns={makeColumns(`/repos/${owner}/${repo}`)}
      getRowId={(r) => r.changeRequestId}
      sorting={sorting}
      onSortingChange={setSorting}
    />
  );
}
