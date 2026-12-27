import { twMerge } from "tailwind-merge";

/** Joins class names. Of two that set the same thing the later one wins, so a caller can override. */
export const cn = (...classes: Array<string | false | null | undefined>) =>
  twMerge(classes.filter(Boolean).join(" "));

export const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
