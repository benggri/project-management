import type { Summary } from "@/lib/pm/graph";

export function SummaryBar({ summary: s }: { summary: Summary }) {
  return (
    <p className="rounded-md border bg-muted px-4 py-2 text-sm font-medium">
      REQ {s.req} → FR {s.fr} / NFR {s.nfr} → 승인 {s.approved} → Task {s.tasks} → 테스트{" "}
      {s.testsPassed}/{s.testsTotal} 통과 → 배포 {s.released}
    </p>
  );
}
