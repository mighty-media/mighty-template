/** Creates the database and the versions table. Safe to run again. */
import {
  AppwriteException,
  Client,
  Permission,
  Role,
  TablesDB,
  TablesDBIndexType,
} from "node-appwrite";
import { DATABASE_ID, VERSIONS_TABLE } from "../packages/data/src/appwrite.ts";

const { VITE_APPWRITE_ENDPOINT, VITE_APPWRITE_PROJECT_ID, APPWRITE_API_KEY } = process.env;
if (!VITE_APPWRITE_ENDPOINT || !VITE_APPWRITE_PROJECT_ID || !APPWRITE_API_KEY) {
  console.error(
    "Set VITE_APPWRITE_ENDPOINT, VITE_APPWRITE_PROJECT_ID and APPWRITE_API_KEY in .env",
  );
  process.exit(1);
}

const tables = new TablesDB(
  new Client()
    .setEndpoint(VITE_APPWRITE_ENDPOINT)
    .setProject(VITE_APPWRITE_PROJECT_ID)
    .setKey(APPWRITE_API_KEY),
);
const target = { databaseId: DATABASE_ID, tableId: VERSIONS_TABLE };

async function ensure(what: string, create: () => Promise<unknown>) {
  try {
    await create();
    console.log(`created ${what}`);
  } catch (error) {
    if (!(error instanceof AppwriteException && error.code === 409)) throw error;
    console.log(`exists  ${what}`);
  }
}

await ensure("database", () => tables.create({ databaseId: DATABASE_ID, name: "App" }));
await ensure("table", () =>
  tables.createTable({
    ...target,
    name: "Versions",
    // Signed-in users may add rows. Reading and deleting is granted per row to the author.
    permissions: [Permission.create(Role.users())],
    rowSecurity: true,
  }),
);

const text = (key: string, size: number, required = true) =>
  ensure(key, () => tables.createVarcharColumn({ ...target, key, size, required }));

await text("documentId", 36);
await text("kind", 64);
await text("parentId", 36, false);
await text("mergeParentId", 36, false);
await text("ownerId", 36);
await text("deviceId", 36);
await ensure("content", () =>
  tables.createMediumtextColumn({ ...target, key: "content", required: true }),
);
await ensure("deleted", () =>
  tables.createBooleanColumn({ ...target, key: "deleted", required: true }),
);
await ensure("clientCreatedAt", () =>
  tables.createBigIntColumn({ ...target, key: "clientCreatedAt", required: true }),
);

// Columns are created in the background; an index needs its column to be ready.
for (let attempt = 0; ; attempt++) {
  const column = (await tables.getColumn({ ...target, key: "ownerId" })) as { status: string };
  if (column.status === "available") break;
  if (attempt === 60) throw new Error("Column ownerId did not become available");
  await Bun.sleep(1000);
}
await ensure("index on ownerId", () =>
  tables.createIndex({
    ...target,
    key: "owner",
    type: TablesDBIndexType.Key,
    columns: ["ownerId"],
  }),
);
