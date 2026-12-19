import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

export const toneClasses: Record<Tone, string> = {
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  danger: "bg-danger text-danger-foreground",
  info: "bg-info text-info-foreground",
  neutral: "bg-muted text-secondary-foreground",
};

export function StatusBadge({
  tone,
  icon: Icon,
  children,
}: Readonly<{
  tone: Tone;
  icon: LucideIcon;
  children: React.ReactNode;
}>) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        toneClasses[tone],
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {children}
    </span>
  );
}
