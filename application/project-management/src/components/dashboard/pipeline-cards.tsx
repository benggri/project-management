import type { Summary } from "@/lib/pm/graph";
import { cn } from "@/lib/utils";

export function hasProgress(value: string): boolean {
  return /[1-9]/.test(value.replace(/\/\s*\d+/g, ""));
}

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
    { label: "테스트", filled: s.testsTotal > 0, value: s.testsTotal === 0 ? "해당 없음" : `${s.testsPassed}/${s.testsTotal} 통과`, note: "테스트 결과" },
    { label: "배포", value: `${s.released}`, note: "released 상태 RELEASE" },
  ];
  return (
    <ol
      aria-label="진행 단계"
      className="relative grid auto-cols-[7rem] grid-flow-col gap-0 overflow-x-auto sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-[repeat(6,minmax(7rem,1fr))]"
    >
      {cards.map((c, i) => (
        <li key={c.label} className="relative flex min-w-28 flex-col gap-1 pt-6 pr-3">
          <span
            aria-hidden
            className={cn("absolute top-1.5 left-0 size-2.5 rounded-full border-2 border-primary", ("filled" in c ? c.filled : hasProgress(c.value)) && "bg-primary")}
          />
          {i < cards.length - 1 ? <span aria-hidden className="absolute top-2.5 right-0 left-3 h-0.5 bg-border" /> : null}
          <span className="text-xs text-muted-foreground">{c.label}</span>
          <span className="text-xl font-semibold tabular-nums">{c.value}</span>
          <span className="text-xs text-muted-foreground">{c.note}</span>
        </li>
      ))}
    </ol>
  );
}
