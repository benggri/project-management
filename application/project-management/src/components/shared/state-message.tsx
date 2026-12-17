import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { toneClasses, type Tone } from "./status-badge";

export function StateMessage({
  icon: Icon,
  title,
  description,
  tone = "neutral",
  action,
  as: Heading = "h2",
}: {
  icon: LucideIcon;
  title: string;
  description: React.ReactNode;
  tone?: Tone;
  action?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border p-8 text-center">
      <span className={cn("rounded-full p-3", toneClasses[tone])}>
        <Icon className="size-6" aria-hidden />
      </span>
      <Heading className="text-base font-semibold">{title}</Heading>
      <div className="max-w-prose text-sm text-muted-foreground">{description}</div>
      {action}
    </div>
  );
}
