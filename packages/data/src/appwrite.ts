import type { Version } from "@repo/core";
import { AppwriteException, type Models, Permission, Query, Role, type TablesDB } from "appwrite";
import type { RemotePage, RemoteStore } from "./sync.ts";

export const DATABASE_ID = "app";
export const VERSIONS_TABLE = "versions";
const PAGE_SIZE = 100;

type VersionRow = Models.Row & {
  documentId: string;
  kind: string;
  parentId: string | null;
  mergeParentId: string | null;
  ownerId: string;
  content: string;
  deleted: boolean;
  deviceId: string;
  clientCreatedAt: number;
};

/** Row level security does the authorisation: each row is readable by its author only. */
export function createAppwriteRemote(
  tables: Pick<TablesDB, "createRow" | "listRows">,
): RemoteStore {
  return {
    async push({ id, createdAt, ...version }: Version) {
      const user = Role.user(version.ownerId);
      try {
        await tables.createRow({
          databaseId: DATABASE_ID,
          tableId: VERSIONS_TABLE,
          rowId: id,
          data: { ...version, clientCreatedAt: createdAt },
          // No update permission: history is append-only.
          permissions: [Permission.read(user), Permission.delete(user)],
        });
      } catch (error) {
        // 409: an earlier attempt arrived but its response got lost.
        if (!(error instanceof AppwriteException && error.code === 409)) throw error;
      }
    },

    async pull(since: number, after: string | null): Promise<RemotePage> {
      const queries = [
        Query.greaterThanEqual("$createdAt", new Date(since).toISOString()),
        Query.orderAsc("$createdAt"),
        Query.limit(PAGE_SIZE),
      ];
      if (after) queries.push(Query.cursorAfter(after));
      const { rows } = await tables.listRows<VersionRow>({
        databaseId: DATABASE_ID,
        tableId: VERSIONS_TABLE,
        queries,
      });
      const last = rows.at(-1);
      return {
        versions: rows.map((row) => ({
          id: row.$id,
          documentId: row.documentId,
          kind: row.kind,
          parentId: row.parentId,
          mergeParentId: row.mergeParentId,
          ownerId: row.ownerId,
          content: row.content,
          deleted: row.deleted,
          deviceId: row.deviceId,
          createdAt: row.clientCreatedAt,
        })),
        receivedAt: last ? Date.parse(last.$createdAt) : 0,
        next: last && rows.length === PAGE_SIZE ? last.$id : null,
      };
    },
  };
}
