"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { Button, Input, buttonVariants } from "@/components/shared/ui";
import { nativeSelectClass } from "@/components/shared/field-styles";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import { docHref } from "@/lib/pm/detail";
import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import type { MessageKey } from "@/i18n/types";
import { NOT_ON_DIRECT_BRANCH_MESSAGE, type WriteResult } from "@/lib/write/result";
import type { LifecycleFormData, LifecycleMethod } from "@/lib/write/lifecycle";

const METHODS: { value: Exclude<LifecycleMethod, "restore">; label: MessageKey }[] = [
  { value: "new", label: "forms.lifecycle.methodNew" },
  { value: "existing", label: "forms.lifecycle.methodExisting" },
  { value: "retire", label: "forms.lifecycle.methodRetire" },
];
const SUBMIT: Record<LifecycleMethod, [MessageKey, MessageKey]> = {
  new: ["forms.lifecycle.replace", "forms.lifecycle.replaceRequest"],
  existing: ["forms.lifecycle.replace", "forms.lifecycle.replaceRequest"],
  retire: ["forms.lifecycle.retire", "forms.lifecycle.retireRequest"],
  restore: ["forms.lifecycle.restore", "forms.lifecycle.restoreRequest"],
};
const idClass = "font-mono text-[13px] font-medium tabular-nums";
const focusRing = "focus-visible:ring-2 ring-ring ring-offset-2 ring-offset-background";
const cardClass = "rounded-xl border bg-card p-4";

function RetiredNote({
  owner,
  repo,
  supersededBy,
}: Readonly<{ owner: string; repo: string; supersededBy: LifecycleFormData["supersededBy"] }>) {
  const { t } = useT();
  return (
    <div className={`${cardClass} flex flex-col gap-1 text-sm`}>
      {supersededBy ? (
        <>
          <p>
            {t("forms.lifecycle.supersededBy")}{" "}
            <Link href={docHref(owner, repo, supersededBy.path)} className="underline">
              <span className={idClass}>{supersededBy.id}</span> {supersededBy.title}
            </Link>
          </p>
          <p className="text-muted-foreground">{t("forms.lifecycle.replacementStays")}</p>
        </>
      ) : (
        <p>{t("forms.lifecycle.retired")}</p>
      )}
    </div>
  );
}

function ReferencingList({
  owner,
  repo,
  referencing,
}: Readonly<{ owner: string; repo: string; referencing: LifecycleFormData["referencing"] }>) {
  const { t } = useT();
  if (referencing.length === 0) return null;
  return (
    <section aria-label={t("forms.lifecycle.referencing")} className={`${cardClass} flex flex-col gap-2`}>
      <p className="text-sm">{t("forms.lifecycle.referencingNote", { count: referencing.length })}</p>
      <ul className="flex flex-col gap-1 text-sm">
        {referencing.map((r) => (
          <li key={r.path}>
            <Link href={docHref(owner, repo, r.path)} className="underline">
              <span className={idClass}>{r.id}</span> {r.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LifecycleForm({
  owner,
  repo,
  data,
  action,
}: Readonly<{
  owner: string;
  repo: string;
  data: LifecycleFormData;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}>) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  const [method, setMethod] = useState<LifecycleMethod>(data.retired ? "restore" : "new");
  // 액션 후 React가 비제어 필드를 초기화하므로, 실패해도 입력이 남도록 제어 값으로 둔다.
  const [title, setTitle] = useState(data.title);
  const [body, setBody] = useState(data.body);
  const [pickedTarget, setPickedTarget] = useState("");
  const [reason, setReason] = useState("");
  const back = docHref(owner, repo, data.path);
  const heading = (
    <div className="flex items-center gap-2">
      <h1 className="flex items-baseline gap-2 text-title font-semibold">
        <span className={idClass}>{data.id}</span>
        <span>{data.title}</span>
      </h1>
      <PageHelp section="screen-lifecycle" page={t("forms.lifecycle.page")} />
      <span className="ml-6 inline-flex">
        <HelpTip tip="form-lifecycle" />
      </span>
    </div>
  );
  const cancel = (
    <Link
      href={back}
      aria-disabled={pending}
      className={`${buttonVariants({ variant: "outline" })} ${focusRing}`}
    >
      {t("forms.cancel")}
    </Link>
  );

  if (data.lock || data.baseBlobSha === null) {
    return (
      <div className="flex max-w-3xl flex-col gap-4">
        {heading}
        <p className="text-sm text-muted-foreground">
          <MsgText msg={data.lock ?? NOT_ON_DIRECT_BRANCH_MESSAGE} />
        </p>
        <div>{cancel}</div>
      </div>
    );
  }

  const noCandidates = data.candidates.length === 0;
  const target = data.candidates.some((c) => c.path === pickedTarget) ? pickedTarget : "";
  const submitLabel = t(SUBMIT[method][data.reviewed ? 1 : 0]);
  const blocked = pending || (method === "existing" && (noCandidates || target === ""));
  const submit = (
    <div className="flex flex-wrap items-center gap-3">
      <DisabledReason decision={data.decision}>
        <Button type="submit" disabled={blocked}>
          {submitLabel}
        </Button>
      </DisabledReason>
      {cancel}
      {data.reviewed && data.decision.allowed ? (
        <span className="text-sm text-muted-foreground">{t("forms.lifecycle.ownerApproves")}</span>
      ) : null}
    </div>
  );

  const hidden = (
    <>
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="path" value={data.path} />
      <input type="hidden" name="baseBlobSha" value={data.baseBlobSha} />
      <input type="hidden" name="method" value={method} />
    </>
  );

  if (data.retired) {
    return (
      <form action={formAction} aria-busy={pending} className="flex max-w-3xl flex-col gap-4">
        {hidden}
        {heading}
        <RetiredNote owner={owner} repo={repo} supersededBy={data.supersededBy} />
        <WriteResultView result={result} />
        {submit}
      </form>
    );
  }

  return (
    <form action={formAction} aria-busy={pending} className="flex max-w-3xl flex-col gap-4">
      {hidden}
      {heading}
      <fieldset disabled={!data.decision.allowed} className="flex min-w-0 flex-col gap-4">
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-2 text-sm font-medium">{t("forms.lifecycle.method")}</legend>
          {METHODS.map((m) => (
            <label key={m.value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="methodChoice"
                value={m.value}
                checked={method === m.value}
                disabled={pending}
                onChange={() => setMethod(m.value)}
                className="focus-visible:ring-2 ring-ring ring-offset-2 ring-offset-background"
              />
              {t(m.label)}
            </label>
          ))}
        </fieldset>
        {method === "new" ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="lifecycle-title" className="text-sm font-medium">
                {t("forms.title")}
              </label>
              <Input
                id="lifecycle-title"
                name="title"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <MarkdownEditor
              name="body"
              value={body}
              onChange={setBody}
              initialValue={data.body}
              label={t("forms.body")}
            />
          </>
        ) : null}
        {method === "existing" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="lifecycle-target" className="text-sm font-medium">
              {t("forms.lifecycle.target")}
            </label>
            <select
              id="lifecycle-target"
              name="target"
              required
              disabled={noCandidates || pending}
              value={target}
              onChange={(e) => setPickedTarget(e.target.value)}
              className={nativeSelectClass}
            >
              <option value="">{t("forms.choose")}</option>
              {data.candidates.map((c) => (
                <option key={c.path} value={c.path}>
                  {c.id} {c.title}
                </option>
              ))}
            </select>
            {noCandidates ? (
              <p className="text-sm text-muted-foreground">{t("forms.lifecycle.noCandidates")}</p>
            ) : null}
          </div>
        ) : null}
        {method === "retire" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="lifecycle-reason" className="text-sm font-medium">
              {t("forms.lifecycle.reason")}
            </label>
            <Input id="lifecycle-reason" name="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        ) : null}
        <ReferencingList owner={owner} repo={repo} referencing={data.referencing} />
      </fieldset>
      <WriteResultView result={result} />
      {submit}
    </form>
  );
}
