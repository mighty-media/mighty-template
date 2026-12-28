import { Fragment, type ReactNode } from "react";
import type { MessagePart } from "../paraglide/runtime";

/**
 * A translated sentence with parts that do something, such as a link. The translation decides
 * where the part stands in the sentence; `tags` decides what it is.
 */
export function RichText({
  parts,
  tags,
}: {
  parts: readonly MessagePart[];
  tags: Readonly<Record<string, (content: ReactNode) => ReactNode>>;
}) {
  const open: { name: string; content: ReactNode[] }[] = [{ name: "", content: [] }];
  for (const part of parts) {
    const current = open[open.length - 1] as (typeof open)[number];
    if (part.type === "text") current.content.push(part.value);
    else if (part.type === "markup-start") open.push({ name: part.name, content: [] });
    else if (part.type === "markup-end" && part.name === current.name) {
      open.pop();
      const wrap = tags[current.name];
      const outer = open[open.length - 1] as (typeof open)[number];
      outer.content.push(
        <Fragment key={outer.content.length}>
          {wrap ? wrap(current.content) : current.content}
        </Fragment>,
      );
    }
  }
  // A tag that a translation never closes keeps its text.
  return <>{open.flatMap((level) => level.content)}</>;
}
