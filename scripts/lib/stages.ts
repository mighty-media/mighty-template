/**
 * Where an issue stands. Its `status: …` label is the one source of truth; the project board and
 * the public roadmap follow it. A closed issue is done.
 */

export const STAGES = [
  {
    column: "Backlog",
    label: "status: backlog",
    color: "d4d4d8",
    boardColor: "GRAY",
    description: "An idea, wish or bug that waits",
  },
  {
    column: "Design",
    label: "status: design",
    color: "f9a8d4",
    boardColor: "PINK",
    description: "Being drawn in OpenPencil",
  },
  {
    column: "Spec",
    label: "status: spec",
    color: "c4b5fd",
    boardColor: "PURPLE",
    description: "The specification is written and reviewed",
  },
  {
    column: "Ready",
    label: "status: ready",
    color: "93c5fd",
    boardColor: "BLUE",
    description: "Thought through, can be built",
  },
  {
    column: "In progress",
    label: "status: in progress",
    color: "fde047",
    boardColor: "YELLOW",
    description: "Being built",
  },
  {
    column: "In review",
    label: "status: review",
    color: "fdba74",
    boardColor: "ORANGE",
    description: "A pull request is open",
  },
  {
    column: "On dev",
    label: "status: on dev",
    color: "5eead4",
    boardColor: "RED",
    description: "Merged into dev, tested before release",
  },
] as const;

export const DONE = {
  column: "Done",
  boardColor: "GREEN",
  description: "Released",
} as const;

export type Column = (typeof STAGES)[number]["column"] | typeof DONE.column;

export const COLUMNS: readonly Column[] = [...STAGES.map((stage) => stage.column), DONE.column];

/** Labels for everything else the pipeline reads. */
export const OTHER_LABELS = [
  { label: "design: approved", color: "5319e7", description: "The owner approved the design" },
  { label: "roadmap", color: "0e8a16", description: "Shown on the public roadmap" },
  { label: "hold", color: "b60205", description: "Do not merge automatically" },
  { label: "needs: human", color: "d93f0b", description: "A person has to decide" },
  { label: "found-by: ai", color: "1d76db", description: "Reported by an agent" },
  { label: "live-failure", color: "b60205", description: "A test against a running system failed" },
  { label: "security", color: "b60205", description: "Security relevant" },
  { label: "priority: urgent", color: "b60205", description: "Do this first" },
  { label: "override: ai-review", color: "d4c5f9", description: "A human overrules the AI review" },
  { label: "bug", color: "d73a4a", description: "Something does not work" },
  { label: "enhancement", color: "a2eeef", description: "A new or better feature" },
] as const;

/** Every label the repository needs, for the bootstrap. */
export const LABELS = [...STAGES, ...OTHER_LABELS].map(({ label, color, description }) => ({
  name: label,
  color,
  description,
}));

export const isStatusLabel = (label: string): boolean => label.startsWith("status: ");

export const labelOf = (column: Column): string | undefined =>
  STAGES.find((stage) => stage.column === column)?.label;

/** The column of an issue. With several status labels the furthest one counts. */
export function columnOf(labels: readonly string[], open: boolean): Column {
  if (!open) return DONE.column;
  return STAGES.findLast((stage) => labels.includes(stage.label))?.column ?? "Backlog";
}
