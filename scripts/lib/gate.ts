/** Decides whether a pull request respects "think before code" and its docs. See `specs/README.md`. */

export interface GateInput {
  readonly title: string;
  readonly body: string;
  readonly files: readonly string[];
  /** A file as it is on the base branch, `null` when it does not exist there. */
  readonly readBase: (path: string) => Promise<string | null>;
  /** Labels of an issue. */
  readonly labels: (issue: number) => Promise<readonly string[]>;
}

export const SECTIONS = [
  "Problem",
  "Design",
  "Behaviour",
  "Algorithm",
  "Abstraction",
  "Security",
  "Performance",
  "Verification",
];

/** Files a user can see. A change there needs an approved design. */
const VISIBLE = /^(apps\/(app|website)\/src\/.*\.(tsx|css)|packages\/(ui|three)\/src\/)/;
const DOCS = /^apps\/website\/content\/docs\//;
/** `Docs: none — reason` states on purpose that a feature needs no documentation. */
const NO_DOCS = /^Docs:\s*none\b\W*\w/im;

const isFeature = (title: string) => /^feat(\([^)]*\))?!?:/.test(title);

export function parseSpec(text: string) {
  const header = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
  const field = (name: string) => new RegExp(`^${name}:\\s*(.+)$`, "m").exec(header)?.[1]?.trim();
  const empty = SECTIONS.filter((section) => {
    const content = new RegExp(`^## ${section}\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m")
      .exec(text)?.[1]
      ?.trim();
    return !content;
  });
  return {
    issue: Number(field("issue") ?? 0),
    status: field("status") ?? "draft",
    design: field("design") ?? "none",
    empty,
  };
}

async function specProblems(input: GateInput): Promise<string[]> {
  const path = /^Spec:\s*`?(specs\/\d{4}-[a-z0-9-]+\.md)/m.exec(input.body)?.[1];
  if (!path) return ["A feature needs a line `Spec: specs/NNNN-name.md` in the description."];
  const text = await input.readBase(path);
  if (text === null) return [`${path} is not on the base branch yet. Merge the spec first.`];
  const spec = parseSpec(text);
  const problems: string[] = [];
  if (spec.status !== "approved") problems.push(`${path} has status "${spec.status}".`);
  if (spec.empty.length > 0) problems.push(`${path} has empty sections: ${spec.empty.join(", ")}.`);
  if (input.files.some((file) => VISIBLE.test(file))) {
    const approved = (await input.labels(spec.issue)).includes("design: approved");
    if (!approved) {
      problems.push(`Visible change: issue #${spec.issue} needs the label "design: approved".`);
    }
  }
  return problems;
}

/** The reasons to refuse; an empty list lets the pull request through. */
export async function gate(input: GateInput): Promise<string[]> {
  if (!isFeature(input.title)) return [];
  const problems = await specProblems(input);
  if (!input.files.some((file) => DOCS.test(file)) && !NO_DOCS.test(input.body)) {
    problems.push("A feature updates the docs, or says `Docs: none — reason` in the description.");
  }
  return problems;
}
