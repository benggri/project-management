"use client";

import { useActionState, useState } from "react";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/shared/ui";
import { InstallLink } from "@/components/shared/install-link";
import { WriteResultView } from "@/components/write/write-result";
import type { CreatableOwner } from "@/lib/vcs";
import type { WriteResult } from "@/lib/write/result";

function ownerLabel(o: CreatableOwner) {
  if (o.kind === "user") return `${o.login} (내 계정)`;
  return o.admin ? `${o.login} (admin)` : o.login;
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
  const [result, formAction, pending] = useActionState(action, null);
  // 액션 완료 후 React가 비제어 필드를 초기화하므로, 실패 시 입력이 남도록 제어 값으로 둔다.
  const [ownerLogin, setOwnerLogin] = useState(owners[0]?.login ?? "");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const items = owners.map((o) => ({ value: o.login, label: ownerLabel(o) }));
  const selected = owners.find((o) => o.login === ownerLogin);
  const warn = selected?.kind === "org" && !selected.admin;
  if (owners.length === 0 && installUrl) {
    return (
      <p className="text-sm text-muted-foreground">
        다른 계정·조직에 만들려면 먼저 그곳에 App을 설치하세요. <InstallLink href={installUrl} />
      </p>
    );
  }
  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-4">
      <input type="hidden" name="owner" value={ownerLogin} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="repo-owner" className="text-sm font-medium">
          소유자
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
        {warn ? <p className="text-sm text-muted-foreground">조직 설정에 따라 생성이 거부될 수 있음</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="repo-name" className="text-sm font-medium">
          이름
        </label>
        <Input id="repo-name" name="name" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="repo-description" className="text-sm font-medium">
          설명
        </label>
        <Input
          id="repo-description"
          name="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">공개 범위</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="visibility"
            value="private"
            checked={visibility === "private"}
            onChange={() => setVisibility("private")}
          />
          비공개
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="visibility"
            value="public"
            checked={visibility === "public"}
            onChange={() => setVisibility("public")}
          />
          공개
        </label>
      </fieldset>
      {installUrl ? (
        <p className="text-sm text-muted-foreground">
          다른 계정·조직에 만들려면 먼저 그곳에 App을 설치하세요. <InstallLink href={installUrl} />
        </p>
      ) : null}
      <WriteResultView result={result} />
      <div>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          저장소 만들기
        </Button>
      </div>
    </form>
  );
}
