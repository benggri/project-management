"use client";

import { useT } from "@/i18n/client";
import { msg } from "@/i18n/types";
import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import type { WriteResult } from "@/lib/write/result";
import type { SplitActionState } from "@/app/repos/[owner]/[repo]/requirements/[id]/split/actions";

const MAX_ITEMS = 20;
type Row = { key: number; kind: "FR" | "NFR"; title: string; body: string };
const KIND_ITEMS = [
  { value: "FR", label: "FR" },
  { value: "NFR", label: "NFR" },
];

export function SplitForm({
  owner,
  repo,
  reqId,
  action,
}: Readonly<{
  owner: string;
  repo: string;
  reqId: string;
  action: (prev: SplitActionState | null, form: FormData) => Promise<SplitActionState>;
}>) {
  const { t } = useT();
  const nextKey = useRef(1);
  const [rows, setRows] = useState<Row[]>([{ key: 0, kind: "FR", title: "", body: "" }]);
  // 성공한 항목은 목록에서 빼서 다시 제출해도 중복 생성되지 않게 한다.
  const [done, setDone] = useState<{ title: string; result: WriteResult }[]>([]);
  const [state, formAction, pending] = useActionState(async (prev: SplitActionState | null, form: FormData) => {
    const r = await action(prev, form);
    if ("results" in r) {
      const ok = new Set<number>();
      r.results.forEach((x, i) => x.result.ok && ok.add(i));
      setDone((d) => [...d, ...r.results.filter((_, i) => ok.has(i))]);
      setRows((cur) => {
        const left = cur.filter((_, i) => !ok.has(i));
        return left.length > 0 ? left : [{ key: nextKey.current++, kind: "FR", title: "", body: "" }];
      });
    }
    return r;
  }, null);

  const update = (key: number, patch: Partial<Row>) => setRows((cur) => cur.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const failed = state && "results" in state ? state.results.filter((r) => !r.result.ok) : [];
  const checkOn = t("forms.split.checkOn", { link: "{link}" }).split("{link}");
  const allDone = state !== null && "results" in state && failed.length === 0;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="reqId" value={reqId} />
      {allDone ? null : (
        <>
          {rows.map((row, i) => (
            <fieldset key={row.key} className="flex flex-col gap-3 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">{t("forms.split.item", { n: String(i + 1) })}</legend>
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">{t("forms.split.type")}</span>
                  <Select
                    items={KIND_ITEMS}
                    name="kind"
                    value={row.kind}
                    onValueChange={(v) => update(row.key, { kind: v === "NFR" ? "NFR" : "FR" })}
                  >
                    <SelectTrigger aria-label={t("forms.split.itemType", { n: String(i + 1) })}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KIND_ITEMS.map((k) => (
                        <SelectItem key={k.value} value={k.value}>
                          {k.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                  <label htmlFor={`split-title-${row.key}`} className="text-sm font-medium">
                    {t("forms.title")}
                  </label>
                  <Input
                    id={`split-title-${row.key}`}
                    name="title"
                    required
                    maxLength={100}
                    value={row.title}
                    onChange={(e) => update(row.key, { title: e.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={rows.length === 1 || pending}
                  onClick={() => setRows((cur) => cur.filter((r) => r.key !== row.key))}
                >
                  <Trash2 aria-hidden /> {t("forms.remove")}
                </Button>
              </div>
              <MarkdownEditor
                name="body"
                value={row.body}
                onChange={(body) => update(row.key, { body })}
                label={t("forms.body")}
              />
            </fieldset>
          ))}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={rows.length >= MAX_ITEMS || pending}
              onClick={() => setRows((cur) => [...cur, { key: nextKey.current++, kind: "FR", title: "", body: "" }])}
            >
              <Plus aria-hidden /> {t("forms.split.addItem")}
            </Button>
          </div>
        </>
      )}
      {state && "error" in state ? <WriteResultView result={state.error} /> : null}
      {done.length > 0 || failed.length > 0 ? (
        <ul aria-label={t("forms.split.results")} className="flex flex-col gap-2">
          {done.map((r) => (
            <li key={r.result.links[0]?.url ?? r.title}>
              <WriteResultView
                result={{ ...r.result, message: msg("write.titled", { title: r.title, message: r.result.message }) }}
              />
            </li>
          ))}
          {failed.map((r) => (
            <li key={`failed-${r.title}`}>
              <WriteResultView
                result={{ ...r.result, message: msg("write.titled", { title: r.title, message: r.result.message }) }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {allDone ? (
        <p className="text-sm">
          {checkOn[0]}
          <Link href={`/repos/${owner}/${repo}/reviews`} className="underline">
            {t("forms.split.reviewList")}
          </Link>
          {checkOn[1]}
        </p>
      ) : (
        <div>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {t("forms.createPr")}
          </Button>
        </div>
      )}
    </form>
  );
}
