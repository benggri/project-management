import { ChevronRight } from "lucide-react";
import { Fragment } from "react";
import type { Summary } from "@/lib/pm/graph";

export function PipelineCards({ summary: s }: { summary: Summary }) {
  const cards = [
    {
      label: "REQ",
      value: `${s.req}`,
      note: ["상위 요구", ...(s.reqDraft > 0 ? [`검토 중 ${s.reqDraft}`] : []), ...(s.reqRejected > 0 ? [`반려 ${s.reqRejected}`] : [])].join(" · "),
    },
    { label: "요구사항", value: `FR ${s.fr} · NFR ${s.nfr}`, note: "기능·비기능" },
    { label: "승인", value: `${s.approved}/${s.fr + s.nfr}`, note: "승인된 요구사항" },
    { label: "Task", value: `${s.tasks}`, note: "작업 문서" },
    { label: "테스트", value: s.testsTotal === 0 ? "해당 없음" : `${s.testsPassed}/${s.testsTotal} 통과`, note: "테스트 결과" },
    { label: "배포", value: `${s.released}`, note: "released 상태 RELEASE" },
  ];
  return (
    <ol aria-label="진행 단계" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {cards.map((c, i) => (
        <Fragment key={c.label}>
          <li className="relative flex flex-col gap-1 rounded-lg border bg-card p-3">
            <span className="text-xs text-muted-foreground">{c.label}</span>
            <span className="text-lg font-semibold tabular-nums">{c.value}</span>
            <span className="text-xs text-muted-foreground">{c.note}</span>
            {i < cards.length - 1 ? (
              <ChevronRight
                aria-hidden
                className="absolute top-1/2 -right-3 hidden size-4 -translate-y-1/2 bg-background text-muted-foreground lg:block"
              />
            ) : null}
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
