/**
 * The shared components: shadcn/ui on Base UI. Add one with `bunx shadcn@4.24.1 add <name>` inside
 * this package and export it here. Apps import from `@repo/ui` only.
 *
 * Every component works right to left and with much longer text: logical classes (`ms-`, `pe-`,
 * `start-`, `text-start`) instead of left and right, and no fixed widths or single lines.
 */
/** Tells Base UI's components the direction, for their keyboard behaviour. */
export { DirectionProvider } from "@base-ui/react/direction-provider";
export { Button } from "@repo/ui/components/button";
export { Card } from "@repo/ui/components/card";
export { Input } from "@repo/ui/components/input";
export { LanguagePicker } from "@repo/ui/components/language-picker";
export { cn } from "@repo/ui/lib/utils";
