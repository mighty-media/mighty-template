/**
 * Brings the backend of one Appwrite project up to date: database, migrations and function.
 * Runs locally and in CI after every merge. Safe to run again.
 *
 *   bun run appwrite:deploy                      uses DATABASE_URL or the existing database
 *   bun run appwrite:deploy --create-database    creates managed PostgreSQL first (costs money)
 */
import { $ } from "bun";
import {
  AppwriteException,
  Client,
  Functions,
  Postgresql,
  ProjectKeyScopes,
  type Runtime,
} from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { pooledUrl } from "./lib/database.ts";
import { migrate } from "./migrate.ts";

const DATABASE_ID = "app";
const FUNCTION_ID = "api";

const {
  VITE_APPWRITE_ENDPOINT: endpoint,
  VITE_APPWRITE_PROJECT_ID: project,
  APPWRITE_API_KEY: key,
  APPWRITE_RUNTIME: runtime = "rust-1.99",
  APPWRITE_DATABASE_SPECIFICATION: specification = "s-1vcpu-1gb",
} = process.env;
if (!endpoint || !project || !key) {
  console.error("Set VITE_APPWRITE_ENDPOINT, VITE_APPWRITE_PROJECT_ID and APPWRITE_API_KEY");
  process.exit(1);
}

const client = new Client().setEndpoint(endpoint).setProject(project).setKey(key);
const functions = new Functions(client);
const databases = new Postgresql(client);

const isStatus = (error: unknown, code: number) =>
  error instanceof AppwriteException && error.code === code;

async function databaseUrl(): Promise<string> {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.argv.includes("--create-database")) {
    try {
      await databases.create({ databaseId: DATABASE_ID, name: "App", specification });
      console.log("created database, waiting until it is ready");
    } catch (error) {
      if (!isStatus(error, 409)) throw error;
    }
  }
  // A new database takes a few minutes.
  for (let attempt = 0; attempt < 120; attempt++) {
    const database = await databases.get({ databaseId: DATABASE_ID });
    if (database.status === "ready") return database.connectionString;
    await Bun.sleep(5000);
  }
  throw new Error("The database did not become ready");
}

async function ensureFunction() {
  try {
    await functions.get({ functionId: FUNCTION_ID });
  } catch (error) {
    if (!isStatus(error, 404)) throw error;
    await functions.create({
      functionId: FUNCTION_ID,
      name: "API",
      runtime: runtime as Runtime,
      execute: ["users"],
      entrypoint: "main.rs",
      scopes: [ProjectKeyScopes.UsersWrite],
    });
    console.log("created function");
  }
}

async function setVariable(name: string, value: string) {
  const { variables } = await functions.listVariables({ functionId: FUNCTION_ID });
  const existing = variables.find((variable) => variable.key === name);
  const target = { functionId: FUNCTION_ID, key: name, value, secret: true };
  if (existing) await functions.updateVariable({ ...target, variableId: existing.$id });
  else await functions.createVariable({ ...target, variableId: name.toLowerCase() });
}

async function deployCode() {
  const archive = `${process.env.TMPDIR ?? "/tmp"}/api-function.tar.gz`;
  const source = new URL("../functions/api/", import.meta.url).pathname;
  await $`tar -czf ${archive} --exclude=target -C ${source} .`;
  await functions.createDeployment({
    functionId: FUNCTION_ID,
    code: InputFile.fromPath(archive, "api.tar.gz"),
    activate: true,
    entrypoint: "main.rs",
  });
  console.log("uploaded function, Appwrite is building it");
}

const url = await databaseUrl();
await migrate(url);
await ensureFunction();
await setVariable("DATABASE_URL", pooledUrl(url));
await deployCode();
