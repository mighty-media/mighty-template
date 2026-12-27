import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn, focusRing } from "@repo/ui/lib/utils";
import type { ComponentProps } from "react";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <InputPrimitive
      className={cn(
        "w-full min-w-0 rounded-lg border border-input bg-card px-3 py-2 text-foreground",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}
