"use client";

import Link from "next/link";
import { Alert, AlertDescription, Button } from "@/components/shared/ui";
import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import type { WriteResult } from "@/lib/write/result";

export function WriteResultView({ result, onReload }: Readonly<{ result: WriteResult | null; onReload?: () => void }>) {
  const { t } = useT();
  if (!result) return null;
  return (
    <Alert variant={result.ok ? "default" : "destructive"} role={result.ok ? "status" : "alert"}>
      <AlertDescription className="flex flex-col gap-2">
        <span>
          <MsgText msg={result.message} />
        </span>
        {!result.ok && result.code === "conflict" && onReload ? (
          <span>
            <Button type="button" variant="outline" size="sm" onClick={onReload}>
              {t("write.reload")}
            </Button>
          </span>
        ) : null}
        {result.links.length > 0 ? (
          <ul className="flex gap-3">
            {result.links.map((l) => (
              <li key={l.url}>
                {l.url.startsWith("/") ? (
                  <Link href={l.url} prefetch={false} className="underline">
                    <MsgText msg={l.label} />
                  </Link>
                ) : (
                  <a href={l.url} target="_blank" rel="noreferrer" className="underline">
                    <MsgText msg={l.label} /> ↗
                  </a>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
