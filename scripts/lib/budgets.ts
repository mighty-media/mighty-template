/** Lighthouse budgets. A score is the median of several runs, because single runs vary. */
export const BUDGETS = {
  performance: 0.95,
  accessibility: 1,
  "best-practices": 0.95,
  seo: 1,
} as const;

export type Category = keyof typeof BUDGETS;
export type Scores = Partial<Record<Category, number>>;

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const low = sorted[sorted.length % 2 ? middle : middle - 1] ?? 0;
  return (low + (sorted[middle] ?? 0)) / 2;
}

/** The median of every category, in percent, as one readable line. */
export function summary(runs: readonly Scores[]): string {
  return (Object.keys(BUDGETS) as Category[])
    .map((id) => `${id} ${Math.round(median(runs.map((run) => run[id] ?? 0)) * 100)}`)
    .join(", ");
}

/** The categories whose median misses the budget, as readable lines. */
export function failures(runs: readonly Scores[]): string[] {
  return (Object.keys(BUDGETS) as Category[]).flatMap((category) => {
    const score = median(runs.map((run) => run[category] ?? 0));
    return score < BUDGETS[category]
      ? [`${category}: ${Math.round(score * 100)} is below ${BUDGETS[category] * 100}`]
      : [];
  });
}
