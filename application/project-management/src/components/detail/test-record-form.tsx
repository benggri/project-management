"use client";

import { useActionState, useState } from "react";
import { useT } from "@/i18n/client";
import { HelpTip } from "@/components/help/help-tip";
import { Button, Input } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import type { Decision } from "@/lib/pm/permissions";
import type { WriteResult } from "@/lib/write/result";

export function TestRecordForm({
  owner,
  repo,
  path,
  decision,
  action,
}: Readonly<{
  owner: string;
  repo: string;
  path: string;
  decision: Decision;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}>) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  const [passed, setPassed] = useState("");
  const [memo, setMemo] = useState("");
  const off = !decision.allowed || pending;
  const submit = (
    <Button type="submit" size="sm" disabled={off} aria-busy={pending}>
      {t("detail.testRecord.submit")}
    </Button>
  );
  return (
    <section aria-labelledby="test-record-heading" className="flex flex-col gap-3 rounded-md border p-4">
      <div className="flex items-center gap-2">
        <h2 id="test-record-heading" className="text-section font-semibold">
          {t("detail.testRecord.heading")}
        </h2>
        <HelpTip tip="test-record" />
      </div>
      <form action={formAction} className="flex flex-col gap-3">
        <input type="hidden" name="owner" value={owner} />
        <input type="hidden" name="repo" value={repo} />
        <input type="hidden" name="path" value={path} />
        <fieldset className="flex gap-4" disabled={off}>
          <legend className="sr-only">{t("detail.testRecord.result")}</legend>
          {[
            ["pass", t("write.test.pass")],
            ["fail", t("write.test.fail")],
          ].map(([value, label]) => (
            <label key={value} className="flex items-center gap-1.5 text-sm">
              <input type="radio" name="result" value={value} checked={passed === value} onChange={() => setPassed(value)} />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="test-memo" className="text-sm font-medium">
            {t("detail.testRecord.memo")}
          </label>
          <Input id="test-memo" name="memo" disabled={off} value={memo} onChange={(e) => setMemo(e.target.value)} />
        </div>
        <WriteResultView result={result} />
        <div>{decision.allowed ? submit : <DisabledReason decision={decision}>{submit}</DisabledReason>}</div>
      </form>
    </section>
  );
}
