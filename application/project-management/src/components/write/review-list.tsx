"use client";

import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import type { Translator } from "@/i18n/translate";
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

const makeColumns = (base: string, t: Translator["t"]): DataGridColumnDef<ReviewRow>[] => [
  {
    id: "document",
    size: 320,
    meta: { label: t("review.list.document") },
    header: t("review.list.document"),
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
    meta: { label: t("review.list.kind") },
    header: t("review.list.kind"),
    enableSorting: false,
    accessorFn: (r) => r.kind,
    cell: ({ row: { original: r } }) => r.kind,
  },
  {
    id: "status",
    size: 200,
    meta: { label: t("review.list.status") },
    header: t("review.list.status"),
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
    meta: { label: t("review.list.labels") },
    header: t("review.list.labels"),
    enableSorting: false,
    accessorFn: (r) => r.labels.join(", "),
    cell: ({ row: { original: r } }) => r.labels.join(", ") || "-",
  },
  {
    id: "author",
    size: 140,
    meta: { label: t("review.list.author") },
    header: t("review.list.author"),
    enableSorting: false,
    accessorFn: (r) => r.author,
    cell: ({ row: { original: r } }) => r.author,
  },
  {
    id: "updated",
    size: 140,
    meta: { label: t("review.list.updated") },
    header: t("review.list.updated"),
    enableSorting: false,
    accessorFn: (r) => r.updatedAt,
    cell: ({ row: { original: r } }) => <LocalTime iso={r.updatedAt} />,
  },
];

export function ReviewList({ owner, repo, rows }: Readonly<{ owner: string; repo: string; rows: ReviewRow[] }>) {
  const { t } = useT();
  const [sorting, setSorting] = useState<SortingState>([{ id: "document", desc: false }]);
  if (rows.length === 0) {
    return (
      <StateMessage
        as="h2"
        icon={ClipboardCheck}
        title={t("review.list.emptyTitle")}
        description={t("review.list.emptyDescription")}
      />
    );
  }
  return (
    <DataGrid
      gridId="reviews"
      label={t("review.list.label")}
      data={rows}
      columns={makeColumns(`/repos/${owner}/${repo}`, t)}
      getRowId={(r) => r.changeRequestId}
      sorting={sorting}
      onSortingChange={setSorting}
    />
  );
}
