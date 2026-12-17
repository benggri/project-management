import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import type { Decision } from "@/lib/pm/permissions";

export function DisabledReason({ decision, children }: { decision: Decision; children: ReactNode }) {
  const id = useId();
  if (decision.allowed) return <>{children}</>;
  // 여러 버튼이 하나의 이유를 공유할 수 있다
  const child = Children.map(children, (c) =>
    isValidElement(c) ? cloneElement(c as ReactElement<Record<string, unknown>>, { disabled: true, "aria-describedby": id }) : c,
  );
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">{child}</div>
      <p id={id} className="text-sm text-muted-foreground">
        {decision.reason}
      </p>
    </div>
  );
}
