import type { ReactNode } from "react";

/** Who does a step. Named in words, so that colour is never the only hint. */
const ACTORS = {
  person: { name: "Person", style: "border-amber-500/60 bg-amber-500/10" },
  agent: { name: "AI agent", style: "border-violet-500/60 bg-violet-500/10" },
  review: { name: "AI review", style: "border-pink-500/60 bg-pink-500/10" },
  auto: { name: "Automatic", style: "border-sky-500/60 bg-sky-500/10" },
} as const;

/** A process from top to bottom, as a plain list that screen readers and phones handle. */
export function Flow({ children }: { children: ReactNode }) {
  // Safari stops announcing a list without bullets unless the role says so.
  return (
    // biome-ignore lint/a11y/noRedundantRoles: needed for VoiceOver, see above.
    <ol role="list" className="not-prose my-6 flex list-none flex-col p-0">
      {children}
    </ol>
  );
}

export function FlowStep({
  title,
  by,
  otherwise,
  children,
}: {
  title: string;
  by: keyof typeof ACTORS;
  /** What happens when the step does not succeed. */
  otherwise?: string;
  children?: ReactNode;
}) {
  const actor = ACTORS[by];
  return (
    <li className="group flex flex-col">
      <div className={`rounded-xl border p-4 ${actor.style}`}>
        <p className="flex flex-wrap items-baseline justify-between gap-2">
          <strong className="text-fd-foreground">{title}</strong>
          <span className="text-fd-muted-foreground text-xs uppercase tracking-wide">
            {actor.name}
          </span>
        </p>
        {children && <div className="mt-1 text-fd-muted-foreground text-sm">{children}</div>}
        {otherwise && (
          <p className="mt-2 border-fd-border border-t pt-2 text-fd-muted-foreground text-sm">
            <strong>If not:</strong> {otherwise}
          </p>
        )}
      </div>
      <span aria-hidden="true" className="self-center text-fd-muted-foreground group-last:hidden">
        ↓
      </span>
    </li>
  );
}
