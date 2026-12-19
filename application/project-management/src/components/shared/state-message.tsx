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
  headingExtra,
}: Readonly<{
  icon: LucideIcon;
  title: string;
  description: React.ReactNode;
  tone?: Tone;
  action?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
  headingExtra?: React.ReactNode;
}>) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-3 rounded-xl border bg-card px-6 py-10 text-center">
      <span className={cn("rounded-full p-3", toneClasses[tone])}>
        <Icon className="size-6" aria-hidden />
      </span>
      {headingExtra ? (
        <div className="flex items-center gap-2">
          <Heading className="text-base font-semibold">{title}</Heading>
          {headingExtra}
        </div>
      ) : (
        <Heading className="text-base font-semibold">{title}</Heading>
      )}
      <div className="max-w-prose text-sm text-balance text-muted-foreground">{description}</div>
      {action ? <div className="flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
