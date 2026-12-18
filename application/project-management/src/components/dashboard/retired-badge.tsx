import { Archive, Replace } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";

export function RetiredBadge({ retired }: { retired: "superseded" | "retired" }) {
  return retired === "superseded" ? (
    <StatusBadge tone="neutral" icon={Replace}>
      대체됨
    </StatusBadge>
  ) : (
    <StatusBadge tone="neutral" icon={Archive}>
      폐기됨
    </StatusBadge>
  );
}
