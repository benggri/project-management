"use client";

import { HelpTip } from "@/components/help/help-tip";
import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import type { Translator } from "@/i18n/translate";
import { msg } from "@/i18n/types";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MEMBER_LABEL } from "@/components/dashboard/status-labels";
import { DataGrid, type DataGridColumnDef } from "@/components/shared/data-grid/data-grid";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Badge,
  Button,
  buttonVariants,
  Checkbox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import { ROLES, type Role } from "@/lib/pm/members";
import type { EditorRow, MemberEdit } from "@/lib/pm/members-write";
import type { MembersEditorData } from "@/lib/write/members";
import type { WriteResult } from "@/lib/write/result";

export type GridRow = EditorRow & {
  origin: EditorRow | null;
  deleted: boolean;
  state?: MembersEditorData["rows"][number]["state"];
};

const lower = (s: string) => s.toLowerCase();
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((v) => b.includes(v));

export function toEdits(rows: GridRow[]): MemberEdit[] {
  const edits: MemberEdit[] = [];
  for (const r of rows) {
    if (r.origin === null) {
      if (!r.deleted) edits.push({ op: "add", login: r.login, roles: r.roles, layers: r.layers });
    } else if (r.deleted) {
      edits.push({ op: "remove", login: r.login });
    } else if (!sameSet(r.roles, r.origin.roles) || !sameSet(r.layers, r.origin.layers)) {
      edits.push({ op: "update", login: r.login, roles: r.roles, layers: r.layers });
    }
  }
  return edits;
}

export function setRole(r: GridRow, role: Role, on: boolean): GridRow {
  const roles = ROLES.filter((k) => (k === role ? on : r.roles.includes(k)));
  // developer를 꺼도 레이어는 그대로 둔다(데이터 보존).
  return { ...r, roles };
}

const initialRows = (data: MembersEditorData): GridRow[] =>
  data.rows.map((r) => ({
    login: r.login,
    roles: r.roles,
    unknownRoles: r.unknownRoles,
    layers: r.layers,
    state: r.state,
    origin: { login: r.login, roles: r.roles, unknownRoles: r.unknownRoles, layers: r.layers },
    deleted: false,
  }));

const toggle = <T,>(list: T[], v: T, on: boolean) => (on ? [...list.filter((x) => x !== v), v] : list.filter((x) => x !== v));

function rowBadge(r: GridRow, t: Translator["t"]): string | null {
  if (r.deleted) return t("forms.members.badgeDeleted");
  if (r.origin === null) return t("forms.members.badgeAdded");
  return toEdits([r]).length ? t("forms.members.badgeChanged") : null;
}

function makeColumns(
  layerChoices: string[],
  t: Translator["t"],
  update: (login: string, fn: (r: GridRow) => GridRow | null) => void,
) {
  const cols: DataGridColumnDef<GridRow>[] = [
    {
      id: "login",
      size: 220,
      meta: { label: t("forms.members.member") },
      header: t("forms.members.member"),
      enableSorting: false,
      accessorFn: (r) => r.login,
      cell: ({ row: { original: r } }) => {
        const badge = rowBadge(r, t);
        return (
          <span className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1.5">
              <span className={r.deleted ? "line-through" : undefined}>{r.login}</span>
              {badge ? <Badge variant="secondary">{badge}</Badge> : null}
            </span>
            {r.unknownRoles.length ? (
              <span className="text-xs text-muted-foreground">{t("forms.members.unknownRoles", { roles: r.unknownRoles.join(", ") })}</span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: "state",
      size: 130,
      meta: { label: t("forms.members.state") },
      header: t("forms.members.state"),
      enableSorting: false,
      accessorFn: (r) => r.state ?? "",
      cell: ({ row: { original: r } }) => {
        const s = r.origin && r.state ? MEMBER_LABEL[r.state] : null;
        return s ? (
          <StatusBadge tone={s.tone} icon={s.icon}>
            <MsgText msg={s.label} />
          </StatusBadge>
        ) : null;
      },
    },
    ...ROLES.map<DataGridColumnDef<GridRow>>((role) => ({
      id: `role-${role}`,
      size: 130,
      meta: { label: role },
      header: role,
      enableSorting: false,
      accessorFn: (r: GridRow) => r.roles.includes(role),
      cell: ({ row: { original: r } }: { row: { original: GridRow } }) => (
        <Checkbox
          aria-label={t("forms.members.roleAria", { login: r.login, role })}
          checked={r.roles.includes(role)}
          disabled={r.deleted}
          onCheckedChange={(v) =>
            update(r.login, (x) => setRole(x, role, v === true))
          }
        />
      ),
    })),
    ...layerChoices.map<DataGridColumnDef<GridRow>>((layer) => ({
      id: `layer-${layer}`,
      size: 100,
      meta: { label: t("forms.members.layerColumn", { layer }) },
      header: t("forms.members.layerColumn", { layer }),
      enableSorting: false,
      accessorFn: (r: GridRow) => r.layers.includes(layer),
      cell: ({ row: { original: r } }: { row: { original: GridRow } }) => (
        <Checkbox
          aria-label={t("forms.members.layerAria", { login: r.login, layer })}
          checked={r.layers.includes(layer)}
          disabled={r.deleted || !r.roles.includes("developer")}
          onCheckedChange={(v) => update(r.login, (x) => ({ ...x, layers: toggle(x.layers, layer, v === true) }))}
        />
      ),
    })),
    {
      id: "actions",
      size: 100,
      meta: { label: t("forms.members.actions") },
      header: t("forms.members.actions"),
      enableSorting: false,
      accessorFn: () => "",
      cell: ({ row: { original: r } }) =>
        r.deleted ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t("forms.members.undoAria", { login: r.login })}
            onClick={() => update(r.login, (x) => ({ ...x, deleted: false }))}
          >
            {t("forms.members.undo")}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t("forms.members.removeAria", { login: r.login })}
            onClick={() => update(r.login, (x) => (x.origin === null ? null : { ...x, deleted: true }))}
          >
            {t("forms.remove")}
          </Button>
        ),
    },
  ];
  return cols;
}

export function MembersEditor({
  owner,
  repo,
  data,
  action,
}: {
  owner: string;
  repo: string;
  data: MembersEditorData;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const { t } = useT();
  const router = useRouter();
  const [result, formAction, pending] = useActionState(action, null);
  const [rows, setRows] = useState<GridRow[]>(() => initialRows(data));
  const [loadedSha, setLoadedSha] = useState(data.baseBlobSha);
  const [hidden, setHidden] = useState<WriteResult | null>(null);
  const [pick, setPick] = useState("");
  // 서버 데이터가 새로 오면(성공 후 갱신·다시 불러오기) 표를 그 기준으로 다시 맞춘다. 충돌·실패 때는 props가 그대로라 표가 유지된다.
  if (loadedSha !== data.baseBlobSha) {
    setLoadedSha(data.baseBlobSha);
    setRows(initialRows(data));
  }

  const columns = useMemo(
    () =>
      makeColumns(data.layerChoices, t, (login, fn) =>
        setRows((prev) =>
          prev.flatMap((r) => {
            if (r.login !== login) return [r];
            const next = fn(r);
            return next ? [next] : [];
          }),
        ),
      ),
    [data.layerChoices, t],
  );

  const edits = toEdits(rows);
  const taken = new Set(rows.map((r) => lower(r.login)));
  const items = data.addable.filter((l) => !taken.has(lower(l))).map((l) => ({ value: l, label: l }));
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const addRow = () => {
    if (!pick) return;
    setRows((prev) => [
      ...prev,
      { login: pick, roles: [] as Role[], unknownRoles: [], layers: [], origin: null, deleted: false },
    ]);
    setPick("");
  };

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="baseBlobSha" value={data.baseBlobSha} />
      <input type="hidden" name="edits" value={JSON.stringify(edits)} />
      <DataGrid
        gridId="members-edit"
        label={t("forms.members.heading")}
        data={rows}
        columns={columns}
        getRowId={(r) => lower(r.login)}
        sorting={[]}
        onSortingChange={() => {}}
      />
      <div className="flex flex-wrap items-center gap-2">
        <label id="members-add-label" className="text-sm font-medium">
          {t("forms.members.addLabel")}
        </label>
        <Select items={items} value={pick} onValueChange={(v) => setPick(String(v ?? ""))} disabled={items.length === 0}>
          <SelectTrigger aria-labelledby="members-add-label" className="min-w-40">
            <SelectValue placeholder={t("forms.members.pick")} />
          </SelectTrigger>
          <SelectContent>
            {items.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" disabled={!pick} onClick={addRow}>
          {t("forms.add")}
        </Button>
      </div>
      <WriteResultView
        result={result === hidden ? null : result}
        onReload={() => {
          setHidden(result);
          router.refresh();
        }}
      />
      <div className="flex flex-wrap items-start gap-2">
        <DisabledReason decision={edits.length ? { allowed: true, via: "user" } : { allowed: false, reason: msg("pm.members.noChange") }}>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {t("forms.createPr")}
          </Button>
        </DisabledReason>
        <Link href={base} className={buttonVariants({ variant: "outline" })}>
          {t("forms.cancel")}
        </Link>
        <HelpTip tip="form-members" />
      </div>
    </form>
  );
}
