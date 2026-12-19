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
import { useT } from "@/i18n/client";
import type { RepoSummary } from "@/lib/vcs";

export function RepoTable({ repos }: Readonly<{ repos: RepoSummary[] }>) {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? repos.filter((r) => r.fullName.toLowerCase().includes(q)) : repos;

  if (repos.length === 0) {
    return (
      <StateMessage
        icon={SearchX}
        title={t("shell.repos.emptyTitle")}
        description={t("shell.repos.emptyDescription")}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          aria-label={t("shell.repos.search")}
          placeholder={t("shell.repos.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full sm:w-64"
        />
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {q
            ? t("shell.repos.filteredCount", { total: repos.length, count: shown.length })
            : t("shell.repos.totalCount", { count: repos.length })}
        </span>
      </div>
      {shown.length === 0 ? (
        <StateMessage
          icon={SearchX}
          title={t("shell.repos.noResultTitle")}
          description={t("shell.repos.noResultDescription")}
          action={
            <Button variant="outline" onClick={() => setQuery("")}>
              {t("shell.repos.resetSearch")}
            </Button>
          }
        />
      ) : (
        <Table containerClassName={scrollShadowClass}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("shell.repos.colRepo")}</TableHead>
              <TableHead>{t("shell.repos.colVisibility")}</TableHead>
              <TableHead>{t("shell.repos.colPermission")}</TableHead>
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
                    {r.private ? t("shell.repos.private") : t("shell.repos.public")}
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
