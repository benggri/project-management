import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import type { Decision } from "@/lib/pm/permissions";

export function DisabledReason({ decision, children }: { decision: Decision; children: ReactNode }) {
  const id = useId();
  if (decision.allowed) return <>{children}</>;
  const child = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, { disabled: true, "aria-describedby": id })
    : children;
  return (
    <div className="flex flex-col gap-1">
      {child}
      <p id={id} className="text-sm text-muted-foreground">
        {decision.reason}
      </p>
    </div>
  );
}
