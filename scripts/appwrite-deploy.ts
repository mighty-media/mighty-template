/**
 * Brings the backend of one Appwrite project up to date: database, migrations and function.
 * Runs locally, in the self-hosting setup container and in CI after every merge. Safe to run again.
 *
 *   bun run appwrite:deploy                      uses DATABASE_URL or the existing database
 *   bun run appwrite:deploy --create-database    creates managed PostgreSQL first (costs money)
 */

import { fileURLToPath } from "node:url";
import { $ } from "bun";
import {
  AppwriteException,
  Client,
  ExecutionMethod,
  Functions,
  Postgresql,
  ProjectKeyScopes,
  type Runtime,
} from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { RUNTIME } from "./lib/appwrite-console.ts";
import { pooledUrl } from "./lib/database.ts";
import { migrate } from "./migrate.ts";

const DATABASE_ID = "app";
const FUNCTION_ID = "api";
const POLL_MS = 5000;
/** A new database takes a few minutes. */
const DATABASE_ATTEMPTS = 120;
/** The first Rust build of a function downloads and compiles every dependency. */
const BUILD_ATTEMPTS = 360;

const env = process.env;
const endpoint = env.APPWRITE_ENDPOINT || env.VITE_APPWRITE_ENDPOINT;
const project = env.APPWRITE_PROJECT_ID || env.VITE_APPWRITE_PROJECT_ID;
const key = env.APPWRITE_API_KEY;
const runtime = env.APPWRITE_RUNTIME || RUNTIME;
const specification = env.APPWRITE_DATABASE_SPECIFICATION || "s-1vcpu-1gb";
if (!endpoint || !project || !key) {
  console.error("Set APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_API_KEY");
  process.exit(1);
}

const client = new Client().setEndpoint(endpoint).setProject(project).setKey(key);
const functions = new Functions(client);
const databases = new Postgresql(client);

const isStatus = (error: unknown, code: number) =>
  error instanceof AppwriteException && error.code === code;

async function databaseUrl(): Promise<string> {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (process.argv.includes("--create-database")) {
    try {
      await databases.create({ databaseId: DATABASE_ID, name: "App", specification });
      console.log("created database, waiting until it is ready");
    } catch (error) {
      if (!isStatus(error, 409)) throw error;
    }
  }
  for (let attempt = 0; attempt < DATABASE_ATTEMPTS; attempt++) {
    const database = await databases.get({ databaseId: DATABASE_ID });
    if (database.status === "ready") return database.connectionString;
    await Bun.sleep(POLL_MS);
  }
  throw new Error("The database did not become ready");
}

/** The repository is the source of truth for the function's settings. */
async function ensureFunction() {
  const settings = {
    functionId: FUNCTION_ID,
    name: "API",
    runtime: runtime as Runtime,
    execute: ["users"],
    entrypoint: "main.rs",
    scopes: [ProjectKeyScopes.UsersWrite],
    // Daily: forgets deleted accounts (functions/api), at the latest two days after the deletion.
    schedule: "17 3 * * *",
    // Off by default, which hides the reason of every failure.
    logging: true,
  };
  try {
    await functions.get({ functionId: FUNCTION_ID });
    await functions.update(settings);
  } catch (error) {
    // Self-hosted servers enable only some runtimes, and Rust is not one of them by default.
    if (error instanceof AppwriteException && error.type === "function_runtime_unsupported") {
      throw new Error(
        `Add ${runtime} to _APP_FUNCTIONS_RUNTIMES in Appwrite's .env and restart it`,
      );
    }
    if (!isStatus(error, 404)) throw error;
    await functions.create(settings);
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

async function deployCode(): Promise<string> {
  const archive = `${env.TMPDIR ?? "/tmp"}/api-function.tar.gz`;
  const source = fileURLToPath(new URL("../functions/api/", import.meta.url));
  await $`tar -czf ${archive} --exclude=target -C ${source} .`;
  const deployment = await functions.createDeployment({
    functionId: FUNCTION_ID,
    code: InputFile.fromPath(archive, "api.tar.gz"),
    activate: true,
    entrypoint: "main.rs",
  });
  console.log("uploaded function, Appwrite is building it");
  return deployment.$id;
}

/** A failed build must fail the pipeline, not stay unnoticed in the console. */
async function waitForBuild(deploymentId: string) {
  for (let attempt = 0; attempt < BUILD_ATTEMPTS; attempt++) {
    const deployment = await functions.getDeployment({ functionId: FUNCTION_ID, deploymentId });
    if (deployment.status === "ready") return;
    if (deployment.status === "failed" || deployment.status === "canceled") {
      console.error(deployment.buildLogs);
      throw new Error(`The function build ${deployment.status}`);
    }
    await Bun.sleep(POLL_MS);
  }
  throw new Error("The function build did not finish in time");
}

/** Proves that the new code runs and reaches the database. */
async function checkHealth() {
  const execution = await functions.createExecution({
    functionId: FUNCTION_ID,
    xpath: "/health",
    method: ExecutionMethod.GET,
    async: false,
  });
  if (execution.responseStatusCode !== 200) {
    throw new Error(
      `The function answered ${execution.responseStatusCode}: ${execution.responseBody} ${execution.errors}`,
    );
  }
  console.log("function is healthy and reaches the database");
}

const url = await databaseUrl();
await migrate(url);
await ensureFunction();
// Self-hosted setups may reach the database under another name from inside the function.
await setVariable("DATABASE_URL", env.FUNCTION_DATABASE_URL || pooledUrl(url));
await waitForBuild(await deployCode());
await checkHealth();
