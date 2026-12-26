/** Small shadcn-style primitives. Add more with `bunx shadcn@latest add` inside this package. */
import type { ComponentProps } from "react";

export const cn = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(" ");

const focus = "outline-none focus-visible:ring-2 focus-visible:ring-brand";

export function Button({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "ghost" }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-50",
        variant === "primary" && "bg-brand text-on-brand",
        variant === "secondary" && "border border-line bg-raised text-text",
        variant === "ghost" && "text-muted hover:text-text",
        focus,
        className,
      )}
      {...props}
    />
  );
}

const field = cn("w-full rounded-lg border border-line bg-raised px-3 py-2 text-text", focus);

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(field, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(field, "min-h-32", className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section className={cn("rounded-xl border border-line bg-raised p-5", className)} {...props} />
  );
}
