"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { Button, Input, buttonVariants } from "@/components/shared/ui";
import { nativeSelectClass } from "@/components/shared/field-styles";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import { docHref } from "@/lib/pm/detail";
import {
  NOT_ON_DIRECT_BRANCH_MESSAGE,
  type WriteResult,
} from "@/lib/write/result";
import type { LifecycleFormData, LifecycleMethod } from "@/lib/write/lifecycle";

const METHODS: { value: Exclude<LifecycleMethod, "restore">; label: string }[] =
  [
    { value: "new", label: "새 문서로 대체" },
    { value: "existing", label: "기존 문서로 대체" },
    { value: "retire", label: "폐기" },
  ];
const SUBMIT: Record<LifecycleMethod, [string, string]> = {
  new: ["대체하기", "대체 요청"],
  existing: ["대체하기", "대체 요청"],
  retire: ["폐기하기", "폐기 요청"],
  restore: ["되살리기", "되살리기 요청"],
};
const idClass = "font-mono text-[13px] font-medium tabular-nums";
const cardClass = "rounded-xl border bg-card p-4";

export function LifecycleForm({
  owner,
  repo,
  data,
  action,
}: {
  owner: string;
  repo: string;
  data: LifecycleFormData;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const [result, formAction, pending] = useActionState(action, null);
  const [method, setMethod] = useState<LifecycleMethod>(
    data.retired ? "restore" : "new",
  );
  // 액션 후 React가 비제어 필드를 초기화하므로, 실패해도 입력이 남도록 제어 값으로 둔다.
  const [title, setTitle] = useState(data.title);
  const [body, setBody] = useState(data.body);
  const [pickedTarget, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const back = docHref(owner, repo, data.path);
  const heading = (
    <h1 className="flex items-baseline gap-2 text-title font-semibold">
      <span className={idClass}>{data.id}</span>
      <span>{data.title}</span>
    </h1>
  );
  const cancel = (
    <Link
      href={back}
      aria-disabled={pending}
      className={`${buttonVariants({ variant: "outline" })} focus-visible:ring-2 ring-ring ring-offset-2 ring-offset-background`}
    >
      취소
    </Link>
  );

  if (data.lock || data.baseBlobSha === null) {
    return (
      <div className="flex max-w-3xl flex-col gap-4">
        {heading}
        <p className="text-sm text-muted-foreground">
          {data.lock ?? NOT_ON_DIRECT_BRANCH_MESSAGE}
        </p>
        <div>{cancel}</div>
      </div>
    );
  }

  const noCandidates = data.candidates.length === 0;
  const target = data.candidates.some((c) => c.path === pickedTarget)
    ? pickedTarget
    : "";
  const submitLabel = SUBMIT[method][data.reviewed ? 1 : 0];
  const blocked =
    pending || (method === "existing" && (noCandidates || target === ""));
  const submit = (
    <div className="flex flex-wrap items-center gap-3">
      <DisabledReason decision={data.decision}>
        <Button type="submit" disabled={blocked}>
          {submitLabel}
        </Button>
      </DisabledReason>
      {cancel}
      {data.reviewed && data.decision.allowed ? (
        <span className="text-sm text-muted-foreground">
          owner가 승인하면 반영됩니다
        </span>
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
      <form
        action={formAction}
        aria-busy={pending}
        className="flex max-w-3xl flex-col gap-4"
      >
        {hidden}
        {heading}
        <div className={`${cardClass} flex flex-col gap-1 text-sm`}>
          {data.supersededBy ? (
            <p>
              대체 문서:{" "}
              <Link
                href={docHref(owner, repo, data.supersededBy.path)}
                className="underline"
              >
                <span className={idClass}>{data.supersededBy.id}</span>{" "}
                {data.supersededBy.title}
              </Link>
            </p>
          ) : (
            <p>폐기된 문서입니다</p>
          )}
          <p className="text-muted-foreground">대체 문서는 그대로 남습니다</p>
        </div>
        <WriteResultView result={result} />
        {submit}
      </form>
    );
  }

  return (
    <form
      action={formAction}
      aria-busy={pending}
      className="flex max-w-3xl flex-col gap-4"
    >
      {hidden}
      {heading}
      <fieldset
        disabled={!data.decision.allowed}
        className="flex min-w-0 flex-col gap-4"
      >
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-2 text-sm font-medium">방법</legend>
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
              {m.label}
            </label>
          ))}
        </fieldset>
        {method === "new" ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="lifecycle-title" className="text-sm font-medium">
                제목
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
              label="본문"
            />
          </>
        ) : null}
        {method === "existing" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="lifecycle-target" className="text-sm font-medium">
              대체할 문서
            </label>
            <select
              id="lifecycle-target"
              name="target"
              required
              disabled={noCandidates || pending}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className={nativeSelectClass}
            >
              <option value="">선택하세요</option>
              {data.candidates.map((c) => (
                <option key={c.path} value={c.path}>
                  {c.id} {c.title}
                </option>
              ))}
            </select>
            {noCandidates ? (
              <p className="text-sm text-muted-foreground">
                고를 수 있는 같은 유형 문서가 없습니다
              </p>
            ) : null}
          </div>
        ) : null}
        {method === "retire" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="lifecycle-reason" className="text-sm font-medium">
              이유(선택)
            </label>
            <Input
              id="lifecycle-reason"
              name="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        ) : null}
        {data.referencing.length > 0 ? (
          <section
            aria-label="참조 문서"
            className={`${cardClass} flex flex-col gap-2`}
          >
            <p className="text-sm">
              이 문서를 가리키는 문서 {data.referencing.length}건 — 대체 후
              링크를 직접 고치세요
            </p>
            <ul className="flex flex-col gap-1 text-sm">
              {data.referencing.map((r) => (
                <li key={r.path}>
                  <Link
                    href={docHref(owner, repo, r.path)}
                    className="underline"
                  >
                    <span className={idClass}>{r.id}</span> {r.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </fieldset>
      <WriteResultView result={result} />
      {submit}
    </form>
  );
}
