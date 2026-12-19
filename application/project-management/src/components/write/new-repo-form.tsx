"use client";

import { useActionState, useState } from "react";
import { HelpTip } from "@/components/help/help-tip";
import { useT } from "@/i18n/client";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/shared/ui";
import { InstallLink } from "@/components/shared/install-link";
import { WriteResultView } from "@/components/write/write-result";
import type { Translator } from "@/i18n/translate";
import type { CreatableOwner } from "@/lib/vcs";
import type { WriteResult } from "@/lib/write/result";

function ownerLabel(o: CreatableOwner, t: Translator["t"]) {
  if (o.kind === "user") return t("forms.repo.mine", { login: o.login });
  return o.admin ? t("forms.repo.admin", { login: o.login }) : o.login;
}

export function NewRepoForm({
  owners,
  action,
  installUrl = null,
}: {
  owners: CreatableOwner[];
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
  // App 모드에서 설치 없는 계정을 후보에서 뺐을 때만 값이 있다.
  installUrl?: string | null;
}) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  // 액션 완료 후 React가 비제어 필드를 초기화하므로, 실패 시 입력이 남도록 제어 값으로 둔다.
  const [ownerLogin, setOwnerLogin] = useState(owners[0]?.login ?? "");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const items = owners.map((o) => ({ value: o.login, label: ownerLabel(o, t) }));
  const selected = owners.find((o) => o.login === ownerLogin);
  const warn = selected?.kind === "org" && !selected.admin;
  if (owners.length === 0 && installUrl) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("forms.repo.installFirst")} <InstallLink href={installUrl} />
      </p>
    );
  }
  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-4">
      <input type="hidden" name="owner" value={ownerLogin} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="repo-owner" className="text-sm font-medium">
          {t("forms.repo.owner")}
        </label>
        <Select items={items} value={ownerLogin} onValueChange={(v) => setOwnerLogin(String(v))}>
          <SelectTrigger id="repo-owner">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {warn ? <p className="text-sm text-muted-foreground">{t("forms.repo.orgWarning")}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="repo-name" className="text-sm font-medium">
          {t("forms.repo.name")}
        </label>
        <Input id="repo-name" name="name" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="repo-description" className="text-sm font-medium">
          {t("forms.repo.description")}
        </label>
        <Input
          id="repo-description"
          name="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t("forms.repo.visibility")}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="visibility"
            value="private"
            checked={visibility === "private"}
            onChange={() => setVisibility("private")}
          />
          {t("forms.repo.private")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="visibility"
            value="public"
            checked={visibility === "public"}
            onChange={() => setVisibility("public")}
          />
          {t("forms.repo.public")}
        </label>
      </fieldset>
      {installUrl ? (
        <p className="text-sm text-muted-foreground">
          {t("forms.repo.installFirst")} <InstallLink href={installUrl} />
        </p>
      ) : null}
      <WriteResultView result={result} />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {t("forms.repo.submit")}
        </Button>
        <HelpTip tip="form-repo-new" />
      </div>
    </form>
  );
}
