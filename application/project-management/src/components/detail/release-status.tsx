"use client";

import { useActionState } from "react";
import { useT } from "@/i18n/client";
import { HelpTip } from "@/components/help/help-tip";
import { Button } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import type { DocEditData } from "@/lib/write/doc-edit";
import type { WriteResult } from "@/lib/write/result";

const BUTTONS = [
  { to: "released", from: "planned", label: "detail.edit.toReleased" },
  { to: "planned", from: "released", label: "detail.edit.toPlanned" },
] as const;

export function ReleaseStatus({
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
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}>) {
  const { t } = useT();
  const status = data.status!;
  const [result, formAction, pending] = useActionState(action, null);
  // 현재 상태에서 갈 수 있는 쪽만 보인다. 상태 값이 없거나 알 수 없으면 둘 다 보인다.
  const shown = BUTTONS.filter((b) => status.current !== b.to);
  return (
    <div className="flex items-start gap-6">
      <div className="flex flex-col gap-2">
        {shown.map((b) => {
          const optionDecision = status.options.find((o) => o.value === b.to)?.decision ?? {
            allowed: true as const,
            via: "user",
          };
          const decision = locked && data.lock ? { allowed: false as const, reason: data.lock } : optionDecision;
          const button = (
            <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
              {t(b.label)}
            </Button>
          );
          return (
            <form key={b.to} action={formAction} className="flex flex-col gap-1">
              <input type="hidden" name="owner" value={owner} />
              <input type="hidden" name="repo" value={repo} />
              <input type="hidden" name="path" value={data.path} />
              <input type="hidden" name="from" value={status.current ?? ""} />
              <input type="hidden" name="to" value={b.to} />
              <DisabledReason decision={decision}>{button}</DisabledReason>
            </form>
          );
        })}
        <WriteResultView result={result} />
      </div>
      <HelpTip tip="release-status" />
    </div>
  );
}
