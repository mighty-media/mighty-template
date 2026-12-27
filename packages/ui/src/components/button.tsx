import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn, focusRing } from "@repo/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

const buttonVariants = cva(
  cn(
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-50",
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
