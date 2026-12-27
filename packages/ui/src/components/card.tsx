import { cn } from "@repo/ui/lib/utils";
import type { ComponentProps } from "react";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-xl border border-border bg-card p-5 text-card-foreground wrap-anywhere",
        className,
      )}
      {...props}
    />
  );
}
