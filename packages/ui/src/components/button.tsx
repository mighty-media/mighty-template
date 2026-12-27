import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn, focusRing } from "@repo/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

const buttonVariants = cva(
  cn(
    // Grows with its label: a translation can be twice as long, so it wraps and never overflows.
    "inline-flex min-h-10 max-w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-center text-sm font-semibold wrap-anywhere disabled:opacity-50",
    focusRing,
  ),
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground",
        secondary: "border border-border bg-card text-foreground",
        ghost: "text-muted-foreground hover:text-foreground",
      },
    },
    defaultVariants: { variant: "primary" },
  },
);

export function Button({
  variant,
  className,
  ...props
}: Omit<ComponentProps<typeof ButtonPrimitive>, "className"> &
  VariantProps<typeof buttonVariants> & { className?: string }) {
  return <ButtonPrimitive className={cn(buttonVariants({ variant }), className)} {...props} />;
}
