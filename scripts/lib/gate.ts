/**
 * Decides whether a pull request respects "think before code" (the docs page Specs), its docs and
 * what belongs together (`LIST_PAGE`).
 */
import { LIST_PAGE, missing, parseTogether } from "./together.ts";

export interface GateInput {
  readonly title: string;
  readonly body: string;
  readonly author: string;
  /** The branch it comes from, `null` for a branch of a fork. */
  readonly branch: string | null;
  readonly files: readonly string[];
  /** A file as it is on the base branch, `null` when it does not exist there. */
  readonly readBase: (path: string) => Promise<string | null>;
  /** Labels of an issue. */
  readonly labels: (issue: number) => Promise<readonly string[]>;
}

export const SECTIONS = [
  "Problem",
  "Behaviour",
  "Design",
  "Algorithm",
  "Abstraction",
  "Security",
  "Performance",
  "Verification",
];

/** Specs from this issue number on also need `Data`; the ones before it were written without. */
const DATA_SINCE = 136;

/** Files a user can see. A change there needs an approved design. */
const VISIBLE = /^(apps\/(app|website)\/src\/.*\.(tsx|css)|packages\/(ui|three)\/src\/)/;
const DOCS = /^apps\/website\/content\/docs\//;
/** `Docs: none — reason` states on purpose that a feature needs no documentation. */
const NO_DOCS = /^Docs:\s*none\b\W*\w/im;

/** Raises versions of libraries and actions only, and cannot answer a check. */
export const UPDATE_BOT = "dependabot[bot]";

const isFeature = (title: string) => /^feat(\([^)]*\))?!?:/.test(title);

export function parseSpec(text: string) {
  const header = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
  const fields = new Map(
    [...header.matchAll(/^(\w+):[ \t]*(.+)$/gm)].map(([, name, value]) => [name, value?.trim()]),
  );
  // Everything below a `## Heading` up to the next one.
  const sections = new Map(
    text
      .split(/^## /m)
      .slice(1)
      .map((part) => {
        const [heading, ...content] = part.split("\n");
        return [heading?.trim(), content.join("\n").trim()];
      }),
  );
  return {
    issue: Number(fields.get("issue") ?? 0),
    status: fields.get("status") ?? "draft",
    design: fields.get("design") ?? "none",
    empty: SECTIONS.filter((section) => !sections.get(section)),
    hasData: Boolean(sections.get("Data")),
  };
}

async function specProblems(input: GateInput): Promise<string[]> {
  const [, path, digits] = /^Spec:\s*`?(specs\/(\d{4})-[a-z0-9-]+\.md)/m.exec(input.body) ?? [];
  if (!path) return ["A feature needs a line `Spec: specs/NNNN-name.md` in the description."];
  const text = await input.readBase(path);
  if (text === null) return [`${path} is not on the base branch yet. Merge the spec first.`];
  const spec = parseSpec(text);
  const problems: string[] = [];
  if (spec.status !== "approved") problems.push(`${path} has status "${spec.status}".`);
  // The number of the file name, not of the header: a typo there must not waive a section.
  const number = Number(digits);
  const needsData = number >= DATA_SINCE;
  if (needsData && spec.issue !== number) {
    problems.push(`${path} names issue ${spec.issue}, not ${number} as its file name does.`);
  }
  const empty = needsData && !spec.hasData ? [...spec.empty, "Data"] : spec.empty;
  if (empty.length > 0) problems.push(`${path} has empty sections: ${empty.join(", ")}.`);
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
  return [
    ...directionProblems(input),
    ...(await togetherProblems(input)),
    ...(await featureProblems(input)),
  ];
}

/** Changes only travel from `dev` to `main`; nothing comes back. */
function directionProblems(input: GateInput): string[] {
  if (input.branch !== "main") return [];
  return ["`main` is never merged into `dev`: changes only go from `dev` to `main`."];
}

async function togetherProblems(input: GateInput): Promise<string[]> {
  if (input.author === UPDATE_BOT) return [];
  // The list of the base branch: a pull request cannot drop the row that would stop it.
  // Until the next release, a base branch may still have it at its old place.
  const list = (await input.readBase(LIST_PAGE)) ?? (await input.readBase("TOGETHER.md"));
  if (list !== null) return missing(parseTogether(list), input.files, input.body);
  return input.files.includes(LIST_PAGE) ? [] : [`${LIST_PAGE} is missing on the base branch.`];
}

async function featureProblems(input: GateInput): Promise<string[]> {
  if (!isFeature(input.title)) return [];
  const problems = await specProblems(input);
  if (!input.files.some((file) => DOCS.test(file)) && !NO_DOCS.test(input.body)) {
    problems.push("A feature updates the docs, or says `Docs: none — reason` in the description.");
  }
  return problems;
}
