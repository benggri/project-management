"use client";

import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import type { Msg } from "@/i18n/types";
import { useActionState, useState } from "react";
import { LAYER_LABEL, statusLabel } from "@/components/dashboard/status-labels";
import { HelpTip } from "@/components/help/help-tip";
import { nativeSelectClass } from "@/components/shared/field-styles";
import { Button } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { ReleaseStatus } from "@/components/detail/release-status";
import { DocEditForm } from "@/components/write/doc-edit-form";
import { WriteResultView } from "@/components/write/write-result";
import type { Decision } from "@/lib/pm/permissions";
import { LAYERS } from "@/lib/pm/members-write";
import type { DocEditData } from "@/lib/write/doc-edit";
import { NOT_ON_DIRECT_BRANCH_MESSAGE, type WriteResult } from "@/lib/write/result";

type Action = (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;

const optionLabel = (value: string): Msg | string => statusLabel(value)?.label ?? value;

function Hidden({ owner, repo, path }: Readonly<{ owner: string; repo: string; path: string }>) {
  return (
    <>
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="path" value={path} />
    </>
  );
}

function StatusForm({
  owner,
  repo,
  data,
  locked,
  action,
}: Readonly<{
  owner: string;
  repo: string;
  data: DocEditData;
  locked: boolean;
  action: Action;
}>) {
  const { t } = useT();
  const status = data.status!;
  const [result, formAction, pending] = useActionState(action, null);
  const [to, setTo] = useState(status.current ?? "");
  const selected = status.options.find((o) => o.value === to);
  const blocked = locked || !selected?.decision.allowed;
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <Hidden owner={owner} repo={repo} path={data.path} />
      <input type="hidden" name="from" value={status.current ?? ""} />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="edit-status" className="text-sm font-medium">
          {t("detail.edit.status")}
        </label>
        <select
          id="edit-status"
          name="to"
          className={nativeSelectClass}
          value={to}
          disabled={locked || pending}
          onChange={(e) => setTo(e.target.value)}
        >
          {status.current === null ? (
            <option value="" disabled>
              {t("status.none")}
            </option>
          ) : null}
          {status.options.map((o) => (
            <option key={o.value} value={o.value} disabled={!o.decision.allowed && o.value !== status.current}>
              <MsgText msg={optionLabel(o.value)} />
            </option>
          ))}
        </select>
        <Button type="submit" size="sm" disabled={blocked || pending} aria-busy={pending}>
          {t("detail.edit.saveStatus")}
        </Button>
      </div>
      {status.options.some((o) => !o.decision.allowed && o.value !== status.current) ? (
        <ul aria-label={t("detail.edit.limits")} className="text-xs text-muted-foreground">
          {status.options
            .filter((o) => !o.decision.allowed && o.value !== status.current)
            .map((o) => (
              <li key={o.value}>
                <MsgText msg={optionLabel(o.value)} />: {o.decision.allowed ? "" : <MsgText msg={o.decision.reason} />}
              </li>
            ))}
        </ul>
      ) : null}
      <WriteResultView result={result} />
    </form>
  );
}

function AssignmentForm({
  owner,
  repo,
  data,
  locked,
  action,
}: Readonly<{
  owner: string;
  repo: string;
  data: DocEditData;
  locked: boolean;
  action: Action;
}>) {
  const { t } = useT();
  const a = data.assignment!;
  const [result, formAction, pending] = useActionState(action, null);
  const [layer, setLayer] = useState(a.layer ?? "");
  const [assignee, setAssignee] = useState(a.assignee ?? "");
  const pool = a.candidates[layer] ?? a.candidates[""] ?? [];
  const options = assignee && !pool.includes(assignee) && assignee === a.assignee ? [...pool, assignee] : pool;
  const unchanged = layer === (a.layer ?? "") && assignee === (a.assignee ?? "");
  const disabled = locked || !a.decision.allowed;
  const submit = (
    <Button type="submit" size="sm" disabled={disabled || unchanged || pending} aria-busy={pending}>
      {t("detail.edit.saveAssignment")}
    </Button>
  );
  const layers: readonly string[] = a.layer && !LAYERS.includes(a.layer as never) ? [...LAYERS, a.layer] : LAYERS;
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <Hidden owner={owner} repo={repo} path={data.path} />
      <input type="hidden" name="fromAssignee" value={a.assignee ?? ""} />
      <input type="hidden" name="fromLayer" value={a.layer ?? ""} />
      {a.layers ? null : <input type="hidden" name="toLayer" value={a.layer ?? ""} />}
      <div className="flex flex-wrap items-center gap-2">
        {a.layers ? (
          <>
            <label htmlFor="edit-layer" className="text-sm font-medium">
              {t("forms.layer")}
            </label>
            <select
              id="edit-layer"
              name="toLayer"
              className={nativeSelectClass}
              value={layer}
              disabled={disabled || pending}
              onChange={(e) => {
                const next = e.target.value;
                setLayer(next);
                if (assignee && !(a.candidates[next] ?? []).includes(assignee)) setAssignee("");
              }}
            >
              <option value="">{t("forms.noLayer")}</option>
              {layers.map((l) => (
                <option key={l} value={l}>
                  <MsgText msg={LAYER_LABEL[l] ?? l} />
                </option>
              ))}
            </select>
          </>
        ) : null}
        <label htmlFor="edit-assignee" className="text-sm font-medium">
          {t("forms.assignee")}
        </label>
        <select
          id="edit-assignee"
          name="toAssignee"
          className={nativeSelectClass}
          value={assignee}
          disabled={disabled || pending}
          onChange={(e) => setAssignee(e.target.value)}
        >
          <option value="">{t("forms.noAssignee")}</option>
          {options.map((login) => (
            <option key={login} value={login}>
              {login}
            </option>
          ))}
        </select>
        {!locked && !a.decision.allowed ? <DisabledReason decision={a.decision}>{submit}</DisabledReason> : submit}
      </div>
      <WriteResultView result={result} />
    </form>
  );
}

function refusalReason(data: DocEditData): Decision {
  return (
    data.status?.options.find((o) => !o.decision.allowed && o.value !== data.status?.current)?.decision ??
    data.assignment?.decision ??
    data.edit.decision
  );
}

function TitleBodyEdit({
  owner,
  repo,
  data,
  locked,
  action,
}: Readonly<{ owner: string; repo: string; data: DocEditData; locked: boolean; action: Action }>) {
  const { t } = useT();
  const label = t("detail.edit.titleAndBody");
  if (locked) {
    return (
      <Button type="button" variant="outline" size="sm" disabled>
        {label}
      </Button>
    );
  }
  if (!data.edit.decision.allowed || data.edit.baseBlobSha === null) {
    return (
      <DisabledReason
        decision={
          data.edit.decision.allowed ? { allowed: false, reason: NOT_ON_DIRECT_BRANCH_MESSAGE } : data.edit.decision
        }
      >
        <Button type="button" variant="outline" size="sm">
          {label}
        </Button>
      </DisabledReason>
    );
  }
  return (
    <DocEditForm
      owner={owner}
      repo={repo}
      path={data.path}
      baseBlobSha={data.edit.baseBlobSha}
      initialTitle={data.edit.title}
      initialBody={data.edit.body}
      openLabel={label}
      action={action}
    />
  );
}

export function DocEditPanel({
  owner,
  repo,
  data,
  statusAction,
  assignmentAction,
  editAction,
}: Readonly<{
  owner: string;
  repo: string;
  data: DocEditData;
  statusAction: Action;
  assignmentAction: Action;
  editAction: Action;
}>) {
  const { t } = useT();
  const locked = data.lock !== null;
  const statusOpen = data.type !== "release" && (data.status?.options.some((o) => o.decision.allowed) ?? false);
  const nothing = !locked && !statusOpen && !data.assignment?.decision.allowed && !data.edit.decision.allowed;
  if (nothing) {
    const reason = refusalReason(data);
    return reason.allowed ? null : (
      <p className="text-sm text-muted-foreground">
        <MsgText msg={reason.reason} />
      </p>
    );
  }
  return (
    <section aria-labelledby="doc-edit-heading" className="flex flex-col gap-3 rounded-md border p-4">
      <div className="flex items-center gap-2">
        <h2 id="doc-edit-heading" className="text-section font-semibold">
          {t("detail.edit.heading")}
        </h2>
        <HelpTip tip="doc-edit" />
      </div>
      {data.lock ? (
        <p className="text-sm text-muted-foreground">
          <MsgText msg={data.lock} />
        </p>
      ) : null}
      {data.status && data.type === "release" ? (
        <ReleaseStatus owner={owner} repo={repo} data={data} locked={locked} action={statusAction} />
      ) : null}
      {data.status && data.type !== "release" ? (
        <StatusForm owner={owner} repo={repo} data={data} locked={locked} action={statusAction} />
      ) : null}
      {data.assignment ? <AssignmentForm owner={owner} repo={repo} data={data} locked={locked} action={assignmentAction} /> : null}
      <TitleBodyEdit owner={owner} repo={repo} data={data} locked={locked} action={editAction} />
    </section>
  );
}
