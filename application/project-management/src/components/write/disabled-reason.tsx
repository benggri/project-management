import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { MsgText } from "@/i18n/msg-text";
import type { Decision } from "@/lib/pm/permissions";

// inline: 표 셀처럼 좁은 곳용. 자식은 초점을 받을 수 있는 aria-disabled 요소가 되고 이유는 보조 기술에 설명으로 전달된다.
export function DisabledReason({ decision, inline = false, children }: { decision: Decision; inline?: boolean; children: ReactNode }) {
  const id = useId();
  if (decision.allowed) return <>{children}</>;
  // 여러 버튼이 하나의 이유를 공유할 수 있다
  const child = Children.map(children, (c) =>
    isValidElement(c)
      ? cloneElement(
          c as ReactElement<Record<string, unknown>>,
          inline
            ? { role: "link", "aria-disabled": true, "aria-describedby": id, tabIndex: 0 }
            : { disabled: true, "aria-describedby": id },
        )
      : c,
  );
  if (inline) {
    return (
      <>
        {child}
        <span id={id} className="sr-only">
          <MsgText msg={decision.reason} />
        </span>
      </>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">{child}</div>
      <p id={id} className="text-sm text-muted-foreground">
        <MsgText msg={decision.reason} />
      </p>
    </div>
  );
}
