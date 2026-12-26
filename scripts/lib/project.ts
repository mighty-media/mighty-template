/**
 * The GitHub project board (Projects v2). Its API is GraphQL and needs a token with access to
 * projects, which the workflow's own token never has.
 */
import { reconcile, type Tracked } from "./board.ts";
import type { GitHub } from "./github.ts";
import { close, type Issue, reopen, setStage } from "./issues.ts";
import { COLUMNS, type Column, DONE, isStatusLabel, STAGES } from "./stages.ts";

/** How far back closed issues are looked at; older ones are settled. */
const CLOSED_DAYS = 30;

const STATUS_FIELD = `field(name: "Status") {
  ... on ProjectV2SingleSelectField { id options { id name } }
}`;
const PROJECT = `id number url title closed readme ${STATUS_FIELD}`;

export const QUERIES = {
  find: `query($owner: String!, $name: String!, $after: String) {
    repository(owner: $owner, name: $name) {
      id
      visibility
      owner {
        id login __typename
        ... on ProjectV2Owner {
          projectsV2(first: 50, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes { ${PROJECT} }
          }
        }
      }
    }
  }`,
  create: `mutation($ownerId: ID!, $title: String!) {
    createProjectV2(input: { ownerId: $ownerId, title: $title }) { projectV2 { ${PROJECT} } }
  }`,
  link: `mutation($projectId: ID!, $repositoryId: ID!) {
    linkProjectV2ToRepository(input: { projectId: $projectId, repositoryId: $repositoryId }) {
      repository { id }
    }
  }`,
  columns: `mutation($fieldId: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) {
    updateProjectV2Field(input: { fieldId: $fieldId, singleSelectOptions: $options }) {
      projectV2Field { ... on ProjectV2SingleSelectField { id options { id name } } }
    }
  }`,
  remember: `mutation($projectId: ID!, $readme: String!) {
    updateProjectV2(input: { projectId: $projectId, readme: $readme }) { projectV2 { id } }
  }`,
  describe: `mutation($projectId: ID!, $public: Boolean!, $about: String!) {
    updateProjectV2(input: { projectId: $projectId, public: $public, shortDescription: $about }) {
      projectV2 { id }
    }
  }`,
  issues: `query($owner: String!, $name: String!, $states: [IssueState!], $since: DateTime, $after: String) {
    repository(owner: $owner, name: $name) {
      issues(first: 50, after: $after, states: $states, filterBy: { since: $since }) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id number state createdAt closedAt
          labels(first: 30) { nodes { name } }
          timelineItems(last: 20, itemTypes: [LABELED_EVENT, UNLABELED_EVENT]) {
            nodes {
              ... on LabeledEvent { createdAt label { name } }
              ... on UnlabeledEvent { createdAt label { name } }
            }
          }
          projectItems(first: 10) {
            nodes {
              id
              project { id }
              status: fieldValueByName(name: "Status") {
                ... on ProjectV2ItemFieldSingleSelectValue { name updatedAt }
              }
            }
          }
        }
      }
    }
  }`,
  add: `mutation($projectId: ID!, $contentId: ID!) {
    addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) { item { id } }
  }`,
  move: `mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
    updateProjectV2ItemFieldValue(input: {
      projectId: $projectId, itemId: $itemId, fieldId: $fieldId,
      value: { singleSelectOptionId: $optionId }
    }) { projectV2Item { id } }
  }`,
};

interface Field {
  id: string;
  options: { id: string; name: string }[];
}

interface Project {
  id: string;
  number: number;
  url: string;
  title: string;
  closed: boolean;
  readme: string | null;
  field: Field | null;
}

interface Repository {
  id: string;
  visibility: "PUBLIC" | "PRIVATE" | "INTERNAL";
  owner: {
    id: string;
    login: string;
    __typename: string;
    projectsV2: {
      pageInfo: { hasNextPage: boolean; endCursor: string };
      nodes: Project[];
    };
  };
}

export interface IssueNode {
  id: string;
  number: number;
  state: "OPEN" | "CLOSED";
  createdAt: string;
  closedAt: string | null;
  labels: { nodes: { name: string }[] };
  timelineItems: { nodes: { createdAt: string; label: { name: string } }[] };
  projectItems: {
    nodes: {
      id: string;
      project: { id: string };
      status: { name: string; updatedAt: string } | null;
    }[];
  };
}

export const boardTitle = (repo: string) => `${repo.split("/")[1]} board`;

/** A hidden line in the board's README. By it the board is found again after a rename. */
export const boardNote = (repo: string) => `<!-- synced with ${repo} -->`;

/** What the board rules need to know about an issue, and its item if it is already on the board. */
export function track(issue: IssueNode, projectId: string): Tracked & { itemId: string | null } {
  const labels = issue.labels.nodes.map((label) => label.name);
  const item = issue.projectItems.nodes.find((node) => node.project.id === projectId);
  const open = issue.state === "OPEN";
  // The newest change of a status label (the release removes one) or the closing; else its birth.
  const changes = issue.timelineItems.nodes
    .filter((event) => isStatusLabel(event.label.name))
    .map((event) => event.createdAt);
  if (!open && issue.closedAt) changes.push(issue.closedAt);
  return {
    labels,
    open,
    stagedAt: changes.sort().at(-1) ?? issue.createdAt,
    card: item
      ? { column: item.status?.name ?? null, movedAt: item.status?.updatedAt ?? null }
      : null,
    itemId: item?.id ?? null,
  };
}

/**
 * `projects` calls with the project token, `issues` with the workflow token: each may only what it
 * needs.
 */
export async function syncBoard(
  projects: GitHub,
  issues: GitHub,
  repo: string,
  now = new Date(),
): Promise<void> {
  const [owner, name] = repo.split("/") as [string, string];
  const board = await findOrCreateBoard(projects, repo);
  const since = new Date(now.getTime() - CLOSED_DAYS * 86_400_000).toISOString();
  const nodes = [
    ...(await allIssues(projects, { owner, name, states: ["OPEN"] })),
    ...(await allIssues(projects, { owner, name, states: ["CLOSED"], since })),
  ];
  for (const node of nodes) {
    const tracked = track(node, board.id);
    let itemId = tracked.itemId;
    for (const step of reconcile(tracked)) {
      if (step.kind === "close") await close(issues, node.number);
      else if (step.kind === "reopen") await reopen(issues, node.number);
      else if (step.kind === "label") {
        const issue = await issues.get<Issue>(`issues/${node.number}`);
        await setStage(issues, issue, step.column);
      } else {
        itemId ??= await addItem(projects, board.id, node.id);
        await move(projects, board, itemId, step.column);
      }
    }
  }
  console.log(`Board in step with ${nodes.length} issues: ${board.url}`);
}

export interface Board {
  readonly id: string;
  readonly url: string;
  readonly fieldId: string;
  readonly options: ReadonlyMap<string, string>;
}

const toBoard = (project: Project, field: Field): Board => ({
  id: project.id,
  url: project.url,
  fieldId: field.id,
  options: new Map(field.options.map((option) => [option.name, option.id])),
});

/**
 * The repository and its board, if it has one: the project that carries the repository's note, else
 * the one with the board's name. All projects of the owner count, not only those linked to the
 * repository: linking needs rights on the repository, which the token need not have, and a board
 * that is not found would be made a second time.
 */
async function findProject(projects: GitHub, repo: string, title: string) {
  const [owner, name] = repo.split("/") as [string, string];
  let after: string | null = null;
  let named: Project | undefined;
  for (;;) {
    const page: { repository: Repository } = await projects.graphql<{ repository: Repository }>(
      QUERIES.find,
      { owner, name, after },
    );
    const { nodes, pageInfo } = page.repository.owner.projectsV2;
    const open = nodes.filter((project) => !project.closed);
    const noted = open.find((project) => project.readme?.includes(boardNote(repo)));
    named ??= open.find((project) => project.title === title);
    if (noted || !pageInfo.hasNextPage) {
      return { repository: page.repository, existing: noted ?? named };
    }
    after = pageInfo.endCursor;
  }
}

/** Without the note the board is only found by its name, so failing here is not worth stopping. */
async function remember(projects: GitHub, repo: string, project: Project) {
  const note = boardNote(repo);
  if (project.readme?.includes(note)) return;
  const readme = [project.readme?.trim(), note].filter(Boolean).join("\n\n");
  await projects
    .graphql(QUERIES.remember, { projectId: project.id, readme })
    .catch((error) => console.log(`::warning::Could not note the board: ${error.message}`));
}

/** The board of this repository, created with all columns the first time. */
export async function findOrCreateBoard(projects: GitHub, repo: string): Promise<Board> {
  const [, name] = repo.split("/") as [string, string];
  const title = boardTitle(repo);
  const { repository, existing } = await findProject(projects, repo, title);
  const project = existing ?? (await createProject(projects, repository.owner.id, title));
  if (!project.field) throw new Error(`The project "${project.title}" has no Status field`);
  let field = project.field;
  if (!existing) {
    field = await setColumns(projects, field.id);
    await publish(projects, repository, project, name);
    console.log(`Created the board ${project.url}`);
  }
  await remember(projects, repo, project);
  return toBoard(project, field);
}

async function createProject(projects: GitHub, ownerId: string, title: string): Promise<Project> {
  const answer = await projects.graphql<{ createProjectV2: { projectV2: Project } }>(
    QUERIES.create,
    { ownerId, title },
  );
  return answer.createProjectV2.projectV2;
}

async function setColumns(projects: GitHub, fieldId: string): Promise<Field> {
  const columns = [...STAGES, DONE].map((stage) => ({
    name: stage.column,
    color: stage.boardColor,
    description: stage.description,
  }));
  const answer = await projects.graphql<{ updateProjectV2Field: { projectV2Field: Field } }>(
    QUERIES.columns,
    { fieldId, options: columns },
  );
  return answer.updateProjectV2Field.projectV2Field;
}

/** Visibility like the repository, the link to it and a board view. None is worth failing for. */
async function publish(projects: GitHub, repository: Repository, project: Project, name: string) {
  const optional = async (what: string, task: () => Promise<unknown>) => {
    await task().catch((error) => console.log(`::warning::${what}: ${error.message}`));
  };
  await optional("Could not set the visibility of the board", () =>
    projects.graphql(QUERIES.describe, {
      projectId: project.id,
      public: repository.visibility === "PUBLIC",
      about: `What is planned, being built and released in ${name}`,
    }),
  );
  await optional("Could not link the board; add it by hand under the repository's Projects", () =>
    projects.graphql(QUERIES.link, { projectId: project.id, repositoryId: repository.id }),
  );
  // Only organisations can create views through the API; others add "Board" by hand.
  if (repository.owner.__typename !== "Organization") return;
  await optional("Could not add the board view", () =>
    projects.send("POST", `/orgs/${repository.owner.login}/projectsV2/${project.number}/views`, {
      name: "Board",
      layout: "board",
    }),
  );
}

interface IssuePage {
  repository: {
    issues: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: IssueNode[] };
  };
}

async function allIssues(
  projects: GitHub,
  variables: Record<string, unknown>,
): Promise<IssueNode[]> {
  const nodes: IssueNode[] = [];
  let after: string | null = null;
  do {
    const page: IssuePage = await projects.graphql<IssuePage>(QUERIES.issues, {
      ...variables,
      after,
    });
    const { issues } = page.repository;
    nodes.push(...issues.nodes);
    after = issues.pageInfo.hasNextPage ? issues.pageInfo.endCursor : null;
  } while (after);
  return nodes;
}

async function addItem(projects: GitHub, projectId: string, contentId: string): Promise<string> {
  const answer = await projects.graphql<{ addProjectV2ItemById: { item: { id: string } } }>(
    QUERIES.add,
    { projectId, contentId },
  );
  return answer.addProjectV2ItemById.item.id;
}

async function move(projects: GitHub, board: Board, itemId: string, column: Column) {
  const optionId = board.options.get(column);
  // Someone removed a column by hand: say so instead of guessing.
  if (!optionId) throw new Error(`The board has no column "${column}" (${COLUMNS.join(", ")})`);
  await projects.graphql(QUERIES.move, {
    projectId: board.id,
    itemId,
    fieldId: board.fieldId,
    optionId,
  });
}
